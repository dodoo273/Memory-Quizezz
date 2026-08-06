"use client"

import { useState, useEffect, useRef } from "react"
import { roomManager, type Room } from "@/lib/room-manager"

function hasRoomChanged(prev: Room | null, next: Room | null): boolean {
  if (!prev || !next) return true
  if (prev.status !== next.status) return true
  if (prev.countdownStartTime !== next.countdownStartTime) return true
  if (prev.gameStarted !== next.gameStarted) return true
  if (prev.players?.length !== next.players?.length) return true
  if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings)) return true

  // Lightweight player comparison: only check id + score + progress fields
  const prevIds = prev.players?.map(p => p.id).sort().join(',')
  const nextIds = next.players?.map(p => p.id).sort().join(',')
  if (prevIds !== nextIds) return true

  const prevProgress = prev.players?.map(p =>
    `${p.id}:${p.quizScore}:${p.questionsAnswered}:${p.currentQuestion}:${p.correctAnswers}:${p.phase}`
  ).sort().join('|')
  const nextProgress = next.players?.map(p =>
    `${p.id}:${p.quizScore}:${p.questionsAnswered}:${p.currentQuestion}:${p.correctAnswers}:${p.phase}`
  ).sort().join('|')
  if (prevProgress !== nextProgress) return true

  return false
}

