/**
 * The running challenges ("seasons") shown under /run, and the date maths they share.
 * This file holds no workout data, so the browser script can import it cheaply.
 *
 * To start a new season: give the current one an `end` date and a `path` of its own,
 * add the new one with path '/run', and add a page for the old one in src/pages/run/.
 */

export type Season = {
  /** Season number, in order */
  n: number
  /** Short name, e.g. 'The 365' */
  name: string
  /** Where its board lives */
  path: string
  /** Day 0 (ISO date) */
  start: string
  /** Last day of a closed season (ISO date). Leave out for the one still running. */
  end?: string
  /** The day number that counts as the finish line */
  goal: number
  /** Page heading and the line under it */
  title: string
  tagline: string
  description: string
}

/** Season 1: the 90-day challenge. Closed and kept as it stood on its last day. */
export const THE_90: Season = {
  n: 1,
  name: 'The 90',
  path: '/run/90',
  start: '2026-09-29',
  end: '2026-12-20',
  goal: 90,
  title: 'Day by Day Challenge',
  tagline: 'Season 1 · 90 days · archived',
  description: 'Season 1 of the running log: the 90-day challenge, archived with every run, ride, walk and weigh-in.',
}

/** Season 2: started after Season 1, closed after 10 days when the 2027 challenge began. Kept as it stood. */
export const THE_365: Season = {
  n: 2,
  name: 'The 365',
  path: '/run/2026',
  start: '2026-12-21',
  end: '2026-12-30',
  goal: 365,
  title: 'The 365',
  tagline: 'Season 2 · December 2026 · archived',
  description: 'Season 2 of the running log: the first days of the 365, December 2026, archived.',
}

/** Season 3: the 365-day challenge of 2027. Day 0 is Dec 31, 2026, so Jan 1 is Day 1 and Dec 31, 2027 is Day 365. */
export const THE_2027: Season = {
  n: 3,
  name: '2027',
  path: '/run',
  start: '2026-12-31',
  goal: 365,
  title: '2027 · The 365',
  tagline: 'Season 3 · every day of 2027',
  description: 'The 365-day challenge of 2027: every run, push-up and weigh-in, day by day, from January 1 to December 31.',
}

export const SEASONS: Season[] = [THE_90, THE_365, THE_2027]
/** The season still running (the one without an end date). */
export const CURRENT: Season = SEASONS.find((s) => !s.end) ?? SEASONS[SEASONS.length - 1]

// ---------- date maths ----------

export const DAY_MS = 86400000
const utc = (iso: string) => Date.parse(iso + 'T00:00:00Z')

/** ISO date `n` days after `iso`. */
export const addDays = (iso: string, n: number) => new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10)

export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY_MS)

/** ISO date `n` calendar months after `iso`, clamped to the month's last day (Jan 31 + 1 month = Feb 28). */
export const addMonths = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number)
  const lastOfMonth = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, lastOfMonth))).toISOString().slice(0, 10)
}

/** A closed season never moves past its last day. */
export const clampToSeason = (season: Pick<Season, 'end'>, today: string) => (season.end && today > season.end ? season.end : today)

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Day counts worth celebrating (the season's own goal is added); past the last one, every 500 days. */
const BASE_MILESTONES = [7, 30, 50, 100, 150, 200, 250, 300, 365, 500, 750, 1000]

export type Progress = {
  /** Current day number (Day 0 = the season's start) */
  day: number
  /** Next day milestone and how far along the way there (0–1) */
  milestone: number
  milestonePct: number
  /** Whole months / years completed, and progress (0–1) through the current one */
  months: number
  monthPct: number
  daysToNextMonth: number
  years: number
  yearPct: number
  daysToNextYear: number
}

/** Where a season stands on a given date: days, months and years completed. */
export const progressAt = (start: string, goal: number, today: string): Progress => {
  const milestones = [...new Set([...BASE_MILESTONES, goal])].sort((a, b) => a - b)
  const day = Math.max(0, daysBetween(start, today))
  const prevMilestone = [...milestones].reverse().find((m) => m <= day) ?? 0
  const milestone = milestones.find((m) => m > day) ?? (Math.floor(day / 500) + 1) * 500
  const prev = day >= 1000 ? Math.max(prevMilestone, Math.floor(day / 500) * 500) : prevMilestone
  let months = 0
  while (addMonths(start, months + 1) <= today) months++
  const years = Math.floor(months / 12)
  const monthFrom = addMonths(start, months)
  const monthTo = addMonths(start, months + 1)
  const yearFrom = addMonths(start, years * 12)
  const yearTo = addMonths(start, (years + 1) * 12)
  const from = today < start ? start : today
  return {
    day,
    milestone,
    milestonePct: clamp01((day - prev) / (milestone - prev)),
    months,
    monthPct: clamp01(daysBetween(monthFrom, from) / daysBetween(monthFrom, monthTo)),
    daysToNextMonth: daysBetween(from, monthTo),
    years,
    yearPct: clamp01(daysBetween(yearFrom, from) / daysBetween(yearFrom, yearTo)),
    daysToNextYear: daysBetween(from, yearTo),
  }
}
