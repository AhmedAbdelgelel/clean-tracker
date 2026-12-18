import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, forbidden, unauthorized } from '../lib/errors.js';
import { createUserClient, getAnonClient } from '../lib/supabase.js';

export type Role = 'admin' | 'staff';

export interface AuthContext {
  userId: string;
  email: string;
  /** From the `app_metadata.role` JWT claim (synced from profiles.role); null if absent/unknown. */
  role: Role | null;
  token: string;
  /** Supabase client acting as the caller: Postgres RLS applies. */
  supabase: SupabaseClient;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | undefined;
  }
  interface FastifyInstance {
    requireAuth: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireRole: (role: Role) => (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

interface VerifiedClaims {
  sub: string;
  email: string;
  /** Postgres role claim: 'authenticated' for signed-in users (anon key tokens carry 'anon'). */
  pgRole: string | undefined;
  appRole: string | undefined;
}

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
const asString = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

/** Verifies the access token (JWKS signature check or Auth server) and extracts the claims we use. */
async function verifyToken(token: string): Promise<VerifiedClaims> {
  const anon = getAnonClient();
  const { data, error } = await anon.auth.getClaims(token);
  if (!error && data) {
    const c = data.claims as unknown as Record<string, unknown>;
    const sub = asString(c['sub']);
    if (sub) {
      return {
        sub,
        email: asString(c['email']) ?? '',
        pgRole: asString(c['role']),
        appRole: asString(asRecord(c['app_metadata'])['role']),
      };
    }
  }

  // Fallback: ask the Auth server.
  const res = await anon.auth.getUser(token);
  if (res.error || !res.data.user) throw unauthorized('invalidToken');
  return {
    sub: res.data.user.id,
    email: res.data.user.email ?? '',
    pgRole: 'authenticated',
    appRole: asString(asRecord(res.data.user.app_metadata)['role']),
  };
}

export default fp(async function authPlugin(app: FastifyInstance) {
  app.decorateRequest('auth', undefined);

  const requireAuth = async (req: FastifyRequest): Promise<void> => {
    const header = req.headers.authorization;
    const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
    if (!match?.[1]) throw unauthorized('missingBearer');
    const token = match[1];

    const claims = await verifyToken(token).catch((e: unknown) => {
      if (e instanceof AppError) throw e;
      throw unauthorized('invalidToken');
    });
    // Reject anon-key tokens: only signed-in users.
    if (claims.pgRole !== 'authenticated') throw unauthorized('invalidToken');

    req.auth = {
      userId: claims.sub,
      email: claims.email,
      role: claims.appRole === 'admin' || claims.appRole === 'staff' ? claims.appRole : null,
      token,
      supabase: createUserClient(token),
    };
  };

  const requireRole = (role: Role) => async (req: FastifyRequest): Promise<void> => {
    await requireAuth(req);
    if (req.auth?.role !== role) throw forbidden(role === 'admin' ? 'roleRequiredAdmin' : 'roleRequiredStaff');
  };

  app.decorate('requireAuth', requireAuth);
  app.decorate('requireRole', requireRole);
});

/** Returns the auth context set by requireAuth/requireRole (throws if the guard was not applied). */
export function authOf(req: FastifyRequest): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
