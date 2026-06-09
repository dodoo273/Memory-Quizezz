"use client"

import { useEffect } from "react"
import { syncServerTime } from "@/lib/server-time"

/**
 * Mounts once at app root to sync server time as early as possible.
 * Also sets up periodic re-sync every 5 minutes for long sessions.
 * This ensures `getServerNow()` returns accurate server time before
 * any game/timer page renders, eliminating clock drift issues.
 */
export function ServerTimeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // Initial sync — called with force=true to bypass the interval guard on first load
    syncServerTime(true)

    // Periodic re-sync every 5 minutes
    const interval = setInterval(() => {
      syncServerTime(true)
    }, 5 * 60 * 1000)

    return () => clearInterval(interval)
  }, [])

  return <>{children}</>
}
