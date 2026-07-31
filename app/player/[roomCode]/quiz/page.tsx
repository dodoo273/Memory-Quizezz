"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { createPortal } from "react-dom"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Badge } from "@/components/ui/badge"
import { Clock, Trophy, Users, Target, Maximize2, X } from "lucide-react"
import { getQuizById, getRandomQuestions, type Question } from "@/lib/quiz-data"
import { useRoom } from "@/hooks/use-room"
import { roomManager } from "@/lib/room-manager"
import { getTimerDisplayText, type TimerState } from "@/lib/timer-utils"
import { useSynchronizedTimer } from "@/hooks/use-synchronized-timer"
import { sessionManager } from "@/lib/supabase-session-manager"
import { supabaseRoomManager } from "@/lib/supabase-room-manager"
// quizApi tidak lagi digunakan langsung untuk fetch soal saat game berlangsung
// Soal diambil melalui /api/quiz/questions (server-side) agar correct answer tidak terekspos ke client
import { scoreUpdateQueue } from "@/lib/score-update-queue"
import { participantsApi, isPlayersSupabaseConfigured, supabasePlayers } from "@/lib/supabase-players"
import { supabase } from "@/lib/supabase"
import { useTranslation } from "react-i18next"
import { CountdownTimer } from "@/components/countdown-timer"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos"
import Image from "next/image"
import { PageTitle } from '@/components/PageTitle'
import { FullscreenGuard } from "@/components/fullscreen-guard"
import { getServerNow } from "@/lib/server-time"
import {
  getQuizProgress,
  saveQuizProgress,
  shouldRedirectToInitialMemory,
  shouldTriggerMemoryGameAfterAnswers,
  hasUnfinishedMemoryGame,
  memoryChallengePath,
  type QuizMemoryProgress
} from "@/lib/quiz-memory-flow"

interface QuizPageProps {
  params: {
    roomCode: string
  }
  searchParams: {
    quizId?: string
    questionCount?: string
    timeLimit?: string
  }
}

// Function to shuffle array while preserving original indices
function shuffleArrayWithIndices<T>(array: T[]): { shuffled: T[], originalIndices: number[] } {
  const originalIndices = array.map((_, index) => index)
  const shuffled = [...array]
  const shuffledIndices = [...originalIndices]

  // Fisher-Yates shuffle algorithm
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j: number = Math.floor(Math.random() * (i + 1))
    // Swap elements
    const tempElement = shuffled[i]
    shuffled[i] = shuffled[j]
    shuffled[j] = tempElement
    // Swap indices
    const tempIndex = shuffledIndices[i]
    shuffledIndices[i] = shuffledIndices[j]
    shuffledIndices[j] = tempIndex
  }

  return { shuffled, originalIndices: shuffledIndices }
}

// CRITICAL: Delay untuk memastikan Supabase sync selesai sebelum redirect
const COMPLETION_CHECK_DELAY = 3000 // 3 detik delay untuk final sync
const QUIZ_LOAD_TIMEOUT = 5000 // 5 detik timeout untuk load quiz

/**
 * Count sentences in a text string
 * Handles common sentence delimiters: . ! ? and their Indonesian equivalents
 */
/**
 * Check if text has an explicit newline (\n) with actual content after it.
 * - No \n at all → false
 * - \n with only whitespace/empty after → false
 * - \n with real text content after → true
 */
function hasNewlineWithContent(text: string): boolean {
  if (!text) return false
  const lastNewlineIndex = text.lastIndexOf('\n')
  if (lastNewlineIndex === -1) return false
  const afterNewline = text.slice(lastNewlineIndex + 1)
  return afterNewline.trim().length > 0
}

/**
 * Get text alignment class based on explicit \n and content after it.
 * - No \n, or \n with no content after → center (LTR) / text-right (RTL)
 * - \n with actual content after → text-justify
 * Alignment is consistent across the entire text block.
 */
function getQuestionAlignment(text: string, isRTL: boolean): string {
  if (hasNewlineWithContent(text)) {
    return 'text-justify'
  }
  return isRTL ? 'text-right' : 'text-center'
}

/**
 * Render text with \n converted to <br /> elements.
 */
function renderTextWithLineBreaks(text: string): React.ReactNode[] {
  if (!text) return [text]
  const lines = text.split('\n')
  return lines.flatMap((line, i) => {
    if (i === 0) return [line]
    return [<br key={`br-${i}`} />, line]
  })
}

/**
 * Helper function to determine font size based on question text length
 * Returns Tailwind CSS classes for responsive font sizing
 */
function getQuestionFontSize(text: string): string {
  const length = text?.length || 0

  if (length < 80) {
    return 'text-sm sm:text-base'
  } else if (length < 150) {
    return 'text-xs sm:text-sm'
  } else if (length < 250) {
    return 'text-xs sm:text-sm'
  } else if (length < 400) {
    return 'text-xs'
  } else {
    return 'text-xs'
  }
}

/**
 * Helper function to determine if question needs scrollable container
 */
function needsScrollableContainer(text: string): boolean {
  return (text?.length || 0) > 400
}

/**
 * Helper function to determine font size for answer options
 */
function getOptionFontSize(text: string): string {
  const length = text?.length || 0

  if (length < 50) {
    return 'text-xs sm:text-sm'
  } else if (length < 100) {
    return 'text-xs sm:text-sm'
  } else {
    return 'text-xs'
  }
}


/**
 * Helper function to detect if text is an image URL
 */
function isImageUrl(text: string): boolean {
  if (!text) return false
  return /\.(jpeg|jpg|gif|png|webp|svg|bmp)($|\?)/i.test(text) || text.startsWith('data:image/')
}

