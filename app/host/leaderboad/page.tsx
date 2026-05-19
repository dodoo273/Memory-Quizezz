"use client"

import { useState, useEffect, Suspense } from "react"
import { createPortal } from "react-dom"
import { useSearchParams, useRouter } from "next/navigation"
import { Trophy, Users, Home, Star, Crown, Medal, Award, Zap, Sparkles, RotateCw, BarChart3, Clock, Maximize2, Minimize2 } from "lucide-react"
import { roomManager } from "@/lib/room-manager"
import { sessionManager } from "@/lib/supabase-session-manager"
import { RobustGoogleAvatar } from "@/components/robust-google-avatar"
import { useTranslation } from "react-i18next"
import { supabase } from "@/lib/supabase"
import { GameForSmartLogo } from "@/components/gameforsmart-logo"
import { MemoryQuizLogo } from "@/components/memoryquiz-logo"
import { FullscreenButton } from "@/components/FullscreenButton"
import { PageTitle } from '@/components/PageTitle'
import { isPlayerEliminated, sortPlayersForLeaderboard } from "@/lib/player-quiz-progress"

interface Player {
  id: string
  nickname: string
  avatar: string
  quizScore?: number
  isHost: boolean
  timeSpent?: number
  questionsAnswered?: number
  currentQuestion?: number
  answers?: unknown[]
  joinedAt?: string
}

interface Room {
  code: string
  hostId: string
  players: Player[]
  settings: {
    questionCount: number
    totalTimeLimit: number
    gameMode?: string
  }
  status: "waiting" | "countdown" | "quiz" | "memory" | "finished"
  questions?: unknown[]
  createdAt: string
  startedAt?: string
  gameStarted: boolean
  countdownStartTime?: string
  countdownDuration?: number
  quizId?: string
  quizTitle?: string
}

function formatPlayerName(nickname: string): string {
  const words = nickname.trim().split(/\s+/)
  if (words.length >= 2) {
    return words.slice(0, 2).join('\n')
  } else {
    return nickname
  }
}

