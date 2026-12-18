import type { SupabaseLikeError } from './errors.js';
import { fromSupabase } from './errors.js';
import { dayBounds } from './time.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export interface TimeRange {
  gte?: string;
  /** Exclusive upper bound (date-only `to` = end of that local day). */
  lt?: string;
  /** Inclusive upper bound (datetime `to`). */
  lte?: string;
}

/** `YYYY-MM-DD` values are whole local days in APP_TIMEZONE; ISO datetimes are exact instants. */
export function timeRange(from: string | undefined, to: string | undefined, tz: string): TimeRange {
  const out: TimeRange = {};
  if (from) out.gte = (DATE_ONLY.test(from) ? dayBounds(from, tz).start : new Date(from)).toISOString();
  if (to) {
    if (DATE_ONLY.test(to)) out.lt = dayBounds(to, tz).end.toISOString();
    else out.lte = new Date(to).toISOString();
  }
  return out;
}

/** Reads every row of a query by walking PostgREST pages (default server cap is 1000 rows). */
export async function fetchAll<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: SupabaseLikeError | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw fromSupabase(error);
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < pageSize) return all;
  }
}
