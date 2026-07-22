"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Sparkles, Maximize } from "lucide-react"
import { useRoom } from "@/hooks/use-room"
import { CountdownTimer } from "@/components/countdown-timer"
import { sessionManager } from "@/lib/supabase-session-manager"
import { initQuizProgressForSession, memoryChallengePath } from "@/lib/quiz-memory-flow"
import { roomManager } from "@/lib/room-manager"
import { useTranslation } from "react-i18next"

interface CountdownPageProps {
  params: {
    roomCode: string
  }
  searchParams: {
    quizId?: string
    questionCount?: string
    timeLimit?: string
  }
}

export default function CountdownPage({ params, searchParams }: CountdownPageProps) {
  const router = useRouter()
  const { t } = useTranslation()
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [isHost, setIsHost] = useState(false)
  const [hostId, setHostId] = useState<string | null>(null)
  const { room, loading } = useRoom(params.roomCode)
  const [showFullscreenPrompt, setShowFullscreenPrompt] = useState(false)

  // Load player data from session manager
  useEffect(() => {
    const loadPlayerData = async () => {
      try {
        const sessionId = sessionManager.getSessionIdFromStorage()
        if (sessionId) {
          const sessionData = await sessionManager.getSessionData(sessionId)
          if (sessionData && sessionData.user_type === 'player') {
            setPlayerId(sessionData.user_data.id)
          } else if (sessionData && sessionData.user_type === 'host') {
            setPlayerId(sessionData.user_data.id)
            setHostId(sessionData.user_data.hostId)
            setIsHost(true)

          }
        }

        // Fallback to localStorage if session not found
        if (!playerId && typeof window !== 'undefined') {
          const player = localStorage.getItem("currentPlayer")
          if (player) {
            const playerInfo = JSON.parse(player)
            setPlayerId(playerInfo.id)
          }
        }
      } catch (error) {
        console.error("[Countdown] Error loading player data:", error)
      }
    }

    loadPlayerData()
  }, [])

  // Determine if user is host based on room data or session
  useEffect(() => {
    if (room && playerId) {
      // Check if this is a host by comparing with room.hostId
      if (room.hostId && hostId && room.hostId === hostId) {
        setIsHost(true)

        return
      }

      // Fallback: check if player is in room.players and is host
      const currentPlayer = room.players.find((p) => p.id === playerId)
      const hostStatus = currentPlayer?.isHost || false
      setIsHost(hostStatus)

    }
  }, [room, playerId, hostId])

  useEffect(() => {
    if (!loading && (!room || !room.gameStarted)) {
      router.push("/")
      return
    }
  }, [room, loading])

  // Helper: check if mobile device
  const isMobileDevice = () => {
    if (typeof window === 'undefined') return false
    return window.innerWidth < 768
  }

  // Helper: check if already fullscreen
  const isAlreadyFullscreen = () => {
    return !!(
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement ||
      (document as any).msFullscreenElement
    )
  }

  // Helper: request fullscreen
  const requestFullscreen = async () => {
    try {
      const doc = document.documentElement as any
      if (doc.requestFullscreen) {
        await doc.requestFullscreen()
      } else if (doc.webkitRequestFullscreen) {
        doc.webkitRequestFullscreen()
      } else if (doc.mozRequestFullScreen) {
        doc.mozRequestFullScreen()
      } else if (doc.msRequestFullscreen) {
        doc.msRequestFullscreen()
      }
    } catch (err) {
      console.warn('[Countdown] Failed to enter fullscreen:', err)
    }
  }

  // Helper: redirect to game
  const redirectToGame = () => {
    if (isHost && params.roomCode) {
      const savedHostId = sessionStorage.getItem("currentHostId") || localStorage.getItem("currentHostId") || ""
      void roomManager.startGame(params.roomCode, savedHostId).catch(() => {
        void roomManager.updateGameStatus(params.roomCode, 'quiz')
      })
      router.replace(`/host/${params.roomCode}/monitor`)
    } else {
      initQuizProgressForSession(params.roomCode)
      router.replace(memoryChallengePath(params.roomCode))
    }
  }

  const handleCountdownComplete = () => {
    // Clean up any event listeners that might trigger beforeunload
    window.removeEventListener('beforeunload', () => { })

    // On mobile: show fullscreen prompt (requires user tap)
    if (isMobileDevice() && !isAlreadyFullscreen()) {
      setShowFullscreenPrompt(true)
      return
    }

    // On desktop or already fullscreen: redirect immediately
    redirectToGame()
  }

  // Handle tap on fullscreen prompt
  const handleFullscreenTap = async () => {
    await requestFullscreen()
    redirectToGame()
  }

  // Handle skip (proceed without fullscreen)
  const handleSkipFullscreen = () => {
    redirectToGame()
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-background via-card to-muted flex items-center justify-center">
        <Card className="max-w-md mx-auto text-center">
          <CardContent className="py-8">
            <div className="text-lg">{t('lobby.loading')}</div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!room || !room.gameStarted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-background via-card to-muted flex items-center justify-center">
        <Card className="max-w-md mx-auto text-center">
          <CardContent className="py-8">
            <div className="text-lg">{t('lobby.invalidGameSession')}</div>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Show fullscreen prompt for mobile players
  if (showFullscreenPrompt) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>

        <div className="relative z-10 text-center w-full max-w-xs px-6">
          {/* Icon */}
          <div className="w-14 h-14 mx-auto bg-white/10 border-2 border-white/20 rounded-xl flex items-center justify-center mb-5 backdrop-blur-sm">
            <Maximize className="w-7 h-7 text-white" />
          </div>

          {/* Title */}
          <h3 className="text-base sm:text-lg font-bold text-white mb-1.5 pixel-font">
            {t('lobby.fullscreenTitle', 'LAYAR PENUH')}
          </h3>
          <p className="text-white/60 text-xs mb-6">
            {t('lobby.fullscreenDesc', 'Ketuk untuk masuk mode layar penuh')}
          </p>

          {/* Fullscreen Button */}
          <button
            onClick={handleFullscreenTap}
            className="w-full bg-white text-slate-900 font-bold text-sm py-3 rounded-xl active:scale-95 transition-transform mb-3 shadow-lg"
          >
            <span className="flex items-center justify-center gap-2">
              <Maximize className="w-4 h-4" />
              {t('lobby.tapFullscreen', 'TAP UNTUK LAYAR PENUH')}
            </span>
          </button>

          {/* Skip */}
          <button
            onClick={handleSkipFullscreen}
            className="text-white/40 hover:text-white/60 text-xs py-2 transition-colors"
          >
            {t('common.skip', 'LEWATI')}
          </button>
        </div>
      </div>
    )
  }

  // Show countdown timer if room is in countdown status
  if (room.status === "countdown") {
    return <CountdownTimer room={room} playerId={playerId || undefined} isHost={isHost} onCountdownComplete={handleCountdownComplete} />
  }

  // Fallback countdown for backward compatibility
  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-card to-muted flex items-center justify-center">
      <Card className="max-w-md mx-auto text-center border-2 border-primary/20">
        <CardContent className="py-16">
          <div className="flex items-center justify-center gap-2 mb-6">
            <Sparkles className="h-8 w-8 text-primary animate-pulse" />
            <h1 className="text-2xl font-bold">{t('lobby.getReady')}</h1>
            <Sparkles className="h-8 w-8 text-accent animate-pulse" />
          </div>

          <div className="text-8xl font-bold text-primary mb-6 animate-bounce">10</div>

          <p className="text-lg text-muted-foreground mb-4">{t('lobby.quizAboutToBegin')}</p>

          <div className="text-sm text-muted-foreground">
            {t('lobby.remember')}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
