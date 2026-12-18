import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { fromSupabase } from '../lib/errors.js';
import { authOf } from '../plugins/auth.js';

export default async function auditRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();

  app.get('/audit/verify', { preHandler: app.requireRole('admin') }, async (req) => {
    const { data, error } = await authOf(req).supabase.rpc('verify_audit_chain');
    if (error) throw fromSupabase(error);
    const r = data as { valid: boolean; checked: number; first_broken_id: number | null };
    return { valid: r.valid, checked: r.checked, first_broken_id: r.first_broken_id };
  });
}
