import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { tr, type Lang, type MessageKey } from '../i18n/index.js';
import { ltr, visualPieces } from './bidi.js';
import {
  chainText,
  checklistText,
  completionText,
  modeText,
  statusText,
  yesNo,
  type ProofReportData,
} from './proofReport.js';

// One font family: IBM Plex Sans Arabic (OFL, assets/fonts) covers Latin + Arabic, so mixed text renders as real glyphs.
const REGULAR = 'Sans';
const BOLD = 'SansBold';
const INK = '#000000';
const RULE = '#B8B8B8';

const PAGE = { w: 595.28, h: 841.89, mx: 40, top: 44, bottom: 56 };
const CONTENT_W = PAGE.w - PAGE.mx * 2;
const ROW_H = 15;

let fontCache: { regular: Buffer; bold: Buffer } | undefined;

function loadFonts(): { regular: Buffer; bold: Buffer } {
  if (fontCache) return fontCache;
  const here = dirname(fileURLToPath(import.meta.url));
  // src/lib -> ../../assets ; dist/src/lib -> ../../../assets
  const dir = [join(here, '../../assets/fonts'), join(here, '../../../assets/fonts')].find((d) =>
    existsSync(join(d, 'IBMPlexSansArabic-Regular.ttf')),
  );
  if (!dir) throw new Error('PDF fonts not found (backend/assets/fonts)');
  fontCache = {
    regular: readFileSync(join(dir, 'IBMPlexSansArabic-Regular.ttf')),
    bold: readFileSync(join(dir, 'IBMPlexSansArabic-Bold.ttf')),
  };
  return fontCache;
}

interface PutOptions {
  width: number;
  align?: 'left' | 'center' | 'right';
  font?: string;
  size?: number;
  /** Paragraph direction: true for localized Arabic text, undefined (auto) for data cells. */
  rtl?: boolean;
}

/**
 * Draws one line of mixed Arabic/Latin text: the Unicode bidi algorithm orders the pieces (see bidi.ts) and each
 * piece is drawn on its own so the font shaper joins Arabic letters. Over-long text gets an ellipsis.
 */
function put(doc: PDFKit.PDFDocument, text: string, x: number, y: number, o: PutOptions): void {
  doc.font(o.font ?? REGULAR).fontSize(o.size ?? 8).fillColor(INK);
  const space = doc.widthOfString('a a') - doc.widthOfString('aa');
  const layout = (t: string) =>
    visualPieces(t, o.rtl).map((p) => ({ ...p, width: p.space ? space : p.text ? doc.widthOfString(p.text) : 0 }));
  const total = (ps: { width: number }[]) => ps.reduce((n, p) => n + p.width, 0);
  let shown = text;
  if (total(layout(shown)) > o.width) {
    const chars = [...shown];
    while (chars.length > 1 && total(layout(chars.join('') + '…')) > o.width) chars.pop();
    shown = chars.join('').trimEnd() + '…';
  }
  const pieces = layout(shown);
  let cx = x;
  if (o.align === 'right') cx = x + o.width - total(pieces);
  else if (o.align === 'center') cx = x + (o.width - total(pieces)) / 2;
  for (const p of pieces) {
    if (!p.space && p.text) doc.text(p.text, cx, y, { lineBreak: false });
    cx += p.width;
  }
}

interface Column {
  label: string;
  width: number;
  align?: 'left' | 'center';
}