export function useRoom(roomCode: string | null) {
  const [room, setRoom] = useState<Room | null>(() => {
    if (!roomCode) return null
    return roomManager.getCachedRoom(roomCode)
  })
  const [loading, setLoading] = useState<boolean>(() => {
    if (!roomCode) return false
    return !roomManager.getCachedRoom(roomCode)
  })
  const [isConnected, setIsConnected] = useState(true)
  const roomRef = useRef<Room | null>(room)

  useEffect(() => {
    if (!roomCode) {
      setRoom(null)
      roomRef.current = null
      setLoading(false)
      return
    }

    const cached = roomManager.getCachedRoom(roomCode)
    if (!cached) {
      setLoading(true)
    }

    // Polling state: realtime is the primary source, polling is only a backstop.
    let disposed = false
    let lastUpdateAt = Date.now()
    let pollTimer: ReturnType<typeof setTimeout> | null = null

    // Load room immediately — single fetch, subscribe() will NOT double-fetch
    const loadRoom = async () => {
      try {
        const initialRoom = await roomManager.getRoom(roomCode)
        if (initialRoom) {
          setRoom(initialRoom)
          roomRef.current = initialRoom
        }
        setLoading(false)
      } catch (error) {
        setLoading(false)
      }
    }

    loadRoom()

    // Subscribe to updates using Supabase realtime
    // subscribe() does NOT call getRoom() internally — it uses cached data
    let unsubscribe: (() => void) | null = null

    const setupSubscription = async () => {
      try {
        unsubscribe = await roomManager.subscribe(roomCode, (updatedRoom) => {
          const previousRoom = roomRef.current

          // Monotonic merge: never roll back to older progress or status
          if (previousRoom && updatedRoom) {
            const statusOrder = { 'waiting': 0, 'countdown': 1, 'quiz': 2, 'memory': 3, 'finished': 4 }
            const prevOrder = statusOrder[previousRoom.status] || 0
            const nextOrder = statusOrder[updatedRoom.status] || 0

            if (nextOrder < prevOrder) {
              updatedRoom.status = previousRoom.status
              updatedRoom.gameStarted = previousRoom.gameStarted
            }

            if (previousRoom.countdownStartTime && !updatedRoom.countdownStartTime) {
              updatedRoom.countdownStartTime = previousRoom.countdownStartTime
              updatedRoom.countdownDuration = previousRoom.countdownDuration || 10
            }

            if (previousRoom.players && updatedRoom.players) {
              updatedRoom.players = updatedRoom.players.map(newPlayer => {
                const oldPlayer = previousRoom.players?.find(p => p.id === newPlayer.id)
                if (oldPlayer) {
                  return {
                    ...newPlayer,
                    quizScore: Math.max(newPlayer.quizScore || 0, oldPlayer.quizScore || 0),
                    questionsAnswered: Math.max(newPlayer.questionsAnswered || 0, oldPlayer.questionsAnswered || 0),
                    currentQuestion: Math.max(newPlayer.currentQuestion || 0, oldPlayer.currentQuestion || 0),
                    correctAnswers: Math.max(newPlayer.correctAnswers || 0, oldPlayer.correctAnswers || 0),
                    phase: newPlayer.phase || oldPlayer.phase,
                  }
                }
                return newPlayer
              })
            }
          }

          if (hasRoomChanged(previousRoom, updatedRoom)) {
            setRoom(updatedRoom)
            roomRef.current = updatedRoom
            setIsConnected(true)
            lastUpdateAt = Date.now()
          }
        })
      } catch (error) {
        console.error('[useRoom] Error setting up subscription:', error)
      }
    }

    setupSubscription()

    // Failsafe polling — realtime is the primary source, polling is a backstop.
    // While the realtime channel is healthy and recently updated, poll slowly (15s).
    // Only fall back to fast polling (3s) when the channel is disconnected or stale.
    const schedulePoll = (delay: number) => {
      if (disposed) return
      pollTimer = setTimeout(runPoll, delay)
    }

    const runPoll = async () => {
      if (disposed) return

      const realtimeHealthy = roomManager.isChannelConnected()
      const stale = Date.now() - lastUpdateAt > 10000

      // Realtime is flowing — skip this cycle entirely, just reschedule slowly.
      if (realtimeHealthy && !stale) {
        schedulePoll(15000)
        return
      }

      try {
        const polledRoom = await roomManager.getRoom(roomCode)
        lastUpdateAt = Date.now()
        const previousRoom = roomRef.current

        if (polledRoom) {
          // Monotonic merge for polling
          if (previousRoom && polledRoom) {
            const statusOrder = { 'waiting': 0, 'countdown': 1, 'quiz': 2, 'memory': 3, 'finished': 4 }
            const prevOrder = statusOrder[previousRoom.status] || 0
            const nextOrder = statusOrder[polledRoom.status] || 0

            if (nextOrder < prevOrder) {
              polledRoom.status = previousRoom.status
              polledRoom.gameStarted = previousRoom.gameStarted
            }

            if (previousRoom.countdownStartTime && !polledRoom.countdownStartTime) {
              polledRoom.countdownStartTime = previousRoom.countdownStartTime
              polledRoom.countdownDuration = previousRoom.countdownDuration || 10
            }

            if (previousRoom.players) {
              polledRoom.players = polledRoom.players.map(polledPlayer => {
                const currentPlayer = previousRoom.players?.find(p => p.id === polledPlayer.id)
                if (currentPlayer) {
                  return {
                    ...polledPlayer,
                    quizScore: Math.max(polledPlayer.quizScore || 0, currentPlayer.quizScore || 0),
                    questionsAnswered: Math.max(polledPlayer.questionsAnswered || 0, currentPlayer.questionsAnswered || 0),
                    currentQuestion: Math.max(polledPlayer.currentQuestion || 0, currentPlayer.currentQuestion || 0),
                    correctAnswers: Math.max(polledPlayer.correctAnswers || 0, currentPlayer.correctAnswers || 0),
                    phase: polledPlayer.phase || currentPlayer.phase,
                  }
                }
                return polledPlayer
              })
            }
          }

          if (hasRoomChanged(previousRoom, polledRoom)) {
            setRoom(polledRoom)
            roomRef.current = polledRoom
            setIsConnected(true)
          }
        } else if (previousRoom) {
          // Room was deleted — notify subscribers with null
          setRoom(null)
          roomRef.current = null
          setIsConnected(true)
        }
      } catch (err) {
        console.error('[useRoom] Polling error:', err)
      }

      schedulePoll(realtimeHealthy ? 15000 : 3000)
    }

    // Start with a quick check; subsequent cadence adapts based on realtime health.
    schedulePoll(3000)

    // Listen to visibilitychange to fetch latest data on wake up/foreground
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadRoom()
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      disposed = true
      if (pollTimer) clearTimeout(pollTimer)
      if (unsubscribe) unsubscribe()
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [roomCode])

  return { room, setRoom, loading, isConnected }
}
