import { describe, expect, it } from 'vitest';
import {
  appliesOnDate,
  appliesOnDow,
  dayBounds,
  dayOfWeek,
  evaluateDays,
  findMissedDays,
  formatLocal,
  getZonedParts,
  hasScanInWindow,
  toHHMM,
  toLocalDate,
  windowFor,
  zonedToUtc,
  type ScheduleLike,
} from '../../src/lib/time.js';

const TZ = 'Africa/Cairo';
const HOUR = 3_600_000;

const schedule = (over: Partial<ScheduleLike> = {}): ScheduleLike => ({
  id: 's1',
  room_id: 'r1',
  frequency: 'daily',
  window_start: '09:00:00',
  window_end: '10:00:00',
  created_at: '2026-11-01T00:00:00Z',
  ...over,
});

describe('Egypt work week', () => {
  it('weekdays are Sunday-Thursday, weekends are Friday-Saturday', () => {
    const weekdays = [0, 1, 2, 3, 4];
    for (const d of weekdays) {
      expect(appliesOnDow('weekdays', d)).toBe(true);
      expect(appliesOnDow('weekends', d)).toBe(false);
    }
    for (const d of [5, 6]) {
      expect(appliesOnDow('weekdays', d)).toBe(false);
      expect(appliesOnDow('weekends', d)).toBe(true);
    }
    for (let d = 0; d < 7; d++) expect(appliesOnDow('daily', d)).toBe(true);
  });

  it('resolves real calendar dates (2026-12-18 is a Friday)', () => {
    expect(dayOfWeek('2026-12-18')).toBe(5);
    expect(dayOfWeek('2026-12-20')).toBe(0);
    expect(appliesOnDate('weekdays', '2026-12-18')).toBe(false);
    expect(appliesOnDate('weekends', '2026-12-18')).toBe(true);
    expect(appliesOnDate('weekdays', '2026-12-20')).toBe(true);
    expect(appliesOnDate('weekends', '2026-12-19')).toBe(true); // Saturday
  });
});

describe('Cairo time zone', () => {
  it('uses UTC+2 in winter and UTC+3 during Egyptian DST', () => {
    expect(zonedToUtc('2026-12-18', '09:00', TZ).toISOString()).toBe('2026-12-18T07:00:00.000Z');
    expect(zonedToUtc('2026-07-01', '09:00', TZ).toISOString()).toBe('2026-07-01T06:00:00.000Z');
  });

  it('keeps the local date across Cairo midnight', () => {
    // 22:30Z = 00:30 next day in Cairo (UTC+2)
    const parts = getZonedParts(new Date('2026-12-17T22:30:00Z'), TZ);
    expect(parts).toEqual({ date: '2026-12-18', dow: 5, minutes: 30 });
    const before = getZonedParts(new Date('2026-12-17T21:59:00Z'), TZ);
    expect(before.date).toBe('2026-12-17');
    expect(before.minutes).toBe(23 * 60 + 59);
  });

  it('formats local date and time of an instant', () => {
    expect(formatLocal(new Date('2026-12-17T22:30:05Z'), TZ)).toEqual({ date: '2026-12-18', time: '00:30:05' });
    expect(toLocalDate('2026-12-17T22:30:00Z', TZ)).toBe('2026-12-18');
    expect(toLocalDate('2026-12-17', TZ)).toBe('2026-12-17');
  });

  it('day bounds are one local day long, except around DST changes', () => {
    const normal = dayBounds('2026-12-18', TZ);
    expect(normal.end.getTime() - normal.start.getTime()).toBe(24 * HOUR);
    const spring = dayBounds('2026-04-24', TZ); // DST starts at midnight, last Friday of April
    const springHours = (spring.end.getTime() - spring.start.getTime()) / HOUR;
    expect(springHours).toBeGreaterThanOrEqual(23);
    expect(springHours).toBeLessThanOrEqual(24);
    const autumn = dayBounds('2026-10-29', TZ); // DST ends last Thursday of October
    const autumnHours = (autumn.end.getTime() - autumn.start.getTime()) / HOUR;
    expect(autumnHours).toBeGreaterThanOrEqual(24);
    expect(autumnHours).toBeLessThanOrEqual(25);
  });

  it('normalizes Postgres times', () => {
    expect(toHHMM('09:05:00')).toBe('09:05');
    expect(toHHMM('9:05')).toBe('09:05');
  });
});

