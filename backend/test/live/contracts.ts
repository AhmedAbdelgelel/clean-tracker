import { z } from 'zod';

/**
 * Zod mirrors of the client types, so live responses are checked against what the clients compile against:
 *  - dashboard: dashboard/src/lib/types.ts
 *  - mobile:    mobile/src/api/types.ts
 * Objects are non-strict (extra server fields are fine); missing or mistyped fields fail the test.
 */

const uuid = z.uuid();
const isoDateTime = z.iso.datetime({ offset: true });
const hhmm = z.string().regex(/^\d\d:\d\d$/);
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const frequency = z.enum(['daily', 'weekdays', 'weekends']);

export const profile = z.object({ id: uuid, email: z.string().min(3), name: z.string().min(1), role: z.enum(['staff', 'admin']) });
export const session = z.object({ access_token: z.string().min(20), refresh_token: z.string().min(1), expires_at: z.number().int().positive() });
export const checklistItem = z.object({ label: z.string(), done: z.boolean() });
const roomRef = z.object({ id: uuid, name: z.string(), floor: z.number().int() });

export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), page: z.number().int().min(1), page_size: z.number().int().min(1), total: z.number().int().min(0) });

// ---------------------------------------------------------------- dashboard/src/lib/types.ts
export const dashboard = {
  loginResponse: z.object({ session, user: profile }),
  schedule: z.object({
    id: uuid,
    room_id: uuid,
    assigned_to: uuid,
    assignee: z.object({ id: uuid, name: z.string() }),
    frequency,
    window_start: hhmm,
    window_end: hhmm,
    is_active: z.boolean(),
  }),
  room: z.object({
    id: uuid,
    name: z.string(),
    floor: z.number().int(),
    qr_token: z.string().regex(/^CT-F-?\d+-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/),
    is_active: z.boolean(),
    created_at: isoDateTime,
    schedules: z.array(z.object({
      id: uuid, room_id: uuid, assigned_to: uuid, assignee: z.object({ id: uuid, name: z.string() }),
      frequency, window_start: hhmm, window_end: hhmm, is_active: z.boolean(),
    })),
  }),
  scanView: z.object({
    id: uuid,
    room: roomRef,
    user: z.object({ id: uuid, name: z.string() }),
    scanned_at: isoDateTime,
    synced_at: isoDateTime,
    checklist: z.array(checklistItem).nullable(),
    photo_signed_url: z.url().nullable(),
    audit_hash: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  }),
  overdueItem: z.object({
    schedule_id: uuid,
    room: roomRef,
    staff: z.object({ id: uuid, name: z.string() }),
    date: localDate,
    window_start: hhmm,
    window_end: hhmm,
    status: z.enum(['missed', 'overdue']),
  }),
  auditVerify: z.object({ valid: z.boolean(), checked: z.number().int().min(0), first_broken_id: z.number().int().nullable() }),
};

// ---------------------------------------------------------------- mobile/src/api/types.ts
export const mobile = {
  authResult: z.object({ user: profile, session }),
  registerResult: z.object({ user: profile, session: session.nullable() }),
  myRoom: z.object({
    schedule_id: uuid,
    room_id: uuid,
    name: z.string(),
    floor: z.number().int(),
    window_start: hhmm,
    window_end: hhmm,
    frequency,
    status: z.enum(['due', 'done', 'overdue']),
    last_scan_at: isoDateTime.nullable(),
    qr_hash: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  /** ScanView as declared in mobile types (the history list). */
  scanView: z.object({
    id: uuid,
    room: roomRef,
    user: z.object({ id: uuid, name: z.string() }),
    scanned_at: isoDateTime,
    synced_at: isoDateTime,
    checklist: z.array(checklistItem).nullable(),
    photo_signed_url: z.url().nullable(),
  }),
  /**
   * What the mobile app actually reads from a created/synced scan (id + room name/floor + times + photo URL).
   * NOTE: mobile/src/api/types.ts declares `Scan` with flat room_id/user_id/photo_url, but the API returns the
   * ScanView shape (room{}, user{}, photo_signed_url); this schema checks the real contract.
   */
  createdScan: z.object({
    id: uuid,
    room: roomRef,
    scanned_at: isoDateTime,
    synced_at: isoDateTime,
    checklist: z.array(checklistItem).nullable(),
    photo_signed_url: z.url().nullable(),
  }),
  createScanResult: (scan: z.ZodType) => z.object({ scan, duplicate: z.boolean() }),
  syncResponse: (scan: z.ZodType) =>
    z.object({
      results: z.array(
        z.object({
          scan_id: uuid,
          status: z.enum(['created', 'duplicate', 'error']),
          scan: scan.optional(),
          error: z.string().optional(),
          code: z.string().optional(),
          status_code: z.number().int().optional(),
          retryable: z.boolean().optional(),
        }),
      ),
    }),
};

export const errorBody = z.object({ statusCode: z.number().int(), error: z.string(), message: z.string() }).strict();
