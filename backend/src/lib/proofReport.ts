import { tr, type Lang } from '../i18n/index.js';
import { toCsv, type CsvRow } from './csv.js';
import {
  appliesOnDate,
  evaluateDays,
  formatLocal,
  hasScanInWindow,
  toHHMM,
  windowFor,
  type Frequency,
} from './time.js';

export const OFFLINE_THRESHOLD_SECONDS = 60;

export interface ProofAudit {
  id: number;
  action: string;
  created_at: string;
  prev_hash: string;
  hash: string;
}

export interface ProofScanInput {
  id: string;
  scanned_at: string;
  synced_at: string;
  checklist: { label: string; done: boolean }[] | null;
  has_photo: boolean;
  staff_name: string;
  audit: readonly ProofAudit[];
}

export interface ProofScheduleInput {
  id: string;
  room_id: string;
  frequency: Frequency;
  window_start: string;
  window_end: string;
  created_at: string;
  deactivated_at?: string | null;
  room_deactivated_at?: string | null;
  staff_name: string;
}

export interface ChainStatus {
  valid: boolean;
  checked: number;
  first_broken_id: number | null;
}

export interface ProofInput {
  room: { id: string; name: string; floor: number };
  /** Local calendar dates, inclusive. */
  from: string;
  to: string;
  timeZone: string;
  now: Date;
  generatedBy: string;
  schedules: readonly ProofScheduleInput[];
  scans: readonly ProofScanInput[];
  chain: ChainStatus;
}

export interface ProofRow {
  n: number;
  date: string;
  window: string | null;
  scannedAt: string;
  syncedAt: string;
  /** null = live; otherwise minutes between scan and sync. */
  offlineMinutes: number | null;
  staff: string;
  checklistDone: number;
  checklistTotal: number;
  itemsDone: string[];
  hasPhoto: boolean;
  auditActions: string[];
  auditHash: string;
  prevHash: string;
  scanId: string;
  /** every audit entry, for the PDF appendix */
  audit: readonly ProofAudit[];
}

export interface MissedRow {
  date: string;
  window: string;
  staff: string;
  status: 'missed' | 'overdue';
}

export interface ProofReportData {
  room: { id: string; name: string; floor: number };
  from: string;
  to: string;
  timeZone: string;
  generatedAt: string;
  generatedBy: string;
  summary: {
    scheduled: number;
    confirmed: number;
    missed: number;
    /** confirmed / scheduled, one decimal (0 when nothing was scheduled). */
    completionPct: number;
    offlineSynced: number;
    withPhoto: number;
  };
  chain: ChainStatus;
  rows: ProofRow[];
  missed: MissedRow[];
}

/** Pure: derives the whole report (summary, scan rows, missed list) from raw database rows. */
export function buildProofReport(input: ProofInput): ProofReportData {
  const { timeZone: tz } = input;
  const scanTimes = input.scans.map((s) => new Date(s.scanned_at));
  const byRoom = new Map([[input.room.id, scanTimes]]);

  // Same logic as /reports/overdue (evaluateDays <- findMissedDays).
  const days = evaluateDays(input.schedules, byRoom, input.from, input.to, tz, input.now);
  const staffBySchedule = new Map(input.schedules.map((s) => [s.id, s.staff_name]));
  const missed: MissedRow[] = days
    .flatMap((d) =>
      d.state === 'missed' || d.state === 'overdue'
        ? [{ date: d.date, window: `${d.window_start}–${d.window_end}`, staff: staffBySchedule.get(d.schedule_id) ?? '', status: d.state }]
        : [],
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.window.localeCompare(b.window));
  const confirmed = days.filter((d) => d.state === 'done').length;
  const scheduled = confirmed + missed.length;

  const sorted = [...input.scans].sort(
    (a, b) => a.scanned_at.localeCompare(b.scanned_at) || a.id.localeCompare(b.id),
  );
  const rows: ProofRow[] = sorted.map((s, i) => {
    const at = new Date(s.scanned_at);
    const local = formatLocal(at, tz);
    const synced = formatLocal(new Date(s.synced_at), tz);
    const lagSeconds = (Date.parse(s.synced_at) - at.getTime()) / 1000;
    const matching = input.schedules.find(
      (sch) =>
        appliesOnDate(sch.frequency, local.date) &&
        hasScanInWindow([at], windowFor(local.date, sch.window_start, sch.window_end, tz)),
    );
    const last = s.audit[s.audit.length - 1];
    return {
      n: i + 1,
      date: local.date,
      window: matching ? `${toHHMM(matching.window_start)}–${toHHMM(matching.window_end)}` : null,
      scannedAt: local.time,
      syncedAt: `${synced.date} ${synced.time}`,
      offlineMinutes: lagSeconds > OFFLINE_THRESHOLD_SECONDS ? Math.max(1, Math.round(lagSeconds / 60)) : null,
      staff: s.staff_name,
      checklistDone: s.checklist?.filter((c) => c.done).length ?? 0,
      checklistTotal: s.checklist?.length ?? 0,
      itemsDone: s.checklist?.filter((c) => c.done).map((c) => c.label) ?? [],
      hasPhoto: s.has_photo,
      auditActions: s.audit.map((a) => a.action),
      auditHash: last?.hash ?? '',
      prevHash: last?.prev_hash ?? '',
      scanId: s.id,
      audit: s.audit,
    };
  });

  const generated = formatLocal(input.now, tz);
  return {
    room: input.room,
    from: input.from,
    to: input.to,
    timeZone: tz,
    generatedAt: `${generated.date} ${generated.time}`,
    generatedBy: input.generatedBy,
    summary: {
      scheduled,
      confirmed,
      missed: missed.length,
      completionPct: scheduled === 0 ? 0 : Math.round((confirmed * 1000) / scheduled) / 10,
      offlineSynced: rows.filter((r) => r.offlineMinutes !== null).length,
      withPhoto: rows.filter((r) => r.hasPhoto).length,
    },
    chain: input.chain,
    rows,
    missed,
  };
}

