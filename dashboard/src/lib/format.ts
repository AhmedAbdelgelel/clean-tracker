const TZ = 'Africa/Cairo'

export function todayStr(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export interface Fmt {
  dateTime: (iso: string) => string
  time: (iso: string) => string
  longDate: (now?: Date) => string
  day: (date: string) => string
}
/** Locale-aware formatters; Cairo timezone, 24h clock. Latin digits are forced via the `-u-nu-latn` locale. */
export function fmt(locale: string): Fmt {
  const dt = new Intl.DateTimeFormat(locale, { timeZone: TZ, month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  const tm = new Intl.DateTimeFormat(locale, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
  const ld = new Intl.DateTimeFormat(locale, { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })
  const dy = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', month: 'short', day: 'numeric' })
  return {
    dateTime: (iso) => dt.format(new Date(iso)),
    time: (iso) => tm.format(new Date(iso)),
    longDate: (now = new Date()) => ld.format(now),
    day: (date) => dy.format(new Date(`${date}T00:00:00Z`)),
  }
}

/** HH:MM of an instant in Cairo (locale independent, for window comparisons). */
export function cairoHHMM(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
}
export const hhmm = (t: string): string => t.slice(0, 5)
export const initials = (name: string): string =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('')
export const cx = (...c: Array<string | false | null | undefined>): string => c.filter(Boolean).join(' ')

/** Egypt work week: weekdays = Sun-Thu, weekends = Fri/Sat. */
export function appliesToday(freq: 'daily' | 'weekdays' | 'weekends', now: Date = new Date()): boolean {
  const dow = new Date(`${todayStr(now)}T12:00:00Z`).getUTCDay()
  const weekend = dow === 5 || dow === 6
  return freq === 'daily' || (freq === 'weekends' ? weekend : !weekend)
}
