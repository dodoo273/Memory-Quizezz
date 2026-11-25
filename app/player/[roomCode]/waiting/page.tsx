"use client"

import { useState, useEffect, useRef } from "react"
import { useParams, useRouter } from "next/navigation"
import { useRoom } from "@/hooks/use-room"
import { roomManager } from "@/lib/room-manager"
import { CountdownTimer } from "@/components/game/countdown-timer"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import { PageTitle } from '@/components/layout/page-title'
import { initQuizProgressForSession } from '@/lib/quiz-memory-flow'
import { GameBackground } from "@/components/layout/game-background"
import { GameStartingScreen } from "./components/game-starting-screen"
import { WaitingCard } from "./components/waiting-card"
import type { WaitingPlayerInfo, WaitingRoomPlayer } from "./components/types"

export default function WaitingRoomPage() {
  const params = useParams()
  const router = useRouter()
  const roomCode = (params.roomCode as string)?.toUpperCase() || ""
  const { room } = useRoom(roomCode)
  const [gameStarting, setGameStarting] = useState(false)
  const [forceCountdown, setForceCountdown] = useState(false)
  const hasProceededRef = useRef(false)

  const proceedToGame = () => {
    if (hasProceededRef.current) return
    hasProceededRef.current = true
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(`quiz-progress-${roomCode}`)
        localStorage.removeItem(`memory-cards-state-${roomCode}`)
        localStorage.removeItem(`memory-return-${roomCode}`)
        localStorage.removeItem(`memory-progress-${roomCode}`)
        localStorage.removeItem(`quiz-last-result-${roomCode}`)
      } catch { }
    }

    const sessionKey = room?.startedAt ? `${roomCode}:${room.startedAt}` : undefined
    initQuizProgressForSession(roomCode, sessionKey)

    setGameStarting(true)
    router.push(`/player/${roomCode}/game/memory-challenge`)
  }

  const [playerInfo, setPlayerInfo] = useState<WaitingPlayerInfo | null>(() => {
    if (typeof window === 'undefined') return null
    try {
      const stored = localStorage.getItem('currentPlayer')
      if (stored) {
        const player = JSON.parse(stored)
        if (player.id && player.nickname) {
          return { nickname: player.nickname, avatar: player.avatar || '', playerId: player.id }
        }
      }
    } catch { }
    return null
  })

  const [showExitDialog, setShowExitDialog] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)

  useEffect(() => {
    if (room?.status === "countdown" || (room?.countdownStartTime && !room?.gameStarted)) {
      setForceCountdown(true)
    } else if ((room?.status === "quiz" || room?.status === "memory" || (room?.status as string) === "playing") && !gameStarting) {
      proceedToGame()
    } else if (room?.status === "finished") {
      router.push(`/player/${roomCode}/result`)
    }
  }, [room?.status, room?.countdownStartTime, room?.gameStarted, gameStarting, roomCode, router])

  const handleLeaveRoom = async () => {
    if (isLeaving) return
    setIsLeaving(true)
    if (playerInfo) {
      try {
        await roomManager.leaveRoom(roomCode, playerInfo.playerId, playerInfo.nickname)
      } catch (err) {
        console.error("Error leaving room:", err)
      }
    }
    if (typeof window !== 'undefined') localStorage.removeItem("currentPlayer")
    router.push("/")
  }

  if ((room && room.status === "countdown") || forceCountdown) {
    return (
      <CountdownTimer
        room={room || {
          code: roomCode,
          status: "countdown" as const,
          countdownStartTime: (room as any)?.countdownStartTime || new Date().toISOString(),
          countdownDuration: (room as any)?.countdownDuration || 10
        }}
        playerId={playerInfo?.playerId}
        onCountdownComplete={proceedToGame}
      />
    )
  }

  if (gameStarting) {
    return <GameStartingScreen />
  }

  return (
    <>
      <PageTitle title="Waiting Room" />
      <GameBackground>
        <PageCornerLogos memoryQuizNoLink={true} />

        <div className={`relative z-10 container mx-auto px-2 sm:px-4 md:px-6 py-4 sm:py-6 md:py-8 ${pageCornerLogoContentPadding}`}>
          <div className="max-w-2xl mx-auto space-y-3 sm:space-y-4 md:space-y-6">
            <WaitingCard
              roomCode={roomCode}
              playerCount={room?.players?.length || 0}
              players={(room?.players ?? []) as unknown as WaitingRoomPlayer[]}
              playerInfo={playerInfo}
              gameStarted={!!room?.gameStarted}
              showExitDialog={showExitDialog}
              isLeaving={isLeaving}
              onOpenChange={(open) => { if (!isLeaving) setShowExitDialog(open) }}
              onLeave={handleLeaveRoom}
            />
          </div>
        </div>
      </GameBackground>
    </>
  )
}
