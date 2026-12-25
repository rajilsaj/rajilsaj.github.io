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
//   RUN_API_GITHUB_TOKEN  optional. A GitHub token that may start the site's deploy workflow.
//                  With it, every saved or removed workout rebuilds rajil.me right away
//                  (within about 2 minutes) instead of waiting for the scheduled build.
//   RUN_API_TZ     the runner's time zone, to tell today's run from an older one
//                  (default America/New_York).
'use strict'
var http = require('http')
var https = require('https')
var fs = require('fs')
var path = require('path')
var crypto = require('crypto')

var TOKEN = process.env.RUN_API_TOKEN || ''
var FILE = process.env.RUN_API_FILE || '/var/lib/rajil-run-api/workouts.json'
var PORT = Number(process.env.RUN_API_PORT || 8788)
var HOST = process.env.RUN_API_HOST || '127.0.0.1'
var MAX_BODY = 512 * 1024 // bytes (heart-rate and distance samples make the body bigger)
var MAX_RECORDS = 5000
var MAX_WRITES_PER_HOUR = 60
// Where the runs usually happen: used for the place name and the weather when the
// Shortcut sends neither. Change them in /etc/rajil-run-api.env.
var PLACE = process.env.RUN_API_PLACE || 'Fayetteville'
var LAT = Number(process.env.RUN_API_LAT || 35.05)
var LON = Number(process.env.RUN_API_LON || -78.88)
var WEATHER_URL = process.env.RUN_API_WEATHER_URL || 'https://api.open-meteo.com/v1/forecast'
var AIR_URL = process.env.RUN_API_AIR_URL || 'https://air-quality-api.open-meteo.com/v1/air-quality'
// Heart-rate zone upper limits in bpm (zone 5 is everything above the last one).
// Same zones as HR_ZONES in src/data/runs.ts.
var ZONE_MAX = (process.env.RUN_API_ZONES || '132,145,157,170').split(',').map(Number)

var GH_TOKEN = process.env.RUN_API_GITHUB_TOKEN || ''
var GH_REPO = process.env.RUN_API_GITHUB_REPO || 'rajilsaj/rajilsaj.github.io'
var GH_WORKFLOW = process.env.RUN_API_GITHUB_WORKFLOW || 'deploy-hetzner.yml'
var REBUILD_WAIT_MS = Number(process.env.RUN_API_REBUILD_WAIT || 30) * 1000 // sends close together make one build
var TZ = process.env.RUN_API_TZ || 'America/New_York'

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

