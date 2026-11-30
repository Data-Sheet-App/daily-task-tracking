import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string

export const supabaseConfigured = Boolean(url && key)

if (!supabaseConfigured) {
  // eslint-disable-next-line no-console
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.local.')
}

export const supabase = createClient(supabaseConfigured ? url : 'http://localhost', supabaseConfigured ? key : 'missing-anon-key', {
  auth: supabaseConfigured
    ? { persistSession: true, autoRefreshToken: true }
    : { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  realtime: { params: { eventsPerSecond: 5 } },
})

export interface DbError { message: string; hint?: string; code?: string; details?: string }

export function errorMessage(e: unknown): string {
  if (!e) return 'Unknown error'
  if (typeof e === 'string') return e
  const err = e as DbError
  if (err.code === '23503') return 'This record is referenced by other data and cannot be deleted. Deactivate it instead.'
  if (err.code === '23505') return 'A record with the same unique value already exists.'
  if (err.code === '42501' && !err.message) return 'You do not have permission to perform this action.'
  return err.message ?? String(e)
}

/** Throws when a Supabase response contains an error; returns data otherwise. */
export function unwrap<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error
  return res.data as T
}
