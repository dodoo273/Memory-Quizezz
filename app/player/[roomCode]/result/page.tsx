"use client"

import { useState, useEffect, useRef, Suspense } from "react"
import { createPortal } from "react-dom"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { Trophy, Users, Home, Star, Medal, BarChart3, RotateCw, CheckCircle, Clock, Maximize2, Minimize2 } from "lucide-react"
import { roomManager } from "@/lib/room-manager"
import { sessionManager } from "@/lib/supabase-session-manager"
import { resolveGameSessionId, STATS_BASE_URL } from "@/lib/game-session"
import { RobustGoogleAvatar } from "@/components/player/robust-google-avatar"
import { useTranslation } from "react-i18next"
import { supabase } from "@/lib/supabase"
import { isPlayersSupabaseConfigured, supabasePlayers, participantsApi } from "@/lib/supabase-players"
import { PageCornerLogos } from "@/components/layout/page-corner-logos"
import { FullscreenButton } from "@/components/guards/fullscreen-button"
import { PageTitle } from '@/components/layout/page-title'
import { PlayerName } from '@/components/player/player-name'
import { getRandomAvatar } from '@/lib/avatar-utils'
import {
  getTotalQuestions,
  sortPlayersForLeaderboard,
} from "@/lib/player-quiz-progress"


interface Player {
  id: string
  nickname: string
  avatar: string
  quizScore?: number
  isHost: boolean
  timeSpent?: number
  questionsAnswered?: number
  correctAnswers?: number
  currentQuestion?: number
  answers?: unknown[]
  joinedAt?: string
}

interface Room {
  code: string
  hostId: string
  players: Player[]
  questions?: unknown[]
  settings: {
    questionCount: number
    totalTimeLimit: number
  }
  status: "waiting" | "countdown" | "quiz" | "memory" | "finished"
  createdAt: string
  startedAt?: string
  gameStarted: boolean
  countdownStartTime?: string
  countdownDuration?: number
}

