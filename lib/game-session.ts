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

// ✅ Hanya id berbentuk UUID (Supabase A game_sessions) yang valid untuk cache statistik.
// id sessions (Supabase B) berbentuk XID 20 karakter — jika tersimpan di cache (poisoning
// dari versi lama), halaman statistik tidak akan menemukannya dan tampil kosong.
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isValidStatsSessionId(id: string | null): id is string {
  return !!id && UUID_REGEX.test(id)
}

export async function resolveGameSessionId(roomCode: string): Promise<string | null> {
  if (!roomCode) return null

  // Cache hanya dipakai bila menyimpan UUID game_sessions (Supabase A).
  // Cache lama berisi XID sessions (Supabase B) diabaikan dan di-resolve ulang
  // agar host yang sudah terlanjur "terpoisoning" otomatis pulih (self-healing).
  const cached = getCachedGameSessionId(roomCode)
  if (isValidStatsSessionId(cached)) return cached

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

    // ⚠️ FALLBACK: Supabase B (sessions) bila Supabase A gagal/tidak ada.
    // SENGGAJA TIDAK di-cache — id ini (XID) tidak dikenal halaman statistik,
    // jadi jangan meracuni cache untuk klik berikutnya.
    if (isPlayersSupabaseConfigured()) {
      const sessionB = await sessionsApi.getSession(roomCode)
      if (sessionB?.id) {
        console.warn(`[GameSession] Falling back to players DB (non-cached) for ${roomCode}: ${sessionB.id}`)
        return sessionB.id
      }
    }
  } catch (err) {
    console.warn(`[GameSession] Exception resolving session for ${roomCode}:`, err)
  }

  return null
}
