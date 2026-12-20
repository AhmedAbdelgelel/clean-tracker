import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { fromSupabase } from '../lib/errors.js';
import { toProfile } from '../lib/profile.js';
import { authOf } from '../plugins/auth.js';

const staffQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(50),
});

export default async function staffRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();

  // Picker for "staff assignment" in the dashboard.
  app.get('/staff', { preHandler: app.requireRole('admin'), schema: { querystring: staffQuery } }, async (req) => {
    const { page, page_size } = req.query;
    const offset = (page - 1) * page_size;
    const { data, error, count } = await authOf(req)
      .supabase.from('profiles')
      .select('id,email,name,role', { count: 'exact' })
      .eq('role', 'staff')
      .order('name')
      .range(offset, offset + page_size - 1);
    if (error) throw fromSupabase(error);
    const items = (data ?? []).map((r) => toProfile(r as Parameters<typeof toProfile>[0]));
    return { items, page, page_size, total: count ?? 0 };
  });
}