function ResultPageContent() {
  const { t } = useTranslation()
  const [room, setRoom] = useState<Room | null>(null)

  const remoteLog = (message: string, level = 'info') => {
    console.log(message)
    if (typeof window !== 'undefined') {
      const device = /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 'PHONE' : 'LAPTOP'
      fetch('/api/debug-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: `[${device}] ${message}`, level })
      }).catch(() => {})
    }
  }

  const [loading, setLoading] = useState(true)
  const [playerRanking, setPlayerRanking] = useState<{
    rank: number
    totalScore: number
    player: Player
  } | null>(null)

  useEffect(() => {
    remoteLog(`[ResultPage] State updated: room=${!!room}, playerRanking=${!!playerRanking}, loading=${loading}`)
  }, [room, playerRanking, loading])

  const [error, setError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [showHomeTooltip, setShowHomeTooltip] = useState(false)
  const [showStatTooltip, setShowStatTooltip] = useState(false)
  const [isOpeningStats, setIsOpeningStats] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const isTryOut = searchParams.get('mode') === 'tryout'
  // 🔑 FIX: roomCode berasal dari path /player/[roomCode]/result, bukan query string
  const roomCode = params.roomCode as string

  // Exit fullscreen when result page mounts — quiz is over
  useEffect(() => {
    const exitFs = async () => {
      try {
        const isFs = !!(
          document.fullscreenElement ||
          (document as any).webkitFullscreenElement ||
          (document as any).mozFullScreenElement ||
          (document as any).msFullscreenElement
        )
        if (!isFs) return

        if (document.exitFullscreen) {
          await document.exitFullscreen()
        } else if ((document as any).webkitExitFullscreen) {
          (document as any).webkitExitFullscreen()
        } else if ((document as any).mozCancelFullScreen) {
          (document as any).mozCancelFullScreen()
        } else if ((document as any).msExitFullscreen) {
          (document as any).msExitFullscreen()
        }
      } catch (err) {
        console.warn("[ResultPage] Failed to exit fullscreen:", err)
      }
    }
    exitFs()
  }, [])

  // 🚀 PROFESSIONAL RETRY SYSTEM: Increase to 10 attempts for slow syncs
  const fetchRoom = async (attempt = 1, maxAttempts = 10) => {
    try {
      if (!roomCode) {
        setError(t('result.roomCodeNotFound'))
        return
      }

      const roomData = await roomManager.getRoom(roomCode)

      if (roomData) {
        setRoom(roomData)

        // Find current player
        let player = null

        // Tryout mode: host plays solo, get data from currentHost localStorage
        if (isTryOut && typeof window !== 'undefined') {
          try {
            const rawHost = localStorage.getItem('currentHost')
            if (rawHost) {
              const hostInfo = JSON.parse(rawHost)
              const hostId = hostInfo.hostId
              // Find host in room players, or create a virtual player entry
              const hostInRoom = roomData.players.find(p => p.id === hostId || p.isHost)
              if (hostInRoom) {
                player = hostInRoom
              } else {
                // Use local quiz progress for scoring
                const localProgress = localStorage.getItem(`quiz-progress-${roomCode}`)
                const progress = localProgress ? JSON.parse(localProgress) : null
                player = {
                  id: hostId,
                  nickname: 'Host',
                  avatar: getRandomAvatar(),
                  quizScore: progress?.quizScore || 0,
                  isHost: true,
                  timeSpent: progress?.timeSpent || 0,
                  questionsAnswered: progress?.questionsAnswered || 0,
                }
              }
            }
          } catch {
            // ignore
          }
        }

        if (!player) {
          const storedSessionId = sessionManager.getSessionIdFromStorage()
          if (storedSessionId) {
            try {
              const sessionData = await sessionManager.getSessionData(storedSessionId)
              console.log("[ResultPage] sessionData:", sessionData)
              console.log("[ResultPage] sessionData.id (ULID):", sessionData?.id)

              if (sessionData && sessionData.user_type === 'player') {
                player = sessionData.user_data

                // Healer: jika data session belum punya avatar/nickname (misal join via link/QR),
                // fallback ke localStorage currentPlayer yang berisi pilihan avatar & display name
                if (typeof window !== 'undefined') {
                  try {
                    const raw = localStorage.getItem('currentPlayer')
                    if (raw) {
                      const cp = JSON.parse(raw)
                      if (cp && cp.id && cp.id === player?.id) {
                        player = {
                          ...player,
                          nickname: player?.nickname || cp.nickname,
                          avatar: player?.avatar || cp.avatar,
                        }
                      }
                    }
                  } catch {
                    // ignore
                  }
                }
              }

            } catch (error) {
              console.warn("Error getting session data:", error)
            }
          }

          if (!player && typeof window !== 'undefined') {
            const playerData = localStorage.getItem("currentPlayer")
            if (playerData) {
              player = JSON.parse(playerData)
            }
          }
        }

        if (player) {
          let allPlayers = isTryOut
            ? [...roomData.players]
            : roomData.players.filter(p => !p.isHost)

          // Pemain yang selesai duluan bisa sampai ke /result sebelum baris mereka muncul di getRoom — gabung snapshot lokal
          let finishSnap: {
            at?: number
            id: string
            nickname: string
            avatar: string
            quizScore: number
            questionsAnswered: number
            timeSpent?: number
            joinedAt?: string
          } | null = null
          let localProgress: { quizScore?: number; questionsAnswered?: number; timeSpent?: number } | null = null

          try {
            const raw = typeof window !== 'undefined'
              ? localStorage.getItem(`quiz-last-result-${roomCode}`)
              : null
            if (raw) finishSnap = JSON.parse(raw)
          } catch {
            finishSnap = null
          }

          try {
            const rawProgress = typeof window !== 'undefined'
              ? localStorage.getItem(`quiz-progress-${roomCode}`)
              : null
            if (rawProgress) localProgress = JSON.parse(rawProgress)
          } catch {
            localProgress = null
          }

          if (
            finishSnap &&
            finishSnap.id === player.id &&
            !allPlayers.some((p) => p.id === finishSnap!.id)
          ) {
            allPlayers = [
              ...allPlayers,
              {
                id: finishSnap.id,
                nickname: finishSnap.nickname || player.nickname || 'Player',
                avatar: finishSnap.avatar || player.avatar || getRandomAvatar(),
                quizScore: finishSnap.quizScore ?? 0,
                isHost: false,
                // Use real elapsed time from snapshot — never 0 — to keep sort deterministic
                timeSpent: finishSnap.timeSpent ?? 0,
                questionsAnswered: finishSnap.questionsAnswered ?? 0,
                // Use real room-join timestamp from snapshot — never new Date() — to keep sort deterministic
                joinedAt: finishSnap.joinedAt || new Date(finishSnap.at ?? Date.now()).toISOString(),
                isReady: true
              }
            ]
          }

          const sortedPlayers = sortPlayersForLeaderboard(allPlayers, roomData)

          const playerIndex = sortedPlayers.findIndex(p =>
            p.id === player.id ||
            (p.nickname && player.nickname && p.nickname.trim().toLowerCase() === player.nickname.trim().toLowerCase())
          )
          if (playerIndex !== -1) {
            const playerObj = sortedPlayers[playerIndex]
            const adjustedQuizScore = localProgress?.quizScore != null && localProgress.quizScore > (playerObj.quizScore || 0)
              ? localProgress.quizScore
              : (playerObj.quizScore || 0)
            const adjustedTimeSpent = localProgress?.timeSpent != null
              ? localProgress.timeSpent
              : playerObj.timeSpent
            const playerWithCorrectAvatar = {
              ...playerObj,
              avatar: player.avatar || playerObj.avatar,
              quizScore: adjustedQuizScore,
              timeSpent: adjustedTimeSpent
            }

            setError(null)
            setPlayerRanking({
              rank: playerIndex + 1,
              totalScore: adjustedQuizScore,
              player: playerWithCorrectAvatar
            })
            try {
              if (typeof window !== 'undefined' && roomCode) {
                localStorage.removeItem(`quiz-last-result-${roomCode}`)
                if (localProgress) {
                  localStorage.removeItem(`quiz-progress-${roomCode}`)
                }
              }
            } catch {
              // ignore
            }
          } else if (localProgress) {
            // If room data is still syncing, show the player's local progress
            allPlayers = [
              ...allPlayers,
              {
                id: player.id || `local-${player.nickname}`,
                nickname: player.nickname || 'Player',
                avatar: player.avatar || getRandomAvatar(),
                quizScore: localProgress.quizScore || 0,
                isHost: false,
                timeSpent: localProgress.timeSpent || 0,
                questionsAnswered: localProgress.questionsAnswered || 0,
                joinedAt: new Date().toISOString(),
                isReady: true
              }
            ]
            const fallbackSortedPlayers = sortPlayersForLeaderboard(allPlayers, roomData)
            const fallbackIndex = fallbackSortedPlayers.findIndex(p => p.id === (player.id || `local-${player.nickname}`))
            if (fallbackIndex !== -1) {
              const playerObj = fallbackSortedPlayers[fallbackIndex]
              setError(null)
              setPlayerRanking({
                rank: fallbackIndex + 1,
                totalScore: playerObj.quizScore || 0,
                player: playerObj
              })
              try {
                if (typeof window !== 'undefined' && roomCode) {
                  localStorage.removeItem(`quiz-progress-${roomCode}`)
                }
              } catch {
                // ignore
              }
              return
            }
          } else {
            // Player tidak ditemukan di room, coba lagi dengan pesan syncing
            if (attempt < maxAttempts) {
              setError(t('result.syncingProgress', { attempt, maxAttempts }))
              setTimeout(() => fetchRoom(attempt + 1), 1500)
            } else {
              setError(roomData.status !== "finished" ? t('result.calculatingRank') : t('result.playerDataNotFound'))
            }
          }
        } else {
          setError(t('result.noPlayerSession'))
        }
      } else {
        // Room not found, could be syncing or already deleted
        if (attempt < maxAttempts) {
          setError(t('result.connectingToServer', { attempt, maxAttempts }))
          setTimeout(() => fetchRoom(attempt + 1), 1500)
        } else {
          setError(t('result.roomNotFound'))
        }
      }
    } catch (error) {
      console.error("Error fetching room:", error)
      if (attempt < maxAttempts) {
        setTimeout(() => fetchRoom(attempt + 1), 1000 * attempt)
      } else {
        setError(t('result.failedToLoad'))
      }
    } finally {
      if (attempt === 1) {
        setLoading(false)
      }
    }
  }

  // Ref agar polling selalu memakai fetchRoom terbaru (hindari stale closure)
  const fetchRoomRef = useRef(fetchRoom)
  fetchRoomRef.current = fetchRoom

  // 🚀 POLLING BACKSTOP: pastikan status "finished" & skor akhir benar-benar sampai
  // walau realtime (postgres_changes) atau broadcast game-ended gagal/terlewat.
  // Berhenti setelah room berstatus finished.
  useEffect(() => {
    if (!roomCode) return
    if (room?.status === "finished") return

    remoteLog(`[ResultPage] Polling backstop aktif (status=${room?.status ?? 'null'})`)
    const interval = setInterval(() => {
      void fetchRoomRef.current()
    }, 4000)

    return () => clearInterval(interval)
  }, [roomCode, room?.status])

  // Tandai transisi ke finished untuk diagnosa (hanya sekali per sesi)
  const seenFinishedRef = useRef(false)
  useEffect(() => {
    if (room?.status === "finished" && !seenFinishedRef.current) {
      seenFinishedRef.current = true
      remoteLog(`[ResultPage] ✅ Game finished terdeteksi — rank=${playerRanking?.rank ?? '-'}, score=${playerRanking?.totalScore ?? '-'}`)
    }
  }, [room?.status, playerRanking])

  // Broadcast phase update to FINISHED when result page loads
  useEffect(() => {
    let activePlayerId = null
    let activePlayerName = ""
    try {
      if (typeof window !== 'undefined') {
        if (isTryOut) {
          const rawHost = localStorage.getItem('currentHost')
          if (rawHost) {
            const hostInfo = JSON.parse(rawHost)
            activePlayerId = hostInfo.hostId
            activePlayerName = 'Host'
          }
        } else {
          const cp = localStorage.getItem('currentPlayer')
          if (cp) {
            const parsed = JSON.parse(cp)
            activePlayerId = parsed.id
            activePlayerName = parsed.nickname
          }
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
  }, [roomCode])

  // Listen for game-ended broadcast to trigger rank recalculation
  useEffect(() => {
    if (!roomCode) return

    const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase
    const channel = client.channel(`game-end-${roomCode}`)

    channel
      .on('broadcast', { event: 'game-ended' }, (payload) => {
        remoteLog(`Received game-ended broadcast. Refetching room and ranking...`)
        fetchRoom()
      })
      .subscribe()

    return () => {
      client.removeChannel(channel)
    }
  }, [roomCode])

  useEffect(() => {
    if (!roomCode) {
      // roomCode harusnya selalu ada dari URL path /player/[roomCode]/result
      console.error('[ResultPage] roomCode tidak ditemukan di URL params')
      router.push("/")
      return
    }

    let unsubscribe: (() => void) | null = null

    const startSubscription = async () => {
      try {
        // Initial fetch to get auth data / session ID
        await fetchRoom()

        // Subscribe to real-time updates!
        const unsub = await roomManager.subscribe(roomCode, (updatedRoom) => {
          if (updatedRoom) {
            setRoom(updatedRoom)

            // Find current player
            let player = null
            if (typeof window !== 'undefined') {
              const playerData = localStorage.getItem("currentPlayer")
              if (playerData) {
                player = JSON.parse(playerData)
              }
            }

            if (player) {
              const allPlayers = updatedRoom.players.filter(p => !p.isHost)

              const sortedPlayers = sortPlayersForLeaderboard(allPlayers, updatedRoom)

              const playerIndex = sortedPlayers.findIndex(p =>
                p.id === player.id ||
                (p.nickname && player.nickname && p.nickname.trim().toLowerCase() === player.nickname.trim().toLowerCase())
              )

              if (playerIndex !== -1) {
                const playerObj = sortedPlayers[playerIndex]

                // anti-overwrite: jika room sudah finished, lakukan pemulihan nilai secara monotonik (mencegah downgrade score/correct & menerima duration valid)
                setPlayerRanking((prev) => {
                  if (prev?.player && updatedRoom?.status === 'finished') {
                    const prevCorrect = prev.player.correctAnswers ?? -1
                    const nextCorrect = playerObj.correctAnswers ?? -1
                    const prevScore = prev.totalScore ?? 0
                    const nextScore = playerObj.quizScore ?? 0
                    const prevDuration = prev.player.timeSpent ?? 0
                    const nextDuration = playerObj.timeSpent ?? 0

                    // Resolusi Monotonik: Pertahankan nilai tertinggi untuk skor/jawaban benar, dan terima durasi baru yang valid (> 0)
                    const resolvedScore = Math.max(prevScore, nextScore)
                    const resolvedCorrect = (nextCorrect >= 0) ? Math.max(prevCorrect, nextCorrect) : prevCorrect
                    const resolvedDuration = (nextDuration > 0) ? nextDuration : prevDuration

                    const resolvedPlayerObj = {
                      ...playerObj,
                      quizScore: resolvedScore,
                      correctAnswers: resolvedCorrect > -1 ? resolvedCorrect : playerObj.correctAnswers,
                      timeSpent: resolvedDuration
                    }

                    return {
                      rank: playerIndex + 1,
                      totalScore: resolvedScore,
                      player: resolvedPlayerObj
                    }
                  }

                  return {
                    rank: playerIndex + 1,
                    totalScore: playerObj.quizScore || 0,
                    player: playerObj
                  }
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
  }, [roomCode, router, retryCount])

  // ✅ Fungsi untuk membuka statistik player - VERSION FIX
  const openPlayerStatistics = async () => {
    if (isOpeningStats) return
    setIsOpeningStats(true)
    console.log("[ResultPage] Opening statistics")
    console.log("[ResultPage] roomCode (PIN):", roomCode)

    const timeoutMs = 2_000 // Kurangi timeout maksimal menjadi 2 detik agar terasa lebih instan
    const pollIntervalMs = 500
    const start = Date.now()

    const waitUntilStatsReady = async (sessionIdToWait: string) => {
      // Poll DB yang sesuai dengan format id hasil resolve:
      // UUID → Supabase A (game_sessions) = sumber data halaman statistik (primary).
      // XID → Supabase B (sessions) = fallback bila Supabase A tidak punya row.
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionIdToWait)
      const pollGameSessions = isUuid || !isPlayersSupabaseConfigured()

      while (Date.now() - start < timeoutMs) {
        try {
          if (pollGameSessions) {
            // 🚀 PRIMARY: poll Supabase A (game_sessions) — id UUID
            const { data, error } = await supabase
              .from('game_sessions')
              .select('id,status,responses,participants,ended_at')
              .eq('id', sessionIdToWait)
              .maybeSingle()

            if (error) {
              console.warn("[ResultPage] Poll stats ready - supabase error:", error)
            } else if (data) {
              const isFinished = data.status === 'finished'
              if (!isFinished) {
                await new Promise((res) => setTimeout(res, pollIntervalMs))
                continue
              }

              // Sinkronisasi final pada backend akan mengisi array `responses`.
              // Jika responses sudah memiliki elemen, berarti sync selesai.
              const responses = Array.isArray(data.responses) ? data.responses : []
              
              if (responses.length > 0) {
                return true
              }
            }
          } else {
            // ⚠️ FALLBACK: poll Supabase B (sessions) — id XID
            const { data, error } = await supabasePlayers
              .from('sessions')
              .select('id,status,started_at,ended_at')
              .eq('id', sessionIdToWait)
              .maybeSingle()

            if (error) {
              console.warn("[ResultPage] Poll stats ready - players db error:", error)
            } else if (data) {
              const isFinished = data.status === 'finished'
              if (isFinished) return true
            }
          }
        } catch (e) {
          console.warn("[ResultPage] Poll stats ready exception:", e)
        }

        await new Promise((res) => setTimeout(res, pollIntervalMs))
      }

      return false
    }

    if (!roomCode) {
      alert(t('result.noRoomCode'))
      return
    }

    // 🔥 Resolve session id asli (Supabase A game_sessions UUID) yang menyimpan
    // quiz_detail/responses untuk halaman statistik — BUKAN game pin, BUKAN XID Supabase B.
    const gameSessionId = await resolveGameSessionId(roomCode)

    if (!gameSessionId) {
      console.warn("[ResultPage] ❌ No game session found for room:", roomCode)
      alert(t('result.sessionNotFound', { roomCode }))
      setIsOpeningStats(false)
      return
    }

    console.log("[ResultPage] ✅ Resolved game session ID:", gameSessionId)
    await waitUntilStatsReady(gameSessionId)
    window.open(`${STATS_BASE_URL}/${gameSessionId}`, '_blank')
    setIsOpeningStats(false)
  }

  // Auto exit fullscreen when reaching result page (for mobile players)
  useEffect(() => {
    const exitFullscreenOnMobile = async () => {
      try {
        if (typeof window === 'undefined') return
        const isMobile = window.innerWidth < 768
        if (!isMobile) return

        const isFullscreen = !!(
          document.fullscreenElement ||
          (document as any).webkitFullscreenElement ||
          (document as any).mozFullScreenElement ||
          (document as any).msFullscreenElement
        )
        if (!isFullscreen) return

        if (document.exitFullscreen) {
          await document.exitFullscreen()
        } else if ((document as any).webkitExitFullscreen) {
          (document as any).webkitExitFullscreen()
        } else if ((document as any).mozCancelFullScreen) {
          (document as any).mozCancelFullScreen()
        } else if ((document as any).msExitFullscreen) {
          (document as any).msExitFullscreen()
        }
      } catch (err) {
        console.warn('[Result] Failed to exit fullscreen:', err)
      }
    }

    exitFullscreenOnMobile()
  }, [])

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isActive = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      )
      setIsFullscreen(isActive)
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
    document.addEventListener('mozfullscreenchange', handleFullscreenChange)
    document.addEventListener('MSFullscreenChange', handleFullscreenChange)

    handleFullscreenChange()

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange)
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange)
    }
  }, [])

  const toggleFullscreen = async () => {
    try {
      const doc = document.documentElement as any
      const isActive = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      )

      if (!isActive) {
        if (doc.requestFullscreen) {
          await doc.requestFullscreen()
        } else if (doc.webkitRequestFullscreen) {
          doc.webkitRequestFullscreen()
        } else if (doc.mozRequestFullScreen) {
          doc.mozRequestFullScreen()
        } else if (doc.msRequestFullscreen) {
          doc.msRequestFullscreen()
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen()
        } else if ((document as any).webkitExitFullscreen) {
          (document as any).webkitExitFullscreen()
        } else if ((document as any).mozCancelFullScreen) {
          (document as any).mozCancelFullScreen()
        } else if ((document as any).msExitFullscreen) {
          (document as any).msExitFullscreen()
        }
      }
    } catch (error) {
      console.error("Error toggling fullscreen:", error)
    }
  }

  // Add retry button if error
  if (error) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen px-4">
          <div className="bg-linear-to-br from-red-500/20 to-orange-500/20 border-2 border-white/30 rounded-lg p-8 text-center max-w-md">
            <div className="w-16 h-16 bg-red-400 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-white text-2xl">⚠️</span>
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('common.error')}</h2>
            <p className="text-red-200 mb-4">{error}</p>
            <button
              onClick={() => {
                setLoading(true)
                setError(null)
                setRetryCount(prev => prev + 1)
              }}
              className="bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 border-2 border-white/30 rounded-lg px-6 py-3 text-white font-bold transition-all duration-300"
            >
              {t('common.tryAgain')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>

        <div className="absolute inset-0 opacity-10">
          <div className="scanlines"></div>
        </div>

        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Trophy className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('result.loadingResults')}</h2>
            <p className="text-sm text-blue-200">{t('result.calculatingScore')}</p>
          </div>
        </div>
      </div>
    )
  }

  if (!room || !playerRanking) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <h2 className="text-xl font-bold text-white mb-2">{t('result.resultsNotFound')}</h2>
            <p className="text-sm text-red-200">{t('result.redirectingToHome')}</p>
          </div>
        </div>
      </div>
    )
  }

  // Get rank display
  const getRankDisplay = (rank: number) => {
    if (room?.status !== "finished") {
      return {
        text: t('result.calculatingRank') || "Calculating Rank...",
        icon: "?",
        color: "from-slate-400 to-slate-500",
        borderColor: "border-slate-400/50",
        glowColor: "shadow-slate-400/20",
        badgeClass: "bg-gradient-to-r from-slate-500 to-slate-600 border-dashed animate-pulse"
      }
    }
    if (rank === 1) {
      return {
        text: t('result.champion'),
        icon: "#1",
        color: "from-amber-400 to-yellow-500",
        borderColor: "border-amber-400/60",
        glowColor: "shadow-amber-400/30",
        badgeClass: "bg-gradient-to-r from-amber-500 to-yellow-500"
      }
    }
    if (rank === 2) {
      return {
        text: t('result.secondPlace'),
        icon: "#2",
        color: "from-slate-300 to-slate-400",
        borderColor: "border-slate-400/50",
        glowColor: "shadow-slate-300/20",
        badgeClass: "bg-gradient-to-r from-slate-400 to-slate-500"
      }
    }
    if (rank === 3) {
      return {
        text: t('result.thirdPlace'),
        icon: "#3",
        color: "from-orange-500 to-amber-600",
        borderColor: "border-orange-500/50",
        glowColor: "shadow-orange-500/25",
        badgeClass: "bg-gradient-to-r from-orange-500 to-amber-600"
      }
    }
    return {
      icon: `#${rank}`,
      color: "from-cyan-400 to-blue-500",
      borderColor: "border-cyan-400/50",
      glowColor: "shadow-cyan-400/20",
      badgeClass: "bg-gradient-to-r from-cyan-500 to-blue-500"
    }
  }

  const rankDisplay = getRankDisplay(playerRanking.rank)

  // Calculate stats - PERBAIKAN
  const totalQuestions = getTotalQuestions(room)

  // Gunakan sumber yang paling deterministik untuk correctCount
  // (di DB seharusnya sudah tersimpan di field correctAnswers)
  const totalQuestionsCount = totalQuestions

  const playerCorrectAnswers = playerRanking.player.correctAnswers
  const correctCount = typeof playerCorrectAnswers === 'number'
    ? Math.max(0, Math.min(totalQuestionsCount, playerCorrectAnswers))
    : (() => {
      // fallback: jika correctAnswers belum ada, gunakan heuristic lama berbasis quizScore (persentase 0-100)
      const playerScore = playerRanking.player.quizScore ?? 0
      if (totalQuestionsCount <= 0) return 0
      if (playerScore > totalQuestionsCount) {
        return Math.max(0, Math.min(totalQuestionsCount, Math.round((playerScore / 100) * totalQuestionsCount)))
      }
      return Math.max(0, Math.min(totalQuestionsCount, playerScore))
    })()


  const formattedTime = playerRanking.player.timeSpent !== undefined
    ? `${Math.floor(playerRanking.player.timeSpent / 60).toString().padStart(2, '0')}:${(playerRanking.player.timeSpent % 60).toString().padStart(2, '0')}`
    : "00:00"

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      {/* Pixel Grid Background */}
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>

      {/* Retro Scanlines */}
      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      {/* Animated Background Elements */}
      <div className="absolute inset-0 overflow-hidden">
        <PixelBackgroundElements />
        <div className="absolute top-20 left-10 w-32 h-32 opacity-20 animate-float">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-blue-400 to-purple-400 blur-xl"></div>
        </div>
        <div className="absolute top-40 right-20 w-24 h-24 opacity-30 animate-float-delayed">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-400 blur-lg"></div>
        </div>
        <div className="absolute bottom-32 left-1/4 w-40 h-40 opacity-25 animate-float-slow">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-purple-400 to-pink-400 blur-2xl"></div>
        </div>
        <div className="absolute bottom-20 right-1/3 w-28 h-28 opacity-35 animate-float-delayed-slow">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-green-400 to-cyan-400 blur-xl"></div>
        </div>

        <svg className="absolute inset-0 w-full h-full opacity-20" viewBox="0 0 1000 1000">
          <defs>
            <linearGradient id="neuralGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3b82f6" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
          <g className="animate-pulse">
            <line x1="100" y1="200" x2="300" y2="150" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="300" y1="150" x2="500" y2="300" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="500" y1="300" x2="700" y2="250" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="200" y1="400" x2="400" y2="350" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="400" y1="350" x2="600" y2="500" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="600" y1="500" x2="800" y2="450" stroke="url(#neuralGradient)" strokeWidth="2" />
            <circle cx="100" cy="200" r="4" fill="#3b82f6" className="animate-ping" />
            <circle cx="300" cy="150" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '0.5s' }} />
            <circle cx="500" cy="300" r="4" fill="#06b6d4" className="animate-ping" style={{ animationDelay: '1s' }} />
            <circle cx="700" cy="250" r="4" fill="#3b82f6" className="animate-ping" style={{ animationDelay: '1.5s' }} />
            <circle cx="200" cy="400" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '2s' }} />
            <circle cx="400" cy="350" r="4" fill="#06b6d4" className="animate-ping" style={{ animationDelay: '2.5s' }} />
            <circle cx="600" cy="500" r="4" fill="#3b82f6" className="animate-ping" style={{ animationDelay: '3s' }} />
            <circle cx="800" cy="450" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '3.5s' }} />
          </g>
        </svg>
      </div>

      {/* ==================== FLOATING BUTTON LEFT SIDE (Back to Home) - TAMPIL DI SEMUA DEVICE ==================== */}
      {typeof window !== 'undefined' && createPortal(
        <div className="hidden lg:flex lg:fixed lg:left-3 lg:top-1/2 lg:-translate-y-1/2 lg:z-[99999] lg:flex-col lg:gap-3 sm:gap-4">
          <div className="relative group">
            <button
              onClick={() => router.push("/")}
              onMouseEnter={() => setShowHomeTooltip(true)}
              onMouseLeave={() => setShowHomeTooltip(false)}
              className="flex h-8 w-8 items-center justify-center transition-all hover:scale-110 active:translate-x-0.5 active:translate-y-0.5 sm:h-11 sm:w-11 md:h-12 md:w-12"
              style={{
                background: '#8b5cf6',
                border: '2px solid black',
                borderRadius: '0px',
                boxShadow: `3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)`,
                imageRendering: 'pixelated',
              }}
            >
              <Home className="h-3.5 w-3.5 text-white transition-transform duration-300 group-hover:rotate-12 sm:h-4 sm:w-4 md:h-5 md:w-5" />
            </button>
            {showHomeTooltip && (
              <div className="absolute left-full ml-2 sm:ml-3 top-1/2 -translate-y-1/2 whitespace-nowrap">
                <div className="relative bg-black text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border-2 border-black shadow-lg">
                  {t('result.backToHome')}
                  <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent border-r-[8px] border-r-black"></div>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ==================== STATISTICS BUTTON (RIGHT SIDE) - TAMPIL DI SEMUA DEVICE ==================== */}
      {typeof window !== 'undefined' && createPortal(
        <div className="hidden lg:block lg:fixed lg:right-3 lg:top-1/2 lg:-translate-y-1/2 lg:z-[99999]">
          <div className="relative group">
            <button
              onClick={() => {
                // Disable stats access until game fully finished to prevent "skipped"/partial data
                if (room?.status !== 'finished') return
                void openPlayerStatistics()
              }}
              onMouseEnter={() => setShowStatTooltip(true)}
              onMouseLeave={() => setShowStatTooltip(false)}
              disabled={room?.status !== 'finished' || isOpeningStats}
              className="flex h-8 w-8 items-center justify-center transition-all hover:scale-110 active:translate-x-0.5 active:translate-y-0.5 sm:h-11 sm:w-11 md:h-12 md:w-12 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                background: '#ec4899',
                border: '2px solid black',
                borderRadius: '0px',
                boxShadow: `3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)`,
                imageRendering: 'pixelated',
              }}
            >
              {isOpeningStats ? (
                <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <BarChart3 className="h-3.5 w-3.5 text-white sm:h-4 sm:w-4 md:h-5 md:w-5" />
              )}
            </button>
            {showStatTooltip && (
              <div className="absolute right-full mr-2 sm:mr-3 top-1/2 -translate-y-1/2 whitespace-nowrap">
                <div className="relative bg-black text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border-2 border-black shadow-lg">
                  {t('leaderboard.statistics')}
                  <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent border-l-[8px] border-l-black"></div>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      <PageCornerLogos />

      <div className="relative z-10 container mx-auto px-4 py-8 mt-1">

        {/* Player Result Card */}
        <div className="max-w-md mx-auto mb-6 p-10">
          <div className="bg-gradient-to-br from-slate-800/35 to-slate-900/45 backdrop-blur-xl border-2 border-slate-400/25 rounded-lg p-6 pixel-lobby-card text-center relative shadow-2xl">
            <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/8 to-blue-400/8 rounded-lg blur-xl -z-10"></div>
            <div className="absolute inset-0 bg-gradient-to-t from-white/5 to-transparent rounded-lg"></div>

            {/* Player Avatar with Glow */}
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-3 border-slate-300/50 overflow-hidden mx-auto mb-4 relative shadow-lg">
              <div className="absolute inset-0 bg-gradient-to-r from-cyan-400/25 to-blue-400/25 rounded-full blur-lg"></div>
              <div className="absolute inset-0 ring-1 ring-white/20 rounded-full"></div>
              {/^https?:\/\//.test(playerRanking.player.avatar) ? (
                <RobustGoogleAvatar
                  avatarUrl={playerRanking.player.avatar}
                  alt={`${playerRanking.player.nickname}'s avatar`}
                  width={96}
                  height={96}
                  className="w-full h-full relative z-10"
                />
              ) : (
                <img
                  src={playerRanking.player.avatar}
                  alt={`${playerRanking.player.nickname}'s avatar`}
                  className="w-full h-full object-cover relative z-10"
                  onError={(e) => {
                    e.currentTarget.src = getRandomAvatar()
                  }}
                />
              )}
            </div>

            {/* Player Name */}
            <div className="mb-3 drop-shadow-lg w-full px-2 flex justify-center items-center">
              <PlayerName
                name={playerRanking.player.nickname}
                className="text-xl sm:text-2xl font-bold leading-tight text-white text-center block truncate w-full"
                uppercase={false}
              />
            </div>

          </div>
        </div>

        {/* Stats Cards Grid */}
        <div className="max-w-3xl mx-auto mb-8 ">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 -mt-10">

            {/* Card 4: Rank */}
            <div className="bg-gradient-to-br from-purple-500/20 to-pink-600/20 backdrop-blur-sm border border-purple-400/30 rounded-lg pt-4 pb-5 px-3 sm:pt-5 sm:pb-6 sm:px-4 text-center transition-all hover:scale-105 hover:border-purple-400/60 flex flex-col justify-between items-center h-full min-h-[140px] sm:min-h-[160px]">
              <div className="flex flex-col items-center w-full">
                <div className="flex items-center justify-center mb-2">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 bg-purple-500/30 rounded-full flex items-center justify-center">
                    <Medal className="w-4 h-4 sm:w-5 sm:h-5 text-purple-300" />
                  </div>
                </div>
                <div className="text-xl sm:text-2xl md:text-3xl font-bold text-purple-300">
                  {room?.status === "finished" ? `#${playerRanking.rank}` : "?"}
                </div>
              </div>
              <p className="text-[10px] sm:text-xs text-purple-200/80 uppercase mt-2 tracking-wider w-full text-center">
                {t('leaderboard.rank')}
              </p>
            </div>

            {/* Card 2: Score */}
            <div className="bg-gradient-to-br from-yellow-500/20 to-amber-600/20 backdrop-blur-sm border border-yellow-400/30 rounded-lg pt-4 pb-5 px-3 sm:pt-5 sm:pb-6 sm:px-4 text-center transition-all hover:scale-105 hover:border-yellow-400/60 flex flex-col justify-between items-center h-full min-h-[140px] sm:min-h-[160px]">
              <div className="flex flex-col items-center w-full">
                <div className="flex items-center justify-center mb-2">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 bg-yellow-500/30 rounded-full flex items-center justify-center">
                    <Star className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-300" />
                  </div>
                </div>
                <div className="text-xl sm:text-2xl md:text-3xl font-bold text-yellow-300">
                  {/* 🔒 SECURITY: skor hanya tampil SETELAH game selesai */}
                  {room?.status === "finished" ? playerRanking.totalScore : "?"}
                </div>
              </div>
              <p className="text-[10px] sm:text-xs text-yellow-200/80 uppercase mt-2 tracking-wider w-full text-center">
                {t('leaderboard.score')}
              </p>
            </div>

            {/* Card 1: Correct Answers / Total Questions */}
            <div className="bg-gradient-to-br from-emerald-500/20 to-green-600/20 backdrop-blur-sm border border-emerald-400/30 rounded-lg pt-4 pb-5 px-3 sm:pt-5 sm:pb-6 sm:px-4 text-center transition-all hover:scale-105 hover:border-emerald-400/60 flex flex-col justify-between items-center h-full min-h-[140px] sm:min-h-[160px]">
              <div className="flex flex-col items-center w-full">
                <div className="flex items-center justify-center mb-2">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 bg-emerald-500/30 rounded-full flex items-center justify-center">
                    <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-300" />
                  </div>
                </div>
                <div className="text-xl sm:text-2xl md:text-3xl font-bold text-emerald-300">
                  {/* 🔒 SECURITY: jumlah benar hanya tampil SETELAH game selesai */}
                  {room?.status === "finished" ? `${correctCount}/${totalQuestions}` : "?"}
                </div>
              </div>
              <p className="text-[10px] sm:text-xs text-emerald-200/80 uppercase mt-2 tracking-wider w-full text-center">
                {t('result.correctAnswers') || 'CORRECT'}
              </p>
            </div>

            {/* Card 3: Time Spent */}
            <div className="bg-gradient-to-br from-cyan-500/20 to-blue-600/20 backdrop-blur-sm border border-cyan-400/30 rounded-lg pt-4 pb-5 px-3 sm:pt-5 sm:pb-6 sm:px-4 text-center transition-all hover:scale-105 hover:border-cyan-400/60 flex flex-col justify-between items-center h-full min-h-[140px] sm:min-h-[160px]">
              <div className="flex flex-col items-center w-full">
                <div className="flex items-center justify-center mb-2">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 bg-cyan-500/30 rounded-full flex items-center justify-center">
                    <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-300" />
                  </div>
                </div>
                <div className="text-xl sm:text-2xl md:text-3xl font-bold text-cyan-300">
                  {formattedTime}
                </div>
              </div>
              <p className="text-[10px] sm:text-xs text-cyan-200/80 uppercase mt-2 tracking-wider w-full text-center">
                {t('result.timeSpent')}
              </p>
            </div>

          </div>
        </div>
      </div>

      {/* Fullscreen Button Component - Bottom Right */}
      <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} className="hidden lg:block" />

      {/* Mobile bottom center control bar */}
      {typeof window !== 'undefined' && createPortal(
        <div className="fixed bottom-4 left-1/2 z-[99999] -translate-x-1/2 flex items-center gap-3 rounded-lg bg-slate-950/80 border border-white/10 p-3 shadow-2xl backdrop-blur-lg lg:hidden">
          <button
            onClick={() => router.push("/")}
            className="flex h-11 w-11 items-center justify-center rounded-sm transition-all hover:scale-110 active:scale-95"
            style={{
              background: '#8b5cf6',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: '3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)',
              imageRendering: 'pixelated',
            }}
            aria-label="Home"
          >
            <Home className="h-4 w-4 text-white" />
          </button>

          <button
            onClick={() => {
              if (room?.status !== 'finished') return
              void openPlayerStatistics()
            }}
            disabled={room?.status !== 'finished'}
            className="flex h-11 w-11 items-center justify-center rounded-sm transition-all hover:scale-110 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:scale-100"
            style={{
              background: '#ec4899',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: '3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)',
              imageRendering: 'pixelated',
            }}
            aria-label="Stats"
          >
            <BarChart3 className="h-4 w-4 text-white" />
          </button>
        </div>,
        document.body
      )}

      <PixelBackgroundElements />
    </div>
  )
}

export default function ResultPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle title={`Result`} />
      <Suspense fallback={
        <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
          <div className="relative z-10 flex items-center justify-center min-h-screen">
            <div className="text-center">
              <div className="w-12 h-12 bg-gradient-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
                <Trophy className="w-6 h-6 text-white" />
              </div>
              <h2 className="text-xl font-bold text-white mb-2">{t('result.loading')}</h2>
              <p className="text-sm text-blue-200">{t('result.preparingResults')}</p>
            </div>
          </div>
        </div>
      }>
        {/* ResultPageContent menggunakan useParams() untuk baca roomCode dari URL path */}
        <ResultPageContent />
      </Suspense>
    </>
  )
}

