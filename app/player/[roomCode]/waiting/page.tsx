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

export default function WaitingRoomPage() {
  const { t, i18n } = useTranslation()
  const params = useParams()
  const router = useRouter()
  const ArrowLeftIcon = useDirectionalIcon('arrow', 'left')
  const roomCode = params.roomCode as string
  const { room, loading } = useRoom(roomCode)
  const [gameStarting, setGameStarting] = useState(false)
  const [forceCountdown, setForceCountdown] = useState(false)
  const [broadcastRoomData, setBroadcastRoomData] = useState<any>(null)
  const [playerInfo, setPlayerInfo] = useState<{
    nickname: string
    avatar: string
    playerId: string
  } | null>(null)
  // Use ref to avoid stale closure in BroadcastChannel and subscription callbacks
  const playerInfoRef = useRef<{
    nickname: string
    avatar: string
    playerId: string
  } | null>(null)
  const [previousPlayerCount, setPreviousPlayerCount] = useState(0)
  const [showPlayerJoinedAnimation, setShowPlayerJoinedAnimation] = useState(false)
  const [kickedDialogOpen, setKickedDialogOpen] = useState(false)
  const kickedTimeoutRef = useRef<number | null>(null)

  // Dialog component shown when player is kicked
  const KickedDialog = () => (
    <AlertDialog open={kickedDialogOpen} onOpenChange={(open) => setKickedDialogOpen(open)}>
      <AlertDialogContent className="bg-linear-to-br from-blue-500 to-purple-500 border-2 sm:border-4 border-black shadow-2xl pixel-dialog max-w-[90vw] sm:max-w-md">
        <AlertDialogHeader>
          <div className="text-center mb-3 sm:mb-4">
            <div className="inline-block bg-white border-2 border-black rounded px-3 py-1.5 sm:px-4 sm:py-2 mb-2 sm:mb-3">
              <div className="flex items-center gap-3 justify-center">
                <div className="w-8 h-8 bg-white border-2 border-black rounded flex items-center justify-center">
                  <UserX className="h-5 w-5 text-black" />
                </div>
                <AlertDialogTitle className="text-black font-bold text-sm sm:text-base md:text-lg pixel-font">{t('waitingRoom.kickedTitle')}</AlertDialogTitle>
              </div>
            </div>
          </div>
          <div className="bg-black/20 border border-white/30 rounded px-3 py-2 sm:px-4 sm:py-3 text-center" dir={i18n.dir()}>
            <AlertDialogDescription className="text-white text-xs sm:text-sm pixel-font-sm">
              {t('waitingRoom.kickedDesc')}
            </AlertDialogDescription>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex flex-col sm:flex-row gap-2 sm:gap-3 justify-center mt-4 sm:mt-6">
          <div className="relative pixel-button-container w-full sm:w-auto">
            <div className="absolute inset-0 bg-linear-to-br from-gray-600 to-gray-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <AlertDialogAction
              onClick={() => {
                setKickedDialogOpen(false)
                if (kickedTimeoutRef.current) {
                  window.clearTimeout(kickedTimeoutRef.current)
                  kickedTimeoutRef.current = null
                }
                router.push('/')
              }}
              className="relative bg-linear-to-br from-red-500 to-red-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-red-400 hover:to-red-500 transform hover:scale-105 transition-all duration-200 font-bold pixel-font-sm w-full sm:w-auto px-4 py-2 sm:px-6 sm:py-3 min-h-[44px]"
            >
              {t('common.home')}
            </AlertDialogAction>
          </div>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  useEffect(() => {
    return () => {
      if (kickedTimeoutRef.current) {
        window.clearTimeout(kickedTimeoutRef.current)
        kickedTimeoutRef.current = null
      }
    }
  }, [])
  const headerRef = useRef<HTMLDivElement | null>(null)
  const exitBtnRef = useRef<HTMLButtonElement | null>(null)
  const titleRef = useRef<HTMLDivElement | null>(null)
  const [compactHeader, setCompactHeader] = useState(false)

  // Restore player info from Supabase session on page load/refresh
  useEffect(() => {
    const restorePlayerInfo = async () => {
      try {
        // Try to get session from Supabase
        const sessionId = sessionManager.getSessionIdFromStorage()

        if (sessionId) {
          const sessionData = await sessionManager.getSessionData(sessionId)

          if (sessionData && sessionData.user_type === 'player' && sessionData.room_code === roomCode) {
            const playerData = {
              nickname: sessionData.user_data.nickname,
              avatar: sessionData.user_data.avatar,
              playerId: sessionData.user_data.id,
            }
            setPlayerInfo(playerData)
            playerInfoRef.current = playerData
            return
          }
        }

        // Fallback to localStorage if Supabase session not found
        if (typeof window !== 'undefined') {
          const storedPlayer = localStorage.getItem("currentPlayer")

          if (storedPlayer) {
            try {
              const player = JSON.parse(storedPlayer)

              if (player.roomCode === roomCode) {
                const playerData = {
                  nickname: player.nickname,
                  avatar: player.avatar,
                  playerId: player.id,
                }
                setPlayerInfo(playerData)
                playerInfoRef.current = playerData
                return
              }
            } catch (error) {
              console.error("[WaitingRoom] Error parsing stored player info:", error)
            }
          }
        }

        // Try to get player info from room data (as fallback)
        if (room && room.players && room.players.length > 0) {
          const firstPlayer = room.players[0]
          const playerData = {
            nickname: firstPlayer.nickname,
            avatar: firstPlayer.avatar,
            playerId: firstPlayer.id,
          }
          setPlayerInfo(playerData)
          playerInfoRef.current = playerData
          return
        }

        // If still no valid player info found, redirect to join page
        router.push(`/join?room=${roomCode}`)
      } catch (error) {
        console.error("[WaitingRoom] Error restoring player info:", error)
        router.push(`/join?room=${roomCode}`)
      }
    }

    restorePlayerInfo()
  }, [roomCode, router, room])

  // Listen for game start and countdown
  useEffect(() => {
    // 🔑 FIX: When countdown is detected, DON'T redirect immediately.
    // Show CountdownTimer in this page, then redirect AFTER countdown finishes.
    // Previously, redirect to /quiz happened immediately, which then triggered
    // shouldRedirectToInitialMemory() → skipping the countdown display entirely.
    if (room?.status === "countdown" || (room?.countdownStartTime && !room?.gameStarted)) {
      console.log('[WaitingRoom] 🕐 Countdown detected — showing timer here, will redirect after it ends')
      setForceCountdown(true)
      // Do NOT redirect here — let CountdownTimer call handleCountdownComplete when done
    } else if (room?.status === "quiz" && !gameStarting) {
      // Game already started (countdown already passed) → go directly
      setGameStarting(true)
      router.push(`/player/${roomCode}/game/memory-challenge`)
    } else if (room?.status === "finished") {
      // 🔑 FIX: Host ended the game, redirect player to result page
      console.log('[WaitingRoom] 🏁 Game finished — redirecting player to result page')
      router.push(`/player/${roomCode}/result`)
    }
  }, [room?.status, room?.countdownStartTime, room?.gameStarted, gameStarting, roomCode])

  // Detect new players joining and show animation
  useEffect(() => {
    if (room && room.players) {
      const currentPlayerCount = room.players.length

      if (previousPlayerCount > 0 && currentPlayerCount > previousPlayerCount) {
        setShowPlayerJoinedAnimation(true)
        setTimeout(() => {
          setShowPlayerJoinedAnimation(false)
        }, 3000)
      }
      setPreviousPlayerCount(currentPlayerCount)
    }
  }, [room?.players, previousPlayerCount])

  // Immediate countdown detection with aggressive polling
  useEffect(() => {
    if (!roomCode) return

    const broadcastChannel = new BroadcastChannel(`countdown-${roomCode}`)
    const kickChannel = new BroadcastChannel(`kick-${roomCode}`)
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

    kickChannel.onmessage = (event) => {
      const currentPlayerInfo = playerInfoRef.current
      if (event.data.type === 'player-kicked' && event.data.playerId === currentPlayerInfo?.playerId) {
        // Clear session + show kicked dialog, then redirect to homepage
        sessionManager.clearSession().catch(console.error)
        if (typeof window !== 'undefined') {
          localStorage.removeItem("currentPlayer")
        }
        if (!kickedTimeoutRef.current) {
          setKickedDialogOpen(true)
          kickedTimeoutRef.current = window.setTimeout(() => {
            setKickedDialogOpen(false)
            kickedTimeoutRef.current = null
            router.push('/')
          }, 2000)
        }
      }
    }

    hostLeftChannel.onmessage = (event) => {
      if (event.data.type === 'host-left' && event.data.roomCode === roomCode) {
        console.log('[WaitingRoom] Host left the room, redirecting...')
        sessionManager.clearSession().catch(console.error)
        if (typeof window !== 'undefined') {
          localStorage.removeItem("currentPlayer")
        }
        router.push("/join?message=host-left")
      }
    }

    const checkCountdownImmediately = async () => {
      try {
        const currentRoom = await roomManager.getRoom(roomCode)
        if (currentRoom?.status === "countdown") {
          setForceCountdown(true)
        }
      } catch (error) {
        console.error("[WaitingRoom] Error in immediate countdown check:", error)
      }
    }

    checkCountdownImmediately()

    const handleCountdownDetected = (event: CustomEvent) => {
      setForceCountdown(true)
    }

    const handleRealtimeKick = (event: any) => {
      const currentPlayerInfo = playerInfoRef.current
      if (event.detail.playerId === currentPlayerInfo?.playerId) {
        console.log('[WaitingRoom] 👢 Kicked via PROFESSIONAL REALTIME SIGNAL')
        sessionManager.clearSession().catch(console.error)
        if (typeof window !== 'undefined') {
          localStorage.removeItem("currentPlayer")
        }
        if (!kickedTimeoutRef.current) {
          setKickedDialogOpen(true)
          kickedTimeoutRef.current = window.setTimeout(() => {
            setKickedDialogOpen(false)
            kickedTimeoutRef.current = null
            router.push('/')
          }, 2000)
        }
      }
    }
    window.addEventListener(`kick-detected-${roomCode}` as any, handleRealtimeKick)

    return () => {
      window.removeEventListener('countdown-detected', handleCountdownDetected as EventListener)
      window.removeEventListener(`kick-detected-${roomCode}` as any, handleRealtimeKick)
      broadcastChannel.close()
      kickChannel.close()
      hostLeftChannel.close()
    }
  }, [roomCode])

  // Reactive kick detection and countdown check based on room updates
  const kickCheckRef = useRef<number>(0)
  const isKickedConfirming = useRef<boolean>(false)
  const joinTimeRef = useRef<number>(Date.now())

  useEffect(() => {
    if (!playerInfo || !room || !roomCode) return

    if (room.status === "countdown") {
      setForceCountdown(true)
    }

    const isStillInRoom = room.players?.some(p => p.id === playerInfo.playerId)
    const isLobbyMode = room.status === 'waiting'
    const gracePeriodElapsed = Date.now() - joinTimeRef.current > 5000

    if (room.players && !isStillInRoom && isLobbyMode && gracePeriodElapsed) {
      kickCheckRef.current += 1
      console.warn(`[WaitingRoom] 👢 Kick detected (check ${kickCheckRef.current}): Not in list`)

      if (!isKickedConfirming.current) {
        isKickedConfirming.current = true
        setTimeout(async () => {
          try {
            console.log('[WaitingRoom] 👢 Confirmation check: verifies if still kicked...')
            const freshRoom = await roomManager.getRoom(roomCode)
            const stillMissing = !freshRoom || !freshRoom.players?.some((p: any) => p.id === playerInfo.playerId)

            if (stillMissing) {
              console.log('[WaitingRoom] 👢 KICK CONFIRMED by confirmation check')
              sessionManager.clearSession().catch(console.error)
              if (typeof window !== 'undefined') {
                localStorage.removeItem("currentPlayer")
              }
              if (!kickedTimeoutRef.current) {
                setKickedDialogOpen(true)
                kickedTimeoutRef.current = window.setTimeout(() => {
                  setKickedDialogOpen(false)
                  kickedTimeoutRef.current = null
                  router.push('/')
                }, 2000)
              }
            } else {
              console.log('[WaitingRoom] 😇 Player found in fresh room data, cancelling kick.')
              isKickedConfirming.current = false
              kickCheckRef.current = 0
            }
          } catch (e) {
            isKickedConfirming.current = false
          }
        }, 3000)
      }
    } else if (isStillInRoom) {
      kickCheckRef.current = 0
      isKickedConfirming.current = false
    }
  }, [room, playerInfo, roomCode])

  // Detect when host deletes the room (cross-device support via polling)
  useEffect(() => {
    if (!roomCode || !playerInfo) return

    let hasRedirected = false

    const checkRoomExists = async () => {
      if (hasRedirected) return

      try {
        const currentRoom = await roomManager.getRoom(roomCode)
        if (!currentRoom && !hasRedirected) {
          hasRedirected = true
          console.log('[WaitingRoom] Room no longer exists, host may have left')
          sessionManager.clearSession().catch(console.error)
          if (typeof window !== 'undefined') {
            localStorage.removeItem("currentPlayer")
          }
          router.push("/join?message=host-left")
        }
      } catch (error) {
        console.error('[WaitingRoom] Error checking room existence:', error)
      }
    }

    const pollInterval = setInterval(checkRoomExists, 3000)

    return () => {
      clearInterval(pollInterval)
    }
  }, [roomCode, playerInfo])

  const handleLeaveRoom = async () => {
    if (playerInfo) {
      try {
        await roomManager.leaveRoom(roomCode, playerInfo.playerId)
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

    router.push("/join")
  }

  const handleCountdownComplete = () => {
    // 🔑 FIX: After countdown, initialize quiz progress then go to memory-challenge.
    // We init progress here so canAccessMemoryChallenge() lets us in without a redirect loop.
    // Flow: countdown ends → memory game → quiz (3 soal) → memory game → quiz → ...
    console.log('[WaitingRoom] ✅ Countdown complete — initializing progress and going to memory challenge')
    initQuizProgressForSession(roomCode)
    router.push(`/player/${roomCode}/game/memory-challenge`)
  }

  // Measure header and button widths to decide whether to switch layout
  useEffect(() => {
    const measure = () => {
      const hdr = headerRef.current
      const btn = exitBtnRef.current
      const ttl = titleRef.current
      if (!hdr || !btn || !ttl) return

      const needed = btn.scrollWidth + ttl.scrollWidth + 48 // padding/gaps
      setCompactHeader(needed > hdr.clientWidth)
    }

    measure()

    let ro: ResizeObserver | null = null
    try {
      ro = new ResizeObserver(measure)
      if (headerRef.current) ro.observe(headerRef.current)
    } catch (e) {
      // ResizeObserver may not be available in some test environments
      window.addEventListener('resize', measure)
    }

    return () => {
      if (ro) ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [room?.code, t, playerInfo])

  if (loading || !playerInfo) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center px-4" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <KickedDialog />
        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>
        <div className="relative z-10 text-center w-full max-w-sm">
          <div className="relative inline-block mb-4 sm:mb-6 w-full">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl p-4 sm:p-6">
              <div className="w-12 h-12 sm:w-16 sm:h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-3 sm:mb-4">
                <Users className="h-6 w-6 sm:h-8 sm:w-8 text-black animate-pulse" />
              </div>
              <h3 className="text-sm sm:text-base md:text-lg font-bold text-white mb-2 pixel-font">{t('common.loading')}</h3>
              <p className="text-white/80 pixel-font-sm text-xs sm:text-sm">{t('waitingRoom.connectingToRoom')}</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!room && !loading) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center px-4" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <KickedDialog />
        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>
        <div className="relative z-10 text-center w-full max-w-sm">
          <div className="relative inline-block mb-4 sm:mb-6 w-full">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl p-4 sm:p-6">
              <div className="w-12 h-12 sm:w-16 sm:h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-3 sm:mb-4">
                <Users className="h-6 w-6 sm:h-8 sm:w-8 text-black animate-pulse" />
              </div>
              <h3 className="text-sm sm:text-base md:text-lg font-bold text-white mb-2 pixel-font">{t('waitingRoom.loadingRoom')}</h3>
              <p className="text-white/80 pixel-font-sm text-xs sm:text-sm">{t('waitingRoom.pleaseWait')}</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!room) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center px-4" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <KickedDialog />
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

  // Show countdown timer if room is in countdown status or force countdown is true
  if ((room && room.status === "countdown") || forceCountdown) {
    const countdownRoom = broadcastRoomData || room
    return (
      <>
        <KickedDialog />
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
        <KickedDialog />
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
      <KickedDialog />
      <PageTitle title={`Waiting Room`} />
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
        <div className="absolute inset-0 overflow-hidden"><PixelBackgroundElements /></div>

        <PageCornerLogos />

        <div className={`relative z-10 container mx-auto px-2 sm:px-4 md:px-6 py-4 sm:py-6 md:py-8 ${pageCornerLogoContentPadding}`}>
          {/* New Player Joined Animation */}
          {showPlayerJoinedAnimation && (
            <div className="fixed top-2 sm:top-4 left-1/2 transform -translate-x-1/2 z-50 animate-bounce w-[90%] sm:w-auto max-w-sm">
              <div className="relative inline-block w-full">
                <div className="absolute inset-0 bg-linear-to-br from-green-600 to-green-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                <div className="relative bg-linear-to-br from-green-500 to-green-600 rounded-lg border-2 sm:border-4 border-black shadow-2xl p-2 sm:p-3 md:p-4">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <div className="w-6 h-6 sm:w-8 sm:h-8 bg-white border-2 border-black rounded flex items-center justify-center shrink-0">
                      <Users className="h-3 w-3 sm:h-5 sm:w-5 text-black animate-pulse" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-white font-bold text-xs sm:text-sm pixel-font truncate">{t('waitingRoom.newPlayerJoined')}</div>
                      <div className="text-white/80 text-[10px] sm:text-xs pixel-font-sm truncate">{t('waitingRoom.refreshingPlayerList')}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="max-w-2xl mx-auto space-y-3 sm:space-y-4 md:space-y-6">
            <div className="relative pixel-waiting-container">
              <div className="absolute inset-0 bg-linear-to-br from-green-600 to-cyan-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <div className="relative bg-linear-to-br from-green-500 to-cyan-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl pixel-waiting-card">
                <div className="p-3 sm:p-4 md:p-6 relative">
                  {/* Responsive Header: exit button is now inside the card (not floating).
                      Grid columns: left / center / right. If the combined width of the
                      button + title is too large, `compactHeader` will place the
                      title on the right and the button on the left. Mobile shows icon-only. */}
                  <div ref={headerRef} className="grid grid-cols-3 items-center mb-3 sm:mb-4 md:mb-6">
                    <div className="flex justify-start">
                      {compactHeader ? (
                        <div className="relative pixel-button-container">
                          <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button ref={exitBtnRef} className="relative flex items-center bg-linear-to-br from-red-500 to-red-600 border-2 border-black rounded-lg px-2 py-1 text-[9px] font-bold text-white transition-all duration-200 hover:scale-105 sm:px-3 sm:py-1.5 md:px-3 md:py-2">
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
                                  <AlertDialogCancel className="relative bg-linear-to-br from-gray-500 to-gray-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-gray-400 hover:to-gray-500 transform hover:scale-105 transition-all duration-200 font-bold pixel-font-sm w-full sm:w-auto px-4 py-2 sm:px-6 sm:py-3 min-h-[44px]">
                                    {t('common.close')}
                                  </AlertDialogCancel>
                                </div>
                                <div className="relative pixel-button-container w-full sm:w-auto">
                                  <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                                  <AlertDialogAction
                                    onClick={handleLeaveRoom}
                                    className="relative bg-linear-to-br from-red-500 to-red-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-red-400 hover:to-red-500 transform hover:scale-105 transition-all duration-200 font-bold pixel-font-sm w-full sm:w-auto px-4 py-2 sm:px-6 sm:py-3 min-h-[44px]"
                                  >
                                    {t('common.leave')}
                                  </AlertDialogAction>
                                </div>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex justify-center">
                      {!compactHeader ? (
                        <div ref={titleRef} className="inline-block bg-white border-2 border-black rounded px-2 py-1 sm:px-3 sm:py-1.5 md:px-4 md:py-2">
                          <h2 className="text-xs sm:text-sm md:text-base lg:text-lg font-bold text-black pixel-font">{t('waitingRoom.title')}</h2>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex justify-end">
                      {compactHeader ? (
                        <div className="inline-block bg-white border-2 border-black rounded px-2 py-1 sm:px-3 sm:py-1.5 md:px-4 md:py-2">
                          <h2 className="text-xs sm:text-sm md:text-base lg:text-lg font-bold text-black pixel-font">{t('waitingRoom.title')}</h2>
                        </div>
                      ) : (
                        <div className="relative pixel-button-container">
                          <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button ref={exitBtnRef} className="relative flex items-center bg-linear-to-br from-red-500 to-red-600 border-2 border-black rounded-lg px-2 py-1 text-[9px] font-bold text-white transition-all duration-200 hover:scale-105 sm:px-3 sm:py-1.5 md:px-3 md:py-2">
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
                                  <AlertDialogCancel className="relative bg-linear-to-br from-gray-500 to-gray-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-gray-400 hover:to-gray-500 transform hover:scale-105 transition-all duration-200 font-bold pixel-font-sm w-full sm:w-auto px-4 py-2 sm:px-6 sm:py-3 min-h-[44px]">
                                    {t('common.close')}
                                  </AlertDialogCancel>
                                </div>
                                <div className="relative pixel-button-container w-full sm:w-auto">
                                  <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                                  <AlertDialogAction
                                    onClick={handleLeaveRoom}
                                    className="relative bg-linear-to-br from-red-500 to-red-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-red-400 hover:to-red-500 transform hover:scale-105 transition-all duration-200 font-bold pixel-font-sm w-full sm:w-auto px-4 py-2 sm:px-6 sm:py-3 min-h-[44px]"
                                  >
                                    {t('common.leave')}
                                  </AlertDialogAction>
                                </div>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Current Player Card - dengan truncation 15 karakter untuk current player */}
                  {playerInfo && (
                    <div className="mb-3 sm:mb-4 md:mb-6">
                      <div className="bg-blue-100 border-2 border-blue-500 rounded p-2 sm:p-3 pixel-player-card relative overflow-hidden">
                        <div className="absolute top-1/2 -translate-y-1/2 right-2 sm:right-3 z-10">
                          <span className="inline-block bg-blue-600 border-2 border-black text-white font-black text-[8px] sm:text-[9px] px-2 py-0.5 rounded pixel-font tracking-wider shadow-[2px_2px_0px_rgba(0,0,0,1)]">
                            {t('waitingRoom.you')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 sm:gap-3 pr-12 sm:pr-16">
                          <div className="w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center overflow-hidden shrink-0">
                            <RobustGoogleAvatar
                              avatarUrl={playerInfo.avatar}
                              alt={`${playerInfo.nickname} avatar`}
                              className="w-full h-full"
                              width={40}
                              height={40}
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-black text-xs sm:text-sm">
                              <PlayerName
                                name={playerInfo.nickname}
                                fullname={playerInfo.nickname}
                                className="truncate block max-w-[160px] sm:max-w-[220px]"
                                isCurrentPlayer={true}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Other Players Section - dengan truncation 45 karakter untuk player lain */}
                  <div className="mb-3 sm:mb-4 md:mb-6">
                    <VirtualizedPlayerList
                      players={room.players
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
                      {room.gameStarted ? t('waitingRoom.gameStartingSoon') : t('waitingRoom.waitingForHost')}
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