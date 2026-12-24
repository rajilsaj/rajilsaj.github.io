/**
 * Workouts received by the run API (server/run-api), copied into run-inbox.json by
 * scripts/run-sync.mjs before each build. This file turns them into the same shape
 * as the hand-written entries in runs.ts.
 *
 * Hand-written entries always win: a received workout is dropped when the log already
 * has an entry of that kind on the same day that starts at the same time (or has no
 * time written down). To add splits, zones or notes to a received workout, write the
 * full entry in runs.ts and the received copy steps aside.
 */
import inbox from './run-inbox.json'
import type { Run, Activity } from './runs'

type Received = {
  type: string
  start: string
  end?: string
  durationSec?: number
  distanceMi?: number
  activeCal?: number
  totalCal?: number
  avgHrBpm?: number
  elevationFt?: number
  avgCadenceSpm?: number
  avgPowerW?: number
  effort?: number
  tempF?: number
  humidityPct?: number
  airQuality?: number
  location?: string
  notes?: string
  /** Seconds in heart-rate zones 1–5, worked out by the API from the heart-rate samples */
  hrZoneSec?: number[]
  /** Per-mile splits worked out by the API from the distance samples */
  splits?: { sec: number; hr?: number }[]
}

const pad = (n: number) => String(n).padStart(2, '0')
/** 4659 → '1:17:39', 2530 → '42:10' */
const clock = (sec: number) => {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.round(sec % 60)
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}
/** '2026-12-21T05:36' → '5:36 AM' */
const ampm = (local: string) => {
  const h = Number(local.slice(11, 13))
  return `${h % 12 || 12}:${local.slice(14, 16)} ${h < 12 ? 'AM' : 'PM'}`
}
const timeRange = (w: Received) =>
  w.end ? `${ampm(w.start)} – ${ampm(w.end)}` : ampm(w.start)
const zones = (w: Received) =>
  w.hrZoneSec?.length === 5
    ? (w.hrZoneSec.map(clock) as [string, string, string, string, string])
    : undefined
/** The details runs and cross-training share. */
const extras = (w: Received) => ({
  location: w.location,
  hrZones: zones(w),
  effort: w.effort,
  tempF: w.tempF,
  humidityPct: w.humidityPct,
  airQuality: w.airQuality,
  notes: w.notes,
})

const received = (inbox as Received[]).filter((w) => w.durationSec)

/** True when the hand-written log already covers this workout. */
const covered = (w: Received, logged: { date: string; time?: string }[]) =>
  logged.some(
    (e) =>
      e.date === w.start.slice(0, 10) &&
      (!e.time || e.time.startsWith(ampm(w.start) + ' ') || e.time === ampm(w.start)),
  )

export const receivedRuns = (logged: Run[]): Run[] =>
  received
    .filter((w) => w.type === 'run' && !covered(w, logged))
    .map((w) => ({
      date: w.start.slice(0, 10),
      time: timeRange(w),
      workoutTime: clock(w.durationSec!),
      distanceMi: w.distanceMi,
      activeCal: w.activeCal,
      totalCal: w.totalCal,
      elevationFt: w.elevationFt,
      avgPowerW: w.avgPowerW,
      avgCadenceSpm: w.avgCadenceSpm,
      avgPace: w.distanceMi
        ? clock(Math.round(w.durationSec! / w.distanceMi))
        : undefined,
      avgHrBpm: w.avgHrBpm,
      ...extras(w),
      splits: w.splits?.map((x) => ({ time: clock(x.sec), hr: x.hr })),
    }))

export const receivedActivities = (logged: Activity[]): Activity[] =>
  received
    .filter(
      (w) =>
        (w.type === 'bike' || w.type === 'walk') && w.distanceMi && !covered(w, logged),
    )
    .map((w) => ({
      kind: w.type as 'bike' | 'walk',
      date: w.start.slice(0, 10),
      time: timeRange(w),
      workoutTime: clock(w.durationSec!),
      distanceMi: w.distanceMi!,
      activeCal: w.activeCal,
      totalCal: w.totalCal,
      elevationFt: w.elevationFt,
      avgMph:
        w.type === 'bike'
          ? Math.round((w.distanceMi! / (w.durationSec! / 3600)) * 10) / 10
          : undefined,
      avgPace:
        w.type === 'walk' ? clock(Math.round(w.durationSec! / w.distanceMi!)) : undefined,
      avgHrBpm: w.avgHrBpm,
      ...extras(w),
    }))
