import { describe, expect, it } from 'vitest';
import {
  buildProofReport,
  chainText,
  durationText,
  modeText,
  proofCsv,
  proofFilename,
  type ProofInput,
  type ProofScanInput,
} from '../../src/lib/proofReport.js';
import { findMissedDays } from '../../src/lib/time.js';

const TZ = 'Africa/Cairo';
const NOW = new Date('2026-12-18T12:30:00Z'); // Friday 14:30 Cairo

const audit = (id: number, n: string, action = 'scan_confirmed') => ({
  id,
  action,
  created_at: '2026-12-16T07:20:00Z',
  prev_hash: `prev${n}`.padEnd(64, '0'),
  hash: `hash${n}`.padEnd(64, '0'),
});

const scan = (id: string, scannedAt: string, over: Partial<ProofScanInput> = {}): ProofScanInput => ({
  id,
  scanned_at: scannedAt,
  synced_at: new Date(Date.parse(scannedAt) + 40_000).toISOString(),
  checklist: null,
  has_photo: false,
  staff_name: 'Ahmed Hassan',
  audit: [audit(1, id)],
  ...over,
});

const base = (over: Partial<ProofInput> = {}): ProofInput => ({
  room: { id: 'r1', name: 'Main Lobby', floor: 1 },
  from: '2026-12-15',
  to: '2026-12-18',
  timeZone: TZ,
  now: NOW,
  generatedBy: 'Nadia Mansour',
  schedules: [
    { id: 's1', room_id: 'r1', frequency: 'daily', window_start: '09:00:00', window_end: '10:00:00', created_at: '2026-11-01T00:00:00Z', staff_name: 'Ahmed Hassan' },
  ],
  scans: [
    scan('a1', '2026-12-15T07:20:00Z', { checklist: [{ label: 'Mop', done: true }, { label: 'Bins', done: true }, { label: 'Glass', done: false }] }),
    scan('a2', '2026-12-16T07:30:00Z', { has_photo: true, audit: [audit(2, 'a2'), audit(3, 'a2', 'photo_attached')], synced_at: '2026-12-16T07:42:00Z' }),
    scan('a3', '2026-12-18T07:10:00Z'),
  ],
  chain: { valid: true, checked: 132, first_broken_id: null },
  ...over,
});