export default function QuizPage({ params, searchParams }: QuizPageProps) {
  const router = useRouter()
  const { t, i18n } = useTranslation()
  const [questions, setQuestions] = useState<Question[]>([])
  const [currentQuestion, setCurrentQuestion] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [correctAnswers, setCorrectAnswers] = useState(0)
  const [questionsAnswered, setQuestionsAnswered] = useState(0)
  const [questionsAnsweredInitialized, setQuestionsAnsweredInitialized] = useState(false)
  const [totalTimeSelected, setTotalTimeSelected] = useState(0)
  const [gameFinished, setGameFinished] = useState(false)
  const [showResult, setShowResult] = useState(false)
  const [quizTitle, setQuizTitle] = useState("")
  const [gameStarted, setGameStarted] = useState(false)
  const [isInMemoryGame, setIsInMemoryGame] = useState(false)
  const [showTimeWarning, setShowTimeWarning] = useState(false)
  const [timeUpHandled, setTimeUpHandled] = useState(false)
  const [countdownToNext, setCountdownToNext] = useState(0)
  const [isShowingResult, setIsShowingResult] = useState(false)
  const [shuffledOptions, setShuffledOptions] = useState<{ [questionIndex: number]: { shuffled: (string | { text: string; image?: string })[], originalIndices: number[] } }>({})
  // 🔒 SECURITY: Hasil evaluasi benar/salah datang dari server (/api/quiz/submit-answer),
  // bukan dari perbandingan lokal dengan question.correct yang kini tidak tersedia di state.
  const [lastAnswerWasCorrect, setLastAnswerWasCorrect] = useState<boolean | null>(null)
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [playerData, setPlayerData] = useState<any>(null)
  const [isHost, setIsHost] = useState(false)
  const [isHostDetected, setIsHostDetected] = useState(false)
  const [redirecting, setRedirecting] = useState(false)
  const [previousRankings, setPreviousRankings] = useState<{ [key: string]: number }>({})
  const [rankingChanges, setRankingChanges] = useState<{ [key: string]: "up" | "down" | null }>({})
  const [zoomedImage, setZoomedImage] = useState<string | null>(null)
  const isUpdatingScore = useRef(false)
  // 🔑 FIX: Track the last addAnswer() promise so we can await it before redirecting
  // Without this, answers are saved fire-and-forget and the page redirects before Supabase write completes
  const lastAnswerUpdateRef = useRef<Promise<boolean> | null>(null)
  const timerStateRef = useRef<TimerState>({
    duration: 0,
    countdown: null,
    remainingTime: Number.MAX_SAFE_INTEGER
  })
  const { room, loading } = useRoom(params.roomCode)
  const questionsInitialized = useRef(false)
  // 🔑 FIX BUG A: Track the granular session key (roomCode + startedAt) so that replaying
  // the same room without a full page reload properly re-initialises all quiz state.
  // Previously only roomCode was checked — identical on replay — causing stale state to linger.
  const lastSessionKeyRef = useRef<string | null>(null)

  // Lock body scroll when image is zoomed
  useEffect(() => {
    if (zoomedImage) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [zoomedImage])

  // 🔑 FIX BUG A: Reset initialization flag when the session key changes.
  // Session key = roomCode + room.startedAt — unique per actual game attempt, NOT just per roomCode.
  // This guarantees re-init even when the same room is replayed without a full page reload.
  useEffect(() => {
    if (!room?.startedAt) return
    const sessionKey = `${params.roomCode}:${room.startedAt}`
    if (lastSessionKeyRef.current !== sessionKey) {
      console.log(`[Quiz] 🆕 New session detected (key=${sessionKey}). Resetting questionsInitialized.`)
      questionsInitialized.current = false
      lastSessionKeyRef.current = sessionKey
    }
  }, [params.roomCode, room?.startedAt])

  // Load player data from session manager
  useEffect(() => {
    const loadPlayerData = async () => {
      try {
        const sessionId = sessionManager.getSessionIdFromStorage()
        if (sessionId) {
          const sessionData = await sessionManager.getSessionData(sessionId)
          if (sessionData && sessionData.user_type === 'player') {
            setPlayerId(sessionData.user_data.id)
            setPlayerData(sessionData.user_data)

          }
        }

        // Fallback to localStorage if session not found
        if (!playerId && typeof window !== 'undefined') {
          const player = localStorage.getItem("currentPlayer")
          if (player) {
            const playerInfo = JSON.parse(player)
            setPlayerId(playerInfo.id)
            setPlayerData(playerInfo)

          }
        }
      } catch (error) {
        console.error("[Quiz] ❌ Error loading player data:", error)
      }
    }

    loadPlayerData()
  }, [])

  // 🔒 PROTECTION: kembali ke memory jika belum selesai
  useEffect(() => {
    const checkMemoryGameStatus = () => {
      if (typeof window === "undefined" || isHost) return

      if (hasUnfinishedMemoryGame(params.roomCode)) {
        router.push(memoryChallengePath(params.roomCode))
      }
    }

    checkMemoryGameStatus()
    window.addEventListener("focus", checkMemoryGameStatus)
    return () => window.removeEventListener("focus", checkMemoryGameStatus)
  }, [params.roomCode, isHost])

  // Memory game di awal sesi (sebelum soal pertama)
  useEffect(() => {
    if (typeof window === "undefined" || isHost || !gameStarted || !room) return
    if (localStorage.getItem(`memory-return-${params.roomCode}`)) return

    if (shouldRedirectToInitialMemory(params.roomCode)) {
      const progress = getQuizProgress(params.roomCode) || {
        currentQuestion: 0,
        correctAnswers: 0,
        quizScore: 0,
        questionsAnswered: 0,
        memoryGamesCompleted: 0,
        questionsSinceLastMemory: 0,
        pendingMemoryGame: true
      }
      saveQuizProgress(params.roomCode, { ...progress, pendingMemoryGame: true })
      router.push(memoryChallengePath(params.roomCode))
    }
  }, [gameStarted, room, isHost, params.roomCode])

  const redirectHostToLeaderboard = useCallback(() => {
    if (!params.roomCode) return
    router.replace(`/host/leaderboard?roomCode=${params.roomCode}`)
  }, [params.roomCode])

  const broadcastGameEnded = useCallback(() => {
    try {
      if (typeof window === "undefined" || !params.roomCode) return
      const broadcastChannel = new BroadcastChannel(`game-end-${params.roomCode}`)
      broadcastChannel.postMessage({
        type: "game-ended",
        roomCode: params.roomCode,
        timestamp: Date.now(),
      })
      broadcastChannel.close()
    } catch {
      // non-fatal
    }
  }, [params.roomCode])

  const finishGameAsHost = useCallback(async (
    finalScore: number = score,
    finalQuestionsAnswered: number = questionsAnswered,
    finalCorrectAnswers: number = correctAnswers,
    forcedDurationSeconds?: number
  ) => {
    if (!params.roomCode) return
    try {
      if (playerId) {
        await scoreUpdateQueue.flushNow()
        await roomManager.markPlayerFinished(
          params.roomCode,
          playerId,
          finalScore,
          Math.max(finalQuestionsAnswered, questions.length),
          finalCorrectAnswers,
          typeof forcedDurationSeconds === 'number' ? forcedDurationSeconds : undefined
        )
      }
      await roomManager.updateGameStatus(params.roomCode, "finished")
      broadcastGameEnded()
    } catch (error) {
      console.error("[Quiz] finishGameAsHost error:", error)
    } finally {
      redirectHostToLeaderboard()
    }
  }, [
    params.roomCode,
    playerId,
    score,
    questionsAnswered,
    questions.length,
    correctAnswers,
    broadcastGameEnded,
    redirectHostToLeaderboard,
  ])

  // Handle timer expiration
  const handleTimeUp = useCallback(async () => {
    if (timeUpHandled || redirecting) return
    setTimeUpHandled(true)
    setRedirecting(true)

    console.log('[Quiz] Time up - handling game end, isHost:', isHost)

    try {
      // 🚀 OPTIMIZED: Flush all pending queue updates before game ends
      await scoreUpdateQueue.flushNow()

      const gameStartMs = room?.startedAt ? new Date(room.startedAt).getTime() : 0
      const actualDurationSeconds = gameStartMs > 0
        ? Math.max(1, Math.floor((getServerNow() - gameStartMs) / 1000))
        : Math.max(1, Math.floor((room?.settings?.totalTimeLimit || 5) * 60))

      if (isHost) {
        setGameFinished(true)
        void finishGameAsHost(
          score,
          questionsAnswered,
          correctAnswers,
          actualDurationSeconds
        )
      } else {
        console.log('[Quiz] Player handling time up — marking finished and redirecting to result page...')
        if (playerId) {
          try {
            await roomManager.markPlayerFinished(
              params.roomCode,
              playerId,
              score,
              questionsAnswered,
              correctAnswers,
              actualDurationSeconds
            )
            const raw = typeof window !== "undefined" ? localStorage.getItem("currentPlayer") : null
            const cp = raw ? JSON.parse(raw) : null
            if (typeof window !== "undefined") {
              localStorage.setItem(
                `quiz-last-result-${params.roomCode}`,
                JSON.stringify({
                  at: getServerNow(),
                  id: playerId,
                  nickname: cp?.nickname || "",
                  avatar: cp?.avatar || "",
                  quizScore: score,
                  questionsAnswered: questionsAnswered,
                  correctAnswers: correctAnswers,
                  timeSpent: actualDurationSeconds,
                  joinedAt: cp?.joinedAt || null,
                })
              )
            }
          } catch (syncErr) {
            console.warn('[Quiz] Error persisting time-up results:', syncErr)
          }
        }
        router.push(`/player/${params.roomCode}/result`)
      }
    } catch (error) {
      console.error("[Quiz] ❌ Error ending game due to timer expiration:", error)
      if (!isHost) {
        router.push(`/player/${params.roomCode}/result`)
      } else {
        router.push(`/host/leaderboard?roomCode=${params.roomCode}`)
      }
    }
  }, [timeUpHandled, redirecting, params.roomCode, isHost, finishGameAsHost, playerId, score, questionsAnswered, correctAnswers, room])

  const timerState = useSynchronizedTimer(room, undefined, handleTimeUp)
  timerStateRef.current = timerState

  // Show warning when time is running low
  useEffect(() => {
    if (room && room.status !== 'waiting' && room.status !== 'countdown' && timerState.remainingTime !== Number.MAX_SAFE_INTEGER && timerState.remainingTime <= 30 && timerState.remainingTime > 0) {
      setShowTimeWarning(true)
    } else {
      setShowTimeWarning(false)
    }
  }, [timerState.remainingTime, room])

  // Show time up notification
  useEffect(() => {
    if (room && room.status !== 'waiting' && room.status !== 'countdown' && timerState.remainingTime !== Number.MAX_SAFE_INTEGER && timerState.remainingTime <= 0 && !timeUpHandled) {
      setShowTimeWarning(true)
    }
  }, [timerState.remainingTime, timeUpHandled, room])

  // CRITICAL: Host detection and initial sync with session-guard
  useEffect(() => {
    if (room && playerId && questions.length > 0 && !questionsAnsweredInitialized) {
      const currentPlayer = room.players.find((p) => p.id === playerId)
      const hostStatus = currentPlayer?.isHost || false
      setIsHost(hostStatus)
      setIsHostDetected(true)

      // Sync questionsAnswered with database or local storage (local storage has priority to prevent rollback on refresh)
      if (currentPlayer && !questionsAnsweredInitialized) {
        const localProgress = getQuizProgress(params.roomCode)

        const dbQuestionsAnswered = currentPlayer.questionsAnswered || 0
        const dbQuizScore = currentPlayer.quizScore || 0
        const dbCorrectAnswers = currentPlayer.correctAnswers || 0

        // 🔑 FIX BUG B: Validate that localProgress belongs to the CURRENT session.
        // If localProgress was written by initQuizProgressForSession() for THIS session,
        // it will have questionsAnswered = 0 (freshly reset). Only trust a non-zero
        // localProgress if it was written during this session (sessionKey matches).
        const currentSessionKey = room.startedAt ? `${params.roomCode}:${room.startedAt}` : null
        const storedSessionKey = typeof window !== 'undefined' ? localStorage.getItem(`quiz-session-key-${params.roomCode}`) : null
        const localSessionKey = localProgress ? ((localProgress as any)._sessionKey || storedSessionKey) : storedSessionKey
        const localIsCurrentSession = currentSessionKey && localSessionKey ? localSessionKey === currentSessionKey : true

        // Only use localProgress values from the current session to prevent stale sesi-1 data
        const trustLocal = localIsCurrentSession && localProgress !== null

        const initialQuestionsAnswered = trustLocal && localProgress!.questionsAnswered > dbQuestionsAnswered
          ? localProgress!.questionsAnswered
          : dbQuestionsAnswered

        const initialScore = trustLocal && localProgress!.quizScore > dbQuizScore
          ? localProgress!.quizScore
          : dbQuizScore

        const initialCorrectAnswers = trustLocal && localProgress!.correctAnswers > dbCorrectAnswers
          ? localProgress!.correctAnswers
          : dbCorrectAnswers

        console.log(`[Quiz] 🔑 Init state — sessionKey: ${currentSessionKey}, localIsCurrentSession: ${localIsCurrentSession}, initialQ: ${initialQuestionsAnswered}, initialScore: ${initialScore}`)

        setQuestionsAnswered(initialQuestionsAnswered)
        setScore(initialScore)
        setCorrectAnswers(initialCorrectAnswers)
        // FIX: Pastikan currentQuestion tidak pernah negatif
        setCurrentQuestion(Math.min(initialQuestionsAnswered, Math.max(0, questions.length - 1)))
        setQuestionsAnsweredInitialized(true)

        // If local progress is ahead of the database, sync it back to the database immediately
        if (trustLocal && localProgress && (localProgress.quizScore > dbQuizScore || localProgress.questionsAnswered > dbQuestionsAnswered)) {
          console.log('[Quiz] Local progress is ahead of DB on mount. Syncing to DB...', localProgress)
          roomManager.updatePlayerScore(
            params.roomCode,
            playerId,
            initialScore,
            initialQuestionsAnswered,
            Math.min(initialQuestionsAnswered, questions.length - 1),
            initialCorrectAnswers
          ).catch(err => console.error('[Quiz] Error syncing local progress to DB on mount:', err))
        }
      }
    }
  }, [room, playerId, questionsInitialized, questionsAnsweredInitialized, questions.length, params.roomCode])

  // Broadcast phase update to host when quiz page loads/resumes
  useEffect(() => {
    if (!playerId || !params.roomCode || !questionsAnsweredInitialized) return

    const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase
    const broadcastChannel = client.channel(`progress-${params.roomCode}`)

    // 1. Update phase to QUIZ in database
    const updateDbPhase = async () => {
      try {
        await supabaseRoomManager.updateGameProgress(params.roomCode, playerId, {
          phase: "QUIZ"
        })
      } catch (dbError) {
        console.warn('[Quiz] Failed to update phase in DB:', dbError)
      }
    }
    updateDbPhase()

    // 2. Broadcast phase to Host
    broadcastChannel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        broadcastChannel.send({
          type: 'broadcast',
          event: 'progress-update',
          payload: {
            playerId,
            updateData: {
              nickname: playerData?.nickname,
              quizScore: score,
              questionsAnswered: questionsAnswered,
              currentQuestion: currentQuestion + 1,
              correctAnswers: correctAnswers,
              phase: "QUIZ"
            },
            timestamp: Date.now()
          }
        }).catch(e => console.error('[Quiz] Error sending phase broadcast:', e))
      }
    })

    return () => {
      client.removeChannel(broadcastChannel)
    }
  }, [playerId, params.roomCode, questionsAnsweredInitialized, playerData])

  // CRITICAL: Real-time sync with session-guard against stale DB data from previous session
  useEffect(() => {
    if (room && playerId && questionsAnsweredInitialized && questions.length > 0) {
      const currentPlayer = room.players.find((p) => p.id === playerId)
      if (currentPlayer) {
        const dbQuestionsAnswered = currentPlayer.questionsAnswered || 0
        const dbQuizScore = currentPlayer.quizScore || 0

        // 🔑 FIX BUG B: Only apply DB values if they belong to the CURRENT game session.
        // DB still stores values from session 1 when session 2 starts — comparing only
        // numeric magnitude (dbQ > localQ) without a session check caused stale values
        // from session 1 to overwrite fresh session-2 state (score jump, question jump).
        const currentSessionKey = `${params.roomCode}:${room.startedAt}`
        if (lastSessionKeyRef.current !== null && lastSessionKeyRef.current !== currentSessionKey) {
          console.warn(`[Quiz] ⚠️ Realtime sync skipped — session key mismatch. expected=${lastSessionKeyRef.current}, got=${currentSessionKey}. Stale data ignored.`)
          return
        }

        // Sync jika nilai database berbeda dengan local
        if (dbQuestionsAnswered !== questionsAnswered || dbQuizScore !== score) {
          if (dbQuestionsAnswered > questionsAnswered) {
            setQuestionsAnswered(dbQuestionsAnswered)
            // FIX: Pastikan currentQuestion tidak pernah negatif
            setCurrentQuestion(Math.min(dbQuestionsAnswered, Math.max(0, questions.length - 1)))
          }

          if (dbQuizScore > score) {
            setScore(dbQuizScore)
          }
        }
      }
    }
  }, [room, playerId, questionsAnsweredInitialized, questionsAnswered, score, questions.length])

  // CRITICAL: Sync currentQuestion when questions are loaded
  useEffect(() => {
    if (questions.length > 0 && currentQuestion === -1) {

      setCurrentQuestion(Math.min(questionsAnswered, questions.length - 1))
    }
  }, [questions.length, questionsAnswered, currentQuestion])

  // Monitor room status for game end
  useEffect(() => {
    if (room?.status === "finished" && params.roomCode) {
      if (isHost) {
        redirectHostToLeaderboard()
      } else if (!redirecting && !gameFinished) {
        // 🔑 FIX: Write duration to localStorage before redirect so result page has correct timeSpent
        const gsMs = room?.startedAt ? new Date(room.startedAt).getTime() : 0
        const elapsed = gsMs > 0 ? Math.max(1, Math.floor((getServerNow() - gsMs) / 1000)) : 0
        try {
          const raw = typeof window !== "undefined" ? localStorage.getItem("currentPlayer") : null
          const cp = raw ? JSON.parse(raw) : null
          if (typeof window !== "undefined") {
            localStorage.setItem(`quiz-last-result-${params.roomCode}`, JSON.stringify({
              at: getServerNow(), id: playerId,
              nickname: cp?.nickname || "", avatar: cp?.avatar || "",
              quizScore: score, questionsAnswered, correctAnswers,
              timeSpent: elapsed, joinedAt: cp?.joinedAt || null,
            }))
          }
        } catch { /* non-fatal */ }
        router.replace(`/player/${params.roomCode}/result`)
      }
    }
  }, [room?.status, isHost, params.roomCode, redirectHostToLeaderboard])

  // 🔑 FIX BUG D: Aggressive host leaderboard redirect — fires even before isHostDetected settles.
  // When a player finishes on HP and updates room.status = "finished" in Supabase, the host
  // needs to redirect. Previously this was blocked if isHost wasn't set yet. Now we check
  // directly from room.players to determine host status without depending on isHostDetected state.
  useEffect(() => {
    if (room?.status !== "finished" || !params.roomCode || !playerId) return
    const meInRoom = room.players.find(p => p.id === playerId)
    if (meInRoom?.isHost) {
      console.log('[Quiz] 🏁 Room finished — host redirect to leaderboard (aggressive path)')
      redirectHostToLeaderboard()
    }
  }, [room?.status, room?.players, playerId, params.roomCode, redirectHostToLeaderboard])

  // Fallback: jangan stuck di layar loading setelah quiz selesai
  useEffect(() => {
    if (!isHost || !params.roomCode) return
    if (!redirecting && !gameFinished) return
    const timeoutId = setTimeout(() => {
      if (window.location.pathname.includes("/quiz/")) {
        redirectHostToLeaderboard()
      }
    }, 2500)
    return () => clearTimeout(timeoutId)
  }, [redirecting, gameFinished, isHost, params.roomCode, redirectHostToLeaderboard])



  // Listen for immediate game end broadcast
  useEffect(() => {
    if (!isHost && params.roomCode) {
      const broadcastChannel = new BroadcastChannel(`game-end-${params.roomCode}`)

      broadcastChannel.onmessage = (event) => {
        if (event.data.type === 'game-ended') {

          broadcastChannel.close()
          router.push(`/player/${params.roomCode}/result`)
        }
      }

      return () => {
        broadcastChannel.close()
      }
    }
  }, [isHost, params.roomCode])

  // 🕒 ACCURATE TIMING: Mark player as started when the quiz actually begins
  useEffect(() => {
    if (room?.status === 'quiz' && playerId && params.roomCode) {
      console.log('[Quiz] 🕒 Game is active, marking player as started for timing accuracy...')
      participantsApi.markStarted(params.roomCode, playerId)
    }
  }, [room?.status, playerId, params.roomCode])

  // Function to shuffle questions deterministically based on a seed (playerId)
  function shuffleQuestionsWithSeed(questions: Question[], seedStr: string): Question[] {
    let seed = 0
    for (let i = 0; i < seedStr.length; i++) {
      seed = ((seed << 5) - seed) + seedStr.charCodeAt(i)
      seed |= 0 // Convert to 32bit integer
    }

    const shuffled = [...questions]
    // Fisher-Yates shuffle with seeded random
    for (let i = shuffled.length - 1; i > 0; i--) {
      // Use Math.sin with the seed and index to generate a deterministic random number
      const x = Math.sin(seed + i) * 10000
      const r = x - Math.floor(x)

      const j = Math.floor(r * (i + 1))

      const temp = shuffled[i]
      shuffled[i] = shuffled[j]
      shuffled[j] = temp
    }

    return shuffled
  }

  // CRITICAL: Initialize quiz questions - FIX infinite loading
  useEffect(() => {
    // 🚀 FIX: Allow access if in countdown even if gameStarted is technically false
    const isInCountdown = room?.status === "countdown" || (room?.countdownStartTime && !room?.gameStarted)
    // 🔑 FIX: Jangan redirect ke "/" jika game sudah finished — redirect ke result
    const isFinished = room?.status === "finished"

    if (!loading && isFinished && params.roomCode) {
      console.warn('[Quiz] 🔒 Game finished — redirecting to result page')
      if (!isHost) {
        router.push(`/player/${params.roomCode}/result`)
      }
      return
    }

    if (!loading && (!room || (!room.gameStarted && !isInCountdown))) {
      console.warn('[Quiz] 🔒 Security redirect: Game not started and not in countdown')
      router.push("/")
      return
    }


    // Wait for room, loading, and playerId to be ready
    if (!room || loading || !playerId) {
      return
    }

    // Cek apakah soal sudah diinisialisasi sebelumnya menggunakan useRef
    if (questionsInitialized.current) {
      return
    }

    const initQuestions = async () => {
      questionsInitialized.current = true

      if (typeof window !== 'undefined' && room?.startedAt) {
        try {
          const currentSessionKey = `${params.roomCode}:${room.startedAt}`
          localStorage.setItem(`quiz-session-key-${params.roomCode}`, currentSessionKey)
        } catch { /* ignore storage errors */ }
      }

      // FIX: Use room.quizId as primary source, fallback to searchParams or default
      const quizId = room.quizId || searchParams.quizId || "math-basic"
      const questionCount = room.settings.questionCount
      const timeLimit = room.settings.totalTimeLimit

      // Try to get from local data first
      const localQuiz = getQuizById(quizId)
      let quizQuestions: Question[] = []
      let title = ""

      // Helper to map raw questions to local format
      const mapQuestions = (rawQuestions: any[]) => {
        // Collect all potential answers for distractors (Pass 1)
        const allPotentialAnswers = new Set<string>()
        rawQuestions.forEach((q: any) => {
          const ans = q.correct_answer || q.correct || q.answer
          if (ans) allPotentialAnswers.add(String(ans))

          const opts = q.options || q.choices || q.answers
          if (Array.isArray(opts)) {
            opts.forEach((o: any) => {
              if (typeof o === 'object' && o !== null) {
                // Check for image properties first
                const imageVal = o.image || o.img || o.imageUrl || o.src || o.url
                const textVal = o.answer || o.text || o.value || o.label

                if (imageVal && (!textVal || textVal === '.' || textVal.trim() === '')) {
                  allPotentialAnswers.add(String(imageVal))
                } else {
                  if (textVal) allPotentialAnswers.add(String(textVal))
                }
              } else {
                allPotentialAnswers.add(String(o))
              }
            })
          }
        })
        const distractorPool = Array.from(allPotentialAnswers)

        return rawQuestions.map((q: any, index) => {
          // 1. Robust Option Extraction (+ parallel IDs untuk statistik GameForSmart)
          let rawOptions = q.options || q.choices || q.answers || []
          let options: (string | { text: string; image?: string })[] = []
          let optionStatsIds: (string | number)[] = []

          if (Array.isArray(rawOptions)) {
            for (let i = 0; i < rawOptions.length; i++) {
              const opt = rawOptions[i]
              let mapped: string | { text: string; image?: string }

              if (typeof opt === 'object' && opt !== null) {
                const imageVal = opt.image || opt.img || opt.imageUrl || opt.src || opt.url
                const textVal = opt.answer || opt.text || opt.value || opt.label || ""

                if (imageVal && textVal && textVal !== '.' && textVal.trim() !== '') {
                  mapped = { text: String(textVal), image: String(imageVal) }
                } else if (imageVal && (!textVal || textVal === '.' || textVal.trim() === '')) {
                  mapped = { text: "", image: String(imageVal) }
                } else {
                  mapped = String(textVal || imageVal || "")
                }
              } else {
                mapped = String(opt)
              }

              if (typeof mapped === 'string' && mapped === '') continue

              const statId = typeof opt === 'object' && opt !== null && opt.id != null ? opt.id : i
              options.push(mapped)
              optionStatsIds.push(statId)
            }
          }

          // Handle True/False without explicit options
          if (options.length === 0 && (q.type === 'true_false' || q.question.toLowerCase().includes('true') || q.question.toLowerCase().includes('false'))) {
            options = ["True", "False"]
            optionStatsIds = [0, 1]
          }

          // Check if the question already has valid choices (at least 2 original options)
          const hasOriginalChoices = options.length >= 2

          // 2. Robust Correct Answer Extraction
          const rawCorrectAnswer = q.correct_answer || q.correct || q.answer
          let correctIndex = -1

          if (rawCorrectAnswer !== undefined && rawCorrectAnswer !== null) {
            const correctStr = String(rawCorrectAnswer).trim()
            // Helper to get text from option
            const getOptText = (o: string | { text: string; image?: string }) => {
              if (typeof o === 'string') return o
              return o.text || ""
            }

            // PRIORITY 1: Match correct against raw option IDs (for ID-based quizzes)
            // e.g. correct:"1" should match the option with id:"1", not the option with text "1"
            if (Array.isArray(rawOptions)) {
              correctIndex = rawOptions.findIndex((opt: any) =>
                typeof opt === 'object' && opt !== null && opt.id != null && String(opt.id).trim() === correctStr
              )
            }

            // PRIORITY 2: Match by option text (exact)
            if (correctIndex === -1) {
              correctIndex = options.findIndex(opt => getOptText(opt).trim() === correctStr)
            }

            if (correctIndex === -1) {
              correctIndex = options.findIndex(opt => getOptText(opt).toLowerCase().trim() === correctStr.toLowerCase())
            }

            // If not found in transformed options, check original raw objects (in case we used image but answer key is text)
            if (correctIndex === -1 && Array.isArray(rawOptions)) {
              correctIndex = rawOptions.findIndex((opt: any) => {
                if (typeof opt === 'object' && opt !== null) {
                  const textVal = String(opt.answer || opt.text || opt.value || opt.label || "").trim()
                  return textVal === correctStr || textVal.toLowerCase() === correctStr.toLowerCase()
                }
                return String(opt).trim() === correctStr
              })
            }

            if (correctIndex === -1 && !isNaN(Number(rawCorrectAnswer))) {
              const idx = Number(rawCorrectAnswer)
              if (idx >= 0 && idx < options.length) {
                correctIndex = idx
              }
            }
            if (correctIndex === -1) {
              options.push(correctStr)
              optionStatsIds.push(correctStr)
              correctIndex = options.length - 1
            }
          } else {
            if (options.length > 0) correctIndex = 0
          }

          // 4. Fill missing options from Distractor Pool (only if no original choices are present)
          if (!hasOriginalChoices && options.length < 4 && distractorPool.length > 0) {
            let attempts = 0
            while (options.length < 4 && attempts < 50) {
              const randomDistractor = distractorPool[Math.floor(Math.random() * distractorPool.length)]
              if (randomDistractor && !options.includes(randomDistractor)) {
                options.push(randomDistractor)
                optionStatsIds.push(`pool:${randomDistractor}`)
              }
              attempts++
            }
          }

          // 4b. Numeric Distractor Generation (only if no original choices are present)
          if (!hasOriginalChoices && options.length < 4 && rawCorrectAnswer && !isNaN(Number(rawCorrectAnswer))) {
            const num = Number(rawCorrectAnswer)
            const offsets = [-1, 1, -2, 2, -3, 3]
            for (const offset of offsets) {
              if (options.length >= 4) break
              const dist = String(num + offset)
              if (!options.includes(dist)) {
                options.push(dist)
                optionStatsIds.push(`num:${dist}`)
              }
            }
          }

          // 5. Final Fallback
          if (options.length === 0) {
            console.warn(`[Quiz] ⚠️ Question ${index + 1} has NO options. Adding placeholders.`)
            options = ["Option A", "Option B", "Option C", "Option D"]
            optionStatsIds = ['opt-a', 'opt-b', 'opt-c', 'opt-d']
            correctIndex = 0
          }

          while (optionStatsIds.length < options.length) {
            optionStatsIds.push(`idx:${optionStatsIds.length}`)
          }
          if (optionStatsIds.length > options.length) {
            optionStatsIds = optionStatsIds.slice(0, options.length)
          }

          const bankQuestionId = q.id ?? q.question_id ?? (index + 1)
          const numericQuestionId = Number(bankQuestionId)

          return {
            id: Number.isFinite(numericQuestionId) ? numericQuestionId : index + 1,
            statsQuestionId: bankQuestionId,
            optionStatsIds,
            question: q.question,
            image: q.image || q.img || q.imageUrl,
            options: options,
            correct: correctIndex,
            explanation: q.explanation
          }
        })
      }

      // 1. Prioritas utama: fetch soal via API server-side (/api/quiz/questions)
      //    🔒 SECURITY: API server menghapus correct_answer sebelum kirim ke client
      try {
        const apiRes = await fetch(`/api/quiz/questions?roomCode=${params.roomCode}`)
        if (apiRes.ok) {
          const apiData = await apiRes.json()
          if (apiData.success && Array.isArray(apiData.questions) && apiData.questions.length > 0) {
            console.log('[Quiz] 🔒 Questions loaded from secure server API (no correct answers exposed)')
            // Map dari format API (sanitized) ke format internal
            // correct: -1 karena tidak ada di client — evaluasi dilakukan server-side
            quizQuestions = apiData.questions.map((q: any, index: number) => {
              const options: (string | { text: string; image?: string })[] = (q.options || []).map((opt: any) => {
                if (opt.image && opt.answer && opt.answer !== '.') {
                  return { text: String(opt.answer), image: String(opt.image) }
                } else if (opt.image && (!opt.answer || opt.answer === '.')) {
                  return { text: '', image: String(opt.image) }
                }
                return String(opt.answer ?? '')
              }).filter((o: any) => typeof o !== 'string' || o !== '')

              return {
                id: Number.isFinite(Number(q.id)) ? Number(q.id) : index + 1,
                statsQuestionId: q.id,
                optionStatsIds: options.map((_: any, i: number) => i),
                question: q.question ?? '',
                image: q.image ?? undefined,
                options,
                correct: -1, // 🔒 Tidak ada di client — server yang mengevaluasi
                explanation: undefined,
                type: q.type ?? 'multiple_choice',
              }
            })
            title = room.quizTitle || 'Quiz'
          }
        } else {
          console.warn('[Quiz] API /api/quiz/questions returned error:', apiRes.status)
        }
      } catch (apiErr) {
        console.warn('[Quiz] Failed to fetch from /api/quiz/questions, falling back:', apiErr)
      }

      // 2. Fallback: soal lokal (sudah ada di bundle JS — diizinkan karena bukan dari DB)
      if (quizQuestions.length === 0 && localQuiz) {
        console.log('[Quiz] Using local quiz data as fallback')
        const qList = localQuiz.questions || []
        const countToFetch = questionCount === 0 ? qList.length : questionCount
        quizQuestions = getRandomQuestions(localQuiz, countToFetch)
        title = localQuiz.title
      }

      // 3. Fallback terakhir: math-basic dari local data
      if (quizQuestions.length === 0) {
        console.warn('[Quiz] ⚠️ No questions from API or local, using math-basic fallback')
        const fallbackQuiz = getQuizById('math-basic')
        if (fallbackQuiz) {
          const fbQList = fallbackQuiz.questions || []
          const countToFetch = questionCount === 0 ? fbQList.length : questionCount
          quizQuestions = getRandomQuestions(fallbackQuiz, countToFetch)
          title = fallbackQuiz.title
        }
      }

      // CRITICAL: Always set gameStarted to true to prevent infinite loading
      setGameStarted(true)

      if (quizQuestions.length > 0) {
        // Apply deterministic shuffle based on playerId
        // This ensures each player gets a random order, but it persists on reload
        if (playerId) {
          quizQuestions = shuffleQuestionsWithSeed(quizQuestions, playerId)
        }

        setQuestions(quizQuestions)
        setQuizTitle(title)
        setTotalTimeSelected(timeLimit)

        // Create shuffled options for each question
        const shuffledOptionsMap: { [questionIndex: number]: { shuffled: (string | { text: string; image?: string })[], originalIndices: number[] } } = {}
        quizQuestions.forEach((question, index) => {
          const shuffled = shuffleArrayWithIndices(question.options)
          shuffledOptionsMap[index] = shuffled
        })

        setShuffledOptions(shuffledOptionsMap)
      } else {
        console.error("[Quiz] ❌ Failed to load any questions")
        setQuestions([])
        setQuizTitle(t('common.quizNotFound'))
      }
    }

    initQuestions()
  }, [searchParams, params.roomCode, room, loading, playerId])

  // CRITICAL: Timeout to prevent infinite loading
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (questions.length === 0 && gameStarted && !loading) {
        console.error("[Quiz] ⏰ Quiz loading timeout - questions still empty after", QUIZ_LOAD_TIMEOUT, "ms")

        // Force set questions to empty array to break loading state
        setQuestions([])
        setShuffledOptions({})
      }
    }, QUIZ_LOAD_TIMEOUT)

    return () => clearTimeout(timeout)
  }, [questions.length, gameStarted, loading])

  // Check memory game return
  useEffect(() => {
    const checkMemoryGameReturn = async () => {
      const memoryReturn = localStorage.getItem(`memory-return-${params.roomCode}`)
      if (memoryReturn) {

        const data = JSON.parse(memoryReturn)

        // Initialize with local data from memory-return first (Fastest & Guaranteed)
        // This fixes the issue where score/correctAnswers reset if Supabase fetch is slow or fails
        if (data) {
          console.log('[Quiz] Restoring state from memory-return:', data)
          if (data.resumeQuestion !== undefined) setCurrentQuestion(data.resumeQuestion)
          if (data.quizScore !== undefined) setScore(data.quizScore)
          if (data.correctAnswers !== undefined) setCorrectAnswers(data.correctAnswers)
          if (data.questionsAnswered !== undefined) setQuestionsAnswered(data.questionsAnswered)

          const restored: QuizMemoryProgress = {
            currentQuestion: data.resumeQuestion ?? 0,
            correctAnswers: data.correctAnswers ?? 0,
            quizScore: data.quizScore ?? 0,
            questionsAnswered: data.questionsAnswered ?? 0,
            memoryGamesCompleted: data.memoryGamesCompleted ?? 0,
            questionsSinceLastMemory: data.questionsSinceLastMemory ?? 0,
            pendingMemoryGame: false,
            _sessionKey: room?.startedAt ? `${params.roomCode}:${room.startedAt}` : undefined
          }
          saveQuizProgress(params.roomCode, restored)
        }

        // Then try to sync with Supabase for truth (background update)
        if (playerId) {
          const progressData = await supabaseRoomManager.getPlayerGameProgress(params.roomCode, playerId)
          if (progressData && progressData.game_progress) {
            const progress = progressData.game_progress

            // Log for debugging
            console.log('[Quiz] Supabase progress found:', progress)

            // Only overwrite if Supabase has advanced data (prevent rollback)
            if ((progress.questions_answered || 0) >= (data.questionsAnswered || 0)) {
              setCurrentQuestion(progress.current_question || data.resumeQuestion || currentQuestion)
              setScore(progress.quiz_score || 0)
              setCorrectAnswers(progress.correct_answers || 0)
              setQuestionsAnswered(progress.questions_answered || 0)
            }
          }
        }

        localStorage.removeItem(`memory-return-${params.roomCode}`)


        // Check if player has completed all questions after memory game
        const totalQuestions = room?.settings.questionCount || 10
        const currentQuestionsAnswered = data?.questionsAnswered ?? questionsAnswered ?? 0

        if (currentQuestionsAnswered >= totalQuestions) {
          console.log('[Quiz] All questions completed after memory return')

          if (redirecting) return
          setRedirecting(true)

          try {
            // 🔧 FIX: Only HOST should call updateGameStatus to avoid race condition
            if (isHost) {
              console.log('[Quiz] Host redirecting to leaderboard after memory return...')
              setGameFinished(true)
              void finishGameAsHost()
            } else {
              // Player: Just redirect
              console.log('[Quiz] Player redirecting to result after memory return...')
              router.push(`/player/${params.roomCode}/result`)
            }
          } catch (error) {
            console.error("[Quiz] ❌ Error ending game after memory return:", error)
            if (!isHost) {
              router.push(`/player/${params.roomCode}/result`)
            } else {
              router.push(`/host/leaderboard?roomCode=${params.roomCode}`)
            }
          }
        }
      }
    }

    if (gameStarted && !isHost && room) {
      checkMemoryGameReturn()
    }
  }, [gameStarted, params.roomCode, playerId, isHost, room, questionsAnswered])

  // CRITICAL: Handle answer selection with robust sync
  // 🔒 SECURITY: Evaluasi benar/salah dilakukan di server melalui /api/quiz/submit-answer.
  //              Client tidak menyimpan kunci jawaban — hanya menerima { isCorrect, pointsEarned }.
  const handleAnswerSelect = async (answerIndex: number) => {
    if (selectedAnswer !== null || showResult) return

    setSelectedAnswer(answerIndex)
    setShowResult(true)
    setIsShowingResult(true)

    const currentShuffled = shuffledOptions[currentQuestion]
    if (!currentShuffled) {
      console.error("[Quiz] ❌ No shuffled options found for question", currentQuestion)
      setIsShowingResult(false)
      return
    }

    const originalIndex = currentShuffled.originalIndices[answerIndex]
    const cq = questions[currentQuestion]
    const statsQuestionId = cq.statsQuestionId ?? cq.id
    const statsAnswerId = cq.optionStatsIds?.[originalIndex] ?? originalIndex

    // 🔒 Evaluasi jawaban di server — client tidak tahu kunci jawaban
    let isCorrect = false
    let pointsEarned = 0
    try {
      const evalRes = await fetch('/api/quiz/submit-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomCode: params.roomCode,
          playerId,
          questionId: statsQuestionId,
          answerIndex: originalIndex, // kirim index dalam urutan ASLI (sebelum shuffle)
          currentQuestion: currentQuestion + 1,
        }),
      })
      if (evalRes.ok) {
        const evalData = await evalRes.json()
        if (evalData.success) {
          isCorrect = evalData.isCorrect
          pointsEarned = evalData.pointsEarned
        }
      } else {
        console.warn('[Quiz] ⚠️ /api/quiz/submit-answer returned error:', evalRes.status)
      }
    } catch (evalErr) {
      console.warn('[Quiz] ⚠️ Failed to evaluate answer via server:', evalErr)
    }

    // Simpan hasil untuk UI feedback (menggantikan originalIndex === question.correct)
    setLastAnswerWasCorrect(isCorrect)

    let newScore = score
    let newCorrectAnswers = correctAnswers

    if (isCorrect) {
      newCorrectAnswers = correctAnswers + 1
      setCorrectAnswers(newCorrectAnswers)

      // Hitung skor berbasis persentase (0-100)
      const totalQuestions = questions.length > 0 ? questions.length : 1
      newScore = Math.round((newCorrectAnswers / totalQuestions) * 100)
      setScore(newScore)
    }

    const newQuestionsAnswered = questionsAnswered + 1
    setQuestionsAnswered(newQuestionsAnswered)

    // 🔑 FIX: Calculate duration accurately using server-synced clock
    const gameStartMs = room?.startedAt ? new Date(room.startedAt).getTime() : 0
    const timeElapsedSeconds = gameStartMs > 0
      ? Math.max(1, Math.floor((getServerNow() - gameStartMs) / 1000))
      : 0

    // 🔑 FIX: Save promise to ref so we can await it before redirecting to result
    // This prevents the "all answers skipped" bug where redirect fires before Supabase write completes
    if (playerId && cq) {
      lastAnswerUpdateRef.current = participantsApi.addAnswer(
        params.roomCode,
        playerId,
        {
          question_id: statsQuestionId,
          answer_id: statsAnswerId,
          is_correct: isCorrect,
          points_earned: pointsEarned
        },
        newScore,
        currentQuestion + 1,
        playerData?.nickname || 'Guest',
        playerData?.avatar || '',
        timeElapsedSeconds
      ).catch(err => {
        console.error('[Quiz] Error saving answer:', err)
        return false
      })
    }


    const prevProgress = getQuizProgress(params.roomCode) || {
      currentQuestion: 0,
      correctAnswers: 0,
      quizScore: 0,
      questionsAnswered: 0,
      memoryGamesCompleted: 0,
      questionsSinceLastMemory: 0
    }

    const newQuestionsSinceLastMemory = (prevProgress.questionsSinceLastMemory || 0) + 1

    const progressData: QuizMemoryProgress = {
      currentQuestion: currentQuestion + 1,
      correctAnswers: newCorrectAnswers,
      quizScore: newScore,
      questionsAnswered: newQuestionsAnswered,
      memoryGamesCompleted: prevProgress.memoryGamesCompleted || 0,
      questionsSinceLastMemory: newQuestionsSinceLastMemory,
      pendingMemoryGame: false
    }

    saveQuizProgress(params.roomCode, progressData)

    // Memory game ke-2 setelah 3 soal (benar/salah tidak masalah)
    if (shouldTriggerMemoryGameAfterAnswers(progressData, newQuestionsAnswered, questions.length)) {
      // 🔑 FIX: Wait for addAnswer() to complete before redirecting to memory game
      // Without this, the current answer might not be saved before navigation
      if (lastAnswerUpdateRef.current) {
        try {
          await lastAnswerUpdateRef.current
          console.log('[Quiz] ✅ Answer saved before memory game redirect')
        } catch (e) {
          console.warn('[Quiz] ⚠️ Answer save may have failed before memory redirect:', e)
        }
      }

      if (playerId) {
        await roomManager.updatePlayerScore(
          params.roomCode,
          playerId,
          newScore,
          newQuestionsAnswered,
          currentQuestion + 1,
          newCorrectAnswers
        )
        try {
          await supabaseRoomManager.updateGameProgress(params.roomCode, playerId, {
            currentQuestion: progressData.currentQuestion,
            correctAnswers: progressData.correctAnswers,
            quizScore: progressData.quizScore,
            questionsAnswered: progressData.questionsAnswered,
            phase: "GAME"
          })
        } catch (error) {
          console.error("[Quiz] ❌ Error saving progress to Supabase:", error)
        }
      }

      // Broadcast phase update to GAME before redirecting
      try {
        const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase;
        const broadcastChannel = client.channel(`progress-${params.roomCode}`)
        broadcastChannel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            broadcastChannel.send({
              type: 'broadcast',
              event: 'progress-update',
              payload: {
                playerId,
                updateData: {
                  nickname: playerData?.nickname,
                  quizScore: newScore,
                  questionsAnswered: newQuestionsAnswered,
                  currentQuestion: currentQuestion + 1,
                  correctAnswers: newCorrectAnswers,
                  phase: "GAME"
                },
                timestamp: Date.now()
              }
            }).catch(e => console.error('[Quiz] Error sending phase broadcast:', e))
              .finally(() => {
                client.removeChannel(broadcastChannel)
              })
          }
        })
      } catch (e) {
        console.error('[Quiz] Broadcast fail error:', e)
      }

      saveQuizProgress(params.roomCode, {
        ...progressData,
        pendingMemoryGame: true
      })

      setTimeout(() => {
        router.push(memoryChallengePath(params.roomCode))
      }, 2000)
      return
    }

    // 🚀 OPTIMIZED: Use queue for normal updates, direct update only for last question
    if (playerId) {
      const updateData = {
        nickname: playerData?.nickname,
        quizScore: newScore,
        questionsAnswered: newQuestionsAnswered,
        currentQuestion: currentQuestion + 1,
        correctAnswers: newCorrectAnswers,
        phase: "QUIZ"
      }

      const isLastQuestion = currentQuestion >= questions.length - 1

      // 🚀 ALWAYS Broadcast progress update for instant UI sync (Cross-Device Realtime via Supabase)
      try {
        const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase;
        const broadcastChannel = client.channel(`progress-${params.roomCode}`)
        broadcastChannel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            broadcastChannel.send({
              type: 'broadcast',
              event: 'progress-update',
              payload: {
                playerId,
                updateData,
                timestamp: Date.now()
              }
            }).catch(e => console.error('[Quiz] Error sending broadcast:', e))
              .finally(() => {
                // Don't keep the channel open to avoid connection limits for temporary calls
                client.removeChannel(broadcastChannel)
              })
          }
        })
      } catch (e) {
        console.error('[Quiz] Broadcast fail error:', e)
      }

      if (isLastQuestion) {
        // 🔴 CRITICAL: Last question - use direct update with retry for guaranteed sync
        const attemptUpdate = async (attempt = 1, maxAttempts = 5) => {
          try {
            const success = await roomManager.updatePlayerScore(
              params.roomCode,
              playerId,
              updateData.quizScore,
              updateData.questionsAnswered,
              updateData.currentQuestion,
              updateData.correctAnswers
            )

            if (success) {
              await new Promise(resolve => setTimeout(resolve, 1000))
              return true
            } else {
              throw new Error(`Update failed on attempt ${attempt}`)
            }
          } catch (error) {
            console.error(`[Quiz] ❌ Update failed (attempt ${attempt}):`, error)

            if (attempt < maxAttempts) {
              const delay = Math.pow(2, attempt) * 500
              await new Promise(resolve => setTimeout(resolve, delay))
              return attemptUpdate(attempt + 1, maxAttempts)
            } else {
              console.error(`[Quiz] 💥 All ${maxAttempts} attempts failed.`)
              return false
            }
          }
        }

        await attemptUpdate()
      } else {
        // 🚀 REALTIME: Direct update to Supabase B for instant host visibility
        // No queue - direct database update for 0ms delay
        roomManager.updatePlayerScore(
          params.roomCode,
          playerId,
          updateData.quizScore,
          updateData.questionsAnswered,
          updateData.currentQuestion,
          updateData.correctAnswers
        ).catch(err => console.error('[Quiz] Direct score update failed:', err))
      }
    }

    // Countdown to next question
    setCountdownToNext(1)
    const countdownInterval = setInterval(() => {
      setCountdownToNext((prev: number) => {
        if (prev <= 1) {
          clearInterval(countdownInterval)
          handleNextQuestion(newScore, newQuestionsAnswered, newCorrectAnswers)
          return 0
        }
        return prev - 1
      })
    }, 1000)
  }

  // CRITICAL: Handle next question dengan final sync yang lebih robust
  const handleNextQuestion = async (
    latestScore: number = score,
    latestQuestionsAnswered: number = questionsAnswered,
    latestCorrectAnswers: number = correctAnswers
  ) => {
    if (currentQuestion < questions.length - 1) {
      setCurrentQuestion(currentQuestion + 1)
      setSelectedAnswer(null)
      setShowResult(false)
      setCountdownToNext(0)
      setLastAnswerWasCorrect(null) // 🔒 Reset hasil evaluasi server untuk soal baru
    } else {
      // CRITICAL: Quiz completed — sync then redirect
      if (redirecting) return
      setRedirecting(true)
      setGameFinished(true)

      const resultUrl = `/player/${params.roomCode}/result`
      const leaderboardUrl = `/host/leaderboard?roomCode=${params.roomCode}`

      const gameStartMs = room?.startedAt ? new Date(room.startedAt).getTime() : 0
      const timeElapsedSeconds = gameStartMs > 0
        ? Math.max(1, Math.floor((getServerNow() - gameStartMs) / 1000))
        : 0

      const broadcastProgress = () => {
        try {
          if (typeof window === 'undefined' || !playerId) return
          const progressChannel = new BroadcastChannel(`progress-update-${params.roomCode}`)
          progressChannel.postMessage({
            type: 'progress-update',
            playerId,
            updateData: { questionsAnswered: latestQuestionsAnswered, quizScore: latestScore },
            timestamp: Date.now()
          })
          progressChannel.close()
        } catch {
          // non-fatal
        }
      }

      if (isHost) {
        console.log("[Quiz] Host completed quiz — finishing game and redirecting to leaderboard")
        broadcastProgress()
        void finishGameAsHost(latestScore, latestQuestionsAnswered, latestCorrectAnswers, timeElapsedSeconds)
        return
      }

      try {
        if (playerId) {
          console.log("[Quiz] Player completed quiz — waiting for last answer to be saved...")

          // 🔑 FIX: Wait for the last addAnswer() promise to complete BEFORE redirecting, BUT WITH TIMEOUT
          // This prevents the game from hanging forever if the Supabase request gets stuck
          if (lastAnswerUpdateRef.current) {
            try {
              await Promise.race([
                lastAnswerUpdateRef.current,
                new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout waiting for last answer sync')), 2000))
              ])
              console.log('[Quiz] ✅ Last answer confirmed saved to Supabase')
            } catch (e) {
              console.warn('[Quiz] ⚠️ Last answer save timed out or failed:', e)
            }
          }

          console.log("[Quiz] Player completed quiz — marking as finished")
          await scoreUpdateQueue.flushNow()
          await roomManager.markPlayerFinished(
            params.roomCode,
            playerId,
            latestScore,
            Math.max(latestQuestionsAnswered, questions.length),
            latestCorrectAnswers,
            timeElapsedSeconds
          )
          try {
            const raw = typeof window !== "undefined" ? localStorage.getItem("currentPlayer") : null
            const cp = raw ? JSON.parse(raw) : null
            if (typeof window !== "undefined") {
              localStorage.setItem(
                `quiz-last-result-${params.roomCode}`,
                JSON.stringify({
                  at: getServerNow(),
                  id: playerId,
                  nickname: cp?.nickname || "",
                  avatar: cp?.avatar || "",
                  quizScore: latestScore,
                  questionsAnswered: latestQuestionsAnswered,
                  correctAnswers: latestCorrectAnswers,
                  timeSpent: timeElapsedSeconds,
                  joinedAt: cp?.joinedAt || null,
                })
              )
            }
          } catch {
            // ignore
          }
        }
        broadcastProgress()
        router.replace(resultUrl)
      } catch (error) {
        console.error("[Quiz] Error in player final sync:", error)
        router.replace(resultUrl)
      }
    }
  }

  // 🚀 PROFESSIONAL PRE-LOAD: Show countdown overlay if game is in countdown status
  if (room?.status === "countdown") {
    return (
      <CountdownTimer
        room={room}
        onCountdownComplete={() => {
          console.log('[Quiz] Countdown finished in pre-load overlay')
        }}
      />
    )
  }

  // Render UI
  if (loading) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>

        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Users className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('common.loadingQuiz')}</h2>
            <p className="text-sm text-blue-200">{t('common.preparingQuestions')}</p>
          </div>
        </div>
      </div>
    )
  }

  // CRITICAL: Pemisahan validasi room vs loading state lokal
  if (!gameStarted || questions.length === 0 || !room || currentQuestion < 0) {
    const isRoomActive = !!room && String(room.status) !== 'finished'
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Users className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">
              {isRoomActive ? t('common.loadingQuiz') : t('lobby.invalidGameSession')}
            </h2>
            <p className="text-sm text-blue-200">
              {questions.length === 0 ? t('common.preparingQuestions') : t('common.syncingProgress')}
            </p>
          </div>
        </div>
      </div>
    )
  }

  const progress = (questionsAnswered / (room?.settings.questionCount || questions.length)) * 100

  // CRITICAL: Update UI untuk menampilkan status sync
  if (gameFinished) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Trophy className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('common.quizCompleted')}</h2>
            <p className="text-sm text-blue-200">
              {isHost ? t("lobby.redirectingToLeaderboard") : t("lobby.redirectingToResults")}
            </p>
          </div>
        </div>
      </div>
    )
  }

  const question = questions[currentQuestion]
  const currentShuffled = shuffledOptions[currentQuestion]

  // CRITICAL: Guard clause untuk mencegah render jika shuffled options belum siap
  if (!currentShuffled) {

    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Users className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('common.loadingQuestion')}</h2>
            <p className="text-sm text-blue-200">{t('common.preparingAnswerChoices')}</p>
          </div>
        </div>
      </div>
    )
  }

  if (currentQuestion < 0 || currentQuestion >= questions.length) { // <-- FIX: Tambahkan guard clause

    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Users className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('common.syncingProgress')}</h2>
            <p className="text-sm text-blue-200">{t('common.loading')}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <FullscreenGuard />
      <PageTitle title="Game" />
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

        <PageCornerLogos />

        <div className={`relative z-10 container mx-auto px-4 py-8 ${pageCornerLogoContentPadding}`}>
          <div className="mb-6">
            <div className="w-full max-w-xl mx-auto">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs sm:text-sm font-bold text-white">{t('quiz.progress') || 'PROGRESS'}</span>
                <span className="text-xs sm:text-sm text-blue-300">{Math.round(progress)}%</span>
              </div>
              <div className="w-full bg-black/30 border border-white/30 rounded-lg h-2">
                <div
                  className="h-full bg-linear-to-r from-blue-400 to-purple-400 rounded-lg transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </div>

          {/* Time Warning */}
          {showTimeWarning && (
            <div className="mx-auto mb-6 w-full max-w-3xl rounded-2xl border border-red-500/50 bg-red-500/20 p-4 shadow-lg shadow-red-500/10 animate-pulse sm:p-5">
              <div className="flex items-center justify-center gap-2 text-center">
                <Clock className="h-4 w-4 text-red-400 sm:h-5 sm:w-5" />
                <span className="text-lg font-black uppercase tracking-[0.18em] text-red-400 sm:text-xl">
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



          {/* Timer, Score, and Correct Answers */}
          <div className="flex justify-center gap-2 sm:gap-4 mb-4 sm:mb-6">
            <div className="bg-blue-500/20 border-2 border-blue-500/50 rounded-lg px-2 sm:px-4 py-1 sm:py-2 flex items-center gap-1 sm:gap-2">
              <span className="text-blue-400 font-bold text-[10px] sm:text-sm">{t('lobby.question')} {currentQuestion + 1}/{room?.settings.questionCount || questions.length}</span>
            </div>

            <div className="bg-yellow-500/20 border-2 border-yellow-500/50 rounded-lg px-2 sm:px-4 py-1 sm:py-2 flex items-center gap-1 sm:gap-2">
              <span className="text-yellow-400 font-bold text-[10px] sm:text-sm">{score}</span>
            </div>

            <div className={`${showTimeWarning ? 'bg-red-500/20 border-red-500/50 animate-pulse' : 'bg-green-500/20 border-green-500/50'} border-2 rounded-lg px-2 sm:px-4 py-1 sm:py-2 flex items-center gap-1 sm:gap-2`}>
              <Clock className={`w-3 h-3 sm:w-4 sm:h-4 ${showTimeWarning ? 'text-red-400' : 'text-green-400'}`} />
              <span className={`font-bold text-[10px] sm:text-sm ${showTimeWarning ? 'text-red-400' : 'text-green-400'}`}>
                {getTimerDisplayText(timerState)}
              </span>
            </div>
          </div>

          {/* Question */}
          <div className="max-w-3xl mx-auto">
            <div className="bg-linear-to-br from-white/10 to-white/5 border-2 border-white/30 rounded-lg p-6 pixel-lobby-card">
              <div className="text-center mb-6">
                {/* Auto-sizing question text based on length */}
                {/* Auto-sizing question text based on length */}
                {/* Auto-sizing question text based on length */}
                <div className="flex flex-col">
                  {/* Render Image from explicit image field OR if question text is an image URL */}
                  {/* MOVED TO TOP */}
                  {(question.image || isImageUrl(question.question)) && (
                    <div className="flex justify-center mb-6 order-first relative group">
                      <img
                        src={question.image || question.question}
                        alt="Question"
                        className="max-h-64 max-w-full rounded-lg object-contain shadow-lg bg-black/20 cursor-zoom-in hover:brightness-110 transition-all"
                        onClick={() => setZoomedImage(question.image || question.question)}
                      />
                      <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/50 rounded-full p-1 pointer-events-none">
                        <Maximize2 className="w-4 h-4 text-white" />
                      </div>
                    </div>
                  )}

                  {/* Render Text if valid (and not just an image URL) */}
                  {/* SCROLLABLE ONLY HERE */}
                  {!isImageUrl(question.question) && (
                    <div className={needsScrollableContainer(question.question) ? 'max-h-48 overflow-y-auto custom-scrollbar px-2 w-full' : 'px-2 w-full'}>
                      <h2 className={`font-bold text-white mb-3 leading-relaxed break-words ${getQuestionFontSize(question.question)} ${getQuestionAlignment(question.question, i18n.language === 'ar')}`}>
                        {renderTextWithLineBreaks(question.question)}
                      </h2>
                    </div>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {currentShuffled.shuffled.map((option, index) => {
                  const originalIndex = currentShuffled.originalIndices[index]
                  // 🔒 SECURITY: Tidak ada question.correct di client.
                  // Gunakan lastAnswerWasCorrect dari response server untuk feedback UI.
                  const isSelectedAnswer = index === selectedAnswer
                  const isCorrectAnswer = isSelectedAnswer && lastAnswerWasCorrect === true

                  return (
                    <button
                      key={index}
                      className={`w-full p-4 text-start rounded-lg border-2 transition-all duration-300 hover:scale-105 ${showResult
                        ? selectedAnswer === index
                          ? isCorrectAnswer
                            ? "bg-green-500/20 border-green-400 text-green-300"
                            : "bg-red-500/20 border-red-400 text-red-300"
                          : "bg-white/5 border-white/20 text-white"
                        : selectedAnswer === index
                          ? "bg-blue-500/20 border-blue-400 text-blue-300"
                          : "bg-white/5 border-white/20 text-white hover:bg-white/10"
                        }`}
                      onClick={() => handleAnswerSelect(index)}
                      disabled={selectedAnswer !== null}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded border border-white flex items-center justify-center font-bold text-sm ${showResult
                          ? selectedAnswer === index
                            ? isCorrectAnswer
                              ? "bg-green-400 text-white"
                              : "bg-red-400 text-white"
                            : "bg-white/20 text-white"
                          : selectedAnswer === index
                            ? "bg-blue-400 text-white"
                            : "bg-white/20 text-white"
                          }`}>
                          {String.fromCharCode(65 + index)}
                        </div>
                        {/* Option Rendering Logic */}
                        <div className="flex-1 flex flex-col justify-start gap-2 min-w-0">
                          {/* Render Image if exists (either in object.image OR if the string option is an URL) */}
                          {(() => {
                            const imgUrl = typeof option === 'object' ? option.image : (isImageUrl(option) ? option : null)

                            if (imgUrl) return (
                              <div className="relative group w-fit flex justify-start">
                                <img
                                  src={imgUrl}
                                  alt={`Option ${index + 1}`}
                                  className="h-32 sm:h-40 w-auto rounded object-contain bg-white/5 cursor-zoom-in hover:brightness-110 transition-all"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setZoomedImage(imgUrl)
                                  }}
                                />
                                <div className="absolute top-1 end-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/50 rounded-full p-1 pointer-events-none">
                                  <Maximize2 className="w-3 h-3 text-white" />
                                </div>
                              </div>
                            )
                            return null
                          })()}

                          {/* Render Text if exists (object.text or string option if not purely image) */}
                          {(() => {
                            const text = typeof option === 'object' ? option.text : option
                            const isImg = typeof option === 'string' && isImageUrl(option)

                            // Display text if it's NOT just an image URL, or if it's an object with explicit text
                            if (text && (!isImg || (typeof option === 'object' && (option as any).text))) {
                              return <span className={`font-medium break-words text-start ${getOptionFontSize(text)}`}>{text}</span>
                            }
                            return null
                          })()}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>


            </div>
          </div>
        </div>

        <PixelBackgroundElements />

        {/* Search Image Zoom Modal */}
        {zoomedImage && typeof document !== 'undefined' && createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 backdrop-blur-sm p-4 animate-in fade-in duration-200"
            onClick={() => setZoomedImage(null)}
            style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0 }}
          >
            <div
              className="relative max-w-5xl max-h-[90vh] flex flex-col items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="absolute -top-12 right-0 md:-right-12 text-white bg-black/50 hover:bg-white/20 rounded-full p-2 transition-colors z-50"
                onClick={() => setZoomedImage(null)}
              >
                <X className="w-6 h-6" />
              </button>
              <img
                src={zoomedImage}
                alt="Zoomed"
                className="max-w-full max-h-[85vh] object-contain rounded-lg shadow-2xl"
              />
            </div>
          </div>,
          document.body
        )}
      </div >
    </>
  )
}

// Pixel Background Elements Component
function PixelBackgroundElements() {
  return (
    <>
      {/* Floating Pixel Elements */}
      <div className="absolute top-20 left-10 w-4 h-4 bg-blue-400 animate-float opacity-60"></div>
      <div className="absolute top-40 right-20 w-3 h-3 bg-purple-400 animate-float-delayed opacity-70"></div>
      <div className="absolute bottom-32 left-1/4 w-5 h-5 bg-cyan-400 animate-float-slow opacity-50"></div>
      <div className="absolute bottom-20 right-1/3 w-3 h-3 bg-pink-400 animate-float-delayed-slow opacity-60"></div>
      <div className="absolute top-1/2 left-20 w-4 h-4 bg-green-400 animate-float opacity-40"></div>
      <div className="absolute top-1/3 right-40 w-3 h-3 bg-yellow-400 animate-float-delayed opacity-55"></div>

      {/* Pixel Blocks */}
      <div className="absolute top-60 left-1/3 w-6 h-6 bg-linear-to-r from-blue-400 to-purple-400 animate-pixel-float opacity-30"></div>
      <div className="absolute bottom-40 right-20 w-8 h-8 bg-linear-to-r from-cyan-400 to-blue-400 animate-pixel-block-float opacity-25"></div>
      <div className="absolute top-80 right-1/2 w-4 h-4 bg-linear-to-r from-purple-400 to-pink-400 animate-pixel-float-delayed opacity-35"></div>

      {/* Falling Pixels */}
      <div className="absolute top-0 left-1/4 w-2 h-2 bg-blue-400 animate-falling opacity-40"></div>
      <div className="absolute top-0 right-1/3 w-2 h-2 bg-purple-400 animate-falling-delayed opacity-30"></div>
      <div className="absolute top-0 left-2/3 w-2 h-2 bg-cyan-400 animate-falling-slow opacity-35"></div>
    </>
  )
}
