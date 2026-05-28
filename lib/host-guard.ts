// lib/host-guard.ts
// Lightweight host-id resolver: captures hostId from URL params or storage
// and persists it for the session. Compatible with other games' behavior.
import { useEffect } from "react"

export function useHostGuard(roomCode: string | null | undefined) {
  useEffect(() => {
    if (typeof window === "undefined") return

    try {
      const urlParams = new URLSearchParams(window.location.search)
      const urlHostId = urlParams.get("hostId")

      const existing = sessionStorage.getItem("currentHostId")
      if (!existing && urlHostId && urlHostId !== "null" && urlHostId !== "undefined") {
        sessionStorage.setItem("currentHostId", urlHostId)
      }

      // Also populate legacy localStorage key used elsewhere in Memory-Game
      try {
        const existingHost = localStorage.getItem("currentHost")
        if (!existingHost && urlHostId && urlHostId !== "null" && urlHostId !== "undefined") {
          const hostObj = { id: urlHostId, isHost: true }
          localStorage.setItem("currentHost", JSON.stringify(hostObj))
        }
      } catch (e) {
        // ignore localStorage errors
      }
    } catch (e) {
      // silent
    }
  }, [roomCode])
}
