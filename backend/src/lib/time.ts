/**
 * Pure time helpers. All "calendar" logic (today, applicable weekdays, windows)
 * happens in APP_TIMEZONE. Dates are 'YYYY-MM-DD' strings, times are 'HH:MM'.
 * Egypt work week: Sun-Thu are weekdays, Fri/Sat are the weekend.
 */

export type Frequency = 'daily' | 'weekdays' | 'weekends';

export interface ZonedParts {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Local day of week, 0 = Sunday ... 6 = Saturday. */
  dow: number;
  /** Local minutes since midnight. */
  minutes: number;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

function localFields(instant: Date, timeZone: string) {
  const parts = formatter(timeZone).formatToParts(instant);
  const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? '0');
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
    second: get('second'),
  };
}

function pad(n: number, len = 2): string {
  return String(n).padStart(len, '0');
}

export function parseDate(date: string): { y: number; m: number; d: number } {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error(`Invalid date: ${date}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** 'HH:MM' or 'HH:MM:SS' -> minutes since midnight. */
export function timeToMinutes(time: string): number {
  const match = TIME_RE.exec(time);
  if (!match) throw new Error(`Invalid time: ${time}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Normalizes Postgres 'HH:MM:SS' to 'HH:MM'. */
export function toHHMM(time: string): string {
  return minutesToHHMM(timeToMinutes(time));
}

export function minutesToHHMM(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Day of week (0 = Sunday) of a calendar date, independent of any time zone. */
export function dayOfWeek(date: string): number {
  const { y, m, d } = parseDate(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function getZonedParts(instant: Date, timeZone: string): ZonedParts {
  const f = localFields(instant, timeZone);
  const date = `${pad(f.year, 4)}-${pad(f.month)}-${pad(f.day)}`;
  return { date, dow: dayOfWeek(date), minutes: f.hour * 60 + f.minute };
}

/** Today's calendar date in the given time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  return getZonedParts(now, timeZone).date;
}

export function addDays(date: string, days: number): string {
  const { y, m, d } = parseDate(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Inclusive list of dates from..to (empty if from > to). */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** UTC offset (ms) of a time zone at a given instant. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const f = localFields(instant, timeZone);
  const asUtc = Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Converts a local wall-clock date + 'HH:MM' in `timeZone` to the corresponding UTC instant. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const { y, m, d } = parseDate(date);
  const minutes = timeToMinutes(time);
  const naive = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60, 0);
  let result = naive - zoneOffsetMs(new Date(naive), timeZone);
  // Re-evaluate once so instants next to a DST transition resolve correctly.
  result = naive - zoneOffsetMs(new Date(result), timeZone);
  return new Date(result);
}

/** [start, endExclusive) of a local calendar day as UTC instants. */
export function dayBounds(date: string, timeZone: string): { start: Date; end: Date } {
  return {
    start: zonedToUtc(date, '00:00', timeZone),
    end: zonedToUtc(addDays(date, 1), '00:00', timeZone),
  };
}

/** Does a schedule with this frequency apply on a day of week (0 = Sunday)? */
export function appliesOnDow(frequency: Frequency, dow: number): boolean {
  switch (frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return dow >= 0 && dow <= 4; // Sun-Thu
    case 'weekends':
      return dow === 5 || dow === 6; // Fri, Sat
  }
}

export function appliesOnDate(frequency: Frequency, date: string): boolean {
  return appliesOnDow(frequency, dayOfWeek(date));
}

export interface WindowInstants {
  start: Date;
  end: Date;
}

/** The schedule window of a local date as UTC instants. */
export function windowFor(
  date: string,
  windowStart: string,
  windowEnd: string,
  timeZone: string,
): WindowInstants {
  return {
    start: zonedToUtc(date, windowStart, timeZone),
    end: zonedToUtc(date, windowEnd, timeZone),
  };
}

/** True if any scan instant lies within [window.start, window.end]. */
export function hasScanInWindow(scanTimes: readonly Date[], window: WindowInstants): boolean {
  const s = window.start.getTime();
  const e = window.end.getTime();
  return scanTimes.some((t) => {
    const ms = t.getTime();
    return ms >= s && ms <= e;
  });
}

export interface ScheduleLike {
  id: string;
  room_id: string;
  frequency: Frequency;
  window_start: string;
  window_end: string;
  /** Instant the schedule was created; days before its local creation date are not counted. */
  created_at: string;
  /** Instant the schedule was deactivated (or replaced); windows closing after this are not counted. */
  deactivated_at?: string | null;
  /** Instant the room was deactivated; windows closing after this are not counted. */
  room_deactivated_at?: string | null;
}

/** Local wall-clock parts of an instant: date 'YYYY-MM-DD' and time 'HH:MM:SS'. */
export function formatLocal(instant: Date, timeZone: string): { date: string; time: string } {
  const f = localFields(instant, timeZone);
  return {
    date: `${pad(f.year, 4)}-${pad(f.month)}-${pad(f.day)}`,
    time: `${pad(f.hour)}:${pad(f.minute)}:${pad(f.second)}`,
  };
}

export interface MissedDay {
  schedule_id: string;
  date: string;
  window_start: string;
  window_end: string;
  /** 'overdue' = today's window has passed; 'missed' = an earlier day. */
  status: 'missed' | 'overdue';
}

/** done = scan inside window; missed/overdue = window passed with no scan; pending = window still open/upcoming. */
export type DayState = 'done' | 'missed' | 'overdue' | 'pending';

export interface DayResult {
  schedule_id: string;
  date: string;
  window_start: string;
  window_end: string;
  state: DayState;
}

/**
 * Every applicable (schedule, day) in [from, to] with its state.
 * `scansByRoom` maps room_id -> scan instants. Days before a schedule existed are not counted.
 */
export function evaluateDays(
  schedules: readonly ScheduleLike[],
  scansByRoom: ReadonlyMap<string, readonly Date[]>,
  from: string,
  to: string,
  timeZone: string,
  now: Date = new Date(),
): DayResult[] {
  const today = todayIn(timeZone, now);
  const out: DayResult[] = [];
  for (const s of schedules) {
    const createdAtMs = Date.parse(s.created_at);
    const createdDate = todayIn(timeZone, new Date(s.created_at));
    const cutoffTimes = [s.deactivated_at, s.room_deactivated_at]
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
      .map((v) => Date.parse(v))
      .filter((n) => Number.isFinite(n));
    const deactivatedAtMs = cutoffTimes.length > 0 ? Math.min(...cutoffTimes) : null;
    const scans = scansByRoom.get(s.room_id) ?? [];
    for (const date of eachDate(from < createdDate ? createdDate : from, to)) {
      if (!appliesOnDate(s.frequency, date)) continue;
      const window = windowFor(date, s.window_start, s.window_end, timeZone);
      const scanned = hasScanInWindow(scans, window);
      if (!scanned && Number.isFinite(createdAtMs) && window.end.getTime() < createdAtMs) continue;
      if (!scanned && deactivatedAtMs !== null && window.end.getTime() > deactivatedAtMs) continue;
      let state: DayState;
      if (scanned) state = 'done';
      else if (now.getTime() <= window.end.getTime()) state = 'pending';
      else state = date === today ? 'overdue' : 'missed';
      out.push({
        schedule_id: s.id,
        date,
        window_start: toHHMM(s.window_start),
        window_end: toHHMM(s.window_end),
        state,
      });
    }
  }
  return out;
}

/** Applicable days in [from, to] whose window has passed with no scan inside it. */
export function findMissedDays(
  schedules: readonly ScheduleLike[],
  scansByRoom: ReadonlyMap<string, readonly Date[]>,
  from: string,
  to: string,
  timeZone: string,
  now: Date = new Date(),
): MissedDay[] {
  return evaluateDays(schedules, scansByRoom, from, to, timeZone, now).flatMap((d) =>
    d.state === 'missed' || d.state === 'overdue'
      ? [{ schedule_id: d.schedule_id, date: d.date, window_start: d.window_start, window_end: d.window_end, status: d.state }]
      : [],
  );
}

/** `YYYY-MM-DD` stays as is; an ISO datetime becomes its local calendar date in `timeZone`. */
export function toLocalDate(value: string, timeZone: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayIn(timeZone, new Date(value));
}
