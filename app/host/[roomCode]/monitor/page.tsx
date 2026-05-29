"use client"

import { useState, useEffect, Suspense, useRef, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { useHostGuard } from "@/lib/host-guard"
import HostGuard from "@/components/HostGuard"
import { Users, Trophy, Clock, TrendingUp, TrendingDown } from "lucide-react"
import { useRoom } from "@/hooks/use-room"
import { roomManager } from "@/lib/room-manager"
import { getTimerDisplayText } from "@/lib/timer-utils"
import { useSynchronizedTimer } from "@/hooks/use-synchronized-timer"
import { sessionManager } from "@/lib/supabase-session-manager"
import { RobustGoogleAvatar } from "@/components/robust-google-avatar"
import { useTranslation } from "react-i18next"
import { supabasePlayers, isPlayersSupabaseConfigured } from "@/lib/supabase-players"
import { supabase } from "@/lib/supabase"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos"
import { FullscreenButton } from "@/components/FullscreenButton"
import { PageTitle } from '@/components/PageTitle'
import {
  getAnsweredQuestionCount,
  getTotalQuestions,
  hasCompletedAllQuizQuestions,
  isPlayerEliminated,
  sortPlayersForLeaderboard,
} from "@/lib/player-quiz-progress"

function MonitorPageContent() {
  const params = useParams()
  const router = useRouter()
  useHostGuard(params.roomCode as string)
  const hostGuardEl = <HostGuard roomCode={params.roomCode as string} />
  useEffect(() => {
    if (typeof window === 'undefined') return
    const room = Array.isArray(params.roomCode) ? params.roomCode[0] : params.roomCode
    if (!room) return

    const check = async () => {
      try {
        const { data: sessionData, error } = await supabase
          .from('game_sessions')
          .select('host_id')
          .eq('game_pin', room)
          .maybeSingle()

        if (error || !sessionData) {
          router.replace('/')
          return
        }

        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('id')
            .eq('auth_user_id', user.id)
            .maybeSingle()
          if (profile && profile.id === sessionData.host_id) return
        }

        let hostValidated = false
        try {
          const currentHostRaw = localStorage.getItem('currentHost')
          if (currentHostRaw) {
            const currentHost = JSON.parse(currentHostRaw)
            const storedHostId = currentHost?.hostId || currentHost?.id || null
            const storedRoomCode = currentHost?.roomCode || null
            if (storedHostId && sessionData.host_id && storedHostId === sessionData.host_id) {
              if (!storedRoomCode || storedRoomCode === room) {
                hostValidated = true
              }
            }
          }
        } catch (e) {
          // ignore parse/storage errors
        }

        if (!hostValidated) {
          try {
            const currentHostId = sessionStorage.getItem('currentHostId')
            if (currentHostId && sessionData.host_id && currentHostId === sessionData.host_id) {
              hostValidated = true
            }
          } catch (e) {
            // ignore
          }
        }

        if (hostValidated) {
          return
        }

        const currentPlayer = localStorage.getItem('currentPlayer')
        if (currentPlayer) {
          router.replace(`/player/${room}/waiting`)
          return
        }

        router.replace('/')
      } catch (e) {
        console.error('[Monitor Guard] error', e)
      }
    }

    check()
  }, [params.roomCode, router])
  const { t } = useTranslation()
  const [roomCode, setRoomCode] = useState<string | null>(null)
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

  // 🚀 CRITICAL: Timing constants
  const HOST_COMPLETION_DELAY = 5000

  // Debug log
  useEffect(() => {
    if (room) {
      // 🚀 CRITICAL: Immediate redirect check when room status changes to finished
      if (room.status === "finished" && isHost && isHostDetected && !redirecting && roomCode) {
        setRedirecting(true)
        setTimeout(() => {
          const redirectUrl = `/host/leaderboad?roomCode=${roomCode}`
          try {
            window.location.href = redirectUrl
          } catch (error) {
            console.error("[Monitor] Immediate redirect error:", error)
            try {
              window.location.replace(redirectUrl)
            } catch (error2) {
              router.push(redirectUrl)
            }
          }
        }, 50)
      } else if (room.status === "finished" && !redirecting && roomCode) {
        setRedirecting(true)
        setTimeout(() => {
          const redirectUrl = `/host/leaderboad?roomCode=${roomCode}`
          try {
            window.location.href = redirectUrl
          } catch (error) {
            console.error("[Monitor] Fallback redirect error:", error)
            try {
              window.location.replace(redirectUrl)
            } catch (error2) {
              router.push(redirectUrl)
            }
          }
        }, 50)
      }
    }
  }, [room, isHost, isHostDetected, redirecting, roomCode, router])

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

    try {
      console.log('[Monitor] Calling updateGameStatus to finish game (time up)...')
      const success = await roomManager.updateGameStatus(roomCode, "finished")
      console.log('[Monitor] updateGameStatus result (time up):', success)

      const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase;
      const gameEndChannel = client.channel(`game-end-${roomCode}`)

      gameEndChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          gameEndChannel.send({
            type: 'broadcast',
            event: 'game-ended',
            payload: { roomCode, timestamp: Date.now() }
          }).finally(() => client.removeChannel(gameEndChannel))
        }
      })

      console.log('[Monitor] Redirecting to leaderboard (time up)...')
      window.location.href = `/host/leaderboad?roomCode=${roomCode}`
    } catch (error) {
      console.error("[Monitor] Error ending game due to timer expiration:", error)
      window.location.href = `/host/leaderboad?roomCode=${roomCode}`
    }
  }, [timeUpHandled, roomCode])

  const timerState = useSynchronizedTimer(room, quizSettings.timeLimit, handleTimeUp)

  useEffect(() => {
    if (timerState.remainingTime <= 60 && timerState.remainingTime > 0) {
      setShowTimeWarning(true)
    } else {
      setShowTimeWarning(false)
    }
  }, [timerState.remainingTime])

  useEffect(() => {
    if (timerState.remainingTime <= 0 && !timeUpHandled) {
      setShowTimeWarning(true)
    }
  }, [timerState.remainingTime, timeUpHandled])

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
      window.location.href = `/host/leaderboad?roomCode=${roomCode}`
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
          window.location.href = `/host/leaderboad?roomCode=${roomCode}`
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
          console.log('[Monitor] 🎮 Polling detected all players completed! Triggering game end...')

          setLastVerifiedCompletion(true)
          setRedirecting(true)

          console.log('[Monitor] Host calling updateGameStatus to finish game (from polling)...')
          const success = await roomManager.updateGameStatus(roomCode, "finished")
          console.log('[Monitor] updateGameStatus result:', success)

          const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase;
          const gameEndChannel = client.channel(`game-end-${roomCode}`)

          gameEndChannel.subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              gameEndChannel.send({
                type: 'broadcast',
                event: 'game-ended',
                payload: { roomCode, timestamp: Date.now() }
              }).finally(() => client.removeChannel(gameEndChannel))
            }
          })

          console.log('[Monitor] Redirecting to leaderboard (from polling)...')
          window.location.href = `/host/leaderboad?roomCode=${roomCode}`
        }
      } catch (error) {
        console.error('[Monitor] Error in player completion polling:', error)
      }
    }

    const interval = setInterval(checkPlayerCompletion, 1000)
    checkPlayerCompletion()

    return () => {
      console.log('[Monitor] Stopping player completion polling')
      clearInterval(interval)
    }
  }, [roomCode, redirecting, lastVerifiedCompletion])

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
          const url = `/host/leaderboad?roomCode=${roomCode}`
          window.location.href = url
        } catch (error) {
          console.error("[Monitor] Error with window.location.href", error)
          try {
            window.location.replace(`/host/leaderboad?roomCode=${roomCode}`)
          } catch (error2) {
            console.error("[Monitor] Error with window.location.replace", error2)
            router.push(`/host/leaderboad?roomCode=${roomCode}`)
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

            console.log('[Monitor] Calling updateGameStatus to finish game...')
            const updateSuccess = await roomManager.updateGameStatus(roomCode!, "finished")
            console.log('[Monitor] updateGameStatus result:', updateSuccess)

            const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase;
            const gameEndChannel = client.channel(`game-end-${roomCode}`)

            gameEndChannel.subscribe((status) => {
              if (status === 'SUBSCRIBED') {
                gameEndChannel.send({
                  type: 'broadcast',
                  event: 'game-ended',
                  payload: { roomCode, timestamp: Date.now() }
                }).finally(() => client.removeChannel(gameEndChannel))
              }
            })

            console.log('[Monitor] Data synced, redirecting to leaderboard...')
            window.location.href = `/host/leaderboad?roomCode=${roomCode}`

          } catch (error) {
            console.error(`[Monitor] Error during force finish attempt ${attempt}:`, error)
            if (attempt < maxAttempts) {
              return verifyAndForceFinish(attempt + 1, maxAttempts)
            }
            setRedirecting(true)
            setTimeout(() => {
              try {
                window.location.href = `/host/leaderboad?roomCode=${roomCode}`
              } catch (error) {
                window.location.replace(`/host/leaderboad?roomCode=${roomCode}`)
              }
            }, 1000)
          }
        }

        setLastVerifiedCompletion(true)
        setRedirecting(true)
        verifyAndForceFinish()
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
            window.location.href = `/host/leaderboad?roomCode=${roomCode}`
          } catch (error) {
            window.location.replace(`/host/leaderboad?roomCode=${roomCode}`)
          }
        }, 100)
      }
    }
  }, [room, isHost, redirecting, lastVerifiedCompletion, roomCode])

  const endGame = async () => {
    if (!roomCode) return

    console.log('[Monitor] End game button clicked...')
    // 🚀 INSTANT FEEDBACK: Show the loading ending screen immediately to eliminate perceived sluggishness
    setRedirecting(true)

    try {
      console.log('[Monitor] Calling updateGameStatus and broadcast concurrently...')

      const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase;
      const gameEndChannel = client.channel(`game-end-${roomCode}`)

      const broadcastPromise = new Promise<void>((resolve) => {
        gameEndChannel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            gameEndChannel.send({
              type: 'broadcast',
              event: 'game-ended',
              payload: { roomCode, timestamp: Date.now() }
            }).finally(() => {
              client.removeChannel(gameEndChannel)
              resolve()
            })
          } else {
            resolve()
          }
        })
      })

      // Run both DB write and Supabase broadcast in parallel to maximize snappiness
      await Promise.all([
        roomManager.updateGameStatus(roomCode, "finished"),
        broadcastPromise
      ])

      console.log('[Monitor] Data synced and broadcast sent. Redirecting to leaderboard...')
      window.location.href = `/host/leaderboad?roomCode=${roomCode}`
    } catch (error) {
      console.error("Error ending game:", error)
      window.location.href = `/host/leaderboad?roomCode=${roomCode}`
    }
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

  const splitPlayerName = (name: string) => {
    const words = name.split(' ')
    if (words.length === 1 || name.length <= 8) {
      return { firstWord: name, secondWord: '' }
    }
    if (words.length === 2) {
      return { firstWord: words[0], secondWord: words[1] }
    }
    if (words.length > 2) {
      return { firstWord: words[0], secondWord: words[1] }
    }
    return { firstWord: name, secondWord: '' }
  }

  const players = room.players.filter((p) => !p.isHost)
  const sortedPlayers = sortPlayersForLeaderboard(players, room)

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
      <PageTitle title={`Monitor | MemoryQuiz`} />
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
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

        <div className={`relative z-10 container mx-auto px-4 py-4 sm:py-8 ${pageCornerLogoContentPadding}`}>
          {/* Header: Player Count (left), Prominent Center Timer, End Game (right) */}
          <div className="flex flex-col sm:flex-row items-center justify-between mb-6 sm:mb-8 gap-4">
            {/* Left: Player Count */}
            <div className="flex items-center gap-3 mr-auto">
              <div className="bg-blue-500/20 border-2 border-blue-500/50 rounded-lg px-3 sm:px-4 py-1.5 sm:py-2">
                <span className="text-blue-400 font-bold text-xs sm:text-sm pixel-font">
                  {players.length} {players.length === 1 ? (t('lobby.player') || 'PLAYER') : (t('lobby.players') || 'PLAYERS')}
                </span>
              </div>
            </div>

            {/* Center: Prominent Timer for easy viewing */}
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <div className={`font-mono font-black tracking-wider px-3 py-1.5 sm:px-5 sm:py-2 rounded-lg border-2 transition-all duration-300 ${showTimeWarning
                  ? 'bg-red-500/20 border-red-500 text-red-400 shadow-[0_0_12px_rgba(239,68,68,0.3)]'
                  : 'bg-black/30 border-white/30 text-white'
                  }`}>
                  <div className="text-[8px] sm:text-[9px] font-bold pixel-font text-slate-400 uppercase tracking-widest mb-0.5 sm:mb-1">
                    {t('monitor.title') || 'TIME LEFT'}
                  </div>
                  <div className={`font-black text-3xl sm:text-4xl md:text-5xl lg:text-6xl tabular-nums ${showTimeWarning ? 'text-red-400' : 'text-white'
                    }`}>
                    {getTimerDisplayText(timerState)}
                  </div>
                </div>
              </div>
            </div>

            {/* Right: End Game Button */}
            <div className="flex items-center w-full sm:w-auto ml-auto">
              <AlertDialog>
                <AlertDialogTrigger className="relative pixel-button-container w-full sm:w-auto">
                  <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-cyan-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                  <div className="relative bg-linear-to-br from-blue-500 to-cyan-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-white text-sm sm:text-base lg:text-lg pixel-button-host transform hover:scale-105 transition-all duration-300 px-4 sm:px-6 py-2 sm:py-2.5 w-full sm:w-auto min-h-[40px] flex items-center justify-center">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-4 h-4 sm:w-5 sm:h-5 bg-black rounded border-2 border-white flex items-center justify-center">
                        <span className="text-white font-bold text-xs sm:text-sm">✕</span>
                      </div>
                      <span className="text-sm sm:text-base lg:text-lg font-bold">{t('monitor.endGame')}</span>
                    </div>
                  </div>
                </AlertDialogTrigger>
                <AlertDialogContent className="bg-slate-900 border-2 border-white/20 text-white">
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t('monitor.endGameTitle')}</AlertDialogTitle>
                    <AlertDialogDescription className="text-slate-300">
                      {t('monitor.endGameDescription')}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="bg-slate-800 text-white border-slate-600 hover:bg-slate-700 hover:text-white">
                      {t('monitor.endGameCancel')}
                    </AlertDialogCancel>
                    <AlertDialogAction onClick={endGame} className="bg-red-600 hover:bg-red-700 text-white border-none">
                      {t('monitor.endGameConfirm')}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>

          {showTimeWarning && (
            <div className="mb-4 sm:mb-6 bg-red-500/20 border-2 border-red-500/50 rounded-lg p-3 sm:p-4 animate-pulse">
              <div className="flex items-center justify-center gap-2">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-red-400" />
                <span className="text-red-400 font-bold text-sm sm:text-base lg:text-lg">
                  {timerState.remainingTime <= 0 ? t('monitor.timeUp') : t('monitor.timeAlmostUp')}
                </span>
                <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-red-400" />
              </div>
              <p className="text-red-300 text-center text-xs sm:text-sm mt-1">
                {timerState.remainingTime <= 0
                  ? t('monitor.gameWillEnd')
                  : t('monitor.gameWillEndWhenTimeUp')
                }
              </p>
            </div>
          )}

          <div className="space-y-6 sm:space-y-8 mb-6 sm:mb-8">
            <div className="bg-linear-to-br from-blue-500/20 to-purple-500/20 border-2 sm:border-4 border-white/30 rounded-lg p-4 sm:p-6 pixel-lobby-card">
              {players.length === 0 ? (
                <div className="text-center py-8 sm:py-12">
                  <div className="w-12 h-12 sm:w-16 sm:h-16 bg-blue-400 rounded border-2 sm:border-4 border-white mx-auto mb-4 sm:mb-6 flex items-center justify-center">
                    <Users className="h-6 w-6 sm:h-8 sm:w-8 text-white" />
                  </div>
                  <p className="text-sm sm:text-base lg:text-lg text-white">{t('monitor.noPlayers')}</p>
                </div>
              ) : (
                <>
                  <div
                    className={`${players.length > 20 ? 'max-h-[600px] overflow-y-auto scrollbar-thin scrollbar-thumb-white/30 scrollbar-track-transparent pr-2' : ''}`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                      {sortedPlayers.map((player) => {
                        const totalQuizQuestions = getTotalQuestions(room)
                        const questionsAnswered = getAnsweredQuestionCount(player)
                        const completed = hasCompletedAllQuizQuestions(player, room)
                        const quizProgress = totalQuizQuestions > 0 ? Math.min((questionsAnswered / totalQuizQuestions) * 100, 100) : 0

                        return (
                          <div key={player.id} className={`relative border-2 rounded-lg p-3 sm:p-4 pixel-player-card transition-all duration-300 ${completed ? 'bg-linear-to-br from-emerald-600/25 to-green-700/20 border-emerald-400/60' : 'bg-linear-to-br from-white/10 to-white/5 border-white/20 hover:bg-white/15'}`}>
                            <div className="absolute top-3 right-3 text-[11px] sm:text-xs text-slate-300 font-bold tracking-wide">
                              {questionsAnswered} / {totalQuizQuestions}
                            </div>
                            <div className="flex items-center gap-3 mb-3">
                              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full overflow-hidden shrink-0 border-2 border-white/10">
                                <RobustGoogleAvatar avatarUrl={player.avatar} alt={`${player.nickname || 'Player'} avatar`} className="w-full h-full object-cover" width={48} height={48} />
                              </div>
                              <div className="min-w-0">
                                {(() => {
                                  const playerName = player.nickname || 'Player'
                                  const isLongName = playerName.length > 18

                                  if (isLongName) {
                                    return (
                                      <Tooltip>
                                        <TooltipTrigger asChild>
                                          <h3 className={`font-bold text-sm sm:text-base truncate ${completed ? 'text-emerald-100' : 'text-white'}`} title={playerName}>{playerName}</h3>
                                        </TooltipTrigger>
                                        <TooltipContent sideOffset={4}>{playerName}</TooltipContent>
                                      </Tooltip>
                                    )
                                  }

                                  return (
                                    <h3 className={`font-bold text-sm sm:text-base truncate ${completed ? 'text-emerald-100' : 'text-white'}`} title={playerName}>{playerName}</h3>
                                  )
                                })()}
                              </div>
                            </div>
                            {!completed ? (
                              <div className="w-full bg-white/10 rounded h-2 overflow-hidden mt-3">
                                <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${quizProgress}%` }} />
                              </div>
                            ) : (
                              <div className="mt-3 inline-block px-3 py-1 rounded-full bg-emerald-600 text-white font-bold text-sm">
                                {t('monitor.finished') || 'Finished'}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

        </div>

        <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} />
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