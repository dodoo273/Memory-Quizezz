"use client"

import { useState, useEffect, Suspense, useRef, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { Users, Trophy, Clock, TrendingUp, TrendingDown, X } from "lucide-react"
import { useRoom } from "@/hooks/use-room"
import { roomManager } from "@/lib/room-manager"
import { getTimerDisplayText } from "@/lib/timer-utils"
import { useSynchronizedTimer } from "@/hooks/use-synchronized-timer"
import { sessionManager } from "@/lib/supabase-session-manager"
import { RobustGoogleAvatar } from "@/components/robust-google-avatar"
import { useTranslation } from "react-i18next"
import { supabasePlayers, isPlayersSupabaseConfigured } from "@/lib/supabase-players"
import { supabase } from "@/lib/supabase"
import { getAnsweredQuestionCount, getTotalQuestions, hasCompletedAllQuizQuestions, isPlayerEliminated, sortPlayersForLeaderboard } from "@/lib/player-quiz-progress"
import { useHostGuard } from "@/lib/host-guard"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos"
import { FullscreenButton } from "@/components/FullscreenButton"
import { PageTitle } from '@/components/PageTitle'
import getDisplayName from '@/lib/display-name'
import PlayerName from '@/components/player-name'
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"
import { AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog"
import { motion, AnimatePresence, LayoutGroup } from "framer-motion"

function MonitorPageContent() {
  const params = useParams()
  const router = useRouter()
  useHostGuard(params.roomCode as string)
  const { t, i18n } = useTranslation()
  const [roomCode, setRoomCode] = useState<string | null>(null)
  const [viewportWidth, setViewportWidth] = useState(0)
  const previousRankingsRef = useRef<{ [key: string]: number }>({})
  const [rankingChanges, setRankingChanges] = useState<{ [key: string]: "up" | "down" | null }>({})
  const [forceRefresh, setForceRefresh] = useState(0)
  const [showTimeWarning, setShowTimeWarning] = useState(false)
  const [timeUpHandled, setTimeUpHandled] = useState(false)
  const [redirecting, setRedirecting] = useState(false)
  const [isHost, setIsHost] = useState(false)
  const [isHostDetected, setIsHostDetected] = useState(false)
  const [lastVerifiedCompletion, setLastVerifiedCompletion] = useState(false)
  const { room, loading } = useRoom(roomCode || "")

  const HOST_COMPLETION_DELAY = 5000
  const finishInProgressRef = useRef(false)
  const isRTL = i18n.language === 'ar' || i18n.language?.startsWith('ar-')
  const shouldCompactEndGameLabel = viewportWidth > 0 && (viewportWidth < 380 || (isRTL && viewportWidth < 430))

  useEffect(() => {
    if (typeof window === 'undefined') return

    const updateViewportWidth = () => setViewportWidth(window.innerWidth)

    updateViewportWidth()
    window.addEventListener('resize', updateViewportWidth)

    return () => window.removeEventListener('resize', updateViewportWidth)
  }, [])

  const finishGame = useCallback(async (reason: string) => {
    if (!roomCode || finishInProgressRef.current) return
    finishInProgressRef.current = true
    setRedirecting(true)

    console.log(`[Monitor] finishGame triggered: ${reason}`)

    const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase
    const gameEndChannel = client.channel(`game-end-${roomCode}`)

    const broadcastPromise = new Promise<void>((resolve) => {
      let timeoutId: NodeJS.Timeout

      const cleanup = () => {
        clearTimeout(timeoutId)
        try { client.removeChannel(gameEndChannel) } catch (e) { }
        resolve()
      }

      // Beri waktu maksimal 800ms untuk broadcast agar tidak menghambat
      timeoutId = setTimeout(cleanup, 800)

      gameEndChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          gameEndChannel.send({
            type: 'broadcast',
            event: 'game-ended',
            payload: { roomCode, timestamp: Date.now() }
          }).finally(cleanup)
        }
      })
    })

    const updatePromise = roomManager.updateGameStatus(roomCode, "finished")
      .catch((error) => console.error(`[Monitor] Error updating game status (${reason}):`, error))

    // Beri batas waktu maksimal 3 detik keseluruhan agar tidak hang
    const maxWaitPromise = new Promise(resolve => setTimeout(resolve, 3000))

    await Promise.race([
      Promise.allSettled([broadcastPromise, updatePromise]),
      maxWaitPromise
    ])

    console.log(`[Monitor] finishGame background tasks completed or timed out: ${reason}`)

    try {
      router.push(`/host/leaderboard?roomCode=${roomCode}`)
    } catch (error) {
      console.error('[Monitor] Redirect error after finishGame:', error)
      try {
        router.replace(`/host/leaderboard?roomCode=${roomCode}`)
      } catch {
        // ignore
      }
    }
  }, [roomCode, router])

  const quizSettings = room ? {
    timeLimit: room.settings.totalTimeLimit,
    questionCount: room.settings.questionCount,
  } : {
    timeLimit: 30,
    questionCount: 10,
  }

  const handleTimeUp = useCallback(async () => {
    if (timeUpHandled || !roomCode) return
    setTimeUpHandled(true)

    console.log('[Monitor] Time up - ending game...')
    void finishGame('timeUp')
  }, [timeUpHandled, roomCode, finishGame])

  const timerState = useSynchronizedTimer(room, quizSettings.timeLimit, handleTimeUp)

  useEffect(() => {
    if (room && room.status !== 'waiting' && room.status !== 'countdown' && timerState.remainingTime !== Number.MAX_SAFE_INTEGER && timerState.remainingTime <= 30 && timerState.remainingTime > 0) {
      setShowTimeWarning(true)
    } else {
      setShowTimeWarning(false)
    }
  }, [timerState.remainingTime, room])

  useEffect(() => {
    if (room && room.status !== 'waiting' && room.status !== 'countdown' && timerState.remainingTime !== Number.MAX_SAFE_INTEGER && timerState.remainingTime <= 0 && !timeUpHandled) {
      setShowTimeWarning(true)
    }
  }, [timerState.remainingTime, timeUpHandled, room])

  useEffect(() => {
    const roomCodeParam = typeof params?.roomCode === "string" ? params.roomCode : Array.isArray(params?.roomCode) ? params.roomCode[0] : null

    const verifyHostAccess = async () => {
      try {
        const sessionId = sessionManager.getSessionIdFromStorage()
        if (sessionId) {
          try {
            const sessionData = await sessionManager.getSessionData(sessionId)
            if (sessionData &&
              sessionData.user_type === 'host' &&
              sessionData.room_code === roomCodeParam) {
              setRoomCode(roomCodeParam)
              setIsHost(true)
              setIsHostDetected(true)
              return
            }
          } catch (error) {
            console.warn("Error verifying host session:", error)
          }
        }

        if (typeof window !== 'undefined') {
          const hostDataStr = localStorage.getItem("currentHost")
          if (hostDataStr) {
            try {
              const hostData = JSON.parse(hostDataStr)
              if (hostData.roomCode === roomCodeParam) {
                setRoomCode(roomCodeParam)
                setIsHost(hostData.isHost || true)
                setIsHostDetected(true)
                return
              }
            } catch (e) {
              console.error("Error parsing host data", e)
            }
          }

          const urlParams = new URLSearchParams(window.location.search)
          const urlHostId = urlParams.get("hostId")
          const savedHostId = sessionStorage.getItem("currentHostId") || localStorage.getItem("currentHostId") || urlHostId

          if (savedHostId && roomCodeParam) {
            console.log(`[Monitor] Auto-healing host session for ${roomCodeParam} with hostId ${savedHostId}`)
            setRoomCode(roomCodeParam)
            setIsHost(true)
            setIsHostDetected(true)
            return
          }
        }

        console.warn(`[Monitor] Unauthorized access attempt for room ${roomCodeParam}`)
        if (roomCodeParam) {
          router.push(`/join`)
        } else {
          router.push("/select-quiz")
        }
      } catch (error) {
        console.error("Error in host verification:", error)
        router.push("/select-quiz")
      }
    }

    verifyHostAccess()
  }, [params, router])

  // Supabase Broadcast listener for cross-device REALTIME progress updates
  useEffect(() => {
    if (!roomCode) return

    let lastUpdateTime = 0
    const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase
    const broadcastChannel = client.channel(`progress-${roomCode}`)

    broadcastChannel.on("broadcast", { event: "progress-update" }, (event) => {
      const payload = event.payload
      const now = Date.now()
      if (now - lastUpdateTime < 50) return
      lastUpdateTime = now

      console.log("[Monitor] 📡 Received broadcast progress:", payload?.playerId, payload?.updateData)

      if (redirecting) return

      roomManager.updateLocalPlayerProgress(roomCode, payload.playerId, {
        nickname: payload.updateData.nickname,
        quizScore: payload.updateData.quizScore,
        questionsAnswered: payload.updateData.questionsAnswered,
        currentQuestion: payload.updateData.currentQuestion,
        correctAnswers: payload.updateData.correctAnswers,
        phase: payload.updateData.phase,
      })

      setForceRefresh((prev) => prev + 1)
    })

    broadcastChannel.subscribe((status) => {
      console.log(`[Monitor] Broadcast channel progress-${roomCode} status:`, status)
    })

    return () => {
      client.removeChannel(broadcastChannel)
    }
  }, [roomCode, redirecting])

  // Listen for Supabase game-ended broadcast
  useEffect(() => {
    if (!roomCode || redirecting) return

    const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase;
    const gameEndChannel = client.channel(`game-end-${roomCode}`)

    gameEndChannel.on('broadcast', { event: 'game-ended' }, (event) => {
      console.log('[Monitor] Received Supabase game-ended broadcast, redirecting to leaderboard')
      setRedirecting(true)
      setLastVerifiedCompletion(true)
      router.push(`/host/leaderboard?roomCode=${roomCode}`)
    }).subscribe()

    return () => {
      client.removeChannel(gameEndChannel)
    }
  }, [roomCode, redirecting])

  // Fallback check every 5 seconds
  useEffect(() => {
    if (!roomCode || redirecting) return

    const checkForFinished = async () => {
      try {
        const currentRoom = await roomManager.getRoom(roomCode)
        if (currentRoom?.status === 'finished' && !redirecting) {
          console.log('[Monitor] Fallback check detected game finished, redirecting...')
          setRedirecting(true)
          setLastVerifiedCompletion(true)
          router.push(`/host/leaderboard?roomCode=${roomCode}`)
        }
      } catch (error) {
        console.error('[Monitor] Error checking for finished:', error)
      }
    }

    const interval = setInterval(checkForFinished, 5000)
    return () => clearInterval(interval)
  }, [roomCode, redirecting])

  // Aggressive polling for player completion
  useEffect(() => {
    if (!roomCode || redirecting || lastVerifiedCompletion) {
      console.log('[Monitor] Polling disabled:', { roomCode, redirecting, lastVerifiedCompletion })
      return
    }

    console.log('[Monitor] 🔄 Starting player completion polling...')

    const checkPlayerCompletion = async () => {
      try {
        const currentRoom = await roomManager.getRoom(roomCode)
        if (!currentRoom) {
          console.log('[Monitor] Polling: Room not found')
          return
        }

        const nonHostPlayers = currentRoom.players.filter(p => !p.isHost)
        const allPlayersCompleted =
          nonHostPlayers.length > 0 &&
          nonHostPlayers.every((player) => hasCompletedAllQuizQuestions(player, currentRoom))

        if (allPlayersCompleted && !redirecting && !lastVerifiedCompletion) {
          console.log('[Monitor] 🎮 Polling detected all players completed! Delaying game end to show 5/5...')

          setLastVerifiedCompletion(true)
          setTimeout(() => {
            setRedirecting(true)
            void finishGame('pollingComplete')
          }, 2000)
        }
      } catch (error) {
        console.error('[Monitor] Error in player completion polling:', error)
      }
    }

    const interval = setInterval(checkPlayerCompletion, 3000)
    checkPlayerCompletion()

    return () => {
      console.log('[Monitor] Stopping player completion polling')
      clearInterval(interval)
    }
  }, [roomCode, redirecting, lastVerifiedCompletion, finishGame])

  useEffect(() => {
    if (room) {
      const players = room.players.filter((p) => !p.isHost)
      const sortedPlayers = sortPlayersForLeaderboard(players, room)

      const newRankings: { [key: string]: number } = {}
      const changes: { [key: string]: "up" | "down" | null } = {}
      const previousRankings = previousRankingsRef.current

      sortedPlayers.forEach((player, index) => {
        const newRank = index + 1
        newRankings[player.id] = newRank
        const oldRank = previousRankings[player.id]

        if (oldRank && oldRank !== newRank) {
          changes[player.id] = oldRank > newRank ? "up" : "down"
        } else {
          changes[player.id] = null
        }
      })

      previousRankingsRef.current = newRankings
      setRankingChanges(changes)

      setTimeout(() => {
        setRankingChanges({})
      }, 3000)
    }
  }, [room, forceRefresh])

  // Monitor room status for redirect
  useEffect(() => {
    if (room && isHost && isHostDetected && room.status === "finished" && !redirecting) {
      setRedirecting(true)

      const redirectToLeaderboard = () => {
        try {
          const url = `/host/leaderboard?roomCode=${roomCode}`
          router.push(url)
        } catch (error) {
          console.error("[Monitor] Error with window.location.href", error)
          try {
            router.replace(`/host/leaderboard?roomCode=${roomCode}`)
          } catch (error2) {
            console.error("[Monitor] Error with window.location.replace", error2)
            router.push(`/host/leaderboard?roomCode=${roomCode}`)
          }
        }
      }

      redirectToLeaderboard()
    }
  }, [room?.status, isHost, isHostDetected, redirecting, roomCode, router])

  // Auto-end game when a player completes
  useEffect(() => {
    if (room && isHost && isHostDetected && !redirecting && !lastVerifiedCompletion) {
      const nonHostPlayers = room.players.filter(p => !p.isHost)
      const totalQuestions = getTotalQuestions(room)

      const allPlayersCompleted = nonHostPlayers.length > 0 && nonHostPlayers.every((player) =>
        hasCompletedAllQuizQuestions(player, room)
      )

      if (allPlayersCompleted) {
        console.log('[Monitor] 🏁 All players completed! Starting final sync...')
        const verifyAndForceFinish = async (attempt = 1, maxAttempts = 3) => {
          if (!roomCode) return
          try {
            const delay = attempt === 1 ? 50 : attempt === 2 ? 100 : 150
            await new Promise(resolve => setTimeout(resolve, delay))

            const verifiedRoom = await roomManager.getRoom(roomCode!)

            if (!verifiedRoom) {
              console.error("[Monitor] Verification failed: room not found")
              if (attempt < maxAttempts) {
                return verifyAndForceFinish(attempt + 1, maxAttempts)
              }
              setRedirecting(false)
              setLastVerifiedCompletion(false)
              return
            }

            const playersToForceFinish = verifiedRoom.players.filter(
              (p) => !p.isHost && !hasCompletedAllQuizQuestions(p, verifiedRoom)
            )

            const forceFinishPromises = playersToForceFinish.map(async (player) => {
              const currentScore = player.quizScore || 0
              return roomManager.markPlayerFinished(
                roomCode!,
                player.id,
                currentScore,
                getAnsweredQuestionCount(player),
                player.correctAnswers
              )
            })

            const results = await Promise.all(forceFinishPromises)
            const allSucceeded = results.every(result => result === true)

            if (!allSucceeded) {
              console.warn("[Monitor] Some force finish updates failed, but continuing...")
            }

            await new Promise(resolve => setTimeout(resolve, 100))
            const finalRoom = await roomManager.getRoom(roomCode!)

            if (!finalRoom) {
              console.error("[Monitor] Could not verify final room state")
              if (attempt < maxAttempts) {
                return verifyAndForceFinish(attempt + 1, maxAttempts)
              }
              setRedirecting(false)
              setLastVerifiedCompletion(false)
              return
            }

            const allCompleted = finalRoom.players
              .filter(p => !p.isHost)
              .every(p => (p.questionsAnswered || 0) >= totalQuestions)

            if (!allCompleted && attempt < maxAttempts) {
              return verifyAndForceFinish(attempt + 1, maxAttempts)
            }

            setLastVerifiedCompletion(true)
            setRedirecting(true)

            console.log('[Monitor] Final verification complete. Ending game...')
            void finishGame('allPlayersCompleted')

          } catch (error) {
            console.error(`[Monitor] Error during force finish attempt ${attempt}:`, error)
            if (attempt < maxAttempts) {
              return verifyAndForceFinish(attempt + 1, maxAttempts)
            }
            setRedirecting(true)
            void finishGame('allPlayersCompletedFallback')
          }
        }

        setLastVerifiedCompletion(true)
        setTimeout(() => {
          setRedirecting(true)
          verifyAndForceFinish()
        }, 2000)
      }
    }
  }, [room, isHost, isHostDetected, redirecting, roomCode, forceRefresh, lastVerifiedCompletion, router])

  // Monitoring completion
  useEffect(() => {
    if (room && isHost && !redirecting) {
      const nonHostPlayers = room.players.filter(p => !p.isHost)
      const totalQuestions = room.settings.questionCount || 10
      const completedCount = nonHostPlayers.filter(p => (p.questionsAnswered || 0) >= totalQuestions).length

      if (room.status === "finished" && !redirecting && roomCode) {
        setRedirecting(true)
        setTimeout(() => {
          try {
            router.push(`/host/leaderboard?roomCode=${roomCode}`)
          } catch (error) {
            router.replace(`/host/leaderboard?roomCode=${roomCode}`)
          }
        }, 100)
      }
    }
  }, [room, isHost, redirecting, lastVerifiedCompletion, roomCode])

  const endGame = async () => {
    if (!roomCode) return

    console.log('[Monitor] End game button clicked...')
    void finishGame('manualEnd')
  }

  if (loading) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="bg-linear-to-br from-blue-500/20 to-purple-500/20 border-2 sm:border-4 border-white/30 rounded-lg p-6 sm:p-8 text-center pixel-lobby-card">
            <div className="text-white text-sm sm:text-base">{t('monitor.loadingHostMonitor')}</div>
          </div>
        </div>
      </div>
    )
  }

  if (!room) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="bg-linear-to-br from-blue-500/20 to-purple-500/20 border-2 sm:border-4 border-white/30 rounded-lg p-6 sm:p-8 text-center pixel-lobby-card">
            <div className="text-white text-sm sm:text-base">{t('monitor.loadingRoom')}</div>
            <div className="text-blue-200 text-xs sm:text-sm mt-2">{t('monitor.connectingGame')}</div>
          </div>
        </div>
      </div>
    )
  }

  const players = room.players.filter((p) => !p.isHost)
  // Sort: completed players first, then by score/time as usual
  const sortedPlayers = [
    ...sortPlayersForLeaderboard(players.filter(p => hasCompletedAllQuizQuestions(p, room)), room),
    ...sortPlayersForLeaderboard(players.filter(p => !hasCompletedAllQuizQuestions(p, room)), room),
  ]

  if (redirecting) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Trophy className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('monitor.gameEnding')}</h2>
            <p className="text-sm text-blue-200">{t('monitor.finalizingScores')}</p>
            <p className="text-xs text-blue-300 mt-2">{t('monitor.redirectingInSeconds')}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <PageTitle title={`Monitor`} />

      <div className="h-[100dvh] lg:h-auto lg:min-h-screen relative overflow-hidden flex flex-col" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>

        <div className="absolute inset-0 opacity-10">
          <div className="scanlines"></div>
        </div>

        <div className="absolute inset-0 overflow-hidden">
          <PixelBackgroundElements />
          <div className="absolute top-20 left-10 w-32 h-32 opacity-20 animate-float">
            <div className="w-full h-full rounded-full bg-linear-to-r from-blue-400 to-purple-400 blur-xl"></div>
          </div>
          <div className="absolute top-40 right-20 w-24 h-24 opacity-30 animate-float-delayed">
            <div className="w-full h-full rounded-full bg-linear-to-r from-cyan-400 to-blue-400 blur-lg"></div>
          </div>
          <div className="absolute bottom-32 left-1/4 w-40 h-40 opacity-25 animate-float-slow">
            <div className="w-full h-full rounded-full bg-linear-to-r from-purple-400 to-pink-400 blur-2xl"></div>
          </div>
          <div className="absolute bottom-20 right-1/3 w-28 h-28 opacity-35 animate-float-delayed-slow">
            <div className="w-full h-full rounded-full bg-linear-to-r from-green-400 to-cyan-400 blur-xl"></div>
          </div>
        </div>

        <PageCornerLogos memoryQuizNoLink />

        <div className={`relative z-10 container mx-auto px-4 py-4 sm:py-8 ${pageCornerLogoContentPadding} flex-1 flex flex-col min-h-0`}>

          {/* ── MOBILE HEADER (hidden on sm+) ── */}
          <div className="sm:hidden mb-4" dir={isRTL ? 'rtl' : 'ltr'}>
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
              <div className="flex h-10 min-w-0 items-center gap-2 rounded-xl border border-blue-500/50 bg-blue-500/20 px-3 shadow-[0_8px_18px_rgba(59,130,246,0.12)]">
                <Users className="h-4 w-4 text-blue-400 shrink-0" />
                <span className="text-blue-400 text-sm font-black pixel-font">{players.length}</span>
              </div>

              {timerState.remainingTime !== Number.MAX_SAFE_INTEGER ? (
                <div className="flex h-10 min-w-0 items-center justify-center rounded-xl border border-white/20 bg-white/10 px-3 text-center shadow-[0_8px_18px_rgba(15,23,42,0.25)]">
                  <div className={`pixel-font text-[0.95rem] sm:text-base font-black tracking-[0.16em] tabular-nums ${showTimeWarning ? 'text-red-400' : 'text-white'} drop-shadow-[2px_2px_0px_rgba(0,0,0,0.45)]`}>
                    {getTimerDisplayText(timerState)}
                  </div>
                </div>
              ) : <div className="flex-1" />}

              <AlertDialog>
                <AlertDialogTrigger className="shrink-0">
                  <div className="flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-red-500/50 bg-red-500/20 px-3 transition-all duration-200 hover:bg-red-500/30 cursor-pointer">
                    <X className="h-4 w-4 text-red-400 shrink-0" strokeWidth={3} />
                    {!shouldCompactEndGameLabel && <span className="text-red-400 text-sm font-black pixel-font">{t('monitor.endGame')}</span>}
                  </div>
                </AlertDialogTrigger>
                <AlertDialogContent className="bg-slate-900 border-2 border-white/20 text-white">
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t('monitor.endGameTitle')}</AlertDialogTitle>
                    <AlertDialogDescription className="text-slate-300">{t('monitor.endGameDescription')}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="bg-slate-800 text-white border-slate-600 hover:bg-slate-700 hover:text-white">{t('monitor.endGameCancel')}</AlertDialogCancel>
                    <AlertDialogAction onClick={endGame} className="bg-red-600 hover:bg-red-700 text-white border-none">{t('monitor.endGameConfirm')}</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>

          {/* ── DESKTOP HEADER (hidden on mobile, flex on sm+) ── */}
          <div className="hidden sm:flex items-center justify-between mb-6 sm:mb-8 gap-4">
            {/* Left: Player Counter — icon + number, h-16 */}
            <div className="h-16 flex items-center justify-center">
              <div className="h-full flex items-center gap-2.5 bg-blue-500/20 border-2 border-blue-500/50 rounded-lg px-5">
                <Users className="w-5 h-5 text-blue-400 shrink-0" />
                <span className="text-blue-400 font-bold text-xl pixel-font">{players.length}</span>
              </div>
            </div>

            {/* Center: Timer — h-16 */}
            <div className="h-16 flex items-center font-mono font-black tracking-wider px-5">
              {timerState.remainingTime !== Number.MAX_SAFE_INTEGER && (
                <span className={`pt-2 font-black text-4xl md:text-5xl lg:text-6xl tabular-nums ${showTimeWarning ? 'text-red-400' : 'text-white'} drop-shadow-[2px_2px_0px_rgba(0,0,0,0.5)]`}>
                  {getTimerDisplayText(timerState)}
                </span>
              )}
            </div>

            {/* Right: End Game — sama seperti Player Counter */}
            <div className="h-16 flex items-center">
              <AlertDialog>
                <AlertDialogTrigger className="h-full">
                  <div className="h-full flex items-center gap-2.5 bg-red-500/20 border-2 border-red-500/50 rounded-lg px-5 hover:bg-red-500/30 transition-all duration-200 cursor-pointer">
                    <div className="w-5 h-5 flex items-center justify-center">
                      <X className="w-5 h-5 text-red-400" strokeWidth={3} />
                    </div>
                    <span className="text-red-400 font-bold text-xl pixel-font">{t('monitor.endGame')}</span>
                  </div>
                </AlertDialogTrigger>
                <AlertDialogContent className="bg-slate-900 border-2 border-white/20 text-white">
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t('monitor.endGameTitle')}</AlertDialogTitle>
                    <AlertDialogDescription className="text-slate-300">{t('monitor.endGameDescription')}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="bg-slate-800 text-white border-slate-600 hover:bg-slate-700 hover:text-white">{t('monitor.endGameCancel')}</AlertDialogCancel>
                    <AlertDialogAction onClick={endGame} className="bg-red-600 hover:bg-red-700 text-white border-none">{t('monitor.endGameConfirm')}</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>

          {showTimeWarning && (
            <div className="mx-auto mb-4 w-full max-w-none rounded-2xl border border-red-500/50 bg-red-500/20 p-3 shadow-lg shadow-red-500/10 animate-pulse sm:mb-6 sm:p-4">
              <div className="flex items-center justify-center gap-2 text-center">
                <Clock className="h-4 w-4 text-red-400 sm:h-5 sm:w-5" />
                <span className="text-sm font-black uppercase tracking-[0.18em] text-red-400 sm:text-base lg:text-lg">
                  {timerState.remainingTime <= 0 ? t('monitor.timeUp') : t('monitor.timeAlmostUp')}
                </span>
                <Clock className="h-4 w-4 text-red-400 sm:h-5 sm:w-5" />
              </div>
              <p className="mt-1 text-center text-xs text-red-200 sm:text-sm">
                {timerState.remainingTime <= 0
                  ? t('monitor.gameWillEnd')
                  : t('monitor.gameWillEndWhenTimeUp')}
              </p>
            </div>
          )}

          <div className="flex-initial min-h-0 flex flex-col mb-4 sm:mb-6 lg:mb-8 max-h-full">
            <div className="bg-linear-to-br from-blue-500/20 to-purple-500/20 border-2 sm:border-4 border-white/30 rounded-lg p-4 sm:p-6 pixel-lobby-card flex-initial min-h-0 flex flex-col max-h-full">
              {players.length === 0 ? (
                <div className="text-center py-8 sm:py-12">
                  <div className="w-12 h-12 sm:w-16 sm:h-16 bg-blue-400 rounded border-2 sm:border-4 border-white mx-auto mb-4 sm:mb-6 flex items-center justify-center">
                    <Users className="h-6 w-6 sm:h-8 sm:w-8 text-white" />
                  </div>
                  <p className="text-sm sm:text-base lg:text-lg text-white">{t('monitor.noPlayers')}</p>
                </div>
              ) : (
                <div className="flex-1 min-h-0 lg:max-h-[650px] overflow-y-auto scrollbar-thin scrollbar-thumb-white/30 scrollbar-track-transparent pr-1 sm:pr-2">
                  <LayoutGroup id="player-grid">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                      <AnimatePresence>
                        {sortedPlayers.map((player) => {
                          const totalQuizQuestions = getTotalQuestions(room)
                          const questionsAnswered = getAnsweredQuestionCount(player)
                          const completed = hasCompletedAllQuizQuestions(player, room)
                          const progressPercent = totalQuizQuestions ? Math.max(0, Math.min(100, Math.round((questionsAnswered / totalQuizQuestions) * 100))) : 0
                          return (
                            <motion.div
                              key={player.id}
                              layoutId={player.id}
                              layout
                              initial={{ opacity: 0, scale: 0.8, y: 20 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.8, y: -20 }}
                              transition={{
                                layout: { type: "spring", stiffness: 300, damping: 30 },
                                opacity: { duration: 0.2 },
                                scale: { duration: 0.2 },
                              }}
                              whileHover={{ scale: 1.03 }}
                              className={`relative border-2 rounded-lg pt-2 pb-2.5 px-2.5 sm:pt-3 sm:pb-3 sm:px-3 ${completed
                                ? 'bg-linear-to-br from-emerald-600/25 to-green-700/20 border-emerald-400/60'
                                : 'bg-linear-to-br from-white/10 to-white/5 border-white/20 hover:bg-white/15'
                                }`}
                            >
                              {/* Top row: progress bar + counter */}
                              <div className="px-3 mt-2 flex items-center gap-3">
                                <div className="flex-1">
                                  <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                                    <div
                                      className={`${completed ? 'bg-emerald-400' : 'bg-violet-500'} h-full transition-all duration-500`}
                                      style={{ width: `${progressPercent}%` }}
                                    />
                                  </div>
                                </div>
                                <div className="text-[10px] sm:text-xs text-slate-300 font-bold whitespace-nowrap">
                                  {questionsAnswered}/{totalQuizQuestions}
                                </div>
                              </div>

                              {/* 2×2 grid: col-1 = avatar, col-2 = name + small row with badge */}
                              <div className="grid grid-cols-[auto_1fr] gap-x-2.5 items-start mt-3">
                                {/* Avatar */}
                                <div className="self-start w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden shrink-0 border-2 border-white/10">
                                  <RobustGoogleAvatar avatarUrl={player.avatar} alt={`${getDisplayName(player)} avatar`} className="w-full h-full object-cover" width={40} height={40} />
                                </div>

                                {/* Kolom kanan: username + badge */}
                                <div className="min-w-0">
                                  {/* Username - CSS truncate */}
                                  <PlayerName
                                    name={getDisplayName(player)}
                                    className={`font-bold text-sm sm:text-base ${completed ? 'text-emerald-100' : 'text-white'}`}
                                    uppercase={false}
                                  />

                                  {/* Phase Badge - jarak sangat dekat (0.5 = 2px) */}
                                  <div className="mt-0.5">
                                    {(() => {
                                      const getPlayerPhase = () => {
                                        if (completed) return "FINISHED"
                                        if (player.phase) return String(player.phase).toUpperCase()

                                        const answered = getAnsweredQuestionCount(player)
                                        const rawCurrQ = Number(player.currentQuestion ?? 0)

                                        // Alur: awal -> game -> quiz 3x -> game -> quiz 3x -> game
                                        // Saat `answered` kelipatan 3 dan `rawCurrQ` belum pindah ke soal berikutnya (masih <= answered)
                                        if (answered % 3 === 0 && rawCurrQ <= answered && !hasCompletedAllQuizQuestions(player, room)) {
                                          return "GAME"
                                        }

                                        return "QUIZ"
                                      }
                                      const phase = getPlayerPhase()

                                      if (phase === "FINISHED") {
                                        return (
                                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-600/80 border border-emerald-400/50 text-white font-bold text-[9px] sm:text-[10px] tracking-widest uppercase">
                                            {t('monitor.phaseFinished')}
                                          </span>
                                        )
                                      }
                                      if (phase === "GAME") {
                                        return (
                                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-purple-600/80 border border-purple-400/50 text-white font-bold text-[9px] sm:text-[10px] tracking-widest uppercase">
                                            {t('monitor.phaseGame')}
                                          </span>
                                        )
                                      }
                                      return (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-600/80 border border-blue-400/50 text-white font-bold text-[9px] sm:text-[10px] tracking-widest uppercase">
                                          {t('monitor.phaseQuiz')}
                                        </span>
                                      )
                                    })()}
                                  </div>
                                </div>
                              </div>
                            </motion.div>
                          )
                        })}
                      </AnimatePresence>
                    </div>
                  </LayoutGroup>
                </div>
              )}
            </div>
          </div>
        </div>

        <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} className="hidden lg:block" />
      </div>
    </>
  )
}

