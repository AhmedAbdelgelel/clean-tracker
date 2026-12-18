import { z } from 'zod';
import { dateOrDateTime, pagination, uuid } from './common.js';

export const checklistItem = z.object({ label: z.string().trim().min(1).max(200), done: z.boolean() });

export const scanInput = z.object({
  scan_id: uuid,
  qr_token: z.string().trim().min(1).max(200),
  scanned_at: z.iso.datetime({ offset: true }),
  checklist: z.array(checklistItem).max(50).optional(),
});
export type ScanInput = z.infer<typeof scanInput>;

export const syncBody = z.object({ scans: z.array(scanInput).min(1).max(100) });

export const adminScansQuery = pagination.extend({
  room_id: uuid.optional(),
  user_id: uuid.optional(),
  from: dateOrDateTime.optional(),
  to: dateOrDateTime.optional(),
});
