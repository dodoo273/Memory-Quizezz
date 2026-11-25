import { createClient, SupabaseClient } from '@supabase/supabase-js'

const XID_REGEX = /^[0-9a-hjkmnp-tv-z]{20}$/
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isValidXidOrUuid(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false
  const trimmed = value.trim()
  return XID_REGEX.test(trimmed) || UUID_REGEX.test(trimmed)
}

export function isMainServerConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  return Boolean(url && key && !url.includes('placeholder'))
}

export function isPlayersServerConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_URL
  const key =
    process.env.SUPABASE_PLAYERS_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY
  return Boolean(url && key && !url.includes('placeholder'))
}

export function createMainServerClient(): SupabaseClient | null {
  if (!isMainServerConfigured()) return null
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
}

export function createPlayersServerClient(): SupabaseClient<any, any, any> | null {
  if (!isPlayersServerConfigured()) return null
  const url = process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_URL!
  const key = (
    process.env.SUPABASE_PLAYERS_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY
  )!
  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    db: { schema: 'memoryquiz' },
  })
}

export function generateXid(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const prefix = '01m'
  let result = prefix
  for (let i = 0; i < 20 - prefix.length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}

export function generatePin(): string {
  const chars = '0123456789'
  let result = ''
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return result
}
