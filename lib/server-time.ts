import { supabasePlayers, isPlayersSupabaseConfigured } from './supabase-players'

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
  if (!isPlayersSupabaseConfigured()) return
  if (isFetching) return

  const now = Date.now()
  // Skip if recently synced and not forced
  if (!force && serverTimeOffset !== null && (now - lastSyncTime) < RESYNC_INTERVAL_MS) return

  isFetching = true
  
  try {
    const clientBefore = Date.now()
    const { data, error } = await supabasePlayers.rpc('get_server_time')
    const clientAfter = Date.now()
    
    if (error || !data) {
      console.warn('[ServerTime] RPC failed, using client time:', error)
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