const parse = (csv: string): string[][] =>
  csv.replace(/^\uFEFF/, '').split('\r\n').slice(0, -1).map((l) => (l === '' ? [] : l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"'))));

describe('buildProofReport', () => {
  it('summary matches the overdue logic (same findMissedDays)', () => {
    const input = base();
    const data = buildProofReport(input);
    const missed = findMissedDays(
      input.schedules,
      new Map([['r1', input.scans.map((s) => new Date(s.scanned_at))]]),
      input.from,
      input.to,
      TZ,
      NOW,
    );
    expect(data.summary.missed).toBe(missed.length);
    expect(data.missed.map((m) => m.date)).toEqual(missed.map((m) => m.date).sort());
    // 15, 16, 17, 18 -> scans on 15, 16, 18; the 17th is missed
    expect(data.summary).toMatchObject({ scheduled: 4, confirmed: 3, missed: 1, completionPct: 75, withPhoto: 1, offlineSynced: 1 });
    expect(data.missed).toEqual([{ date: '2026-12-17', window: '09:00–10:00', staff: 'Ahmed Hassan', status: 'missed' }]);
  });

  it('builds one chronological row per scan with local times, window, checklist, audit', () => {
    const { rows } = buildProofReport(base());
    expect(rows.map((r) => r.n)).toEqual([1, 2, 3]);
    expect(rows[0]).toMatchObject({
      date: '2026-12-15', scannedAt: '09:20:00', window: '09:00–10:00', checklistDone: 2, checklistTotal: 3,
      itemsDone: ['Mop', 'Bins'], offlineMinutes: null, scanId: 'a1',
    });
    expect(rows[1]).toMatchObject({ offlineMinutes: 12, hasPhoto: true, auditActions: ['scan_confirmed', 'photo_attached'] });
    expect(rows[1]?.auditHash).toBe(audit(3, 'a2').hash); // latest audit entry
    expect(rows[1]?.prevHash).toBe(audit(3, 'a2').prev_hash);
  });

  it('sorts scans by time even when input is unsorted, and handles an empty period', () => {
    const input = base();
    const shuffled = buildProofReport({ ...input, scans: [...input.scans].reverse() });
    expect(shuffled.rows.map((r) => r.scanId)).toEqual(['a1', 'a2', 'a3']);
    const empty = buildProofReport({ ...input, scans: [] });
    expect(empty.rows).toEqual([]);
    expect(empty.summary).toMatchObject({ confirmed: 0, missed: 4, scheduled: 4 });
  });

  it('offline threshold is strictly more than 60 seconds', () => {
    const at = '2026-12-16T07:30:00Z';
    const mk = (secs: number) =>
      buildProofReport(base({ scans: [scan('x', at, { synced_at: new Date(Date.parse(at) + secs * 1000).toISOString() })] })).rows[0]?.offlineMinutes;
    expect(mk(60)).toBeNull();
    expect(mk(61)).toBe(1);
    expect(mk(3 * 3600)).toBe(180);
  });

  it('completion is 0 (not NaN) when nothing was scheduled', () => {
    const data = buildProofReport(base({ schedules: [], scans: [] }));
    expect(data.summary).toMatchObject({ scheduled: 0, confirmed: 0, missed: 0, completionPct: 0 });
  });

  it('records the generation time in local time', () => {
    expect(buildProofReport(base()).generatedAt).toBe('2026-12-18 14:30:00');
  });
});

describe('localized text helpers', () => {
  it('formats chain status, durations and modes', () => {
    expect(chainText('en', { valid: true, checked: 132, first_broken_id: null })).toBe('Verified — 132 records');
    expect(chainText('en', { valid: false, checked: 10, first_broken_id: 7 })).toBe('BROKEN at #7');
    expect(chainText('ar', { valid: false, checked: 10, first_broken_id: 7 })).toContain('#7');
    expect(durationText('en', 12)).toBe('12 min');
    expect(durationText('en', 135)).toBe('2 h 15 min');
    expect(modeText('en', null)).toBe('Live');
    expect(modeText('en', 12)).toBe('Offline — synced after 12 min');
    expect(modeText('ar', null)).toBe('مباشر');
  });

  it('builds a safe, descriptive filename', () => {
    expect(proofFilename('Main Lobby', '2026-12-10', '2026-12-18', 'csv')).toBe('proof-Main-Lobby-2026-12-10_to_2026-12-18.csv');
    expect(proofFilename('غرفة', '2026-12-10', '2026-12-18', 'pdf')).toBe('proof-room-2026-12-10_to_2026-12-18.pdf');
  });
});

describe('proofCsv', () => {
  const rows = parse(proofCsv(buildProofReport(base()), 'en'));
  const text = proofCsv(buildProofReport(base()), 'en');

  it('starts with BOM and uses CRLF', () => {
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text.endsWith('\r\n')).toBe(true);
  });

  it('writes the header block, summary, scans table and missed block in order', () => {
    expect(rows.slice(0, 7)).toEqual([
      ['CleanTrack — Cleaning proof report'],
      ['Room', 'Main Lobby'],
      ['Floor', '1'],
      ['Period (inclusive)', '2026-12-15 – 2026-12-18'],
      ['Time zone', 'Africa/Cairo'],
      ['Generated at', '2026-12-18 14:30:00'],
      ['Generated by', 'Nadia Mansour'],
    ]);
    expect(rows[7]).toEqual([]);
    expect(rows[8]).toEqual(['Summary']);
    expect(rows.slice(9, 16)).toEqual([
      ['Scheduled cleanings', '4'],
      ['Confirmed', '3'],
      ['Missed', '1'],
      ['Completion', '75%'],
      ['Scans synced from offline', '1'],
      ['Scans with photo', '1'],
      ['Audit chain', 'Verified — 132 records'],
    ]);
    expect(rows[16]).toEqual([]);
    expect(rows[17]).toEqual(['Scans']);
    expect(rows[18]).toHaveLength(14);
    expect(rows[18]?.[0]).toBe('#');
    expect(rows[18]?.[2]).toBe('Scheduled window');
    // exactly one line per scan (not one per audit entry)
    expect(rows.slice(19, 22).map((r) => r[0])).toEqual(['1', '2', '3']);
    expect(rows[22]).toEqual([]);
    expect(rows[23]).toEqual(['Missed cleanings']);
    expect(rows[24]).toEqual(['Date', 'Window', 'Assigned staff', 'Status']);
    expect(rows[25]).toEqual(['2026-12-17', '09:00–10:00', 'Ahmed Hassan', 'Missed']);
  });

  it('scan rows carry mode, checklist and the latest audit hash', () => {
    const second = rows[20] ?? [];
    expect(second[1]).toBe('2026-12-16');
    expect(second[5]).toBe('Offline — synced after 12 min');
    expect(second[9]).toBe('Yes');
    expect(second[10]).toBe('scan_confirmed; photo_attached');
    expect(second[11]).toBe(audit(3, 'a2').hash);
    const first = rows[19] ?? [];
    expect(first[7]).toBe('2/3');
    expect(first[8]).toBe('Mop; Bins');
    expect(first[5]).toBe('Live');
  });

  it('writes a single explanatory row when nothing was missed or scanned', () => {
    const none = parse(proofCsv(buildProofReport(base({ schedules: [], scans: [] })), 'en'));
    expect(none.at(-1)).toEqual(['No missed cleanings in this period']);
    expect(none.some((r) => r[0] === 'No scans in this period')).toBe(true);
  });

  it('localizes labels (not data) with Arabic and guards formulas in text cells only', () => {
    const input = base({ scans: [scan('f1', '2026-12-16T07:20:00Z', { staff_name: '=SUM(1)', checklist: [{ label: '-x', done: true }] })] });
    const csv = proofCsv(buildProofReport(input), 'ar');
    expect(csv).toContain('الغرفة,Main Lobby');
    expect(csv).toContain("'=SUM(1)");
    expect(csv).toContain("'-x");
    expect(csv).toContain('مباشر');
    expect(csv).toMatch(/\r\n1,2026-12-16,/); // the row number is a plain number
  });
});
