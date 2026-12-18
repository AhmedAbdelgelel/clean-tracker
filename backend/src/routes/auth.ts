import type { FastifyInstance } from 'fastify';
import type { Session } from '@supabase/supabase-js';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { langOf, tr } from '../i18n/index.js';
import { fromAuthError } from '../lib/authErrors.js';
import { getEnv } from '../lib/env.js';
import { fromSupabase } from '../lib/errors.js';
import { fetchOwnProfile } from '../lib/profile.js';
import { createUserClient, getAnonClient } from '../lib/supabase.js';
import { authOf } from '../plugins/auth.js';
import { forgotPasswordBody, loginBody, pushTokenBody, registerBody } from '../schemas/auth.js';

const toSession = (s: Session) => ({
  access_token: s.access_token,
  refresh_token: s.refresh_token,
  expires_at: s.expires_at ?? Math.floor(Date.now() / 1000) + s.expires_in,
});

export default async function authRoutes(instance: FastifyInstance) {
  const app = instance.withTypeProvider<ZodTypeProvider>();

  app.post('/auth/register', { schema: { body: registerBody } }, async (req, reply) => {
    const { name, email, password } = req.body;
    const { data, error } = await getAnonClient().auth.signUp({
      email,
      password,
      options: { data: { name } },
    });
    if (error) throw fromAuthError(error);
    if (!data.user) throw fromAuthError({ status: 500 });
    // New accounts are always staff (role is never taken from user metadata).
    const user = { id: data.user.id, email: data.user.email ?? email, name, role: 'staff' as const };
    return reply.status(201).send({ user, session: data.session ? toSession(data.session) : null });
  });

  app.post('/auth/login', { schema: { body: loginBody } }, async (req) => {
    const { email, password } = req.body;
    const { data, error } = await getAnonClient().auth.signInWithPassword({ email, password });
    if (error) throw fromAuthError(error);
    const user = await fetchOwnProfile(createUserClient(data.session.access_token), data.user.id, email);
    return { session: toSession(data.session), user };
  });

  app.post('/auth/forgot-password', { schema: { body: forgotPasswordBody } }, async (req) => {
    const redirectTo = getEnv().PASSWORD_RESET_REDIRECT_URL;
    const { error } = await getAnonClient().auth.resetPasswordForEmail(
      req.body.email,
      redirectTo ? { redirectTo } : undefined,
    );
    // Never reveal whether the address exists (or that sending failed).
    if (error) req.log.warn({ code: error.code, status: error.status }, 'resetPasswordForEmail failed');
    return { message: tr(langOf(req), 'forgotPasswordSent') };
  });

  app.get('/auth/me', { preHandler: app.requireAuth }, async (req) => {
    const a = authOf(req);
    return fetchOwnProfile(a.supabase, a.userId, a.email);
  });

  // Push bonus (PDF): the mobile app registers its Expo push token.
  app.put(
    '/auth/me/push-token',
    { preHandler: app.requireRole('staff'), schema: { body: pushTokenBody } },
    async (req) => {
      const { error } = await authOf(req).supabase.rpc('set_my_push_token', { p_token: req.body.token });
      if (error) throw fromSupabase(error);
      return { message: tr(langOf(req), 'pushTokenSaved') };
    },
  );
}
