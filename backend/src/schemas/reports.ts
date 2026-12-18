import { z } from 'zod';
import { dateOrDateTime, uuid } from './common.js';

const MAX_DAYS = 92;

const range = (b: { from?: string | undefined; to?: string | undefined }) =>
  !b.from || !b.to || (Date.parse(b.from) <= Date.parse(b.to) && (Date.parse(b.to) - Date.parse(b.from)) / 86_400_000 <= MAX_DAYS);
const rangeMsg = { message: 'rangeInvalid', path: ['to'] };

export const overdueQuery = z
  .object({
    from: dateOrDateTime.optional(),
    to: dateOrDateTime.optional(),
    room_id: uuid.optional(),
    user_id: uuid.optional(),
  })
  .refine(range, rangeMsg);

export const proofQuery = z
  .object({
    room_id: uuid,
    from: dateOrDateTime,
    to: dateOrDateTime,
    format: z.enum(['pdf', 'csv']),
  })
  .refine(range, rangeMsg);
