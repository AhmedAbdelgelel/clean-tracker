import type { SupabaseClient } from '@supabase/supabase-js';
import { fromSupabase, notFound } from './errors.js';

export interface Profile {
  id: string;
  email: string;
  name: string;
  role: 'staff' | 'admin';
}

interface ProfileRow {
  id: string;
  email: string | null;
  name: string;
  role: 'staff' | 'admin';
}

export const toProfile = (r: ProfileRow, fallbackEmail = ''): Profile => ({
  id: r.id,
  email: r.email ?? fallbackEmail,
  name: r.name,
  role: r.role,
});

/** Reads the caller's own profile row (RLS: profiles_select_own). */
export async function fetchOwnProfile(
  supabase: SupabaseClient,
  userId: string,
  fallbackEmail = '',
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id,email,name,role')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw fromSupabase(error);
  if (!data) throw notFound('profileNotFound');
  return toProfile(data as ProfileRow, fallbackEmail);
}
