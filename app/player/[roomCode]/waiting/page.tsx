"use client"

import { useState, useEffect, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Users, Clock, UserX } from "lucide-react"
import { useDirectionalIcon } from "@/hooks/use-directional-icon"
import { useRoom } from "@/hooks/use-room"
import { roomManager } from "@/lib/room-manager"
import { sessionManager } from "@/lib/supabase-session-manager"
import { CountdownTimer } from "@/components/countdown-timer"
import { RobustGoogleAvatar } from "@/components/robust-google-avatar"
import { VirtualizedPlayerList } from "@/components/virtualized-player-grid"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos"
import { useTranslation } from "react-i18next"
import { PageTitle } from '@/components/PageTitle'
import { initQuizProgressForSession } from '@/lib/quiz-memory-flow'
import PlayerName from '@/components/player-name'
import { FullscreenPrompt } from "@/components/fullscreen-prompt"

export default function WaitingRoomPage() {
  const { t, i18n } = useTranslation()
  const params = useParams()
  const router = useRouter()
  const ArrowLeftIcon = useDirectionalIcon('arrow', 'left')
  const roomCode = (params.roomCode as string)?.toUpperCase()
  const { room, loading } = useRoom(roomCode)
  const [gameStarting, setGameStarting] = useState(false)
  const [forceCountdown, setForceCountdown] = useState(false)
  const [showFullscreenPrompt, setShowFullscreenPrompt] = useState(false)
  const [broadcastRoomData, setBroadcastRoomData] = useState<any>(null)

  // Helper: check if mobile device
  const isMobileDevice = () => {
    if (typeof window === 'undefined') return false
    return (
      window.innerWidth < 768 ||
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
    )
  }

  // Helper: check if already fullscreen
  const isAlreadyFullscreen = () => {
    if (typeof document === 'undefined') return false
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
      console.warn('[WaitingRoom] Failed to enter fullscreen:', err)
    }
  }

  const proceedToGame = () => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(`quiz-progress-${roomCode}`)
        localStorage.removeItem(`memory-cards-state-${roomCode}`)
        localStorage.removeItem(`memory-return-${roomCode}`)
        localStorage.removeItem(`memory-progress-${roomCode}`)
        localStorage.removeItem(`quiz-last-result-${roomCode}`)
      } catch { /* ignore storage errors */ }
    }

    const sessionKey = room?.startedAt ? `${roomCode}:${room.startedAt}` : undefined
    initQuizProgressForSession(roomCode, sessionKey)

    if (sessionKey && typeof window !== 'undefined') {
      try {
        localStorage.setItem(`quiz-session-key-${roomCode}`, sessionKey)
      } catch { /* ignore */ }
    }

    setGameStarting(true)
    router.push(`/player/${roomCode}/game/memory-challenge`)
  }

  const handleCountdownComplete = () => {
    console.log('[WaitingRoom] ✅ Countdown complete')

    // On mobile: show tap to fullscreen prompt
    if (isMobileDevice() && !isAlreadyFullscreen()) {
      setShowFullscreenPrompt(true)
      return
    }

    proceedToGame()
  }

  // Handle tap on fullscreen prompt
  const handleFullscreenTap = async () => {
    await requestFullscreen()
    proceedToGame()
  }
  // Synchronous init from localStorage — avoids the loading-screen flash on navigation.
  // On first render (client-side nav from join page), localStorage already has the
  // player data written by the join flow, so we can skip the loading state entirely.
  // Falls back to null on server or if localStorage doesn't match this roomCode.
  const [playerInfo, setPlayerInfo] = useState<{
    nickname: string
    avatar: string
    playerId: string
  } | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      const stored = localStorage.getItem('currentPlayer')
      if (stored) {
        const player = JSON.parse(stored)
        // roomCode is already defined above via useParams() — safe to reference here
        if (player.id && player.nickname && (!roomCode || !player.roomCode || player.roomCode.toUpperCase() === roomCode.toUpperCase())) {
          return { nickname: player.nickname, avatar: player.avatar || '', playerId: player.id }
        }
      }
    } catch { }
    return null
  })
  // Use ref to avoid stale closure in BroadcastChannel and subscription callbacks
  const playerInfoRef = useRef<{
    nickname: string
    avatar: string
    playerId: string
  } | null>(null)
  // Immediately sync ref with the lazy-initialised state so that kick detection
  // (BroadcastChannel handlers) works correctly before restorePlayerInfo effect runs.
  if (playerInfo !== null && playerInfoRef.current === null) {
    playerInfoRef.current = playerInfo
  }

  const [showExitDialog, setShowExitDialog] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)
  const isLeavingRef = useRef(false)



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

  // Restore player info from localStorage (fast, synchronous) then fallback to session DB
  useEffect(() => {
    const restorePlayerInfo = async () => {
      if (isLeavingRef.current) return

      // 1. Try localStorage first — instant, no DB queries
      if (typeof window !== 'undefined') {
        try {
          const storedPlayer = localStorage.getItem("currentPlayer")
          remoteLog(`restorePlayerInfo local check storedPlayer: ${storedPlayer}`)
          if (storedPlayer) {
            const player = JSON.parse(storedPlayer)
            if (player.roomCode === roomCode && player.id && player.nickname) {
              const playerData = {
                nickname: player.nickname,
                avatar: player.avatar,
                playerId: player.id,
              }
              if (isLeavingRef.current) return
              setPlayerInfo(playerData)
              playerInfoRef.current = playerData
              remoteLog(`restorePlayerInfo successfully restored from local: ${JSON.stringify(playerData)}`)
              return
            }
          }
        } catch (e: any) {
          remoteLog(`restorePlayerInfo local parse error: ${e.message}`, 'warn')
        }
      }

      // 2. Fallback to Supabase session (slower — queries rooms table)
      try {
        const sessionId = sessionManager.getSessionIdFromStorage()
        remoteLog(`restorePlayerInfo session fallback sessionId: ${sessionId}`)
        if (sessionId) {
          const sessionData = await sessionManager.getSessionData(sessionId)
          remoteLog(`restorePlayerInfo session fallback sessionData: ${JSON.stringify(sessionData)}`)
          if (sessionData && sessionData.user_type === 'player' && sessionData.room_code === roomCode) {
            const playerData = {
              nickname: sessionData.user_data.nickname,
              avatar: sessionData.user_data.avatar,
              playerId: sessionData.user_data.id,
            }
            if (isLeavingRef.current) return
            setPlayerInfo(playerData)
            playerInfoRef.current = playerData
            remoteLog(`restorePlayerInfo successfully restored from session: ${JSON.stringify(playerData)}`)
            return
          }
        }
      } catch (err: any) {
        remoteLog(`restorePlayerInfo session fallback failed: ${err.message}`, 'warn')
        console.warn("[WaitingRoom] Session DB restore failed:", err)
      }

      // 3. No valid player info found — redirect to join page
      if (isLeavingRef.current) return
      remoteLog(`restorePlayerInfo no valid player info found, redirecting to join page`)
      router.push(`/join?room=${roomCode}`)
    }

    restorePlayerInfo()
  }, [roomCode, router])

  // Listen for game start and countdown
  useEffect(() => {
    // 🔑 FIX TITIK 2: Prefetch game route bundle during countdown (10s before game starts)
    // so JS chunks are already cached in browser memory when router.push is executed.
    if (room?.status === "countdown" || (room?.countdownStartTime && !room?.gameStarted)) {
      console.log('[WaitingRoom] 🕐 Countdown detected — prefetching game route and showing timer')
      router.prefetch(`/player/${roomCode}/game/memory-challenge`)
      setForceCountdown(true)
      // Do NOT redirect here — let CountdownTimer call handleCountdownComplete when done
    } else if (room?.status === "quiz" && !gameStarting && !showFullscreenPrompt) {
      // Game already started (countdown already passed) → go directly
      proceedToGame()
    } else if (room?.status === "finished") {
      // 🔑 FIX: Host ended the game, redirect player to result page
      console.log('[WaitingRoom] 🏁 Game finished — redirecting player to result page')
      router.push(`/player/${roomCode}/result`)
    }
  }, [room?.status, room?.countdownStartTime, room?.gameStarted, gameStarting, roomCode, router])


  // Immediate countdown detection with aggressive polling
  useEffect(() => {
    if (!roomCode) return

    const broadcastChannel = new BroadcastChannel(`countdown-${roomCode}`)
    const hostLeftChannel = new BroadcastChannel(`host-left-${roomCode}`)

    broadcastChannel.onmessage = (event) => {
      if (event.data.type === 'countdown-started') {
        const countdownRoomData = {
          ...event.data.room,
          countdownStartTime: event.data.countdownStartTime,
          countdownDuration: event.data.countdownDuration
        }
        setBroadcastRoomData(countdownRoomData)
        setForceCountdown(true)
      }
    }

    hostLeftChannel.onmessage = (event) => {
      if (event.data.type === 'host-left' && event.data.roomCode === roomCode) {
        console.log('[WaitingRoom] Host left the room, redirecting...')
        sessionManager.clearSession().catch(console.error)
        if (typeof window !== 'undefined') localStorage.removeItem('currentPlayer')
        router.push('/join?message=host-left')
      }
    }

    const handleRealtimeKick = (event: any) => {
      const activePlayerId = playerInfoRef.current?.playerId
      remoteLog(`handleRealtimeKick listener triggered: ${JSON.stringify(event.detail)}, activePlayerId: ${activePlayerId}`)
      if (activePlayerId && event.detail.playerId === activePlayerId) {
        remoteLog(`Redirecting to / because handleRealtimeKick matches activePlayerId`)
        sessionManager.clearSession().catch(console.error)
        if (typeof window !== 'undefined') localStorage.removeItem('currentPlayer')
        window.location.href = '/'
      }
    }

    window.addEventListener(`kick-detected-${roomCode}` as any, handleRealtimeKick)

    return () => {
      window.removeEventListener(`kick-detected-${roomCode}` as any, handleRealtimeKick)
      broadcastChannel.close()
      hostLeftChannel.close()
    }
  }, [roomCode])
  // On slow phones, this effect runs AFTER playerInfo is populated from either
  // localStorage or the session-DB fallback, ensuring the listener always
  // has the correct, server-confirmed playerId — not a stale empty string.
  useEffect(() => {
    if (!roomCode || !playerInfo) return

    const kickChannel = new BroadcastChannel(`kick-${roomCode}`)
    kickChannel.onmessage = (event) => {
      const activePlayerId = playerInfoRef.current?.playerId
      remoteLog(`[ROBUST] kickChannel message: ${JSON.stringify(event.data)}, activePlayerId: ${activePlayerId}`)
      if (activePlayerId && event.data.type === 'player-kicked' && event.data.playerId === activePlayerId) {
        remoteLog(`[ROBUST] Redirecting to / because player-kicked broadcast matches activePlayerId`)
        sessionManager.clearSession().catch(console.error)
        if (typeof window !== 'undefined') localStorage.removeItem('currentPlayer')
        window.location.href = '/'
      }
    }

    return () => { kickChannel.close() }
  }, [roomCode, playerInfo])

  // Reactive kick detection and countdown check based on room updates
  const kickCheckRef = useRef<number>(0)
  const isKickedConfirming = useRef<boolean>(false)
  const joinTimeRef = useRef<number>(Date.now())

  useEffect(() => {
    if (!playerInfo || !room || !roomCode) return

    if (room.status === 'countdown') {
      setForceCountdown(true)
    }

    const isStillInRoom = room.players?.some(p => p.id === playerInfo.playerId)
    const isLobbyMode = room.status === 'waiting'
    const gracePeriodElapsed = Date.now() - joinTimeRef.current > 5000
    // 🔧 FIX: previously `hasPlayersInList` required players.length > 0, so when
    // current player was the ONLY one and got kicked, the resulting empty list
    // (length 0) bypassed the guard entirely. Now we treat an empty list as also
    // requiring a kick check — the player should always be in the list while waiting.
    const playerWasRemoved = !isStillInRoom

    remoteLog(`Reactive kick check: room players count: ${room.players?.length || 0}, playerInfo: ${JSON.stringify(playerInfo)}, isStillInRoom: ${isStillInRoom}`)

    if (playerWasRemoved && isLobbyMode && gracePeriodElapsed) {
      kickCheckRef.current += 1
      remoteLog(`Kick detected (check ${kickCheckRef.current}): player not in list. Scheduling verification...`, 'warn')

      if (!isKickedConfirming.current) {
        isKickedConfirming.current = true
        setTimeout(async () => {
          try {
            remoteLog(`Confirmation check: verifying if player is still missing...`)
            const freshRoom = await roomManager.getRoom(roomCode)
            const stillMissing = !freshRoom?.players?.some((p: any) => p.id === playerInfo.playerId)
            remoteLog(`Confirmation check results. freshRoom players: ${JSON.stringify(freshRoom?.players?.map(p => p.id))}, looking for: ${playerInfo.playerId}, stillMissing: ${stillMissing}`)
            if (stillMissing) {
              remoteLog(`Redirecting to / because kick confirmation is positive`, 'error')
              sessionManager.clearSession().catch(console.error)
              if (typeof window !== 'undefined') localStorage.removeItem('currentPlayer')
              window.location.href = '/'
            } else {
              isKickedConfirming.current = false
            }
          } catch (e: any) {
            remoteLog(`Confirmation check encountered error: ${e.message}`, 'error')
            isKickedConfirming.current = false
          }
        }, 3000)
      }
    } else if (isStillInRoom) {
      kickCheckRef.current = 0
      isKickedConfirming.current = false
    }
  }, [room, playerInfo, roomCode])

  // 🛡️ SAFEGUARD: Periodic self-check for slow networks / missed realtime events.
  // Every 8 s, directly query Supabase to confirm player is still in the room.
  // If not → treat as kicked and redirect. This is the last line of defence when
  // BroadcastChannel messages or Supabase realtime events fail to arrive on HP.
  useEffect(() => {
    if (!playerInfo || !roomCode) return

    const selfCheckInterval = setInterval(async () => {
      // Do not run self-check while leaving or if a kick confirmation is already in flight
      if (isLeavingRef.current || isKickedConfirming.current) return

      try {
        const freshRoom = await roomManager.getRoom(roomCode)
        if (!freshRoom) return // Room deleted — subscription will handle it
        if (freshRoom.status !== 'waiting') return // Game started — subscription will handle it

        const activePlayerId = playerInfoRef.current?.playerId
        if (!activePlayerId) return

        const gracePeriodElapsed = Date.now() - joinTimeRef.current > 8000
        if (!gracePeriodElapsed) return

        const isStillInRoom = freshRoom.players?.some((p: any) => p.id === activePlayerId)
        if (!isStillInRoom) {
          remoteLog(`[SAFEGUARD] Self-check: player ${activePlayerId} not found in room ${roomCode} — redirecting`, 'error')
          isKickedConfirming.current = true
          sessionManager.clearSession().catch(console.error)
          if (typeof window !== 'undefined') localStorage.removeItem('currentPlayer')
          window.location.href = '/'
        }
      } catch (err: any) {
        remoteLog(`[SAFEGUARD] Self-check error: ${err.message}`, 'warn')
      }
    }, 8000)

    return () => clearInterval(selfCheckInterval)
  }, [playerInfo, roomCode])

  // Detect when host deletes the room — useRoom subscription handles this via realtime
  // No separate polling needed; if room becomes null from useRoom, the UI handles it

  // We removed the beforeunload and pagehide automatic leaveRoom trigger to prevent
  // players from being kicked out when they refresh the page or switch browser tabs.
  // Players can still leave the lobby cleanly using the manual "Leave Room" button.

  // Handle mobile back button / browser back button
  useEffect(() => {
    if (typeof window === 'undefined') return

    // Push initial state so back button triggers popstate instead of navigating away
    window.history.pushState({ waitingRoom: true, roomCode }, '', window.location.href)

    const handlePopState = (event: PopStateEvent) => {
      // Show exit confirmation dialog instead of navigating away
      setShowExitDialog(true)
      // Push state back so the user stays on this page
      window.history.pushState({ waitingRoom: true, roomCode }, '', window.location.href)
    }

    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [roomCode])

  const handleLeaveRoom = async () => {
    if (isLeaving) return
    setIsLeaving(true)
    isLeavingRef.current = true
    if (playerInfo) {
      try {
        await roomManager.leaveRoom(roomCode, playerInfo.playerId, playerInfo.nickname)
      } catch (error) {
        console.error("[WaitingRoom] Error leaving room:", error)
      }
    }

    try {
      await sessionManager.clearSession()
    } catch (error) {
      console.error("[WaitingRoom] Error clearing session:", error)
    }

    if (typeof window !== 'undefined') {
      localStorage.removeItem("currentPlayer")
    }

    router.push("/")
  }






  // Don't show "room not found" while the room fetch is still in-flight —
  // that would cause a premature error screen when playerInfo arrived fast (lazy init)
  // but room hasn't loaded from the network yet.
  if (!room && !loading) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center px-4" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>

        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>
        <div className="relative z-10 text-center w-full max-w-sm">
          <div className="relative inline-block mb-4 sm:mb-6 w-full">
            <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-red-500 to-red-600 rounded-lg border-2 sm:border-4 border-black shadow-2xl p-4 sm:p-6">
              <div className="w-12 h-12 sm:w-16 sm:h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-3 sm:mb-4">
                <span className="text-xl sm:text-2xl">⚠️</span>
              </div>
              <h3 className="text-sm sm:text-base md:text-lg font-bold text-white mb-2 pixel-font">{t('waitingRoom.roomNotFound')}</h3>
              <p className="text-white/80 mb-3 sm:mb-4 pixel-font-sm text-xs sm:text-sm px-2">{t('waitingRoom.roomNotFoundDesc')}</p>
              <div className="space-y-2 sm:space-y-3">
                <div className="relative pixel-button-container">
                  <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-blue-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                  <Button
                    onClick={() => router.push(`/join?room=${roomCode}`)}
                    className="relative bg-linear-to-br from-blue-500 to-blue-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-blue-400 hover:to-blue-500 transform hover:scale-105 transition-all duration-200 font-bold w-full min-h-[44px]"
                  >
                    <span className="pixel-font-sm text-xs sm:text-sm">{t('waitingRoom.tryToRejoin')}</span>
                  </Button>
                </div>
                <div className="relative pixel-button-container">
                  <div className="absolute inset-0 bg-linear-to-br from-gray-600 to-gray-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                  <Button
                    onClick={() => router.push("/join")}
                    className="relative bg-linear-to-br from-gray-500 to-gray-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-gray-400 hover:to-gray-500 transform hover:scale-105 transition-all duration-200 font-bold w-full min-h-[44px]"
                  >
                    <span className="pixel-font-sm text-xs sm:text-sm">{t('waitingRoom.joinDifferentRoom')}</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Show tap to fullscreen prompt for mobile players
  if (showFullscreenPrompt) {
    return <FullscreenPrompt onFullscreen={handleFullscreenTap} />
  }

  // Show countdown timer if room is in countdown status or force countdown is true
  if ((room && room.status === "countdown") || forceCountdown) {
    const countdownRoom = broadcastRoomData || room
    return (
      <>

        <CountdownTimer
          room={countdownRoom || {
            code: roomCode,
            status: "countdown" as const,
            countdownStartTime: (countdownRoom as any)?.countdownStartTime || new Date().toISOString(),
            countdownDuration: (countdownRoom as any)?.countdownDuration || 10
          }}
          onCountdownComplete={handleCountdownComplete}
        />
      </>
    )
  }

  if (gameStarting) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center px-4" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>

        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>
        <div className="relative z-10 text-center w-full max-w-sm">
          <div className="relative inline-block mb-4 sm:mb-6 w-full">
            <div className="absolute inset-0 bg-linear-to-br from-green-600 to-green-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-green-500 to-green-600 rounded-lg border-2 sm:border-4 border-black shadow-2xl p-4 sm:p-6">
              <div className="w-12 h-12 sm:w-16 sm:h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-3 sm:mb-4">
                <span className="text-xl sm:text-2xl animate-pulse">🎮</span>
              </div>
              <h3 className="text-sm sm:text-base md:text-lg font-bold text-white mb-2 pixel-font">{t('waitingRoom.startingQuiz')}</h3>
              <p className="text-white/80 pixel-font-sm text-xs sm:text-sm">{t('waitingRoom.redirectingToGame')}</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>

      <PageTitle title={`Waiting Room`} />
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>

        <PageCornerLogos memoryQuizNoLink={true} />

        <div className={`relative z-10 container mx-auto px-2 sm:px-4 md:px-6 py-4 sm:py-6 md:py-8 ${pageCornerLogoContentPadding}`}>
          <div className="max-w-2xl mx-auto space-y-3 sm:space-y-4 md:space-y-6">
            <div className="relative pixel-waiting-container">
              <div className="absolute inset-0 bg-linear-to-br from-green-600 to-cyan-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <div className="relative bg-linear-to-br from-green-500 to-cyan-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl pixel-waiting-card">
                <div className="p-3 sm:p-4 md:p-6 relative">
                  {/* Responsive Header: exit button is now inside the card (not floating).
                      Grid columns: left / center / right. If the combined width of the
                      button + title is too large, `compactHeader` will place the
                      title on the right and the button on the left. Mobile shows icon-only. */}
                  <div className="flex flex-row items-center justify-between mb-3 sm:mb-4 md:mb-6">
                    <div className="flex justify-start">
                      <div className="inline-flex items-center justify-center h-8 sm:h-10 bg-white border-2 border-black rounded-lg px-2 sm:px-3">
                        <span className="text-black font-bold text-xs pixel-font flex items-center gap-1.5">
                          <Users className="h-3 w-3 sm:h-4 sm:w-4 shrink-0" />
                          <span>{room?.players?.length || 0}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <div className="relative pixel-button-container">
                        <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                        <AlertDialog open={showExitDialog} onOpenChange={(open) => { if (!isLeaving) setShowExitDialog(open) }}>
                          <AlertDialogTrigger asChild>
                            <Button
                              onClick={() => setShowExitDialog(true)}
                              className="relative flex items-center bg-linear-to-br from-red-500 to-red-600 border-2 border-black rounded-lg px-2 py-1 text-[9px] font-bold text-white transition-all duration-200 hover:scale-105 sm:px-3 sm:py-1.5 md:px-3 md:py-2"
                            >
                              <ArrowLeftIcon className="me-1 h-3 w-3 shrink-0" />
                              <span className="hidden md:inline ml-1 pixel-font-sm">{t('waitingRoom.leaveRoom')}</span>
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent className="bg-linear-to-br from-blue-500 to-purple-500 border-2 sm:border-4 border-black shadow-2xl pixel-dialog max-w-[90vw] sm:max-w-md">
                            <AlertDialogHeader>
                              <div className="text-center mb-3 sm:mb-4">
                                <div className="inline-block bg-white border-2 border-black rounded px-3 py-1.5 sm:px-4 sm:py-2 mb-2 sm:mb-3">
                                  <AlertDialogTitle className="text-black font-bold text-sm sm:text-base md:text-lg pixel-font">{t('waitingRoom.leaveRoomTitle')}</AlertDialogTitle>
                                </div>
                              </div>
                              <div className="bg-black/20 border border-white/30 rounded px-3 py-2 sm:px-4 sm:py-3 text-center">
                                <AlertDialogDescription className="text-white text-xs sm:text-sm pixel-font-sm">
                                  {t('waitingRoom.leaveRoomDesc')}
                                </AlertDialogDescription>
                              </div>
                            </AlertDialogHeader>
                            <AlertDialogFooter className="flex flex-col sm:flex-row gap-2 sm:gap-3 justify-center mt-4 sm:mt-6">
                              <div className="relative pixel-button-container w-full sm:w-auto">
                                <div className="absolute inset-0 bg-linear-to-br from-gray-600 to-gray-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                                <AlertDialogCancel
                                  onClick={() => {
                                    // Push history state back so next back button press shows dialog again
                                    window.history.pushState({ waitingRoom: true, roomCode }, '', window.location.href)
                                  }}
                                  className="relative bg-linear-to-br from-gray-500 to-gray-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-gray-400 hover:to-gray-500 transform hover:scale-105 transition-all duration-200 font-bold pixel-font-sm w-full sm:w-auto px-4 py-2 sm:px-6 sm:py-3 min-h-[44px]"
                                >
                                  {t('common.close')}
                                </AlertDialogCancel>
                              </div>
                              <div className="relative pixel-button-container w-full sm:w-auto">
                                <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                                <AlertDialogAction
                                  disabled={isLeaving}
                                  onClick={(e) => {
                                    e.preventDefault()
                                    handleLeaveRoom()
                                  }}
                                  className={`relative bg-linear-to-br from-red-500 to-red-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-red-400 hover:to-red-500 transform hover:scale-105 transition-all duration-200 font-bold pixel-font-sm w-full sm:w-auto px-4 py-2 sm:px-6 sm:py-3 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none disabled:hover:scale-100 ${isLeaving ? 'opacity-50 cursor-not-allowed pointer-events-none' : ''}`}
                                >
                                  {isLeaving ? "..." : t('common.leave')}
                                </AlertDialogAction>
                              </div>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  </div>

                  {/* Current Player Card */}
                  {playerInfo && (
                    <div className="mb-3 sm:mb-4 md:mb-6">
                      <div className="bg-blue-100 border-2 border-blue-500 rounded p-2 sm:p-3 pixel-player-card relative overflow-hidden flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                          <div className="w-8 h-8 sm:w-10 sm:h-10 shrink-0">
                            <RobustGoogleAvatar
                              avatarUrl={playerInfo.avatar}
                              alt={`${playerInfo.nickname} avatar`}
                              className="!w-full !h-full"
                              width={40}
                              height={40}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-black text-xs sm:text-sm truncate">
                              <PlayerName
                                name={playerInfo.nickname}
                                fullname={playerInfo.nickname}
                                className="truncate"
                              />
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0">
                          <span className="inline-block bg-blue-600 border-2 border-black text-white font-black text-[8px] sm:text-[9px] px-2 py-0.5 rounded pixel-font tracking-wider shadow-[2px_2px_0px_rgba(0,0,0,1)]">
                            {t('waitingRoom.you')}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Other Players Section */}
                  <div className="mb-3 sm:mb-4 md:mb-6">
                    <VirtualizedPlayerList
                      players={(room?.players ?? [])
                        .filter(player => player.nickname !== playerInfo?.nickname)
                        .map(player => ({
                          id: player.id,
                          nickname: player.nickname,
                          avatar: player.avatar,
                          isHost: player.isHost,
                          isCurrentPlayer: false
                        }))}
                      currentPlayerId={playerInfo?.playerId}
                    />
                  </div>

                  {/* Status Section */}
                  <div className="bg-black/20 border border-white/30 rounded p-3 sm:p-4 text-center">
                    <p className="text-white text-xs sm:text-sm pixel-font-sm leading-tight sm:leading-normal">
                      {room?.gameStarted ? t('waitingRoom.gameStartingSoon') : t('waitingRoom.waitingForHost')}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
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