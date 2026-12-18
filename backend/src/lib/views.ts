import type { SupabaseClient } from '@supabase/supabase-js';
import { fromSupabase } from './errors.js';

export const SIGNED_URL_TTL_SECONDS = 600; // 10 minutes
export const PHOTO_BUCKET = 'scan-photos';

export interface ChecklistItem {
  label: string;
  done: boolean;
}

/** ScanView as returned by the SQL helpers (photo_url is a storage path). */
export interface RawScanView {
  id: string;
  room: { id: string; name: string; floor: number };
  user: { id: string; name: string };
  scanned_at: string;
  synced_at: string;
  checklist: ChecklistItem[] | null;
  photo_url: string | null;
}

export interface ScanView {
  id: string;
  room: { id: string; name: string; floor: number };
  user: { id: string; name: string };
  scanned_at: string;
  synced_at: string;
  checklist: ChecklistItem[] | null;
  photo_signed_url: string | null;
  /** hash of the scan_confirmed audit row; only admins can read audit_log, so null for staff. */
  audit_hash: string | null;
}

/** Replaces storage paths with 10-minute signed URLs (one batched call). Private bucket: never public URLs. */
export async function toScanViews(
  supabase: SupabaseClient,
  raws: readonly RawScanView[],
  auditHashes: ReadonlyMap<string, string> = new Map(),
): Promise<ScanView[]> {
  const paths = [...new Set(raws.map((r) => r.photo_url).filter((p): p is string => !!p))];
  const urlByPath = new Map<string, string>();
  if (paths.length > 0) {
    const { data, error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
    if (error) throw fromSupabase(error);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) urlByPath.set(item.path, item.signedUrl);
    }
  }
  return raws.map((r) => ({
    id: r.id,
    room: r.room,
    user: r.user,
    scanned_at: r.scanned_at,
    synced_at: r.synced_at,
    checklist: r.checklist,
    photo_signed_url: r.photo_url ? (urlByPath.get(r.photo_url) ?? null) : null,
    audit_hash: auditHashes.get(r.id) ?? null,
  }));
}

export async function toScanView(supabase: SupabaseClient, raw: RawScanView): Promise<ScanView> {
  const [view] = await toScanViews(supabase, [raw]);
  if (!view) throw new Error('unreachable');
  return view;
}
