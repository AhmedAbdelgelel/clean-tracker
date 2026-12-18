import { describe, expect, it } from 'vitest'
import { addDays, appliesToday, cairoHHMM, cx, fmt, hhmm, initials, todayStr } from './format'

describe('format helpers', () => {
  it('todayStr uses the Cairo calendar day', () => {
    // 22:30 UTC is already the next day in Cairo (UTC+2/+3)
    expect(todayStr(new Date('2026-12-17T22:30:00Z'))).toBe('2026-12-18')
    expect(todayStr(new Date('2026-12-17T10:00:00Z'))).toBe('2026-12-17')
  })
  it('addDays crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('hhmm trims seconds', () => expect(hhmm('08:30:00')).toBe('08:30'))
  it('initials takes up to two uppercase letters', () => {
    expect(initials('nadia mansour')).toBe('NM')
    expect(initials('Cher')).toBe('C')
    expect(initials('')).toBe('')
  })
  it('cx drops falsy values', () => expect(cx('a', false, null, undefined, 'b')).toBe('a b'))
  it('cairoHHMM converts to Cairo time', () => expect(cairoHHMM('2026-12-18T06:15:00Z')).toBe('08:15'))
  it('appliesToday follows the Egypt work week (Fri/Sat weekend)', () => {
    const sun = new Date('2026-12-20T09:00:00Z')
    const fri = new Date('2026-12-18T09:00:00Z')
    expect(appliesToday('daily', fri)).toBe(true)
    expect(appliesToday('weekdays', sun)).toBe(true)
    expect(appliesToday('weekdays', fri)).toBe(false)
    expect(appliesToday('weekends', fri)).toBe(true)
    expect(appliesToday('weekends', sun)).toBe(false)
  })
  it('fmt keeps Latin digits in Arabic and localises month names', () => {
    const ar = fmt('ar-EG-u-nu-latn')
    const en = fmt('en-US')
    expect(ar.time('2026-12-18T06:15:00Z')).toBe('08:15')
    expect(ar.day('2026-12-18')).toMatch(/^18 /)
    expect(ar.day('2026-12-18')).not.toBe(en.day('2026-12-18'))
    expect(en.dateTime('2026-12-18T06:15:00Z')).toContain('08:15')
  })
})
