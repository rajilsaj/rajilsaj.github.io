import siteConfig from './site.config'

// One copyright line for the whole site (footer on every page + the home page).
// Shows "© 2026 Rajil Vembe", then "© 2026–2027 Rajil Vembe" etc. in later years.
const START_YEAR = 2026
const thisYear = new Date().getFullYear()
const years = thisYear > START_YEAR ? `${START_YEAR}–${thisYear}` : `${START_YEAR}`

export const copyright = `© ${years} ${siteConfig.author}`