describe('scan window', () => {
  const window = windowFor('2026-12-18', '09:00', '10:00', TZ); // 07:00Z - 08:00Z

  it('window edges are inclusive', () => {
    expect(hasScanInWindow([window.start], window)).toBe(true);
    expect(hasScanInWindow([window.end], window)).toBe(true);
    expect(hasScanInWindow([new Date(window.start.getTime() - 1)], window)).toBe(false);
    expect(hasScanInWindow([new Date(window.end.getTime() + 1)], window)).toBe(false);
    expect(hasScanInWindow([], window)).toBe(false);
  });

  it('classifies due / done / overdue / pending around the window end', () => {
    const state = (scans: string[], now: string) =>
      evaluateDays([schedule()], new Map([['r1', scans.map((x) => new Date(x))]]), '2026-12-18', '2026-12-18', TZ, new Date(now))[0]?.state;
    expect(state([], '2026-12-18T06:00:00Z')).toBe('pending');
    expect(state([], '2026-12-18T08:00:00Z')).toBe('pending'); // exactly at window end
    expect(state([], '2026-12-18T08:00:01Z')).toBe('overdue');
    expect(state(['2026-12-18T07:15:00Z'], '2026-12-18T12:00:00Z')).toBe('done');
    expect(state(['2026-12-18T09:00:00Z'], '2026-12-18T12:00:00Z')).toBe('overdue'); // scan outside the window
  });
});

