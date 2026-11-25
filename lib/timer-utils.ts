export async function syncServerTime(): Promise<void> {}

export function getServerNow(): number {
  return Date.now()
}

export function getServerTimeOffset(): number {
  return 0
}

export function isServerTimeSynced(): boolean {
  return true
}

/**
 * Utility functions for synchronized timer calculations
 * Ensures consistent timing between host monitor and player quiz pages
 */

export interface TimerState {
  duration: number
  countdown: number | null
  remainingTime: number
}

export interface Room {
  createdAt: string
  startedAt?: string
  status: "waiting" | "countdown" | "quiz" | "memory" | "finished"
  countdownStartTime?: string
  countdownDuration?: number
  settings: {
    totalTimeLimit: number
  }
}

/**
 * Calculate synchronized timer state for both host and player
 * Uses startedAt for accurate timing, falls back to createdAt
 * Uses Math.ceil for more precise countdown display
 * Optimized for real-time updates with minimal delay
 * Enhanced with better synchronization logic
 */
export function calculateTimerState(room: Room): TimerState {
  if (!room) {
    return {
      duration: 0,
      countdown: null,
      remainingTime: Number.MAX_SAFE_INTEGER // Sentinel: no room data yet
    }
  }

  // 0. If server time is not yet synced, return sentinel to prevent clock skew triggering premature timeouts.
  if (!isServerTimeSynced()) {
    return {
      duration: 0,
      countdown: null,
      remainingTime: Number.MAX_SAFE_INTEGER
    }
  }

  const now = getServerNow() // Use timestamp for better performance
  const rawTimeLimit = room.settings?.totalTimeLimit
  const totalTimeLimitMinutes = (typeof rawTimeLimit === 'number' && rawTimeLimit > 0)
    ? (rawTimeLimit > 120 ? rawTimeLimit / 60 : rawTimeLimit)
    : 5
  const totalTimeLimitSeconds = Math.max(60, Math.floor(totalTimeLimitMinutes * 60)) // Convert minutes to seconds (minimum 60s)

  // 1. If status is waiting, return full remaining time
  if (room.status === 'waiting') {
    return {
      duration: 0,
      countdown: null,
      remainingTime: totalTimeLimitSeconds
    }
  }

  // 2. If status is countdown, return full remaining time and calculate countdown value
  if (room.status === 'countdown') {
    let countdown: number | null = null
    if (room.countdownStartTime && room.countdownDuration) {
      const countdownStart = new Date(room.countdownStartTime).getTime()
      const countdownEnd = countdownStart + (room.countdownDuration * 1000)
      // Use Math.ceil for countdown to show the next second immediately
      countdown = Math.max(0, Math.ceil((countdownEnd - now) / 1000))
    }
    return {
      duration: 0,
      countdown,
      remainingTime: totalTimeLimitSeconds
    }
  }

  // 3. Quiz / Memory / Finished status: active game
  // If startedAt is missing, do not fallback to createdAt (which is in the past).
  // Return sentinel Number.MAX_SAFE_INTEGER to prevent warning flashes until startedAt is synced.
  if (!room.startedAt) {
    return {
      duration: 0,
      countdown: null,
      remainingTime: Number.MAX_SAFE_INTEGER
    }
  }

  const gameStartTime = new Date(room.startedAt).getTime()
  const elapsedMs = Math.max(0, now - gameStartTime) // guard against negative
  const elapsedSeconds = Math.floor(elapsedMs / 1000)

  // Calculate remaining time for quiz (total time limit - elapsed time)
  const remainingMs = Math.max(0, (totalTimeLimitSeconds * 1000) - elapsedMs)
  // Use Math.ceil to prevent the timer from skipping the first second
  const remainingTime = Math.ceil(remainingMs / 1000)

  return {
    duration: elapsedSeconds,
    countdown: null,
    remainingTime
  }
}

/**
 * Format time in MM:SS format
 */
export function formatTime(seconds: number): string {
  if (seconds === Number.MAX_SAFE_INTEGER) return "--:--"
  // Ensure seconds is always an integer
  const totalSeconds = Math.floor(seconds)
  const minutes = Math.floor(totalSeconds / 60)
  const remainingSeconds = totalSeconds % 60
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
}

/**
 * Get display text for timer (countdown or remaining time)
 */
export function getTimerDisplayText(timerState: TimerState): string {
  if (timerState.countdown !== null) {
    return `${Math.floor(timerState.countdown)}s`
  }
  return formatTime(timerState.remainingTime)
}
