const pad = (n: number) => String(n).padStart(2, '0');

/** 24h "HH:MM" with Latin digits in every language. */
export function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isToday(iso: string): boolean {
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}

function safeFormat(d: Date, locale: string, opts: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat(locale, opts).format(d);
  } catch {
    return d.toDateString();
  }
}

/** "Dec 18, 07:48" / "١٨ ديسمبر، 07:48" (Latin digits) */
export function dateTime(iso: string, locale: string): string {
  const d = new Date(iso);
  return `${safeFormat(d, locale, { month: 'short', day: 'numeric' })}, ${hhmm(iso)}`;
}

/** "Today, 10:04" or "Dec 17, 09:34" */
export function dayTime(iso: string, locale: string, todayWord: string): string {
  return isToday(iso) ? `${todayWord}, ${hhmm(iso)}` : dateTime(iso, locale);
}

/** "FRI, DEC 18" */
export function todayLabel(locale: string): string {
  const s = safeFormat(new Date(), locale, { weekday: 'short', month: 'short', day: 'numeric' });
  return s;
}

/** "09:00" from "09:00" or "09:00:00" */
export function hm(t: string): string {
  return t.slice(0, 5);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase();
}

/** Day section header: "Today" / "Dec 17" */
export function dayLabel(iso: string, locale: string, todayWord: string): string {
  return isToday(iso) ? todayWord : safeFormat(new Date(iso), locale, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function sameDay(a: string, b: string): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** "07:30–08:30" kept left-to-right even inside right-to-left text (bidi isolate). */
export function range(start: string, end: string): string {
  return `\u2066${hm(start)}–${hm(end)}\u2069`;
}
