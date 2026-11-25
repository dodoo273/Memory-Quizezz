"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { useRoom } from "@/hooks/use-room"
import { CountdownTimer } from "@/components/game/countdown-timer"
import { initQuizProgressForSession, memoryChallengePath } from "@/lib/quiz-memory-flow"
import { roomManager } from "@/lib/room-manager"

interface CountdownPageProps {
  params: { roomCode: string }
  searchParams: { quizId?: string; questionCount?: string; timeLimit?: string; mode?: string }
}

export default function CountdownPage({ params, searchParams }: CountdownPageProps) {
  const router = useRouter()
  const { room, loading } = useRoom(params.roomCode)

  const [playerId, setPlayerId] = useState<string | null>(null)
  const [isHost, setIsHost] = useState(false)
  const hasRedirectedRef = useRef(false)
  // Beri grace period 4 detik sebelum redirect — room butuh waktu sync dari DB
  const [graceExpired, setGraceExpired] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setGraceExpired(true), 4000)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const player = localStorage.getItem("currentPlayer")
      if (player) setPlayerId(JSON.parse(player).id)
    }
  }, [])

  useEffect(() => {
    if (room && playerId) {
      setIsHost(room.players.some((p) => p.id === playerId && p.isHost))
    }
  }, [room, playerId])

  // Hanya redirect jika grace period sudah habis DAN room benar-benar tidak ada / bukan countdown
  useEffect(() => {
    if (!loading && graceExpired) {
      const isValidCountdown = room && (
        room.status === "countdown" ||
        room.gameStarted ||
        !!room.countdownStartTime
      )
      if (!isValidCountdown) router.push("/")
    }
  }, [room, loading, graceExpired, router])

  const redirectToGame = useCallback(async () => {
    if (hasRedirectedRef.current) return
    hasRedirectedRef.current = true
    const isTryOut = searchParams.mode === 'tryout'
    if (isHost && !isTryOut) {
      void roomManager.updateGameStatus(params.roomCode, 'quiz').catch(() => {})
      router.replace(`/host/${params.roomCode}/monitor`)
    } else {
      if (isTryOut) await roomManager.startGame(params.roomCode, "").catch(() => {})
      initQuizProgressForSession(params.roomCode, room?.startedAt ? `${params.roomCode}:${room.startedAt}` : undefined)
      router.replace(memoryChallengePath(params.roomCode))
    }
  }, [isHost, params.roomCode, room?.startedAt, router, searchParams.mode])

  if (loading && !room) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-background via-card to-muted flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-muted-foreground">Memuat countdown...</p>
        </div>
      </div>
    )
  }

  // Baca fallback dari localStorage (di-set oleh quiz-settings sebelum navigate)
  const localCountdown = typeof window !== 'undefined'
    ? (() => { try { return JSON.parse(localStorage.getItem(`countdown-${params.roomCode}`) || 'null') } catch { return null } })()
    : null

  const fallbackStartTime = localCountdown?.startTime || new Date().toISOString()
  const fallbackDuration = localCountdown?.duration || 10

  const countdownRoom = room ?? {
    code: params.roomCode,
    status: "countdown" as const,
    countdownStartTime: fallbackStartTime,
    countdownDuration: fallbackDuration,
  }

  const displayRoom = {
    ...countdownRoom,
    countdownStartTime: countdownRoom.countdownStartTime || fallbackStartTime,
    countdownDuration: countdownRoom.countdownDuration || fallbackDuration,
  }

  return (
    <CountdownTimer
      room={displayRoom}
      playerId={playerId || undefined}
      isHost={isHost}
      onCountdownComplete={redirectToGame}
    />
  )
}
