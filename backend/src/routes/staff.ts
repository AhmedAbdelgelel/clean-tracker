import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { fromSupabase } from '../lib/errors.js';
import { toProfile } from '../lib/profile.js';
import { authOf } from '../plugins/auth.js';

export default async function staffRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();

  // Picker for "staff assignment" in the dashboard.
  app.get('/staff', { preHandler: app.requireRole('admin') }, async (req) => {
    const { data, error } = await authOf(req)
      .supabase.from('profiles')
      .select('id,email,name,role')
      .eq('role', 'staff')
      .order('name');
    if (error) throw fromSupabase(error);
    return (data ?? []).map((r) => toProfile(r as Parameters<typeof toProfile>[0]));
  });
}