// Pixel Background Elements Component
function PixelBackgroundElements() {
  return (
    <>
      <div className="absolute top-20 left-10 w-4 h-4 bg-blue-400 animate-float opacity-60"></div>
      <div className="absolute top-40 right-20 w-3 h-3 bg-purple-400 animate-float-delayed opacity-70"></div>
      <div className="absolute bottom-32 left-1/4 w-5 h-5 bg-cyan-400 animate-float-slow opacity-50"></div>
      <div className="absolute bottom-20 right-1/3 w-3 h-3 bg-pink-400 animate-float-delayed-slow opacity-60"></div>
      <div className="absolute top-1/2 left-20 w-4 h-4 bg-green-400 animate-float opacity-40"></div>
      <div className="absolute top-1/3 right-40 w-3 h-3 bg-yellow-400 animate-float-delayed opacity-55"></div>

      <div className="absolute top-60 left-1/3 w-6 h-6 bg-gradient-to-r from-blue-400 to-purple-400 animate-pixel-float opacity-30"></div>
      <div className="absolute bottom-40 right-20 w-8 h-8 bg-gradient-to-r from-cyan-400 to-blue-400 animate-pixel-block-float opacity-25"></div>
      <div className="absolute top-80 right-1/2 w-4 h-4 bg-gradient-to-r from-purple-400 to-pink-400 animate-pixel-float-delayed opacity-35"></div>

      <div className="absolute top-0 left-1/4 w-2 h-2 bg-blue-400 animate-falling opacity-40"></div>
      <div className="absolute top-0 right-1/3 w-2 h-2 bg-purple-400 animate-falling-delayed opacity-30"></div>
      <div className="absolute top-0 left-2/3 w-2 h-2 bg-cyan-400 animate-falling-slow opacity-35"></div>
    </>
  )
}