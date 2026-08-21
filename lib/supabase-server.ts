import { createClient } from '@supabase/supabase-js'

/**
 * Supabase client sisi server; null jika env belum dikonfigurasi.
 * Dipakai API routes untuk akses DB dengan service role anon.
 */
export function createSupabaseServerClient(url?: string, key?: string) {
  if (!url || !key || url.includes('placeholder') || key.includes('placeholder')) {
    return null
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}
