import { z } from 'zod';
import { frequency, hhmm, uuid } from './common.js';

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export const roomsQuery = z.object({
  q: z.string().trim().min(1).max(100).optional(),
  floor: z.coerce.number().int().optional(),
  active: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(50),
});

export const createRoomBody = z.object({
  name: z.string().trim().min(1).max(100),
  floor: z.number().int().min(-5).max(200),
});

export const patchRoomBody = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    floor: z.number().int().min(-5).max(200).optional(),
    is_active: z.boolean().optional(),
    regenerate_qr: z.literal(true).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'atLeastOneField' });

export const createScheduleBody = z
  .object({
    assigned_to: uuid,
    frequency,
    window_start: hhmm,
    window_end: hhmm,
  })
  .refine((b) => toMinutes(b.window_end) > toMinutes(b.window_start), {
    message: 'windowOrder',
    path: ['window_end'],
  });

export const patchScheduleBody = z
  .object({
    assigned_to: uuid.optional(),
    frequency: frequency.optional(),
    window_start: hhmm.optional(),
    window_end: hhmm.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'atLeastOneField' })
  .refine(
    (b) => b.window_start === undefined || b.window_end === undefined || toMinutes(b.window_end) > toMinutes(b.window_start),
    { message: 'windowOrder', path: ['window_end'] },
  );
