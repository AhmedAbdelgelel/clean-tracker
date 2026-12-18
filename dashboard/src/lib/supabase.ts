import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Session } from './types'

let client: SupabaseClient | null = null

/** Supabase client used only for Realtime; signed in with the session from POST /auth/login. */
export async function getRealtimeClient(session: Session): Promise<SupabaseClient> {
  if (!client) {
    client = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  }
  await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token })
  client.realtime.setAuth(session.access_token)
  return client
}

export async function disposeRealtimeClient(): Promise<void> {
  if (!client) return
  const c = client
  client = null
  await c.removeAllChannels()
  await c.auth.signOut({ scope: 'local' }).catch(() => undefined)
}
