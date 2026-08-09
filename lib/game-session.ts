import { supabase } from './supabase'
import { sessionsApi, isPlayersSupabaseConfigured } from './supabase-players'

export const STATS_BASE_URL = 'https://app.gameforsmart.com/stat'

function getCachedGameSessionId(roomCode: string): string | null {
  if (typeof window === 'undefined') return null
  try {
    return localStorage.getItem(`session_${roomCode}`)
  } catch {
    return null
  }
}

function setCachedGameSessionId(roomCode: string, sessionId: string): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(`session_${roomCode}`, sessionId)
  } catch {
    // ignore
  }
}

export async function resolveGameSessionId(roomCode: string): Promise<string | null> {
  if (!roomCode) return null

  const cached = getCachedGameSessionId(roomCode)
  if (cached) return cached

  try {
    // 🚀 PRIMARY: resolve dari Supabase A (game_sessions). 
    // Halaman statistik gameforsmart.com/stat membaca dari Supabase A karena 
    // di sinilah seluruh historis data, responses, dan quiz_detail (termasuk judul) disimpan.
    const { data: dataA, error: errorA } = await supabase
      .from('game_sessions')
      .select('id')
      .eq('game_pin', roomCode)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!errorA && dataA?.id) {
      setCachedGameSessionId(roomCode, dataA.id)
      return dataA.id
    }

    // ⚠️ FALLBACK: Supabase B (sessions) bila Supabase A gagal/tidak ada
    if (isPlayersSupabaseConfigured()) {
      const sessionB = await sessionsApi.getSession(roomCode)
      if (sessionB?.id) {
        setCachedGameSessionId(roomCode, sessionB.id)
        return sessionB.id
      }
    }
  } catch (err) {
    console.warn(`[GameSession] Exception resolving session for ${roomCode}:`, err)
  }

  return null
}