// ---------- rebuilding the site when the data changes ----------
// Starts the GitHub Actions deploy, which pulls the workouts and publishes /run.
// Several sends in a row (a Shortcut run twice) wait together and make one build.
var rebuildTimer = null
function rebuildSoon(why) {
  if (!GH_TOKEN) {
    console.log('rebuild: no RUN_API_GITHUB_TOKEN, so the page updates at the next scheduled build')
    return false
  }
  clearTimeout(rebuildTimer)
  rebuildTimer = setTimeout(function () {
    rebuildTimer = null
    var body = JSON.stringify({ ref: 'main' })
    var req = https.request(
      {
        method: 'POST',
        host: 'api.github.com',
        path: '/repos/' + GH_REPO + '/actions/workflows/' + GH_WORKFLOW + '/dispatches',
        headers: {
          Authorization: 'Bearer ' + GH_TOKEN,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'rajil-run-api',
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
        timeout: 15000,
      },
      function (res) {
        var text = ''
        res.on('data', function (c) { text += c })
        res.on('end', function () {
          if (res.statusCode === 204) console.log('rebuild: started (' + why + ')')
          else console.log('rebuild: GitHub answered ' + res.statusCode + ' ' + text.slice(0, 200))
        })
      }
    )
    req.on('timeout', function () { req.destroy(new Error('no answer in 15 s')) })
    req.on('error', function (e) { console.log('rebuild: could not reach GitHub: ' + e.message) })
    req.end(body)
  }, REBUILD_WAIT_MS)
  return true
}

// today's date where the runner lives, as YYYY-MM-DD
function today() {
  var parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  var get = function (t) { return parts.filter(function (p) { return p.type === t })[0].value }
  return get('year') + '-' + get('month') + '-' + get('day')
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
function text(v, max) {
  if (typeof v !== 'string') return null
  var t = v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, max) : null
}
// A list of numbers, sent as a real list or as text with one value per line ("132\n135 bpm\n...").
function numbers(v) {
  var parts = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n;]+/) : []
  var out = []
  for (var i = 0; i < parts.length && out.length < 20000; i++) {
    var n = num(typeof parts[i] === 'number' ? parts[i] : String(parts[i]).trim())
    if (n != null) out.push(n)
  }
  return out
}
// A list of moments, same two shapes, as milliseconds. Only differences are used, so the time zone does not matter.
function moments(v) {
  var parts = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n;]+/) : []
  var out = []
  for (var i = 0; i < parts.length && out.length < 20000; i++) {
    var ms = Date.parse(String(parts[i]).trim())
    out.push(isNaN(ms) ? null : ms)
  }
  return out
}
function zoneOf(bpm) {
  for (var z = 0; z < ZONE_MAX.length; z++) if (bpm <= ZONE_MAX[z]) return z
  return ZONE_MAX.length
}
// Seconds spent in each of the five zones. With the time of each sample, every sample counts
// for the time until the next one; without, the samples share the workout time equally.
function zoneSeconds(bpm, at, durationSec) {
  var sec = [0, 0, 0, 0, 0]
  var timed = at.length === bpm.length && at.every(function (t) { return t != null })
  var total = 0
  for (var i = 0; i < bpm.length; i++) {
    var w = 1
    if (timed) w = i + 1 < bpm.length ? Math.min(60, Math.max(0, (at[i + 1] - at[i]) / 1000)) : 0
    sec[zoneOf(bpm[i])] += w
    total += w
  }
  if (!total) return null
  return sec.map(function (v) { return Math.round((v / total) * durationSec) })
}
// Per-mile split times from distance samples (each: a distance and the moment it was recorded).
// The samples are scaled so they add up to the workout distance, so their unit does not matter.
function mileSplits(dist, at, distanceMi, hrBpm, hrAt) {
  if (!distanceMi || dist.length < 5 || at.length !== dist.length) return null
  var rows = []
  for (var i = 0; i < dist.length; i++) if (at[i] != null && dist[i] >= 0) rows.push({ t: at[i], d: dist[i] })
  rows.sort(function (a, b) { return a.t - b.t })
  var sum = rows.reduce(function (a, r) { return a + r.d }, 0)
  if (rows.length < 5 || sum <= 0) return null
  var k = distanceMi / sum
  var marks = [] // the moment each whole mile was reached
  var done = 0
  var prevT = rows[0].t
  for (var j = 0; j < rows.length; j++) {
    var step = rows[j].d * k
    while (step > 0 && Math.floor(done + step + 1e-9) > marks.length) {
      var need = marks.length + 1 - done
      marks.push(prevT + (rows[j].t - prevT) * (need / step))
    }
    done += step
    prevT = rows[j].t
  }
  if (!marks.length) return null
  var hrTimed = hrBpm.length && hrAt.length === hrBpm.length
  var out = []
  var from = rows[0].t
  for (var m = 0; m < marks.length; m++) {
    var s = Math.round((marks[m] - from) / 1000)
    if (s < 120 || s > 3600) return null // not a believable mile: drop the splits rather than show nonsense
    var row = { sec: s }
    if (hrTimed) {
      var n = 0, tot = 0
      for (var h = 0; h < hrBpm.length; h++) if (hrAt[h] != null && hrAt[h] >= from && hrAt[h] < marks[m]) { tot += hrBpm[h]; n++ }
      if (n) row.hr = Math.round(tot / n)
    }
    out.push(row)
    from = marks[m]
  }
  return out
}
// Temperature and humidity at the hour the workout started, from Open-Meteo (free, no key).
// Any failure just means no weather: it never blocks saving the workout.
// One hourly lookup at Open-Meteo: the row for the hour the workout started, or null.
// Any failure just means no value: it never blocks saving the workout.
function hourly(base, fields, extra, start, lat, lon, cb) {
  var days = Math.ceil((Date.now() - Date.parse(start + ':00Z')) / 86400000) + 1
  if (!(days >= 0 && days <= 90)) return cb(null)
  var url = base + '?latitude=' + lat + '&longitude=' + lon + '&hourly=' + fields.join(',') + extra +
    '&timezone=auto&forecast_days=1&past_days=' + Math.max(1, days)
  var finished = false
  var req = null
  // A hard limit on the whole lookup. The request's own timeout does not cover the DNS
  // lookup or a connection that never opens, and a workout must never wait on it.
  var guard = setTimeout(function () { if (req) req.destroy(); end(null) }, 4000)
  function end(v) { if (!finished) { finished = true; clearTimeout(guard); cb(v) } }
  try {
    // family 4: some servers have no working IPv6 route, and that attempt would hang
    req = (url.indexOf('https:') === 0 ? https : http).get(url, { family: 4 }, function (res) {
      var body = ''
      res.setEncoding('utf8')
      res.on('data', function (c) { if (body.length < 2e6) body += c })
      res.on('end', function () {
        try {
          var h = JSON.parse(body).hourly
          var i = h.time.indexOf(start.slice(0, 13) + ':00')
          if (i < 0) return end(null)
          var row = {}
          fields.forEach(function (f) { row[f] = h[f] ? h[f][i] : null })
          end(row)
        } catch (e) { end(null) }
      })
      res.on('error', function () { end(null) })
    })
    req.on('error', function () { end(null) })
  } catch (e) { end(null) }
}
// Temperature and humidity at the hour the workout started.
function weatherAt(start, lat, lon, cb) {
  hourly(WEATHER_URL, ['temperature_2m', 'relative_humidity_2m'], '&temperature_unit=fahrenheit', start, lat, lon, function (r) {
    cb(r ? { tempF: Math.round(r.temperature_2m), humidityPct: Math.round(r.relative_humidity_2m) } : null)
  })
}
// Air quality (US index, 0 to 500) at the hour the workout started.
function airAt(start, lat, lon, cb) {
  hourly(AIR_URL, ['us_aqi'], '', start, lat, lon, function (r) {
    cb(r && typeof r.us_aqi === 'number' && isFinite(r.us_aqi) ? Math.round(r.us_aqi) : null)
  })
}