function PixelBackgroundElements() {
  const pixels = [
    { id: 1, color: 'bg-red-500', size: 'w-2 h-2', delay: '0s', duration: '3s', x: '10%', y: '20%' },
    { id: 2, color: 'bg-blue-500', size: 'w-3 h-3', delay: '1s', duration: '4s', x: '80%', y: '30%' },
    { id: 3, color: 'bg-green-500', size: 'w-2 h-2', delay: '2s', duration: '3.5s', x: '20%', y: '70%' },
    { id: 4, color: 'bg-yellow-500', size: 'w-4 h-4', delay: '0.5s', duration: '5s', x: '70%', y: '10%' },
    { id: 5, color: 'bg-purple-500', size: 'w-2 h-2', delay: '1.5s', duration: '4.5s', x: '50%', y: '80%' },
    { id: 6, color: 'bg-pink-500', size: 'w-3 h-3', delay: '2.5s', duration: '3s', x: '30%', y: '50%' },
    { id: 7, color: 'bg-cyan-500', size: 'w-2 h-2', delay: '0.8s', duration: '4s', x: '90%', y: '60%' },
    { id: 8, color: 'bg-orange-500', size: 'w-3 h-3', delay: '1.8s', duration: '3.8s', x: '15%', y: '40%' },
    { id: 9, color: 'bg-lime-500', size: 'w-2 h-2', delay: '2.2s', duration: '4.2s', x: '60%', y: '25%' },
    { id: 10, color: 'bg-indigo-500', size: 'w-4 h-4', delay: '0.3s', duration: '5.5s', x: '85%', y: '75%' },
  ]

  return (
    <>
      {pixels.map((pixel) => (
        <div
          key={pixel.id}
          className={`absolute ${pixel.color} ${pixel.size} pixel-float`}
          style={{
            left: pixel.x,
            top: pixel.y,
            animationDelay: pixel.delay,
            animationDuration: pixel.duration,
          }}
        />
      ))}

      <div className="absolute top-20 left-10 w-16 h-16 bg-linear-to-br from-blue-400 to-purple-400 opacity-30 pixel-block-float">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute top-40 right-20 w-12 h-12 bg-linear-to-br from-green-400 to-cyan-400 opacity-40 pixel-block-float-delayed">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute bottom-32 left-1/4 w-20 h-20 bg-linear-to-br from-red-400 to-pink-400 opacity-35 pixel-block-float-slow">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute bottom-20 right-1/3 w-14 h-14 bg-linear-to-br from-yellow-400 to-orange-400 opacity-45 pixel-block-float-delayed-slow">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
    </>
  )
}

export default function MonitorPage() {
  const { t } = useTranslation()
  return (
    <Suspense fallback={
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="bg-linear-to-br from-blue-500/20 to-purple-500/20 border-2 sm:border-4 border-white/30 rounded-lg p-6 sm:p-8 text-center">
            <div className="text-white text-sm sm:text-base">{t('common.loading')}</div>
          </div>
        </div>
      </div>
    }>
      <MonitorPageContent />
    </Suspense>
  )
}