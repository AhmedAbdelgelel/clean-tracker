import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from './env.js';

const clientAuthOptions = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
} as const;

let anon: SupabaseClient | undefined;

/** Shared anon client: public auth calls (signUp, signIn, reset) and JWT verification (cached JWKS). */
export function getAnonClient(): SupabaseClient {
  if (!anon) {
    const env = getEnv();
    anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, { auth: clientAuthOptions });
  }
  return anon;
}

/** Per-request client carrying the caller's JWT so Postgres RLS applies to every query. */
export function createUserClient(accessToken: string): SupabaseClient {
  const env = getEnv();
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: clientAuthOptions,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}