describe('missed cleanings', () => {
  const now = new Date('2026-12-18T09:00:00Z'); // Friday 11:00 Cairo

  it('flags days whose window passed without a scan inside it; today is overdue', () => {
    const scans = new Map([
      ['r1', [new Date('2026-12-16T07:20:00Z'), new Date('2026-12-17T09:00:00Z') /* 11:00 Cairo: outside window */]],
    ]);
    const missed = findMissedDays([schedule()], scans, '2026-12-15', '2026-12-18', TZ, now);
    expect(missed.map((m) => [m.date, m.status])).toEqual([
      ['2026-12-15', 'missed'],
      ['2026-12-17', 'missed'],
      ['2026-12-18', 'overdue'],
    ]);
    expect(missed[0]).toMatchObject({ window_start: '09:00', window_end: '10:00', schedule_id: 's1' });
  });

  it('skips non-applicable days: weekdays schedule ignores Friday/Saturday', () => {
    const missed = findMissedDays([schedule({ frequency: 'weekdays' })], new Map(), '2026-12-17', '2026-12-20', TZ, new Date('2026-12-21T12:00:00Z'));
    expect(missed.map((m) => m.date)).toEqual(['2026-12-17', '2026-12-20']); // Thu + Sun
  });

  it('weekends schedule only counts Friday and Saturday', () => {
    const missed = findMissedDays([schedule({ frequency: 'weekends' })], new Map(), '2026-12-17', '2026-12-20', TZ, new Date('2026-12-21T12:00:00Z'));
    expect(missed.map((m) => m.date)).toEqual(['2026-12-18', '2026-12-19']);
  });

  it('does not count days before the schedule existed, nor still-open windows', () => {
    const s = schedule({ created_at: '2026-12-17T06:00:00Z' }); // 08:00 Cairo, before 09:00-10:00 window
    const days = evaluateDays([s], new Map(), '2026-12-10', '2026-12-18', TZ, new Date('2026-12-18T06:00:00Z'));
    expect(days.map((d) => [d.date, d.state])).toEqual([
      ['2026-12-17', 'missed'],
      ['2026-12-18', 'pending'], // 08:00 Cairo: window 09:00-10:00 has not started
    ]);
  });

  it('does not mark a day missed when the schedule was created after that day window closed', () => {
    const s = schedule({ created_at: '2026-12-17T10:00:00Z' }); // 12:00 Cairo, after 09:00-10:00 window
    const days = evaluateDays([s], new Map(), '2026-12-17', '2026-12-18', TZ, new Date('2026-12-18T12:00:00Z'));
    expect(days.map((d) => [d.date, d.state])).toEqual([['2026-12-18', 'overdue']]);
  });

  it('never double-counts the transition day when versioning a schedule mid-day', () => {
    // 1. Edited before old window closed (06:00Z = 08:00 Cairo): old skipped, new owns Dec 17.
    const oldBefore = schedule({
      id: 's-old',
      window_start: '09:00:00',
      window_end: '10:00:00',
      created_at: '2026-12-15T00:00:00Z',
      deactivated_at: '2026-12-17T06:00:00Z',
    });
    const newBefore = schedule({
      id: 's-new',
      window_start: '11:00:00',
      window_end: '12:00:00',
      created_at: '2026-12-17T06:00:00Z',
    });
    const beforeDays = evaluateDays([oldBefore, newBefore], new Map(), '2026-12-17', '2026-12-17', TZ, new Date('2026-12-17T15:00:00Z'));
    expect(beforeDays).toHaveLength(1);
    expect(beforeDays[0]?.schedule_id).toBe('s-new');

    // 2. Edited after old window closed (09:00Z = 11:00 Cairo): old owns Dec 17, new starts next local day (Dec 18 00:00 Cairo = Dec 17 22:00Z).
    const oldAfter = schedule({
      id: 's-old',
      window_start: '09:00:00',
      window_end: '10:00:00',
      created_at: '2026-12-15T00:00:00Z',
      deactivated_at: '2026-12-17T09:00:00Z',
    });
    const newAfter = schedule({
      id: 's-new',
      window_start: '13:00:00',
      window_end: '14:00:00',
      created_at: '2026-12-17T22:00:00Z', // 2026-12-18 00:00 Cairo
    });
    const afterDays = evaluateDays([oldAfter, newAfter], new Map(), '2026-12-17', '2026-12-17', TZ, new Date('2026-12-17T15:00:00Z'));
    expect(afterDays).toHaveLength(1);
    expect(afterDays[0]?.schedule_id).toBe('s-old');
    expect(afterDays[0]?.state).toBe('overdue');

    // 3. Edited after a scan already occurred inside old window: old owns Dec 17 as done, new starts tomorrow.
    const scans = new Map([['r1', [new Date('2026-12-17T07:15:00Z')]]]);
    const scannedDays = evaluateDays([oldAfter, newAfter], scans, '2026-12-17', '2026-12-17', TZ, new Date('2026-12-17T15:00:00Z'));
    expect(scannedDays).toHaveLength(1);
    expect(scannedDays[0]?.schedule_id).toBe('s-old');
    expect(scannedDays[0]?.state).toBe('done');
  });

  it('a scan made just after Cairo midnight belongs to the new local day', () => {
    const s = schedule({ window_start: '00:00:00', window_end: '01:00:00' });
    const scans = new Map([['r1', [new Date('2026-12-17T22:30:00Z')]]]); // 00:30 on the 18th in Cairo
    const days = evaluateDays([s], scans, '2026-12-17', '2026-12-18', TZ, new Date('2026-12-18T12:00:00Z'));
    expect(days.map((d) => [d.date, d.state])).toEqual([
      ['2026-12-17', 'missed'],
      ['2026-12-18', 'done'],
    ]);
  });

  it('preserves missed days before deactivated_at and stops after', () => {
    const s = schedule({
      created_at: '2026-12-14T00:00:00Z',
      deactivated_at: '2026-12-16T12:00:00Z',
    });
    const days = evaluateDays([s], new Map(), '2026-12-14', '2026-12-18', TZ, new Date('2026-12-19T12:00:00Z'));
    expect(days.map((d) => [d.date, d.state])).toEqual([
      ['2026-12-14', 'missed'],
      ['2026-12-15', 'missed'],
      ['2026-12-16', 'missed'],
    ]);
  });
});