/** Renders the proof-of-cleaning report as a plain A4 PDF: black on white, one font, thin grey rules. */
export function renderProofPdf(data: ProofReportData, lang: Lang): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const fonts = loadFonts();
    const t = (k: MessageKey, p?: Record<string, string | number>) => tr(lang, k, p);
    const rtl = lang === 'ar';
    const al = rtl ? ('right' as const) : ('left' as const);
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: PAGE.top, bottom: PAGE.bottom, left: PAGE.mx, right: PAGE.mx },
      bufferPages: true,
      info: { Title: t('rpTitle'), Subject: data.room.name },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.registerFont(REGULAR, fonts.regular);
    doc.registerFont(BOLD, fonts.bold);

    const limit = PAGE.h - PAGE.bottom;
    let y = PAGE.top;

    /** Arabic mirrors tables: the first column sits at the far right. */
    const inOrder = <T,>(items: readonly T[]): T[] => (rtl ? [...items].reverse() : [...items]);
    const line = (text: string, o: Omit<PutOptions, 'width'> = {}): void => {
      put(doc, text, PAGE.mx, y, { width: CONTENT_W, align: al, rtl, ...o });
      y += (o.size ?? 8) + 5;
    };
    const rule = (): void => {
      doc.moveTo(PAGE.mx, y).lineTo(PAGE.mx + CONTENT_W, y).strokeColor(RULE).lineWidth(0.5).stroke();
    };
    const heading = (text: string): void => {
      if (y + 60 > limit) newPage();
      y += 8;
      line(text, { font: BOLD, size: 11 });
      y += 2;
    };

    let redrawHeader: (() => void) | undefined;
    const newPage = (): void => {
      doc.addPage();
      y = PAGE.top;
      redrawHeader?.();
    };

    const table = <R,>(cols: readonly Column[], rows: readonly R[], values: (r: R) => string[], modeCol?: number): void => {
      const header = (): void => {
        let x = PAGE.mx;
        for (const c of inOrder(cols)) {
          put(doc, c.label, x + 3, y, { width: c.width - 6, align: c.align ?? al, font: BOLD, size: 7.5, rtl });
          x += c.width;
        }
        y += 13;
        rule();
        y += 4;
      };
      header();
      redrawHeader = header;
      for (const r of rows) {
        if (y + ROW_H > limit) newPage();
        const vals = values(r);
        let x = PAGE.mx;
        for (const { c, i } of inOrder(cols.map((c, i) => ({ c, i })))) {
          put(doc, vals[i] ?? '', x + 3, y, { width: c.width - 6, align: c.align ?? al, size: 7.5, ...(i === modeCol ? { rtl } : {}) });
          x += c.width;
        }
        y += ROW_H;
      }
      redrawHeader = undefined;
      rule();
      y += 6;
    };

    // ---- title and report details
    line(t('rpTitle'), { font: BOLD, size: 15 });
    y += 4;
    const details: [MessageKey, string][] = [
      ['rpRoom', data.room.name],
      ['rpFloor', String(data.room.floor)],
      ['rpPeriod', ltr(`${data.from} – ${data.to}`)],
      ['rpTimezone', data.timeZone],
      ['rpGeneratedAt', ltr(data.generatedAt)],
      ['rpGeneratedBy', data.generatedBy],
    ];
    for (const [k, v] of details) line(`${t(k)}: ${v}`, { size: 9 });

    // ---- summary
    heading(t('rpSummary'));
    const s = data.summary;
    const summary: [MessageKey, string][] = [
      ['rpScheduled', String(s.scheduled)],
      ['rpConfirmed', String(s.confirmed)],
      ['rpMissed', String(s.missed)],
      ['rpCompletion', ltr(completionText(s.completionPct))],
      ['rpOfflineCount', String(s.offlineSynced)],
      ['rpPhotoCount', String(s.withPhoto)],
      ['rpChain', chainText(lang, data.chain)],
    ];
    for (const [k, v] of summary) line(`${t(k)}: ${v}`, { size: 9 });

    // ---- scans
    heading(t('rpScansTitle'));
    const scanCols: Column[] = [
      { label: t('rpColNo'), width: 22, align: 'center' },
      { label: t('rpColDate'), width: 56 },
      { label: t('rpPdfColWindow'), width: 70 },
      { label: t('rpColScannedAt'), width: 52 },
      { label: t('rpColMode'), width: 92 },
      { label: t('rpColStaff'), width: 70 },
      { label: t('rpColChecklist'), width: 54, align: 'center' },
      { label: t('rpColPhoto'), width: 30, align: 'center' },
      { label: t('rpPdfColHash'), width: CONTENT_W - 22 - 56 - 70 - 52 - 92 - 70 - 54 - 30 },
    ];
    if (data.rows.length === 0) line(t('rpNoScans'), { size: 9 });
    else {
      table(
        scanCols,
        data.rows,
        (r) => [
          String(r.n), r.date, r.window ?? '—', r.scannedAt, modeText(lang, r.offlineMinutes), r.staff,
          checklistText(r), yesNo(lang, r.hasPhoto), r.auditHash.slice(0, 12),
        ],
        4,
      );
    }

    // ---- missed cleanings
    heading(t('rpMissedTitle'));
    if (data.missed.length === 0) line(t('rpNoMissed'), { size: 9 });
    else {
      const missCols: Column[] = [
        { label: t('rpColMissDate'), width: 90 },
        { label: t('rpColMissWindow'), width: 110 },
        { label: t('rpColMissStaff'), width: 200 },
        { label: t('rpColMissStatus'), width: CONTENT_W - 400 },
      ];
      table(missCols, data.missed, (m) => [m.date, m.window, m.staff, statusText(lang, m.status)], 3);
    }

    // ---- footer on every page: "Page x of y"
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      doc.page.margins.bottom = 0; // allow drawing inside the bottom margin without auto page break
      put(doc, t('rpPage', { x: i + 1, y: range.count }), PAGE.mx, PAGE.h - 34, { width: CONTENT_W, align: 'center', size: 8, rtl });
    }

    doc.end();
  });
}
