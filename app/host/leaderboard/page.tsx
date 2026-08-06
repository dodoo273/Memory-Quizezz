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
import { PageCornerLogos } from "@/components/page-corner-logos"
import { FullscreenButton } from "@/components/FullscreenButton"
import { PageTitle } from '@/components/PageTitle'
import { sortPlayersForLeaderboard, getPlayerScoreStatus } from "@/lib/player-quiz-progress"
import { PlayerName } from '@/components/player-name'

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

        if (!verified) {
          // SELF-HEALING: Use currentHostId from guard if available
          const urlParams = new URLSearchParams(window.location.search)
          const urlHostId = urlParams.get("hostId")
          const savedHostId = sessionStorage.getItem("currentHostId") || localStorage.getItem("currentHostId") || urlHostId

          if (savedHostId && roomCodeFromQuery) {
            console.log(`[Leaderboard] Auto-healing host session for ${roomCodeFromQuery} with hostId ${savedHostId}`)
            verified = true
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
        <div className="relative z-10 flex items-center justify-center min-h-screen px-4">
          <div className="text-center w-full max-w-lg mx-auto">
            <div className="relative mb-6 sm:mb-8">
              <div className="absolute inset-0 bg-gradient-to-r from-yellow-400/40 to-amber-400/40 blur-2xl animate-pulse"></div>
              <div className="relative w-16 h-16 sm:w-20 sm:h-20 bg-gradient-to-r from-yellow-400 to-amber-500 rounded-full border-4 border-white shadow-2xl flex items-center justify-center mx-auto animate-bounce-slow">
                <Crown className="w-8 h-8 sm:w-10 sm:h-10 text-white" />
              </div>
            </div>
            <h2 className="text-xl sm:text-2xl md:text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 to-amber-400 mb-3 sm:mb-4 px-2 break-words leading-tight">{t('lobby.loadingLeaderboard') || 'LOADING LEADERBOARD...'}</h2>
            <p className="text-sm sm:text-base md:text-lg text-yellow-200 font-semibold px-2 break-words leading-normal">{t('lobby.preparingTournamentResults') || 'Preparing tournament results'}</p>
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
        <div className="relative z-10 flex items-center justify-center min-h-screen px-4">
          <div className="text-center w-full max-w-md mx-auto">
            <h2 className="text-lg sm:text-xl font-bold text-white mb-2 break-words px-2">{t('lobby.roomNotFound')}</h2>
            <p className="text-xs sm:text-sm text-red-200 break-words px-2">{t('lobby.redirectingToHome')}</p>
          </div>
        </div>
      </div>
    )
  }

  if (room.status !== "finished") {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-30"><div className="w-full h-full" style={{ backgroundImage: `linear-gradient(rgba(59, 130, 246, 0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(59, 130, 246, 0.1) 1px, transparent 1px)`, backgroundSize: '20px 20px' }}></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>
        <div className="relative z-10 flex items-center justify-center min-h-screen px-4">
          <div className="text-center w-full max-w-md mx-auto">
            <div className="relative mb-6 sm:mb-8">
              <div className="relative w-16 h-16 sm:w-20 sm:h-20 bg-gradient-to-r from-blue-500/50 to-purple-500/50 border-2 border-white/30 rounded-full shadow-2xl flex items-center justify-center mx-auto animate-pulse">
                <Clock className="w-8 h-8 sm:w-10 sm:h-10 text-blue-200" />
              </div>
            </div>
            {/* 🔒 SECURITY: skor/rank hanya tampil SETELAH game selesai */}
            <h2 className="text-lg sm:text-xl font-bold text-white mb-2 break-words px-2">{t('leaderboard.gameStillRunning') || 'Game masih berlangsung'}</h2>
            <p className="text-xs sm:text-sm text-blue-200 break-words px-2">{t('leaderboard.scoresHiddenUntilEnd') || 'Skor & peringkat akan ditampilkan setelah permainan selesai.'}</p>
          </div>
        </div>
      </div>
    )
  }

  const playersToUse = playersWithCorrectAvatars.length > 0 ? playersWithCorrectAvatars : (room?.players.filter(p => !p.isHost) || [])
  // Helper untuk mendapatkan status skor
  const getScoreStatusColor = (player: Player) => {
    const score = Math.min(player.quizScore || 0, 100)
    return score < 75 ? 'low' : 'high' // low = merah, high = hijau
  }
  const sortedPlayers = sortPlayersForLeaderboard(playersToUse, room)
    .map(player => ({
      ...player,
      quizScore: Math.min(player.quizScore || 0, 100)
    }))

  const champion = sortedPlayers[0]

  // 🔑 RESOLUSI BERLAPIS untuk restart — room bisa kekurangan hostId/quizId/quizTitle
  // (sesi lama, fetch A transient gagal, dll), jadi fallback ke storage/session.
  const resolvedHostId =
    hostId ||
    (typeof window !== 'undefined'
      ? (sessionStorage.getItem('currentHostId') || localStorage.getItem('currentHostId') || localStorage.getItem('hostId'))
      : null)
  const resolvedQuizId =
    room.quizId ||
    (typeof window !== 'undefined'
      ? (localStorage.getItem('quizId') || localStorage.getItem('selectedQuizId'))
      : null)
  const resolvedQuizTitle = room.quizTitle || 'Quiz'

  const handleRestart = async () => {
    if (!room || !resolvedHostId || !resolvedQuizId || isRestarting) return
    setIsRestarting(true)
    try {
      console.log('[Leaderboard] Restart dengan resolved hostId/quizId/quizTitle:',
        { hostId: resolvedHostId, quizId: resolvedQuizId, quizTitle: resolvedQuizTitle })
      const validGameMode = (room.settings.gameMode === 'easy' || room.settings.gameMode === 'medium' || room.settings.gameMode === 'hard')
        ? room.settings.gameMode as 'easy' | 'medium' | 'hard'
        : undefined

      const newRoom = await roomManager.createRoom(
        resolvedHostId,
        {
          questionCount: room.settings.questionCount,
          totalTimeLimit: room.settings.totalTimeLimit,
          gameMode: validGameMode,
        },
        resolvedQuizId,
        resolvedQuizTitle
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
            id: resolvedHostId,
            roomCode: newRoom.code,
            quizId: resolvedQuizId,
          },
          newRoom.code
        )
      } catch { }
      try {
        localStorage.setItem('hostId', resolvedHostId)
        localStorage.setItem('roomCode', newRoom.code)
        localStorage.setItem('quizId', resolvedQuizId)
        localStorage.setItem('currentHost', JSON.stringify({
          hostId: resolvedHostId,
          roomCode: newRoom.code,
          quizId: resolvedQuizId,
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
          alert(t('leaderboard.sessionNotFound', { roomCode }))
        }
      } catch (err) {
        console.error("[Stats] Error:", err)
        alert(t('leaderboard.failedToFetchSessionInfo'))
      }
    } else {
      alert(t('leaderboard.noRoomCodeAvailable'))
    }
  }

  return (
    <div className="h-[100dvh] md:h-auto md:min-h-screen relative overflow-hidden flex flex-col" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
      <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
      <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>

      {/* ==================== FLOATING BUTTONS LEFT SIDE (Home + Restart) - TAMPIL DI DESKTOP ==================== */}
      {typeof window !== 'undefined' && createPortal(
        <div className="hidden lg:flex fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-[99999] flex-col gap-3 sm:gap-4">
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
                <div className="relative bg-black text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/20 shadow-lg">
                  {t('common.home') || 'HOME'}
                  <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent border-r-[8px] border-r-black"></div>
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
              disabled={isRestarting || !resolvedHostId || !resolvedQuizId}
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
                <div className="relative bg-black text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/20 shadow-lg">
                  {t('common.restart') || 'RESTART'}
                  <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent border-r-[8px] border-r-black"></div>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ==================== STATISTICS BUTTON (RIGHT SIDE) - TAMPIL DI DESKTOP ==================== */}
      {typeof window !== 'undefined' && createPortal(
        <div className="hidden lg:block fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-[99999]">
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
                <div className="relative bg-black text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/20 shadow-lg">
                  {t('leaderboard.statistics') || 'STATS'}
                  <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent border-l-[8px] border-l-black"></div>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* ==================== UNIFIED MOBILE/TABLET BOTTOM FLOATING BAR (Home, Restart, Stats) via React Portal ==================== */}
      {typeof window !== 'undefined' && createPortal(
        <div
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[99999] flex lg:hidden items-center gap-3 bg-slate-950/80 border-2 border-black p-2.5 px-4 shadow-[4px_4px_0px_rgba(0,0,0,1)] backdrop-blur-md"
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
            disabled={isRestarting || !resolvedHostId || !resolvedQuizId}
            className="w-10 h-10 flex items-center justify-center active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50 transition-all"
            style={{
              background: '#06b6d4',
              border: '2px solid black',
              borderRadius: '0px',
              boxShadow: `2px 2px 0px black, inset -1px -1px 0px rgba(0,0,0,0.2)`,
            }}
            aria-label="Restart"
          >
            <RotateCw className="h-4 w-4 text-white" />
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
        </div>,
        document.body
      )}

      <PageCornerLogos />

      <div className="relative z-10 container mx-auto px-4 py-4 md:py-8 mt-16 md:mt-24 lg:mt-28 flex-1 flex flex-col min-h-0">

        {/* Mobile Leaderboard */}
        <div className="md:hidden w-full max-w-md mx-auto pb-24 relative z-0 flex-1 flex flex-col min-h-0">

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
                      <div className="relative w-full text-center px-1">
                        <PlayerName name={sortedPlayers[1].nickname} className="text-slate-200 text-xs font-bold block mx-auto truncate w-full" uppercase={false} />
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
                      <div className="relative w-full text-center px-1">
                        <PlayerName name={sortedPlayers[0].nickname} className="text-yellow-300 text-xs font-bold block mx-auto truncate w-full" uppercase={false} />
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
                      <div className="relative w-full text-center px-1">
                        <PlayerName name={sortedPlayers[2].nickname} className="text-amber-300 text-xs font-bold block mx-auto truncate w-full" uppercase={false} />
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
          <div className="bg-blue-900/80 border border-blue-700/80 rounded-sm p-3 backdrop-blur-xl relative z-10 shadow-[0_30px_80px_rgba(15,23,42,0.45)] mt-4 flex-initial min-h-0 flex flex-col max-h-full">
            {/* Table Header */}
            <div className="grid grid-cols-[minmax(36px,auto)_1.2fr_auto_auto] gap-3 items-center px-1 pb-3 mb-3 border-b border-blue-700/60 flex-shrink-0">
              <div className="text-[9px] uppercase tracking-[0.35em] text-yellow-400 font-bold text-left">{t('leaderboard.rank') || 'JUARA'}</div>
              <div className="text-[9px] uppercase tracking-[0.35em] text-yellow-400 font-bold text-left">{t('leaderboard.player') || 'NAMA'}</div>
              <div className="text-[9px] uppercase tracking-[0.35em] text-yellow-400 font-bold text-right">{t('leaderboard.score') || 'SKOR'}</div>
              <div className="text-[9px] uppercase tracking-[0.35em] text-yellow-400 font-bold text-right">{t('leaderboard.time') || 'WAKTU'}</div>
            </div>
            {/* Table Rows */}
            <div className="space-y-3 flex-1 min-h-0 overflow-y-auto pr-1">
              {sortedPlayers.map((player, index) => {
                const rank = index + 1
                const scoreStatus = getScoreStatusColor(player)
                const isLowScore = scoreStatus === 'low'
                const rowBg = isLowScore ? 'from-red-950/90 to-red-900/90 border-red-500/40' : 'from-green-950/90 to-emerald-950/90 border-green-500/40'
                const rankStyle = rank === 1 ? 'text-yellow-300' : rank === 2 ? 'text-slate-200' : rank === 3 ? 'text-amber-300' : 'text-slate-300'

                return (
                  <div key={player.id} className="relative group">

                    <div className="grid grid-cols-[minmax(36px,auto)_1.4fr_auto_auto] items-center gap-8">
                      <div className={`flex items-center justify-center text-[9px] font-bold ${rankStyle}`}>
                        #{rank}
                      </div>

                      <div className="flex items-center gap-3 min-w-0">
                        {/* <div className="h-10 w-10 rounded-full border border-slate-700 bg-slate-900 overflow-hidden flex-shrink-0 shadow-inner">
                          {/^https?:\/\//.test(player.avatar) ? (
                            <RobustGoogleAvatar avatarUrl={player.avatar} alt={player.nickname} width={40} height={40} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-slate-600 to-slate-800 flex items-center justify-center text-white font-bold text-base">
                              {player.nickname.charAt(0).toUpperCase()}
                            </div>
                          )}
                        </div> */}
                        <div className="min-w-0">
                          <PlayerName name={player.nickname} className="text-[9px] font-semibold text-white" uppercase={false} />
                        </div>
                      </div>

                      <div className="text-right">
                        <div className={`${isLowScore ? 'text-red-500' : 'text-green-500'} font-bold text-[9px] `}>{Math.min(player.quizScore || 0, 100)}</div>
                      </div>

                      <div className="text-right flex flex-col items-end gap-0">
                        <span className={`${isLowScore ? 'text-red-500' : 'text-green-500'} font-semibold text-[9px] tracking-wide`}>{formatTime(player.timeSpent || 0)}</span>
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
            <div className="flex justify-center items-center gap-3 md:gap-4 lg:gap-6 xl:gap-12 relative">
              {/* Rank 2 */}
              {sortedPlayers[1] && (
                <div className="flex flex-col items-center relative group self-end mb-8">
                  <div className="relative transform group-hover:scale-105 transition-all duration-500">
                    <div className="absolute inset-0 bg-gradient-to-br from-slate-400/30 to-slate-600/30 blur-xl group-hover:blur-2xl"></div>
                    <div className="relative bg-gradient-to-br from-slate-500/40 to-slate-700/40 border-4 border-slate-400/70 rounded-3xl p-3 md:p-4 lg:p-5 xl:p-8 backdrop-blur-sm shadow-2xl min-w-[180px] max-w-[180px] w-[180px] md:min-w-[200px] md:max-w-[200px] md:w-[200px] lg:min-w-[220px] lg:max-w-[220px] lg:w-[220px] xl:min-w-[280px] xl:max-w-[280px] xl:w-[280px]">
                      <div className="absolute top-3 right-3 w-8 h-8 md:top-3.5 md:right-3.5 md:w-9 md:h-9 xl:top-4 xl:right-4 xl:w-10 xl:h-10 bg-gradient-to-br from-slate-300 to-slate-500 rounded-full border-2 border-white shadow-lg flex items-center justify-center"><span className="text-sm md:text-base xl:text-lg font-bold text-white">2</span></div>
                      <div className="w-16 h-16 md:w-18 md:h-18 lg:w-20 lg:h-20 xl:w-24 xl:h-24 rounded-full border-4 border-slate-400 overflow-hidden mx-auto mb-4 lg:mb-5 xl:mb-6 shadow-2xl">
                        {/^https?:\/\//.test(sortedPlayers[1].avatar) ? (<RobustGoogleAvatar avatarUrl={sortedPlayers[1].avatar} alt={sortedPlayers[1].nickname} width={96} height={96} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-slate-500 to-slate-600 flex items-center justify-center"><span className="text-xl lg:text-2xl xl:text-3xl font-bold text-white">{sortedPlayers[1].nickname.charAt(0).toUpperCase()}</span></div>)}
                      </div>
                      <div className="relative text-center w-full">
                        <PlayerName name={sortedPlayers[1].nickname} className="text-base md:text-lg lg:text-xl xl:text-2xl font-bold text-white mb-3 lg:mb-4 xl:mb-6 block leading-tight drop-shadow-[0_1.2px_1.2px_rgba(0,0,0,0.8)] mx-auto truncate w-full" uppercase={false} />
                      </div>
                      <div className="bg-gradient-to-r from-slate-400 to-slate-600 rounded-2xl px-2 py-2 md:px-4 md:py-3 lg:px-6 lg:py-4 xl:px-8 xl:py-6 shadow-2xl"><div className="text-xl md:text-2xl lg:text-3xl xl:text-5xl font-bold text-white text-center">{sortedPlayers[1].quizScore || 0}</div></div>
                    </div>
                  </div>
                </div>
              )}

              {/* Rank 1 - Champion */}
              {champion && (
                <div className="flex flex-col items-center relative z-20 group -mt-8">
                  <div className="relative transform group-hover:scale-[1.02] transition-all duration-300">
                    <div className="absolute -inset-4 bg-gradient-to-br from-yellow-400/30 via-amber-400/20 to-yellow-500/30 rounded-3xl blur-2xl opacity-60 group-hover:opacity-80"></div>
                    <div className="relative bg-gradient-to-b from-yellow-300 via-yellow-200 to-yellow-400 rounded-3xl p-4 md:p-5 lg:p-6 xl:p-12 shadow-[0_25px_70px_rgba(251,191,36,0.5)] min-w-[240px] max-w-[240px] w-[240px] md:min-w-[260px] md:max-w-[260px] md:w-[260px] lg:min-w-[280px] lg:max-w-[280px] lg:w-[280px] xl:min-w-[360px] xl:max-w-[360px] xl:w-[360px] border-4 border-yellow-100/70">
                      <div className="absolute top-4 left-4 lg:top-6 lg:left-6 opacity-60"><Sparkles className="w-4 h-4 lg:w-5 lg:h-5 text-yellow-600" /></div>
                      <div className="absolute top-4 right-4 lg:top-6 lg:right-6 flex items-start justify-center gap-0"><Star className="w-4 h-4 lg:w-5 lg:h-5 text-yellow-600 -mt-1.5 -mr-1 z-10" fill="currentColor" /><div className="w-10 h-10 md:w-12 md:h-12 xl:w-14 xl:h-14 bg-gradient-to-br from-yellow-500 to-amber-600 rounded-full border-3 border-white shadow-lg flex items-center justify-center relative"><span className="text-lg md:text-xl xl:text-2xl font-bold text-white">1</span></div></div>
                      <div className="relative w-24 h-24 md:w-28 md:h-28 lg:w-30 lg:h-30 xl:w-36 xl:h-36 mx-auto mb-4 lg:mb-5 xl:mb-6">
                        <div className="w-full h-full rounded-full bg-white p-1.5 md:p-2 shadow-2xl border-4 border-yellow-100">
                          <div className="w-full h-full rounded-full overflow-hidden bg-white">
                            {/^https?:\/\//.test(champion.avatar) ? (<RobustGoogleAvatar avatarUrl={champion.avatar} alt={champion.nickname} width={128} height={128} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-yellow-400 to-amber-500 flex items-center justify-center"><span className="text-xl md:text-2xl lg:text-3xl xl:text-4xl font-bold text-white">{champion.nickname.charAt(0).toUpperCase()}</span></div>)}
                          </div>
                        </div>
                      </div>
                      <div className="relative text-center w-full">
                        <PlayerName name={champion.nickname} className="text-lg md:text-xl lg:text-2xl font-bold text-white mb-1 block leading-tight drop-shadow-[0_1.2px_1.2px_rgba(0,0,0,0.8)] mx-auto truncate w-full" uppercase={false} />
                      </div>
                      <div className="mt-4 lg:mt-6 xl:mt-8 bg-gradient-to-br from-amber-600 to-yellow-700 rounded-2xl px-3 py-2 md:px-6 md:py-4 lg:px-8 lg:py-5 xl:px-10 xl:py-7 shadow-lg border-2 border-amber-700/40"><div className="text-xl md:text-2xl lg:text-3xl xl:text-5xl font-bold text-white text-center leading-none">{Math.min(champion.quizScore || 0, 100)}</div></div>
                      <div className="absolute bottom-4 left-4 lg:bottom-6 lg:left-6 opacity-50"><Zap className="w-4 h-4 lg:w-5 lg:h-5 text-yellow-700" /></div>
                      <div className="absolute bottom-4 right-4 lg:bottom-6 lg:right-6 opacity-50"><Award className="w-4 h-4 lg:w-5 lg:h-5 text-amber-700" /></div>
                    </div>
                  </div>
                </div>
              )}

              {/* Rank 3 */}
              {sortedPlayers[2] && (
                <div className="flex flex-col items-center relative group self-end mb-8">
                  <div className="relative transform group-hover:scale-105 transition-all duration-500">
                    <div className="absolute inset-0 bg-gradient-to-br from-amber-500/30 to-orange-600/30 blur-xl group-hover:blur-2xl"></div>
                    <div className="relative bg-gradient-to-br from-amber-600/40 to-orange-700/40 border-4 border-amber-500/70 rounded-3xl p-3 md:p-4 lg:p-5 xl:p-8 backdrop-blur-sm shadow-2xl min-w-[180px] max-w-[180px] w-[180px] md:min-w-[200px] md:max-w-[200px] md:w-[200px] lg:min-w-[220px] lg:max-w-[220px] lg:w-[220px] xl:min-w-[280px] xl:max-w-[280px] xl:w-[280px]">
                      <div className="absolute top-3 right-3 w-8 h-8 md:top-3.5 md:right-3.5 md:w-9 md:h-9 xl:top-4 xl:right-4 xl:w-10 xl:h-10 bg-gradient-to-br from-amber-500 to-orange-600 rounded-full border-2 border-white shadow-lg flex items-center justify-center"><span className="text-sm md:text-base xl:text-lg font-bold text-white">3</span></div>
                      <div className="w-16 h-16 md:w-18 md:h-18 lg:w-20 lg:h-20 xl:w-24 xl:h-24 rounded-full border-4 border-amber-500 overflow-hidden mx-auto mb-4 lg:mb-5 xl:mb-6 shadow-2xl">
                        {/^https?:\/\//.test(sortedPlayers[2].avatar) ? (<RobustGoogleAvatar avatarUrl={sortedPlayers[2].avatar} alt={sortedPlayers[2].nickname} width={96} height={96} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center"><span className="text-xl lg:text-2xl xl:text-3xl font-bold text-white">{sortedPlayers[2].nickname.charAt(0).toUpperCase()}</span></div>)}
                      </div>
                      <div className="relative text-center w-full">
                        <PlayerName name={sortedPlayers[2].nickname} className="text-base md:text-lg lg:text-xl xl:text-2xl font-bold text-white mb-3 lg:mb-4 xl:mb-6 block leading-tight drop-shadow-[0_1.2px_1.2px_rgba(0,0,0,0.8)] mx-auto truncate w-full" uppercase={false} />
                      </div>
                      <div className="bg-gradient-to-r from-amber-500 to-orange-600 rounded-2xl px-2 py-2 md:px-4 md:py-3 lg:px-6 lg:py-4 xl:px-8 xl:py-6 shadow-2xl"><div className="text-xl md:text-2xl lg:text-3xl xl:text-5xl font-bold text-white text-center">{sortedPlayers[2].quizScore || 0}</div></div>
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
                  const scoreStatus = getScoreStatusColor(player)
                  const isLowScore = scoreStatus === 'low'
                  return (
                    <div key={player.id} className="group relative">
                      <div className="absolute inset-0 bg-gradient-to-r from-indigo-400/20 to-purple-400/20 rounded-lg blur-md group-hover:blur-lg transition-all duration-500 opacity-0 group-hover:opacity-100"></div>
                      <div className="relative bg-gradient-to-r from-slate-800/60 to-slate-900/60 rounded-lg p-3 border border-slate-600/50 backdrop-blur-sm hover:shadow-lg transition-all duration-300 hover:scale-[1.01] hover:border-indigo-400/60">
                        <div className="grid grid-cols-[100px_1.5fr_100px_100px] items-center gap-3 px-2">
                          {/* Rank */}
                          <div className={`font-bold text-base ${rank === 1 ? 'text-yellow-400' : rank === 2 ? 'text-slate-300' : rank === 3 ? 'text-amber-400' : 'text-white'} whitespace-nowrap`}>#{rank}</div>

                          {/* Player Info */}
                          <div className="flex items-center gap-3 min-w-0">
                            {/* <div className="w-10 h-10 rounded-full border-2 border-slate-400 overflow-hidden shadow-md flex-shrink-0">
                              {/^https?:\/\//.test(player.avatar) ? (<RobustGoogleAvatar avatarUrl={player.avatar} alt={player.nickname} width={40} height={40} className="w-full h-full object-cover" />) : (<div className="w-full h-full bg-gradient-to-br from-slate-500 to-slate-600 flex items-center justify-center"><span className="text-white font-bold text-sm">{player.nickname.charAt(0).toUpperCase()}</span></div>)}
                            </div> */}
                            <div className="relative min-w-0 flex-1">
                              <PlayerName name={player.nickname} className="font-bold text-sm text-white truncate w-full block" uppercase={false} />
                            </div>
                          </div>

                          {/* Score */}
                          <div className="text-center">
                            <span className={`font-bold text-base ${isLowScore ? 'text-red-500' : 'text-green-500'}`}>
                              {Math.min(player.quizScore || 0, 100)}
                            </span>
                          </div>

                          {/* Time */}
                          <div className="text-center flex items-center justify-center gap-1 whitespace-nowrap"><Clock className={`w-3.5 h-3.5 ${isLowScore ? 'text-red-500' : 'text-green-500'}`} /><span className={`${isLowScore ? 'text-red-500' : 'text-green-500'} font-bold text-sm`}>{formatTime(player.timeSpent || 0)}</span></div>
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
      <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} className="hidden lg:block" />
    </div>
  )
}

export default function LeaderboardHostPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle title={`Leaderboard`} />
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