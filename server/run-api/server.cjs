// rajil.me run API: a tiny backend that receives workouts (from an iPhone Shortcut)
// and keeps them in one JSON file. The site build reads that file (scripts/run-sync.mjs)
// and /run shows the workouts. No dependencies; plain Node (12 or newer).
//
//   POST   /api/run/workouts        add or update one workout   (needs the token)
//   DELETE /api/run/workouts?id=…   remove one workout          (needs the token)
//   GET    /api/run/workouts        list everything             (public, like the page itself)
//   GET    /api/run/health          { ok: true }
//
// Settings come from the environment (see setup.sh):
//   RUN_API_TOKEN  required. Sent by the Shortcut as "Authorization: Bearer <token>".
//   RUN_API_FILE   where the data lives (default /var/lib/rajil-run-api/workouts.json)
//   RUN_API_PORT   default 8788. Listens on 127.0.0.1 only; Caddy forwards /api/run/* to it.
'use strict'
var http = require('http')
var fs = require('fs')
var path = require('path')
var crypto = require('crypto')

var TOKEN = process.env.RUN_API_TOKEN || ''
var FILE = process.env.RUN_API_FILE || '/var/lib/rajil-run-api/workouts.json'
var PORT = Number(process.env.RUN_API_PORT || 8788)
var HOST = process.env.RUN_API_HOST || '127.0.0.1'
var MAX_BODY = 32 * 1024 // bytes
var MAX_RECORDS = 5000
var MAX_WRITES_PER_HOUR = 60

if (TOKEN.length < 24) {
  console.error('RUN_API_TOKEN is missing or shorter than 24 characters. Refusing to start.')
  process.exit(1)
}

// ---------- storage ----------
function load() {
  try {
    var list = JSON.parse(fs.readFileSync(FILE, 'utf8'))
    return Array.isArray(list) ? list : []
  } catch (e) {
    return []
  }
}
function save(list) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  var tmp = FILE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2) + '\n')
  fs.renameSync(tmp, FILE) // swap in one step so a crash never leaves half a file
}

// ---------- reading what the Shortcut sends ----------
// Shortcuts hands numbers over in many shapes ("7.09 mi", "1,204", 7.09), so be forgiving.
function num(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  var m = v.replace(/,(?=\d{3}\b)/g, '').replace(',', '.').match(/-?\d+(\.\d+)?/)
  return m ? Number(m[0]) : null
}
function pick(o, names) {
  for (var i = 0; i < names.length; i++) if (o[names[i]] != null && o[names[i]] !== '') return o[names[i]]
  return null
}
function between(v, lo, hi) {
  return v != null && v >= lo && v <= hi ? v : null
}
// "2026-12-21T05:36:00-05:00" → "2026-12-21T05:36" (the clock time as the phone showed it)
function localMinute(v) {
  if (typeof v !== 'string') return null
  var m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/)
  if (!m) return null
  var mo = Number(m[2]), d = Number(m[3]), h = Number(m[4]), mi = Number(m[5])
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null
  return m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5]
}
// seconds from: durationSec, durationMin, or "1:17:39" / "42:10"
function seconds(o) {
  var s = num(pick(o, ['durationSec', 'duration_sec', 'seconds']))
  if (s != null) return Math.round(s)
  var raw = pick(o, ['duration', 'workoutTime'])
  if (typeof raw === 'string' && /^\d+(:\d{1,2}){1,2}$/.test(raw.trim())) {
    return raw.trim().split(':').map(Number).reduce(function (a, b) { return a * 60 + b }, 0)
  }
  var min = num(pick(o, ['durationMin', 'duration_min', 'minutes', 'duration']))
  return min != null ? Math.round(min * 60) : null
}
function kind(v) {
  var t = String(v || '').toLowerCase()
  if (/cycl|bik|ride/.test(t)) return 'bike'
  if (/walk|hik/.test(t)) return 'walk'
  if (/run|jog/.test(t)) return 'run'
  return null
}
function clean(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { error: 'Send one JSON object.' }
  var start = localMinute(pick(o, ['start', 'startDate', 'start_date']))
  if (!start) return { error: 'start is missing. Use ISO 8601, for example 2026-12-21T05:36:00-05:00.' }
  var type = kind(pick(o, ['type', 'workoutType', 'activity']))
  if (!type) return { error: 'type must be a run, a walk or a bike ride.' }
  var mi = num(pick(o, ['distanceMi', 'distance_mi', 'miles']))
  var km = num(pick(o, ['distanceKm', 'distance_km', 'km']))
  if (mi == null && km != null) mi = km / 1.609344
  var rec = {
    id: start,
    type: type,
    start: start,
    end: localMinute(pick(o, ['end', 'endDate', 'end_date'])),
    durationSec: between(seconds(o), 1, 48 * 3600),
    distanceMi: between(mi, 0.01, 300),
    activeCal: between(num(pick(o, ['activeCal', 'activeEnergy', 'calories'])), 1, 20000),
    totalCal: between(num(pick(o, ['totalCal', 'totalEnergy'])), 1, 20000),
    avgHrBpm: between(num(pick(o, ['avgHr', 'avgHrBpm', 'averageHeartRate'])), 30, 240),
    elevationFt: between(num(pick(o, ['elevationFt', 'elevation'])), 0, 30000),
    avgCadenceSpm: between(num(pick(o, ['avgCadence', 'avgCadenceSpm'])), 30, 260),
    avgPowerW: between(num(pick(o, ['avgPower', 'avgPowerW'])), 1, 2000),
  }
  if (rec.distanceMi != null) rec.distanceMi = Math.round(rec.distanceMi * 100) / 100
  ;['activeCal', 'totalCal', 'avgHrBpm', 'elevationFt', 'avgCadenceSpm', 'avgPowerW'].forEach(function (k) {
    if (rec[k] != null) rec[k] = Math.round(rec[k])
  })
  Object.keys(rec).forEach(function (k) { if (rec[k] == null) delete rec[k] })
  if (rec.durationSec == null) return { error: 'duration is missing (durationSec, durationMin or "h:mm:ss").' }
  rec.receivedAt = new Date().toISOString()
  return { record: rec }
}

