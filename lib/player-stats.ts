import { supabase } from "@/lib/supabase"
import { getAppStatsUrl } from "@/lib/auth-redirect"

const VALID_ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-z]{16,32})$/i

export async function resolveGameSessionId(roomCode: string): Promise<string | null> {
  if (!roomCode) return null
  try {
    const cached = typeof window !== "undefined" ? localStorage.getItem(`session_${roomCode}`) : null
    if (cached && VALID_ID.test(cached)) return cached
    const { data } = await supabase
      .from("game_sessions")
      .select("id")
      .eq("game_pin", roomCode)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    if (data?.id) {
      if (typeof window !== "undefined") localStorage.setItem(`session_${roomCode}`, data.id)
      return data.id
    }
  } catch {}
  return null
}

export async function openPlayerStatistics(roomCode: string, profileId?: string | null): Promise<void> {
  if (typeof window === "undefined") return
  const sessionId = await resolveGameSessionId(roomCode)
  if (!sessionId) return
  const url = getAppStatsUrl(sessionId) + (profileId ? `?participant=${encodeURIComponent(profileId)}` : "")
  window.open(url, "_blank", "noopener,noreferrer")
}
