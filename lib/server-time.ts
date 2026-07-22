import { supabasePlayers, isPlayersSupabaseConfigured } from './supabase-players'
import { supabase } from './supabase'

let serverTimeOffset: number | null = null
let isFetching = false
let lastSyncTime: number = 0

// Re-sync every 5 minutes to compensate for long sessions / clock drift
const RESYNC_INTERVAL_MS = 5 * 60 * 1000

/**
 * Fetch server time once via RPC and cache the offset.
 * Skips silently if already syncing, or if recently synced and `force` is false.
 */
export async function syncServerTime(force = false): Promise<void> {
  if (isFetching) return

  const now = Date.now()
  // Skip if recently synced and not forced
  if (!force && serverTimeOffset !== null && (now - lastSyncTime) < RESYNC_INTERVAL_MS) return

  isFetching = true
  
  try {
    const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase
    const clientBefore = Date.now()
    const { data, error } = await client.rpc('get_server_time')
    const clientAfter = Date.now()
    
    if (error || !data) {
      // 🚀 LEVEL 2 FALLBACK: Fetch HTTP Date header from Supabase REST endpoint
      try {
        const supabaseUrl = process.env.NEXT_PUBLIC_PLAYERS_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
        const supabaseKey = process.env.NEXT_PUBLIC_PLAYERS_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        if (supabaseUrl && supabaseKey) {
          const fetchBefore = Date.now()
          const res = await fetch(`${supabaseUrl}/rest/v1/`, {
            method: 'HEAD',
            headers: { 'apikey': supabaseKey }
          })
          const fetchAfter = Date.now()
          const dateHeader = res.headers.get('date')
          if (dateHeader) {
            const roundTripMs = fetchAfter - fetchBefore
            const clientMidpoint = fetchBefore + Math.floor(roundTripMs / 2)
            const serverMs = new Date(dateHeader).getTime()
            serverTimeOffset = serverMs - clientMidpoint
            lastSyncTime = Date.now()
            console.log(`[ServerTime] ✅ Synced via HTTP Date Header. Offset: ${serverTimeOffset}ms, RTT: ${roundTripMs}ms`)
            return
          }
        }
      } catch (fallbackErr) {
        console.warn('[ServerTime] HTTP Date header fallback failed:', fallbackErr)
      }

      console.warn('[ServerTime] RPC and fallback failed, using client time:', error)
      serverTimeOffset = 0
      lastSyncTime = Date.now()
      return
    }
    
    // Compensate for network latency: use the midpoint of the round-trip
    const roundTripMs = clientAfter - clientBefore
    const clientMidpoint = clientBefore + Math.floor(roundTripMs / 2)
    const serverMs = new Date(data).getTime()
    
    serverTimeOffset = serverMs - clientMidpoint
    lastSyncTime = Date.now()
    console.log(`[ServerTime] ✅ Synced. Offset: ${serverTimeOffset}ms, RTT: ${roundTripMs}ms`)
  } catch (err) {
    console.error('[ServerTime] Exception:', err)
    serverTimeOffset = 0
    lastSyncTime = Date.now()
  } finally {
    isFetching = false
  }
}

/**
 * Returns current time adjusted by the server offset.
 * Falls back to Date.now() if not yet synced (safe — offset is usually small).
 */
export function getServerNow(): number {
  if (serverTimeOffset !== null) {
    return Date.now() + serverTimeOffset
  }
  return Date.now()
}

export function isServerTimeSynced(): boolean {
  return serverTimeOffset !== null
}

export function getServerTimeOffset(): number | null {
  return serverTimeOffset
}