// ---------- http ----------
function authed(req) {
  var h = String(req.headers.authorization || '')
  var given = h.indexOf('Bearer ') === 0 ? h.slice(7).trim() : ''
  var a = crypto.createHash('sha256').update(given).digest()
  var b = crypto.createHash('sha256').update(TOKEN).digest()
  return crypto.timingSafeEqual(a, b)
}
var writes = []
function throttled() {
  var hourAgo = Date.now() - 3600 * 1000
  writes = writes.filter(function (t) { return t > hourAgo })
  if (writes.length >= MAX_WRITES_PER_HOUR) return true
  writes.push(Date.now())
  return false
}
function send(res, code, body) {
  var text = JSON.stringify(body)
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(text)
}
function readBody(req, cb) {
  var size = 0, chunks = [], done = false
  req.on('data', function (c) {
    if (done) return
    size += c.length
    if (size > MAX_BODY) { done = true; cb(new Error('too big')); req.destroy(); return }
    chunks.push(c)
  })
  req.on('end', function () { if (!done) { done = true; cb(null, Buffer.concat(chunks).toString('utf8')) } })
  req.on('error', function (e) { if (!done) { done = true; cb(e) } })
}

var server = http.createServer(function (req, res) {
  var url = new URL(req.url, 'http://localhost')
  var route = url.pathname.replace(/\/+$/, '')

  if (route === '/api/run/health' && req.method === 'GET') return send(res, 200, { ok: true })

  if (route !== '/api/run/workouts') return send(res, 404, { error: 'Not found.' })

  if (req.method === 'GET') return send(res, 200, load())

  if (req.method !== 'POST' && req.method !== 'DELETE') return send(res, 405, { error: 'Method not allowed.' })
  if (!authed(req)) return send(res, 401, { error: 'Wrong or missing token.' })
  if (throttled()) return send(res, 429, { error: 'Too many requests this hour.' })

  if (req.method === 'DELETE') {
    var id = localMinute(url.searchParams.get('id') || '')
    var before = load()
    var after = before.filter(function (w) { return w.id !== id })
    if (after.length === before.length) return send(res, 404, { error: 'No workout with that id.' })
    save(after)
    return send(res, 200, { ok: true, removed: id, count: after.length })
  }

  readBody(req, function (err, text) {
    if (err) return send(res, 413, { error: 'Body too large.' })
    var data
    try { data = JSON.parse(text) } catch (e) { return send(res, 400, { error: 'Body is not valid JSON.' }) }
    var out = clean(data)
    if (out.error) return send(res, 400, { error: out.error })
    var list = load()
    var updated = list.some(function (w) { return w.id === out.record.id })
    list = list.filter(function (w) { return w.id !== out.record.id })
    list.push(out.record)
    list.sort(function (a, b) { return a.start < b.start ? -1 : 1 })
    if (list.length > MAX_RECORDS) list = list.slice(list.length - MAX_RECORDS)
    try { save(list) } catch (e) { console.error(e); return send(res, 500, { error: 'Could not save.' }) }
    send(res, updated ? 200 : 201, { ok: true, updated: updated, saved: out.record, count: list.length })
  })
})
server.listen(PORT, HOST, function () {
  console.log('run-api listening on http://' + HOST + ':' + PORT + ', data in ' + FILE)
})