// Works out cadence, heart-rate zones and mile splits for one workout from the lists in `o`,
// keeping only the samples recorded between startMs and endMs. Returns how many samples
// were sent with usable times and how many fell inside the workout.
function applySamples(rec, o, startMs, endMs, info) {
  // The exact moments the workout started and ended. The Shortcut cannot filter health
  // samples by time of day, only by day, so it may send a whole day of samples: with
  // their times, only the ones recorded during the workout are kept.
  function during(values, at) {
    if (isNaN(startMs) || isNaN(endMs) || at.length !== values.length) return { v: values, t: at }
    var v = [], t = []
    for (var i = 0; i < values.length; i++) if (at[i] != null && at[i] >= startMs - 1000 && at[i] <= endMs + 1000) { v.push(values[i]); t.push(at[i]) }
    return { v: v, t: t }
  }
  // steps taken during the workout → cadence
  var steps = num(pick(o, ['steps']))
  var stepRaw = numbers(pick(o, ['stepSamples']))
  var stepAt = moments(pick(o, ['stepTimes']))
  var stepSrc = pick(o, ['stepSources'])
  stepSrc = Array.isArray(stepSrc) ? stepSrc.map(String) : typeof stepSrc === 'string' ? stepSrc.split(/\n/) : []
  if (stepRaw.length) {
    if (stepAt.length !== stepRaw.length || stepAt.some(function (t) { return t == null })) {
      info.push('steps: ' + stepRaw.length + ' values but ' + stepAt.filter(function (t) { return t != null }).length + ' usable times in stepTimes, so they were not used')
    } else if (isNaN(startMs) || isNaN(endMs)) {
      info.push('steps: start has no time zone offset, so the samples could not be matched to the workout')
    } else {
      // The iPhone and the watch both count steps, so the raw list holds every step twice.
      // Keep one device: the one named in stepSources with the most samples during the
      // workout, or, without names, the larger of the two totals split by sample size.
      var bySource = {}
      var inRun = 0
      for (var si = 0; si < stepRaw.length; si++) {
        if (stepAt[si] < startMs - 1000 || stepAt[si] > endMs + 1000) continue
        inRun++
        var key = stepSrc.length === stepRaw.length ? stepSrc[si].trim() : stepRaw[si] <= 30 ? 'small samples' : 'large samples'
        if (!bySource[key]) bySource[key] = { n: 0, sum: 0 }
        bySource[key].n++
        bySource[key].sum += stepRaw[si]
      }
      var names = Object.keys(bySource)
      var best = null
      names.forEach(function (k) {
        var c = bySource[k]
        var better = stepSrc.length === stepRaw.length ? !best || c.n > bySource[best].n : !best || c.sum > bySource[best].sum
        if (better) best = k
      })
      steps = best ? bySource[best].sum : null
      info.push('steps: ' + stepRaw.length + ' samples sent, ' + inRun + ' during the workout' +
        (names.length > 1 ? ', from ' + names.length + ' groups (' + names.map(function (k) { return k + ': ' + Math.round(bySource[k].sum) }).join(', ') + '), kept ' + best : '') +
        (steps != null ? ', ' + Math.round(steps) + ' steps' : ''))
    }
  }
  if (rec.avgCadenceSpm == null && steps != null && rec.durationSec) {
    var spm = steps / (rec.durationSec / 60)
    rec.avgCadenceSpm = between(spm, 30, 260)
    if (rec.avgCadenceSpm == null) info.push('steps: ' + Math.round(spm) + ' steps a minute is not believable, so it was not saved')
  }
  // heart-rate samples → time in zones (and the average, when it was not sent)
  var hrIn = during(numbers(pick(o, ['hrSamples', 'heartRates'])), moments(pick(o, ['hrTimes'])))
  var hr = [], hrAt = []
  for (var hi = 0; hi < hrIn.v.length; hi++) if (hrIn.v[hi] >= 30 && hrIn.v[hi] <= 240) { hr.push(hrIn.v[hi]); if (hrIn.t.length === hrIn.v.length) hrAt.push(hrIn.t[hi]) }
  var hrSent = numbers(pick(o, ['hrSamples', 'heartRates'])).length
  if (hrSent) info.push('heart rate: ' + hrSent + ' samples sent, ' + hr.length + ' during the workout')
  if (hr.length >= 5 && rec.durationSec) {
    rec.hrZoneSec = zoneSeconds(hr, hrAt, rec.durationSec)
    if (rec.avgHrBpm == null) rec.avgHrBpm = hr.reduce(function (a, b) { return a + b }, 0) / hr.length
  }
  // distance samples → mile splits
  var distIn = during(numbers(pick(o, ['distSamples'])), moments(pick(o, ['distTimes'])))
  var splits = mileSplits(distIn.v, distIn.t, rec.distanceMi, hr, hrAt)
  if (splits) rec.splits = splits
  var distSent = numbers(pick(o, ['distSamples'])).length
  if (distSent) info.push('distance: ' + distSent + ' samples sent, ' + distIn.v.length + ' during the workout, ' + (splits ? splits.length + ' mile splits' : 'no splits (the times are missing or the miles are not believable)'))
  var timed = 0, inside = 0
  ;[[stepRaw, stepAt], [numbers(pick(o, ['hrSamples', 'heartRates'])), moments(pick(o, ['hrTimes']))], [numbers(pick(o, ['distSamples'])), moments(pick(o, ['distTimes']))]].forEach(function (pair) {
    if (!pair[0].length || pair[1].length !== pair[0].length) return
    for (var k = 0; k < pair[1].length; k++) {
      if (pair[1][k] == null) continue
      timed++
      if (pair[1][k] >= startMs - 1000 && pair[1][k] <= endMs + 1000) inside++
    }
  })
  return { timed: timed, inside: inside }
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
    effort: between(num(pick(o, ['effort'])), 1, 10),
    tempF: between(num(pick(o, ['tempF'])), -60, 140),
    airQuality: between(num(pick(o, ['airQuality', 'aqi'])), 0, 500),
    humidityPct: between(num(pick(o, ['humidityPct', 'humidity'])), 0, 100),
    location: text(pick(o, ['location', 'place', 'city']), 60),
    notes: text(pick(o, ['notes', 'note']), 600),
  }
  var tempC = num(pick(o, ['tempC']))
  if (rec.tempF == null && tempC != null) rec.tempF = between(tempC * 1.8 + 32, -60, 140)
  var elevM = num(pick(o, ['elevationM']))
  if (rec.elevationFt == null && elevM != null) rec.elevationFt = between(elevM * 3.28084, 0, 30000)
  // The exact moments the workout started and ended. The Shortcut cannot filter health
  // samples by time of day, only by day, so it may send a whole day of samples: with
  // their times, only the ones recorded during the workout are kept.
  var startMs = Date.parse(String(pick(o, ['start', 'startDate', 'start_date'])))
  var endMs = Date.parse(String(pick(o, ['end', 'endDate', 'end_date'])))
  if (isNaN(endMs) && !isNaN(startMs) && rec.durationSec) endMs = startMs + rec.durationSec * 1000
  // Plain words on what was done with each list, sent back so the Shortcut can show it.
  var info = []
  var fit = applySamples(rec, o, startMs, endMs, info)
  var lat = between(num(pick(o, ['lat', 'latitude'])), -90, 90)
  var lon = between(num(pick(o, ['lon', 'lng', 'longitude'])), -180, 180)
  if (rec.distanceMi != null) rec.distanceMi = Math.round(rec.distanceMi * 100) / 100
  ;['activeCal', 'totalCal', 'avgHrBpm', 'elevationFt', 'avgCadenceSpm', 'avgPowerW', 'effort', 'tempF', 'humidityPct', 'airQuality'].forEach(function (k) {
    if (rec[k] != null) rec[k] = Math.round(rec[k])
  })
  Object.keys(rec).forEach(function (k) { if (rec[k] == null) delete rec[k] })
  if (rec.durationSec == null) return { error: 'duration is missing (durationSec, durationMin or "h:mm:ss").' }
  rec.receivedAt = new Date().toISOString()
  return { record: rec, lat: lat, lon: lon, info: info, fit: fit, raw: o }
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
  if (req.method !== 'GET') console.log('request: ' + req.method + ' ' + route)

  if (route === '/api/run/health' && req.method === 'GET') return send(res, 200, { ok: true })

  if (route !== '/api/run/workouts') return send(res, 404, { error: 'Not found.' })

  if (req.method === 'GET') return send(res, 200, load())

  if (req.method !== 'POST' && req.method !== 'DELETE') return send(res, 405, { error: 'Method not allowed.' })
  var began = Date.now()
  console.log(req.method + ' ' + route + ' arrived, ' + (req.headers['content-length'] || 'no length') + ' bytes, type ' + (req.headers['content-type'] || 'none'))
  res.on('close', function () { if (!res.writableEnded) console.log(req.method + ' ' + route + ' closed by the sender after ' + (Date.now() - began) + ' ms, before an answer') })
  res.on('finish', function () { console.log(req.method + ' ' + route + ' -> ' + res.statusCode + ' in ' + (Date.now() - began) + ' ms, ' + (req.headers['content-length'] || '?') + ' bytes') })
  if (!authed(req)) return send(res, 401, { error: 'Wrong or missing token.' })
  if (throttled()) return send(res, 429, { error: 'Too many requests this hour.' })

  if (req.method === 'DELETE') {
    var id = localMinute(url.searchParams.get('id') || '')
    var before = load()
    var after = before.filter(function (w) { return w.id !== id })
    if (after.length === before.length) return send(res, 404, { error: 'No workout with that id.' })
    save(after)
    var rebuilding = rebuildSoon('removed ' + id)
    return send(res, 200, { ok: true, removed: id, count: after.length, page: rebuilding ? 'rajil.me/run updates in about 2 minutes' : 'rajil.me/run updates at the next scheduled build' })
  }

  readBody(req, function (err, text) {
    if (err) return send(res, 413, { error: 'Body too large.' })
    var data
    try { data = JSON.parse(text) } catch (e) { return send(res, 400, { error: 'Body is not valid JSON.' }) }
    var out = clean(data)
    if (out.error) return send(res, 400, { error: out.error })
    var rec = out.record
    var stored = load()
    var before = stored.filter(function (w) { return w.id === rec.id })[0]
    // sending a workout again replaces it, but details that the new copy leaves out are kept
    if (before) Object.keys(before).forEach(function (k) { if (rec[k] == null) rec[k] = before[k] })
    if (!rec.location && out.lat == null) rec.location = PLACE

    // Samples from another day: when none of them falls inside the workout that was sent,
    // they are for an earlier run. Add them to the saved run(s) of the day they were recorded.
    var extras = []
    if (out.fit.timed > 0 && out.fit.inside === 0) {
      var firstTime = String(pick(out.raw, ['hrTimes', 'stepTimes', 'distTimes']) || '').split(/[\n;]+/)[0].trim()
      var stamp = firstTime.match(/^(\d{4}-\d{2}-\d{2})T.*?(Z|[+-]\d{2}:?\d{2})$/)
      if (stamp) {
        var zone = stamp[2] === 'Z' ? 'Z' : stamp[2].length === 5 ? stamp[2].slice(0, 3) + ':' + stamp[2].slice(3) : stamp[2]
        stored.forEach(function (w) {
          if (w.id === rec.id || w.start.slice(0, 10) !== stamp[1] || !w.durationSec) return
          var sMs = Date.parse(w.start + ':00' + zone)
          var eMs = w.end ? Date.parse(w.end + ':59' + zone) : sMs + w.durationSec * 1000
          if (isNaN(sMs) || isNaN(eMs)) return
          var copy = JSON.parse(JSON.stringify(w))
          delete copy.avgCadenceSpm
          var said = []
          var got = applySamples(copy, out.raw, sMs, eMs, said)
          if (got.inside === 0) return
          if (copy.avgCadenceSpm == null && w.avgCadenceSpm != null) copy.avgCadenceSpm = w.avgCadenceSpm
          ;['avgHrBpm', 'avgCadenceSpm'].forEach(function (k) { if (copy[k] != null) copy[k] = Math.round(copy[k]) })
          extras.push(copy)
          out.info.push('these samples are from ' + stamp[1] + ', so they were added to the saved run of ' + w.start.slice(11) + ' that day')
          said.forEach(function (line) { out.info.push('  ' + line) })
        })
        if (!extras.length) out.info.push('these samples are from ' + stamp[1] + ', but no run is saved for that day, so they were not used')
      }
    }

    function store() {
      var touched = [rec].concat(extras)
      var ids = touched.map(function (w) { return w.id })
      var list = load().filter(function (w) { return ids.indexOf(w.id) < 0 }).concat(touched)
      list.sort(function (a, b) { return a.start < b.start ? -1 : 1 })
      if (list.length > MAX_RECORDS) list = list.slice(list.length - MAX_RECORDS)
      try { save(list) } catch (e) { console.error(e); return send(res, 500, { error: 'Could not save.' }) }
      // The Shortcut sends the latest workout in Apple Health. If that is an older run that
      // was already saved, today's run has not reached Apple Health yet: say so plainly.
      var day = rec.start.slice(0, 10)
      var warning
      if (before && day < today()) {
        warning = 'This is the run of ' + day + ', which was already saved. Today\'s run is not in Apple Health yet: wait until it shows in the Fitness app, then run the Shortcut again.'
        out.info.unshift(warning)
      }
      if (out.info.length) console.log(out.info.join(' | '))
      var rebuilding = rebuildSoon((before ? 'updated ' : 'saved ') + rec.id)
      send(res, before ? 200 : 201, { ok: true, updated: !!before, warning: warning, page: rebuilding ? 'rajil.me/run updates in about 2 minutes' : 'rajil.me/run updates at the next scheduled build', info: out.info, saved: rec, alsoUpdated: extras.length ? extras : undefined, count: list.length })
    }
    // look up what is still missing (weather, air quality) for every run touched, all at once, then save
    var where = [out.lat != null ? out.lat : LAT, out.lon != null ? out.lon : LON]
    var waiting = 1
    function one() { if (--waiting === 0) store() }
    ;[rec].concat(extras).forEach(function (w) {
      if (w.tempF == null || w.humidityPct == null) {
        waiting++
        weatherAt(w.start, where[0], where[1], function (r) {
          if (r) {
            if (w.tempF == null && isFinite(r.tempF)) w.tempF = r.tempF
            if (w.humidityPct == null && isFinite(r.humidityPct)) w.humidityPct = r.humidityPct
          }
          one()
        })
      }
      if (w.airQuality == null) {
        waiting++
        airAt(w.start, where[0], where[1], function (aqi) {
          if (aqi != null) w.airQuality = aqi
          one()
        })
      }
    })
    one()
  })
})
server.listen(PORT, HOST, function () {
  console.log('run-api listening on http://' + HOST + ':' + PORT + ', data in ' + FILE)
})
