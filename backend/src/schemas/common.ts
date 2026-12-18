import { z } from 'zod';

export const uuid = z.uuid();
export const idParams = z.object({ id: uuid });

export const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected time as HH:MM (24h)');
export const frequency = z.enum(['daily', 'weekdays', 'weekends']);

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

/** `YYYY-MM-DD` (whole local day) or a full ISO datetime. */
export const dateOrDateTime = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);