function formatTime(seconds: number): string {
  if (!seconds || seconds <= 0) return "00:00"
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

function LeaderboardHostPageContent() {
  const { t } = useTranslation()
  const [room, setRoom] = useState<Room | null>(null)
  const [loading, setLoading] = useState(true)
  const [playersWithCorrectAvatars, setPlayersWithCorrectAvatars] = useState<Player[]>([])
  const [hostId, setHostId] = useState<string | null>(null)
  const [isRestarting, setIsRestarting] = useState(false)
  const [showHomeTooltip, setShowHomeTooltip] = useState(false)
  const [showStatTooltip, setShowStatTooltip] = useState(false)
  const [showRestartTooltip, setShowRestartTooltip] = useState(false)
  const searchParams = useSearchParams()
  const router = useRouter()

  const roomCodeFromQuery = searchParams.get("roomCode")
  const [roomCode, setRoomCode] = useState<string | null>(roomCodeFromQuery)
  const [resolvingCode, setResolvingCode] = useState(true)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)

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

  useEffect(() => {
    const verifyHostAccess = async () => {
      if (!roomCodeFromQuery) {
        const loadFromSession = async () => {
          try {
            const sessionIdStored = sessionManager.getSessionIdFromStorage()
            if (sessionIdStored) {
              const sessionData = await sessionManager.getSessionData(sessionIdStored).catch(() => null)
              if (sessionData && sessionData.user_type === 'host') {
                const code = sessionData.user_data?.roomCode || sessionData.room_code
                if (code) {
                  setRoomCode(code)
                  setSessionId(sessionIdStored)
                  setResolvingCode(false)
                  return
                }
              }
            }
          } catch { }

          try {
            const hostData = localStorage.getItem("currentHost")
            if (hostData) {
              const parsed = JSON.parse(hostData)
              if (parsed?.roomCode) {
                setRoomCode(parsed.roomCode)
                setResolvingCode(false)
                return
              }
            }
          } catch { }

          setResolvingCode(false)
          router.push("/")
        }
        loadFromSession()
        return
      }

      let verified = false

      try {
        const storedSessionId = sessionManager.getSessionIdFromStorage()
        if (storedSessionId) {
          const sessionData = await sessionManager.getSessionData(storedSessionId).catch(() => null)
          if (sessionData &&
            sessionData.user_type === 'host' &&
            (sessionData.user_data?.roomCode === roomCodeFromQuery || sessionData.room_code === roomCodeFromQuery)) {
            verified = true
            setSessionId(storedSessionId)
          }
        }

        if (!verified && typeof window !== 'undefined') {
          const hostData = localStorage.getItem("currentHost")
          if (hostData) {
            const parsed = JSON.parse(hostData)
            if (parsed?.roomCode === roomCodeFromQuery) {
              verified = true

              try {
                console.log("[Leaderboard] Looking for session with game_pin:", roomCodeFromQuery)

                const { data, error } = await supabase
                  .from('game_sessions')
                  .select('id')
                  .eq('game_pin', roomCodeFromQuery)
                  .order('created_at', { ascending: false })
                  .limit(1)
                  .maybeSingle()

                console.log("[Leaderboard] Query result:", data, "error:", error)

                if (data?.id) {
                  setSessionId(data.id)
                  localStorage.setItem(`session_${roomCodeFromQuery}`, data.id)
                  console.log("[Leaderboard] Found session ID:", data.id)
                } else {
                  console.warn("[Leaderboard] No session found for game_pin:", roomCodeFromQuery)
                }
              } catch (err) {
                console.error("[Leaderboard] Supabase error:", err)
              }
            }
          }
        }
      } catch (e) {
        console.error("Verification error", e)
      }

      if (verified) {
        setRoomCode(roomCodeFromQuery)
        setResolvingCode(false)
      } else {
        console.warn(`[Leaderboard] Access denied for room ${roomCodeFromQuery}`)
        router.push("/")
      }
    }

    verifyHostAccess()
  }, [roomCodeFromQuery, router])

  useEffect(() => {
    if (!roomCode && !resolvingCode) {
      router.push("/")
      return
    }

    const fetchRoom = async () => {
      try {
        const roomData = roomCode ? await roomManager.getRoom(roomCode) : null
        if (roomData) {
          setRoom(roomData)
          setHostId(roomData.hostId)

          const playersWithAvatars = await Promise.all(
            roomData.players.filter(p => !p.isHost).map(async (player) => {
              try {
                const sessionData = await sessionManager.getSessionByRoom(roomData.code, 'player')
                if (sessionData && sessionData.user_data && sessionData.user_data.id === player.id) {
                  return {
                    ...player,
                    avatar: sessionData.user_data.avatar || player.avatar,
                    timeSpent: player.timeSpent || sessionData.user_data.timeSpent || 0
                  }
                }
                return { ...player, timeSpent: player.timeSpent || 0 }
              } catch (error) {
                return { ...player, timeSpent: player.timeSpent || 0 }
              }
            })
          )
          setPlayersWithCorrectAvatars(playersWithAvatars)
        } else if (!resolvingCode) {
          router.push("/")
        }
      } catch (error) {
        if (!resolvingCode) {
          router.push("/")
        }
      } finally {
        setLoading(false)
      }
    }

    fetchRoom()
  }, [roomCode, resolvingCode, router])

  if (loading) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-30"><div className="w-full h-full" style={{ backgroundImage: `linear-gradient(rgba(59, 130, 246, 0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.1) 1px, transparent 1px)`, backgroundSize: '20px 20px' }}></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="relative mb-8">
              <div className="absolute inset-0 bg-gradient-to-r from-yellow-400/40 to-amber-400/40 blur-2xl animate-pulse"></div>
              <div className="relative w-20 h-20 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full border-4 border-white shadow-2xl flex items-center justify-center mx-auto animate-bounce-slow">
                <Crown className="w-10 h-10 text-white" />
              </div>
            </div>
            <h2 className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 to-amber-400 mb-4">{t('lobby.loadingLeaderboard') || 'LOADING LEADERBOARD...'}</h2>
            <p className="text-lg text-yellow-200 font-semibold">{t('lobby.preparingTournamentResults') || 'Preparing tournament results'}</p>
          </div>
        </div>
      </div>
    )
  }

  if (!room) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-30"><div className="w-full h-full" style={{ backgroundImage: `linear-gradient(rgba(59, 130, 246, 0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.1) 1px, transparent 1px)`, backgroundSize: '20px 20px' }}></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <h2 className="text-xl font-bold text-white mb-2">ROOM NOT FOUND</h2>
            <p className="text-sm text-red-200">Redirecting to home...</p>
          </div>
        </div>
      </div>
    )
  }

  const playersToUse = playersWithCorrectAvatars.length > 0 ? playersWithCorrectAvatars : (room?.players.filter(p => !p.isHost) || [])
  const isEliminatedPlayer = (player: Player) => isPlayerEliminated(player, room)
  const sortedPlayers = sortPlayersForLeaderboard(playersToUse, room)
    .map(player => ({
      ...player,
      quizScore: Math.min(player.quizScore || 0, 100)
    }))

  const champion = sortedPlayers[0]

  const handleRestart = async () => {
    if (!room || !hostId || !room.quizId || !room.quizTitle || isRestarting) return
    setIsRestarting(true)
    try {
      const validGameMode = (room.settings.gameMode === 'easy' || room.settings.gameMode === 'medium' || room.settings.gameMode === 'hard')
        ? room.settings.gameMode as 'easy' | 'medium' | 'hard'
        : undefined

      const newRoom = await roomManager.createRoom(
        hostId,
        {
          questionCount: room.settings.questionCount,
          totalTimeLimit: room.settings.totalTimeLimit,
          gameMode: validGameMode,
        },
        room.quizId,
        room.quizTitle
      )
      if (!newRoom) {
        setIsRestarting(false)
        return
      }
      const verifyRoom = await roomManager.getRoom(newRoom.code)
      if (!verifyRoom) {
        setIsRestarting(false)
        return
      }
      try {
        await sessionManager.createOrUpdateSession(
          null,
          'host',
          {
            id: hostId,
            roomCode: newRoom.code,
            quizId: room.quizId,
          },
          newRoom.code
        )
      } catch { }
      try {
        localStorage.setItem('hostId', hostId)
        localStorage.setItem('roomCode', newRoom.code)
        localStorage.setItem('quizId', room.quizId)
        localStorage.setItem('currentHost', JSON.stringify({
          hostId,
          roomCode: newRoom.code,
          quizId: room.quizId,
          isHost: true,
          timestamp: Date.now()
        }))
      } catch { }
      router.push(`/host/${newRoom.code}`)
    } catch (error) {
      setIsRestarting(false)
    }
  }

  const openStatistics = async () => {
    console.log("[Stats] Current sessionId:", sessionId)
    console.log("[Stats] Current roomCode:", roomCode)

    if (sessionId) {
      window.open(`https://app.gameforsmart.com/stat/${sessionId}`, '_blank')
      return
    }

    if (roomCode) {
      try {
        console.log("[Stats] Trying to find session with game_pin:", roomCode)
        const { data, error } = await supabase
          .from('game_sessions')
          .select('id')
          .eq('game_pin', roomCode)
          .maybeSingle()

        if (error) {
          console.error("[Stats] Supabase error:", error)
        }

        if (data?.id) {
          console.log("[Stats] Found session ID:", data.id)
          setSessionId(data.id)
          window.open(`https://app.gameforsmart.com/stat/${data.id}`, '_blank')
        } else {
          console.error("[Stats] No session found for game_pin:", roomCode)
          alert(`No session found for game PIN: ${roomCode}`)
        }
      } catch (err) {
        console.error("[Stats] Error:", err)
        alert("Failed to fetch session information")
      }
    } else {
      alert("No room code available")
    }
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
      <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
      <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>

      {/* ==================== FLOATING BUTTONS LEFT SIDE (Home + Restart) - TAMPIL DI SEMUA DEVICE ==================== */}
      {typeof window !== 'undefined' && createPortal(
        <div className="hidden md:flex fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-[99999] flex-col gap-3 sm:gap-4">
          {/* Home Button */}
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
                <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border-2 border-black shadow-lg">
                  {t('common.home') || 'HOME'}
                  <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent border-r-[8px] border-r-blue-600"></div>
                </div>
              </div>
            )}
          </div>

          {/* Restart Button */}
          <div className="relative group">
            <button
              onClick={handleRestart}
              onMouseEnter={() => setShowRestartTooltip(true)}
              onMouseLeave={() => setShowRestartTooltip(false)}
              disabled={isRestarting || !room || !hostId || !room.quizId || !room.quizTitle}
              className="flex h-8 w-8 items-center justify-center transition-all hover:scale-110 active:translate-x-0.5 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 sm:h-11 sm:w-11 md:h-12 md:w-12"
              style={{
                background: '#06b6d4',
                border: '2px solid black',
                borderRadius: '0px',
                boxShadow: `3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)`,
                imageRendering: 'pixelated',
              }}
            >
              <RotateCw className="h-3.5 w-3.5 text-white transition-transform duration-300 group-hover:rotate-180 sm:h-4 sm:w-4 md:h-5 md:w-5" />
            </button>
            {showRestartTooltip && (
              <div className="absolute left-full ml-2 sm:ml-3 top-1/2 -translate-y-1/2 whitespace-nowrap">
                <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border-2 border-black shadow-lg">
                  {t('common.restart') || 'RESTART'}
                  <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent border-r-[8px] border-r-blue-600"></div>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ==================== STATISTICS BUTTON (RIGHT SIDE) - TAMPIL DI SEMUA DEVICE ==================== */}
      {typeof window !== 'undefined' && createPortal(
        <div className="hidden md:block fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-[99999]">
          <div className="relative group">
            <button
              onClick={openStatistics}
              onMouseEnter={() => setShowStatTooltip(true)}
              onMouseLeave={() => setShowStatTooltip(false)}
              className="flex h-8 w-8 items-center justify-center transition-all hover:scale-110 active:translate-x-0.5 active:translate-y-0.5 sm:h-11 sm:w-11 md:h-12 md:w-12"
              style={{
                background: '#ec4899',
                border: '2px solid black',
                borderRadius: '0px',
                boxShadow: `3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)`,
                imageRendering: 'pixelated',
              }}
            >
              <BarChart3 className="h-3.5 w-3.5 text-white sm:h-4 sm:w-4 md:h-5 md:w-5" />
            </button>
            {showStatTooltip && (
              <div className="absolute right-full mr-2 sm:mr-3 top-1/2 -translate-y-1/2 whitespace-nowrap">
                <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border-2 border-black shadow-lg">
                  {t('leaderboard.statistics') || 'STATS'}
                  <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent border-l-[8px] border-l-blue-600"></div>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ==================== UNIFIED MOBILE BOTTOM FLOATING BAR (Home, Restart, Stats, Fullscreen) via React Portal ==================== */}
      {typeof window !== 'undefined' && createPortal(
        <div
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[99999] flex md:hidden items-center gap-3 bg-slate-950/80 border-2 border-black p-2.5 px-4 shadow-[4px_4px_0px_rgba(0,0,0,1)] backdrop-blur-md"
          style={{
            borderRadius: '0px',
          }}
        >
          {/* Home */}
          <button
            onClick={() => router.push("/")}
            className="w-10 h-10 flex items-center justify-center active:translate-x-0.5 active:translate-y-0.5 transition-all"
            style={{
              background: '#8b5cf6',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: `2px 2px 0px black, inset -1px -1px 0px rgba(0,0,0,0.2)`,
            }}
            aria-label="Home"
          >
            <Home className="h-4 w-4 text-white" />
          </button>

          {/* Restart */}
          <button
            onClick={handleRestart}
            disabled={isRestarting || !room || !hostId || !room.quizId || !room.quizTitle}
            className="w-10 h-10 flex items-center justify-center active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50 transition-all"
            style={{
              background: '#06b6d4',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: `2px 2px 0px black, inset -1px -1px 0px rgba(0,0,0,0.2)`,
            }}
            aria-label="Restart"
          >
            <RotateCw className={`h-4 w-4 text-white ${isRestarting ? 'animate-spin' : ''}`} />
          </button>

          {/* Stats */}
          <button
            onClick={openStatistics}
            className="w-10 h-10 flex items-center justify-center active:translate-x-0.5 active:translate-y-0.5 transition-all"
            style={{
              background: '#ec4899',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: `2px 2px 0px black, inset -1px -1px 0px rgba(0,0,0,0.2)`,
            }}
            aria-label="Statistics"
          >
            <BarChart3 className="h-4 w-4 text-white" />
          </button>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className="w-10 h-10 flex items-center justify-center active:translate-x-0.5 active:translate-y-0.5 transition-all"
            style={{
              background: '#3b82f6',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: `2px 2px 0px black, inset -1px -1px 0px rgba(0,0,0,0.2)`,
            }}
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4 text-white" /> : <Maximize2 className="h-4 w-4 text-white" />}
          </button>
        </div>,
        document.body
      )}

      {/* Logos */}
      <div className="absolute top-4 left-4 sm:top-6 sm:left-6 md:top-8 md:left-8 z-20"><MemoryQuizLogo /></div>
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 md:top-8 md:right-8 z-20"><GameForSmartLogo /></div>

      <div className="relative z-10 container mx-auto px-4 py-8 mt-16 sm:mt-20 md:mt-24 lg:mt-28">

        {/* Mobile Leaderboard */}
        <div className="md:hidden w-full max-w-md mx-auto pb-32 relative z-0">

          {/* Mobile Podium — Top 3 */}
          {sortedPlayers.length > 0 && (
            <div className="mb-5">

              <div className="flex items-end justify-center gap-2">

                {/* Rank 2 */}
                <div className="flex flex-col items-center flex-1 min-w-0">
                  {sortedPlayers[1] ? (
                    <>
                      {/* Avatar */}
                      <div className="w-14 h-14 rounded-full border-2 border-slate-400 overflow-hidden shadow-lg mb-1.5 flex-shrink-0">
                        {/^https?:\/\//.test(sortedPlayers[1].avatar) ? (
                          <RobustGoogleAvatar avatarUrl={sortedPlayers[1].avatar} alt={sortedPlayers[1].nickname} width={56} height={56} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-slate-500 to-slate-600 flex items-center justify-center">
                            <span className="text-lg font-bold text-white">{sortedPlayers[1].nickname.charAt(0).toUpperCase()}</span>
                          </div>
                        )}
                      </div>
                      {/* Name with tooltip */}
                      <div className="relative group w-full text-center">
                        <span className="text-slate-200 text-xs font-bold block truncate px-1">
                          {sortedPlayers[1].nickname.length > 9 ? sortedPlayers[1].nickname.substring(0, 8) + '…' : sortedPlayers[1].nickname}
                        </span>
                        {sortedPlayers[1].nickname.length > 9 && (
                          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[200] pointer-events-none">
                            <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg border border-black shadow-lg whitespace-nowrap">
                              {sortedPlayers[1].nickname}
                              <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-black"></div>
                            </div>
                          </div>
                        )}
                      </div>
                      {/* Podium block rank 2 */}
                      <div className="w-full bg-gradient-to-b from-slate-500/70 to-slate-700/70 border border-slate-400/50 rounded-t-lg mt-1.5 flex items-center justify-center" style={{ height: '60px' }}>
                        <span className="text-2xl font-black text-slate-300">2</span>
                      </div>
                    </>
                  ) : <div className="flex-1" />}
                </div>

                {/* Rank 1 */}
                <div className="flex flex-col items-center flex-1 min-w-0">
                  {sortedPlayers[0] ? (
                    <>
                      {/* Avatar */}
                      <div className="w-18 h-18 rounded-full border-2 border-yellow-400 overflow-hidden shadow-xl mb-1.5 flex-shrink-0" style={{ width: '4.5rem', height: '4.5rem' }}>
                        {/^https?:\/\//.test(sortedPlayers[0].avatar) ? (
                          <RobustGoogleAvatar avatarUrl={sortedPlayers[0].avatar} alt={sortedPlayers[0].nickname} width={72} height={72} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center">
                            <span className="text-xl font-bold text-white">{sortedPlayers[0].nickname.charAt(0).toUpperCase()}</span>
                          </div>
                        )}
                      </div>
                      {/* Name with tooltip */}
                      <div className="relative group w-full text-center">
                        <span className="text-yellow-300 text-xs font-bold block truncate px-1">
                          {sortedPlayers[0].nickname.length > 9 ? sortedPlayers[0].nickname.substring(0, 8) + '…' : sortedPlayers[0].nickname}
                        </span>
                        {sortedPlayers[0].nickname.length > 9 && (
                          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[200] pointer-events-none">
                            <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg border border-black shadow-lg whitespace-nowrap">
                              {sortedPlayers[0].nickname}
                              <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-black"></div>
                            </div>
                          </div>
                        )}
                      </div>
                      {/* Podium block rank 1 */}
                      <div className="w-full bg-gradient-to-b from-yellow-400/80 to-amber-600/80 border border-yellow-300/60 rounded-t-lg mt-1.5 flex items-center justify-center" style={{ height: '90px' }}>
                        <span className="text-3xl font-black text-white drop-shadow">1</span>
                      </div>
                    </>
                  ) : <div className="flex-1" />}
                </div>

                {/* Rank 3 */}
                <div className="flex flex-col items-center flex-1 min-w-0">
                  {sortedPlayers[2] ? (
                    <>
                      {/* Avatar */}
                      <div className="w-14 h-14 rounded-full border-2 border-amber-500 overflow-hidden shadow-lg mb-1.5 flex-shrink-0">
                        {/^https?:\/\//.test(sortedPlayers[2].avatar) ? (
                          <RobustGoogleAvatar avatarUrl={sortedPlayers[2].avatar} alt={sortedPlayers[2].nickname} width={56} height={56} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center">
                            <span className="text-lg font-bold text-white">{sortedPlayers[2].nickname.charAt(0).toUpperCase()}</span>
                          </div>
                        )}
                      </div>
                      {/* Name with tooltip */}
                      <div className="relative group w-full text-center">
                        <span className="text-amber-300 text-xs font-bold block truncate px-1">
                          {sortedPlayers[2].nickname.length > 9 ? sortedPlayers[2].nickname.substring(0, 8) + '…' : sortedPlayers[2].nickname}
                        </span>
                        {sortedPlayers[2].nickname.length > 9 && (
                          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-[200] pointer-events-none">
                            <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg border border-black shadow-lg whitespace-nowrap">
                              {sortedPlayers[2].nickname}
                              <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[6px] border-t-black"></div>
                            </div>
                          </div>
                        )}
                      </div>
                      {/* Podium block rank 3 */}
                      <div className="w-full bg-gradient-to-b from-amber-600/70 to-orange-700/70 border border-amber-500/50 rounded-t-lg mt-1.5 flex items-center justify-center" style={{ height: '45px' }}>
                        <span className="text-2xl font-black text-amber-200">3</span>
                      </div>
                    </>
                  ) : <div className="flex-1" />}
                </div>

              </div>
            </div>
          )}

          {/* Mobile Leaderboard Table */}
          <div className="bg-slate-900/40 border-2 border-indigo-400/30 rounded-2xl p-2 sm:p-4 backdrop-blur-sm relative z-10 shadow-xl mt-4">
            {/* Table Header */}
            <div className="grid grid-cols-[auto_1fr_auto_auto] gap-2 sm:gap-3 px-1 sm:px-2 py-2 mb-2 border-b border-indigo-400/30 items-center">
              <div className="text-yellow-400 font-bold text-[10px] sm:text-[11px] pixel-font min-w-[32px] sm:min-w-[40px]">{t('leaderboard.rank') || 'RANK'}</div>
              <div className="text-yellow-400 font-bold text-[10px] sm:text-[11px] pixel-font pl-1">{t('leaderboard.player') || 'PLAYER'}</div>
              <div className="text-yellow-400 font-bold text-[10px] sm:text-[11px] pixel-font text-right min-w-[35px] sm:min-w-[45px]">{t('leaderboard.score') || 'SCORE'}</div>
              <div className="text-yellow-400 font-bold text-[10px] sm:text-[11px] pixel-font text-right min-w-[40px] sm:min-w-[50px]">{t('leaderboard.time') || 'TIME'}</div>
            </div>

            {/* Table Rows */}
            <div className="space-y-2">
              {sortedPlayers.map((player, index) => {
                const rank = index + 1
                const isEliminated = isEliminatedPlayer(player)
                return (
                  <div key={player.id} className="relative group">
                    <div className="absolute inset-0 bg-gradient-to-r from-indigo-400/10 to-purple-400/10 rounded-lg blur-md opacity-0 group-hover:opacity-100 transition-all duration-300"></div>
                    <div className={`${isEliminated ? 'bg-gradient-to-r from-red-900/80 to-rose-900/80 border-red-500/60' : 'bg-gradient-to-r from-slate-800/80 to-slate-900/80 border-slate-600/50'} relative border rounded-lg p-2 backdrop-blur-sm hover:shadow-lg transition-all duration-300`}>
                      <div className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2 sm:gap-3 px-1">
                        {/* Rank */}
                        <div className={`font-black text-sm sm:text-base min-w-[32px] sm:min-w-[40px] ${rank === 1 ? 'text-yellow-400' : rank === 2 ? 'text-slate-300' : rank === 3 ? 'text-amber-400' : 'text-white'}`}>#{rank}</div>

                        {/* Player Info */}
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-slate-400 overflow-hidden shadow-sm flex-shrink-0">
                            {/^https?:\/\//.test(player.avatar) ? (<RobustGoogleAvatar avatarUrl={player.avatar} alt={player.nickname} width={32} height={32} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-slate-500 to-slate-600 flex items-center justify-center"><span className="text-white font-bold text-[10px] sm:text-xs">{player.nickname.charAt(0).toUpperCase()}</span></div>)}
                          </div>
                          <div className="relative group/name min-w-0 flex-1">
                            <h4 className={`font-bold text-xs sm:text-sm truncate cursor-help ${isEliminated ? 'text-red-300' : 'text-white'}`}>
                              {player.nickname.length > 12 ? player.nickname.substring(0, 10) + '…' : player.nickname}
                            </h4>
                            {player.nickname.length > 12 && (
                              <div className="absolute left-0 bottom-full mb-2 opacity-0 invisible group-hover/name:opacity-100 group-hover/name:visible transition-all duration-200 z-[100] pointer-events-none">
                                <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-[10px] font-bold px-2 py-1 rounded border border-black shadow-lg whitespace-nowrap">
                                  {player.nickname}
                                  <div className="absolute -bottom-1 left-4 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[4px] border-t-black"></div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Score */}
                        <div className="text-right min-w-[35px] sm:min-w-[45px]">
                          <div className={`${isEliminated ? 'bg-gradient-to-r from-red-700 to-rose-700' : 'bg-gradient-to-r from-indigo-500 to-purple-600'} rounded text-white font-bold text-xs sm:text-sm px-1.5 py-0.5 inline-block`}>
                            {Math.min(player.quizScore || 0, 100)}
                          </div>
                        </div>

                        {/* Time */}
                        <div className="text-right min-w-[40px] sm:min-w-[50px] flex flex-col sm:flex-row items-end sm:items-center justify-end gap-0.5 sm:gap-1">
                          <span className={`${isEliminated ? 'text-red-300' : 'text-cyan-300'} font-bold text-[10px] sm:text-xs leading-none`}>{formatTime(player.timeSpent || 0)}</span>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="w-full bg-black/30 rounded-full h-1 mt-2">
                        <div className={`${isEliminated ? 'bg-gradient-to-r from-red-500 to-rose-500' : 'bg-gradient-to-r from-yellow-400 to-amber-500'} h-1 rounded-full transition-all duration-500`} style={{ width: `${Math.min((player.quizScore || 0), 100)}%` }}></div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Desktop Leaderboard - Podium + Table */}
        <div className="max-w-7xl mx-auto mb-16 hidden md:block">
          {/* Podium for Top 3 */}
          <div className="relative mb-12">
            <div className="flex justify-center items-center gap-6 sm:gap-12 relative">
              {/* Rank 2 */}
              {sortedPlayers[1] && (
                <div className="flex flex-col items-center relative group self-end mb-8">
                  <div className="relative transform group-hover:scale-105 transition-all duration-500">
                    <div className="absolute inset-0 bg-gradient-to-br from-slate-400/30 to-slate-600/30 blur-xl group-hover:blur-2xl"></div>
                    <div className="relative bg-gradient-to-br from-slate-500/40 to-slate-700/40 border-4 border-slate-400/70 rounded-3xl p-8 backdrop-blur-sm shadow-2xl min-w-[280px]">
                      <div className="absolute top-4 right-4 w-10 h-10 bg-gradient-to-br from-slate-300 to-slate-500 rounded-full border-2 border-white shadow-lg flex items-center justify-center"><span className="text-lg font-bold text-white">2</span></div>
                      <div className="w-24 h-24 rounded-full border-4 border-slate-400 overflow-hidden mx-auto mb-6 shadow-2xl">
                        {/^https?:\/\//.test(sortedPlayers[1].avatar) ? (<RobustGoogleAvatar avatarUrl={sortedPlayers[1].avatar} alt={sortedPlayers[1].nickname} width={96} height={96} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-slate-500 to-slate-600 flex items-center justify-center"><span className="text-3xl font-bold text-white">{sortedPlayers[1].nickname.charAt(0).toUpperCase()}</span></div>)}
                      </div>
                      <div className="relative group/name2 text-center">
                        <h3 className="text-2xl font-bold text-slate-200 mb-6 text-center whitespace-pre-line">{formatPlayerName(sortedPlayers[1].nickname)}</h3>
                        {sortedPlayers[1].nickname.length > 15 && (<div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 opacity-0 invisible group-hover/name2:opacity-100 group-hover/name2:visible transition-all duration-200 z-[100] pointer-events-none"><div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg border-2 border-black shadow-lg whitespace-nowrap">{sortedPlayers[1].nickname}<div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-black"></div></div></div>)}
                      </div>
                      <div className="bg-gradient-to-r from-slate-400 to-slate-600 rounded-2xl px-8 py-6 shadow-2xl"><div className="text-5xl font-bold text-white text-center">{sortedPlayers[1].quizScore || 0}</div></div>
                    </div>
                  </div>
                </div>
              )}

              {/* Rank 1 - Champion */}
              {champion && (
                <div className="flex flex-col items-center relative z-20 group -mt-8">
                  <div className="relative transform group-hover:scale-[1.02] transition-all duration-300">
                    <div className="absolute -inset-4 bg-gradient-to-br from-yellow-400/30 via-amber-400/20 to-yellow-500/30 rounded-3xl blur-2xl opacity-60 group-hover:opacity-80"></div>
                    <div className="relative bg-gradient-to-b from-yellow-300 via-yellow-200 to-yellow-400 rounded-3xl p-12 shadow-[0_25px_70px_rgba(251,191,36,0.5)] min-w-[360px] border-4 border-yellow-100/70">
                      <div className="absolute top-6 left-6 opacity-60"><Sparkles className="w-5 h-5 text-yellow-600" /></div>
                      <div className="absolute top-6 right-6 flex items-start justify-center gap-0"><Star className="w-5 h-5 text-yellow-600 -mt-1.5 -mr-1 z-10" fill="currentColor" /><div className="w-14 h-14 bg-gradient-to-br from-yellow-500 to-amber-600 rounded-full border-3 border-white shadow-lg flex items-center justify-center relative"><span className="text-2xl font-bold text-white">1</span></div></div>
                      <div className="relative w-36 h-36 mx-auto mb-6">
                        <div className="w-full h-full rounded-full bg-white p-2 shadow-2xl border-4 border-yellow-100">
                          <div className="w-full h-full rounded-full overflow-hidden bg-white">
                            {/^https?:\/\//.test(champion.avatar) ? (<RobustGoogleAvatar avatarUrl={champion.avatar} alt={champion.nickname} width={128} height={128} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center"><span className="text-4xl font-bold text-white">{champion.nickname.charAt(0).toUpperCase()}</span></div>)}
                          </div>
                        </div>
                      </div>
                      <div className="relative group/name1 text-center">
                        <h2 className="text-2xl font-bold text-white mb-1 text-center whitespace-pre-line leading-tight drop-shadow-[0_1.2px_1.2px_rgba(0,0,0,0.8)]">{formatPlayerName(champion.nickname)}</h2>
                        {champion.nickname.length > 15 && (<div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 opacity-0 invisible group-hover/name1:opacity-100 group-hover/name1:visible transition-all duration-200 z-[100] pointer-events-none"><div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg border-2 border-black shadow-lg whitespace-nowrap">{champion.nickname}<div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-black"></div></div></div>)}
                      </div>
                      <div className="mt-8 bg-gradient-to-br from-amber-600 to-yellow-700 rounded-2xl px-10 py-7 shadow-lg border-2 border-amber-700/40"><div className="text-5xl font-bold text-white text-center leading-none">{Math.min(champion.quizScore || 0, 100)}</div></div>
                      <div className="absolute bottom-6 left-6 opacity-50"><Zap className="w-5 h-5 text-yellow-700" /></div>
                      <div className="absolute bottom-6 right-6 opacity-50"><Award className="w-5 h-5 text-amber-700" /></div>
                    </div>
                  </div>
                </div>
              )}

              {/* Rank 3 */}
              {sortedPlayers[2] && (
                <div className="flex flex-col items-center relative group self-end mb-8">
                  <div className="relative transform group-hover:scale-105 transition-all duration-500">
                    <div className="absolute inset-0 bg-gradient-to-br from-amber-500/30 to-orange-600/30 blur-xl group-hover:blur-2xl"></div>
                    <div className="relative bg-gradient-to-br from-amber-600/40 to-orange-700/40 border-4 border-amber-500/70 rounded-3xl p-8 backdrop-blur-sm shadow-2xl min-w-[280px]">
                      <div className="absolute top-4 right-4 w-10 h-10 bg-gradient-to-br from-amber-500 to-orange-600 rounded-full border-2 border-white shadow-lg flex items-center justify-center"><span className="text-lg font-bold text-white">3</span></div>
                      <div className="w-24 h-24 rounded-full border-4 border-amber-500 overflow-hidden mx-auto mb-6 shadow-2xl">
                        {/^https?:\/\//.test(sortedPlayers[2].avatar) ? (<RobustGoogleAvatar avatarUrl={sortedPlayers[2].avatar} alt={sortedPlayers[2].nickname} width={96} height={96} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center"><span className="text-3xl font-bold text-white">{sortedPlayers[2].nickname.charAt(0).toUpperCase()}</span></div>)}
                      </div>
                      <div className="relative group/name3 text-center">
                        <h3 className="text-2xl font-bold text-amber-200 mb-6 text-center whitespace-pre-line">{formatPlayerName(sortedPlayers[2].nickname)}</h3>
                        {sortedPlayers[2].nickname.length > 15 && (<div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 opacity-0 invisible group-hover/name3:opacity-100 group-hover/name3:visible transition-all duration-200 z-[100] pointer-events-none"><div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg border-2 border-black shadow-lg whitespace-nowrap">{sortedPlayers[2].nickname}<div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-black"></div></div></div>)}
                      </div>
                      <div className="bg-gradient-to-r from-amber-500 to-orange-600 rounded-2xl px-8 py-6 shadow-2xl"><div className="text-5xl font-bold text-white text-center">{sortedPlayers[2].quizScore || 0}</div></div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* FULL TABLE */}
          <div className="bg-gradient-to-br from-indigo-900/30 to-purple-900/30 border-4 border-indigo-400/40 rounded-3xl p-6 backdrop-blur-sm relative overflow-hidden shadow-2xl">
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-400/10 to-purple-400/10 rounded-3xl blur-xl"></div>
            <div className="relative z-10">
              {/* Table Header */}
              <div className="grid grid-cols-[100px_1.5fr_100px_100px] gap-3 px-4 py-3 mb-2 border-b-2 border-indigo-400/30">
                <div className="text-yellow-400 font-bold text-sm pixel-font whitespace-nowrap">{t('leaderboard.rank') || 'RANK'}</div>
                <div className="text-yellow-400 font-bold text-sm pixel-font whitespace-nowrap">{t('leaderboard.player') || 'PLAYER'}</div>
                <div className="text-yellow-400 font-bold text-sm pixel-font text-center whitespace-nowrap">{t('leaderboard.score') || 'SCORE'}</div>
                <div className="text-yellow-400 font-bold text-sm pixel-font text-center whitespace-nowrap">{t('leaderboard.time') || 'TIME'}</div>
              </div>

              {/* Table Rows */}
              <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2">
                {sortedPlayers.map((player, index) => {
                  const rank = index + 1
                  const isEliminated = isEliminatedPlayer(player)
                  return (
                    <div key={player.id} className="group relative">
                      <div className="absolute inset-0 bg-gradient-to-r from-indigo-400/20 to-purple-400/20 rounded-lg blur-md group-hover:blur-lg transition-all duration-500 opacity-0 group-hover:opacity-100"></div>
                      <div className="relative bg-gradient-to-r from-slate-800/60 to-slate-900/60 rounded-lg p-3 border border-slate-600/50 backdrop-blur-sm hover:shadow-lg transition-all duration-300 hover:scale-[1.01] hover:border-indigo-400/60">
                        <div className="grid grid-cols-[100px_1.5fr_100px_100px] items-center gap-3 px-2">
                          {/* Rank */}
                          <div className={`font-bold text-base ${rank === 1 ? 'text-yellow-400' : rank === 2 ? 'text-slate-300' : rank === 3 ? 'text-amber-400' : 'text-white'} whitespace-nowrap`}>#{rank}</div>

                          {/* Player Info */}
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-full border-2 border-slate-400 overflow-hidden shadow-md flex-shrink-0">
                              {/^https?:\/\//.test(player.avatar) ? (<RobustGoogleAvatar avatarUrl={player.avatar} alt={player.nickname} width={40} height={40} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-slate-500 to-slate-600 flex items-center justify-center"><span className="text-white font-bold text-sm">{player.nickname.charAt(0).toUpperCase()}</span></div>)}
                            </div>
                            <div className="relative group/name min-w-0 flex-1">
                              <h4 className={`font-bold text-sm truncate cursor-help ${isEliminated ? 'text-red-300' : 'text-white'}`}>
                                {player.nickname.length > 25 ? player.nickname.substring(0, 23) + '…' : player.nickname}
                              </h4>
                              {player.nickname.length > 25 && (
                                <div className="absolute left-0 bottom-full mb-2 opacity-0 invisible group-hover/name:opacity-100 group-hover/name:visible transition-all duration-200 z-[100] pointer-events-none">
                                  <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg border-2 border-black shadow-lg whitespace-nowrap">
                                    {player.nickname}
                                    <div className="absolute -bottom-2 left-4 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-black"></div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Score */}
                          <div className="text-center"><div className={`${isEliminated ? 'bg-gradient-to-r from-red-700 to-rose-700' : 'bg-gradient-to-r from-indigo-500 to-purple-600'} rounded-lg px-3 py-1 inline-block`}><span className="text-white font-bold text-base">{Math.min(player.quizScore || 0, 100)}</span></div></div>

                          {/* Time */}
                          <div className="text-center flex items-center justify-center gap-1 whitespace-nowrap"><Clock className={`w-3.5 h-3.5 ${isEliminated ? 'text-red-300' : 'text-cyan-400'}`} /><span className={`${isEliminated ? 'text-red-300' : 'text-cyan-300'} font-bold text-sm`}>{formatTime(player.timeSpent || 0)}</span></div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Button Component - Bottom Right */}
      <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} className="hidden md:block" />

      {/* Mobile bottom center control bar */}
      {typeof window !== 'undefined' && createPortal(
        <div className="fixed bottom-4 left-1/2 z-[99999] -translate-x-1/2 flex items-center gap-3 rounded-lg bg-slate-950/80 border border-white/10 p-3 shadow-2xl backdrop-blur-lg md:hidden">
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
            onClick={openStatistics}
            className="flex h-11 w-11 items-center justify-center rounded-sm transition-all hover:scale-110 active:scale-95"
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

          <button
            onClick={handleRestart}
            disabled={isRestarting || !room || !hostId || !room.quizId || !room.quizTitle}
            className="flex h-11 w-11 items-center justify-center rounded-sm transition-all hover:scale-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              background: '#06b6d4',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: '3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)',
              imageRendering: 'pixelated',
            }}
            aria-label="Restart"
          >
            <RotateCw className={`h-4 w-4 text-white ${isRestarting ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={toggleFullscreen}
            className="flex h-11 w-11 items-center justify-center rounded-sm transition-all hover:scale-110 active:scale-95"
            style={{
              background: '#3b82f6',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: '3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)',
              imageRendering: 'pixelated',
            }}
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4 text-white" />
            ) : (
              <Maximize2 className="h-4 w-4 text-white" />
            )}
          </button>
        </div>,
        document.body
      )}
    </div>
  )
}

export default function LeaderboardHostPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle title="Leaderboard" />
      <Suspense fallback={
        <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
          <div className="absolute inset-0 opacity-30"><div className="w-full h-full" style={{ backgroundImage: `linear-gradient(rgba(59, 130, 246, 0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.1) 1px, transparent 1px)`, backgroundSize: '20px 20px' }}></div></div>
          <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>
          <div className="relative z-10 flex items-center justify-center min-h-screen">
            <div className="text-center">
              <div className="relative mb-8">
                <div className="absolute inset-0 bg-gradient-to-r from-yellow-400/40 to-amber-400/40 blur-2xl animate-pulse"></div>
                <div className="relative w-20 h-20 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full border-4 border-white shadow-2xl flex items-center justify-center mx-auto animate-bounce-slow"><Crown className="w-10 h-10 text-white" /></div>
              </div>
              <h2 className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 to-amber-400 mb-4">{t('lobby.loadingLeaderboard') || 'LOADING LEADERBOARD...'}</h2>
              <p className="text-lg text-yellow-200 font-semibold">{t('lobby.preparingTournamentResults') || 'Preparing tournament results'}</p>
            </div>
          </div>
        </div>
      }>
        <LeaderboardHostPageContent />
      </Suspense>
    </>
  )
}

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