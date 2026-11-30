"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { roomManager } from "@/lib/room-manager"
import { supabase } from "@/lib/supabase"
import { isPlayersSupabaseConfigured, supabasePlayers } from "@/lib/supabase-players"
import { sortPlayersForLeaderboard } from "@/lib/player-quiz-progress"
import { openPlayerStatistics } from "@/lib/player-stats"
import { exitFullscreen } from "@/lib/fullscreen-utils"
import type { Player, Room, PlayerRanking } from "./types"
import {
  resolvePlayerForResult,
  buildResultRanking,
  readLocalResultData,
  clearLocalResultData,
} from "./player-result-logic"

export function useResultData(roomCode: string, isTryOut: boolean) {
  const router = useRouter()
  const { profile, loading: authLoading } = useAuth()
  const [room, setRoom] = useState<Room | null>(null)
  const [loading, setLoading] = useState(true)
  const [playerRanking, setPlayerRanking] = useState<PlayerRanking | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [isOpeningStats, setIsOpeningStats] = useState(false)

  useEffect(() => {
    exitFullscreen().catch(() => {})
  }, [])

  const fetchRoom = useCallback(async (attempt = 1, maxAttempts = 5) => {
    try {
      if (!roomCode) {
        setError('Kode room tidak ditemukan')
        return
      }

      const roomData = await roomManager.getRoom(roomCode)

      if (roomData) {
        setRoom(roomData)

        const player = await resolvePlayerForResult(roomData, roomCode, isTryOut, profile)

        if (player) {
          const allPlayers = isTryOut
            ? [...roomData.players]
            : roomData.players.filter(p => !p.isHost)

          const { finishSnap, localProgress } = readLocalResultData(roomCode)
          const result = buildResultRanking(allPlayers, roomData, player, finishSnap, localProgress)

          if (result.status === "ranking") {
            setError(null)
            setPlayerRanking(result.ranking)
            clearLocalResultData(roomCode, localProgress != null)
            return
          }

          if (result.usedLocalFallback) {
            return
          }

          if (attempt < maxAttempts) {
            setError(`Menyinkronkan progres... (${attempt}/${maxAttempts})`)
            setTimeout(() => fetchRoom(attempt + 1), 1500)
          } else {
            setError(roomData.status !== "finished" ? 'Menghitung peringkat...' : 'Data pemain tidak ditemukan')
          }
        } else {
          setError('Tidak ada sesi pemain')
        }
      } else {
        if (attempt < maxAttempts) {
          setError(`Menghubungkan ke server... (${attempt}/${maxAttempts})`)
          setTimeout(() => fetchRoom(attempt + 1), 1500)
        } else {
          setError('Room tidak ditemukan')
        }
      }
    } catch (error) {
      console.error("Error fetching room:", error)
      if (attempt < maxAttempts) {
        setTimeout(() => fetchRoom(attempt + 1), 1000 * attempt)
      } else {
        setError('Gagal memuat data')
      }
    } finally {
      if (attempt === 1) {
        setLoading(false)
      }
    }
  }, [roomCode, isTryOut, profile])

  useEffect(() => {
    if (!roomCode) {
      console.error('[ResultPage] roomCode tidak ditemukan di URL params')
      router.push("/")
      return
    }
    if (authLoading) return

    let unsubscribe: (() => void) | null = null

    const startSubscription = async () => {
      try {
        await fetchRoom()

        const unsub = await roomManager.subscribe(roomCode, (updatedRoom) => {
          if (updatedRoom) {
            setRoom(updatedRoom)
            const allPlayers = isTryOut ? [...updatedRoom.players] : updatedRoom.players.filter(p => !p.isHost)
            let player: Player | null = profile?.id
              ? allPlayers.find(p => p.user_id === profile.id || p.profile_id === profile.id || p.id === profile.id) || null
              : null
            if (!player && typeof window !== 'undefined') {
              try {
                const raw = localStorage.getItem("currentPlayer")
                if (raw) player = JSON.parse(raw)
              } catch {}
            }
            if (player) {
              const sortedPlayers = sortPlayersForLeaderboard(allPlayers, updatedRoom)
              const playerIndex = sortedPlayers.findIndex(p =>
                p.id === player!.id ||
                (p.nickname && player!.nickname && p.nickname.trim().toLowerCase() === player!.nickname.trim().toLowerCase())
              )
              if (playerIndex !== -1) {
                const playerObj = sortedPlayers[playerIndex]
                setPlayerRanking({
                  rank: playerIndex + 1,
                  totalScore: playerObj.quizScore ?? 0,
                  player: playerObj,
                })
              }
            }
          }
        })
        unsubscribe = unsub
      } catch (err) {
        console.error("[ResultPage] Subscription failed:", err)
      }
    }

    startSubscription()

    return () => {
      if (unsubscribe) {
        unsubscribe()
      }
    }
  }, [roomCode, fetchRoom, retryCount, router, authLoading, isTryOut, profile])

  useEffect(() => {
    if (!roomCode) return

    const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase
    const channel = client.channel(`game-end-${roomCode}`)

    channel
      .on('broadcast', { event: 'game-ended' }, () => {
        fetchRoom()
      })
      .subscribe()

    return () => {
      client.removeChannel(channel)
    }
  }, [roomCode, fetchRoom])

  useEffect(() => {
    let activePlayerId: string | null = null
    let activePlayerName = ""
    try {
      if (typeof window !== 'undefined') {
        const cp = localStorage.getItem('currentPlayer')
        if (cp) {
          const parsed = JSON.parse(cp)
          activePlayerId = parsed.id
          activePlayerName = parsed.nickname
        } else if (profile?.id) {
          activePlayerId = profile.id
          activePlayerName = profile.nickname || profile.username || "Player"
        }
      }
    } catch (e) { }

    if (!activePlayerId || !roomCode) return

    const sendPhaseUpdate = () => {
      try {
        const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase
        const broadcastChannel = client.channel(`progress-${roomCode}`)
        broadcastChannel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            broadcastChannel.send({
              type: 'broadcast',
              event: 'progress-update',
              payload: {
                playerId: activePlayerId,
                updateData: {
                  nickname: activePlayerName,
                  phase: "FINISHED"
                },
                timestamp: Date.now()
              }
            }).catch(e => console.error('[Result] Error sending phase broadcast:', e))
              .finally(() => {
                client.removeChannel(broadcastChannel)
              })
          }
        })
      } catch (e) {
        console.error('[Result] Phase broadcast fail error:', e)
      }
    }

    sendPhaseUpdate()
  }, [roomCode, isTryOut, profile])

  const openStatistics = useCallback(async () => {
    if (isOpeningStats) return
    setIsOpeningStats(true)
    try {
      await openPlayerStatistics(roomCode, profile?.id)
    } catch (e) {
      console.warn("[ResultPage] Failed to open statistics:", e)
    } finally {
      setIsOpeningStats(false)
    }
  }, [isOpeningStats, roomCode, profile])

  const retry = useCallback(() => {
    setLoading(true)
    setError(null)
    setRetryCount(prev => prev + 1)
  }, [])

  return {
    room,
    loading,
    error,
    playerRanking,
    isOpeningStats,
    retry,
    openStatistics,
  }
}