// ------------------------------------------------------------------ localized text helpers

export function chainText(lang: Lang, chain: ChainStatus): string {
  return chain.valid
    ? tr(lang, 'rpChainOk', { n: chain.checked })
    : tr(lang, 'rpChainBroken', { id: chain.first_broken_id ?? '?' });
}

export function durationText(lang: Lang, minutes: number): string {
  if (minutes < 120) return tr(lang, 'rpDurMin', { n: minutes });
  return tr(lang, 'rpDurHours', { h: Math.floor(minutes / 60), m: minutes % 60 });
}

export function modeText(lang: Lang, offlineMinutes: number | null): string {
  return offlineMinutes === null
    ? tr(lang, 'rpLive')
    : tr(lang, 'rpOfflineAfter', { dur: durationText(lang, offlineMinutes) });
}

export const statusText = (lang: Lang, s: MissedRow['status']): string =>
  tr(lang, s === 'missed' ? 'rpStatusMissed' : 'rpStatusOverdue');

export const yesNo = (lang: Lang, v: boolean): string => tr(lang, v ? 'rpYes' : 'rpNo');

export const checklistText = (r: Pick<ProofRow, 'checklistDone' | 'checklistTotal'>): string =>
  r.checklistTotal === 0 ? '—' : `${r.checklistDone}/${r.checklistTotal}`;

export const completionText = (pct: number): string => `${pct}%`;

/** Safe filename slug (ASCII; Arabic names fall back to "room"). */
export const slug = (v: string): string => v.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function proofFilename(roomName: string, from: string, to: string, ext: 'csv' | 'pdf'): string {
  return `proof-${slug(roomName) || 'room'}-${from}_to_${to}.${ext}`;
}

// ------------------------------------------------------------------------------ CSV

/** Pure: report -> CSV text (header block, summary, scans table, missed cleanings). */
export function proofCsv(data: ProofReportData, lang: Lang): string {
  const t = (k: Parameters<typeof tr>[1]) => tr(lang, k);
  const rows: CsvRow[] = [
    [t('rpTitle')],
    [t('rpRoom'), data.room.name],
    [t('rpFloor'), data.room.floor],
    [t('rpPeriod'), `${data.from} – ${data.to}`],
    [t('rpTimezone'), data.timeZone],
    [t('rpGeneratedAt'), data.generatedAt],
    [t('rpGeneratedBy'), data.generatedBy],
    [],
    [t('rpSummary')],
    [t('rpScheduled'), data.summary.scheduled],
    [t('rpConfirmed'), data.summary.confirmed],
    [t('rpMissed'), data.summary.missed],
    [t('rpCompletion'), completionText(data.summary.completionPct)],
    [t('rpOfflineCount'), data.summary.offlineSynced],
    [t('rpPhotoCount'), data.summary.withPhoto],
    [t('rpChain'), chainText(lang, data.chain)],
    [],
    [t('rpScansTitle')],
    [
      t('rpColNo'), t('rpColDate'), t('rpColWindow'), t('rpColScannedAt'), t('rpColSyncedAt'), t('rpColMode'),
      t('rpColStaff'), t('rpColChecklist'), t('rpColItems'), t('rpColPhoto'), t('rpColAudit'),
      t('rpColHash'), t('rpColPrev'), t('rpColScanId'),
    ],
    ...data.rows.map((r): CsvRow => [
      r.n, r.date, r.window ?? '—', r.scannedAt, r.syncedAt, modeText(lang, r.offlineMinutes), r.staff,
      checklistText(r), r.itemsDone.join('; '), yesNo(lang, r.hasPhoto), r.auditActions.join('; '),
      r.auditHash, r.prevHash, r.scanId,
    ]),
    ...(data.rows.length === 0 ? [[t('rpNoScans')] as CsvRow] : []),
    [],
    [t('rpMissedTitle')],
    ...(data.missed.length === 0
      ? [[t('rpNoMissed')] as CsvRow]
      : [
          [t('rpColMissDate'), t('rpColMissWindow'), t('rpColMissStaff'), t('rpColMissStatus')] as CsvRow,
          ...data.missed.map((m): CsvRow => [m.date, m.window, m.staff, statusText(lang, m.status)]),
        ]),
  ];
  return toCsv(rows);
}
