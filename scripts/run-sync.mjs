// Pull workouts from the run API on the server before the site is built (runs as `prebuild`).
//
// The iPhone Shortcut posts each workout to https://rajil.me/api/run/workouts (see
// server/run-api/). This script copies that list into src/data/run-inbox.json, and
// src/data/runs.ts adds it to the hand-written log shown at /run.
//
// If the API is not set up yet, is down, or answers with something odd, the existing
// file is kept and the build goes on. This script never fails the build.
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const OUT = path.join(ROOT, 'src/data/run-inbox.json')
const URL_ = process.env.RUN_API_URL || 'https://rajil.me/api/run/workouts'

try {
  const res = await fetch(URL_, {
    signal: AbortSignal.timeout(8000),
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  if (!(res.headers.get('content-type') || '').includes('json'))
    throw new Error('answer is not JSON')
  const list = await res.json()
  if (!Array.isArray(list)) throw new Error('answer is not a list')
  const ok = list.filter(
    (w) =>
      w &&
      typeof w.start === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(w.start) &&
      typeof w.type === 'string',
  )
  await fs.writeFile(OUT, JSON.stringify(ok, null, 2) + '\n')
  // fingerprint of the workout list, published as /run-stamp.json: the notion-watch workflow rebuilds the
  // site within minutes when the API holds something the live site does not show yet
  const hash = crypto.createHash('sha256').update(JSON.stringify(list)).digest('hex')
  await fs.writeFile(path.join(ROOT, 'public/run-stamp.json'), JSON.stringify({ count: ok.length, hash }) + '\n')
  console.log(`run-sync: ${ok.length} workout(s) from ${URL_}`)
} catch (err) {
  console.log(`run-sync: keeping the existing file (${err.message})`)
}
