"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { MemoryGame } from "@/components/game/memory-game"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Target } from "lucide-react"
import { roomManager } from "@/lib/room-manager"
import { supabaseRoomManager } from "@/lib/supabase-room-manager"
import { useRoom } from "@/hooks/use-room"
import { sessionManager } from "@/lib/supabase-session-manager"
import {
  canAccessMemoryChallenge,
  getQuizProgress,
  saveQuizProgress,
  type QuizMemoryProgress
} from "@/lib/quiz-memory-flow"
import { useTranslation } from "react-i18next"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import { supabase } from "@/lib/supabase"
import { isPlayersSupabaseConfigured, supabasePlayers } from "@/lib/supabase-players"
import { getServerNow, syncServerTime } from "@/lib/server-time"
import { FullscreenGuard } from "@/components/guards/fullscreen-guard"

interface MemoryChallengePageProps {
  params: {
    roomCode: string
  }
}

export default function MemoryChallengePage({ params }: MemoryChallengePageProps) {
  const router = useRouter()
  const { t } = useTranslation()
  const [correctMatches, setCorrectMatches] = useState(0)
  const [gameCompleted, setGameCompleted] = useState(false)

  // Realtime stopwatch for memory game duration
  const [timeElapsedMs, setTimeElapsedMs] = useState(Number.MAX_SAFE_INTEGER)

  const [gameWon, setGameWon] = useState(false)
  const [hasAccess, setHasAccess] = useState(false)
  const [loading, setLoading] = useState(true)


  const [playerId, setPlayerId] = useState<string | null>(null)
  const [playerData, setPlayerData] = useState<any>(null)
  const { room } = useRoom(params.roomCode)
  const gameMode = room?.settings?.gameMode || "easy"
  const targetMatches = gameMode === "hard" ? 10 : gameMode === "medium" ? 8 : 6
  const shouldPromptUnloadRef = useRef(true)

  const handleBeforeUnload = useCallback((event: BeforeUnloadEvent) => {
    if (!shouldPromptUnloadRef.current) return

    event.preventDefault()
    const message = t('memoryChallenge.leaveGameWarning')
    event.returnValue = message
    return event.returnValue
  }, [t])

  const handlePopState = useCallback((event: PopStateEvent) => {
    if (!shouldPromptUnloadRef.current) return

    window.history.forward()
    window.history.pushState({ memoryGame: true, index: Date.now() }, '', window.location.href)
    console.log('[Memory Challenge] Back navigation blocked - complete the game first!')
  }, [])

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (
      (event.altKey && event.key === 'ArrowLeft') ||
      (event.key === 'Backspace' && (event.target as HTMLElement).tagName !== 'INPUT')
    ) {
      event.preventDefault()
      console.log('[Memory Challenge] Back shortcut blocked!')
    }
  }, [])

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
        console.error("[Memory Challenge] Error loading player data:", error)
      }
    }

    loadPlayerData()
  }, [])

  // Broadcast phase update to host when memory challenge loads/resumes
  useEffect(() => {
    if (!playerId || !params.roomCode) return

    const client = isPlayersSupabaseConfigured() ? supabasePlayers : supabase
    const broadcastChannel = client.channel(`progress-${params.roomCode}`)

    // 1. Update phase to GAME in database
    const updateDbPhase = async () => {
      try {
        await supabaseRoomManager.updateGameProgress(params.roomCode, playerId, {
          phase: "GAME"
        })
      } catch (dbError) {
        console.warn('[Memory Challenge] Failed to update phase in DB:', dbError)
      }
    }
    updateDbPhase()

    // 2. Broadcast phase to Host
    broadcastChannel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        const nickname = playerData?.nickname || (typeof window !== 'undefined' && localStorage.getItem("currentPlayer") ? JSON.parse(localStorage.getItem("currentPlayer") || "{}").nickname : "")
        broadcastChannel.send({
          type: 'broadcast',
          event: 'progress-update',
          payload: {
            playerId,
            updateData: {
              nickname,
              phase: "GAME"
            },
            timestamp: Date.now()
          }
        }).catch(e => console.error('[Memory Challenge] Error sending phase broadcast:', e))
      }
    })

    return () => {
      client.removeChannel(broadcastChannel)
    }
  }, [playerId, params.roomCode, playerData])

  // 🔒 PROTECTION: Prevent back button / navigation until game is completed
  useEffect(() => {
    if (gameCompleted) return // Allow navigation after game is done

    // Push multiple dummy states to history to trap back navigation
    const currentUrl = window.location.href

    // Clear any existing history manipulation and start fresh
    window.history.replaceState({ memoryGame: true, index: 0 }, '', currentUrl)

    // Push additional states to create a "buffer"  
    for (let i = 1; i <= 3; i++) {
      window.history.pushState({ memoryGame: true, index: i }, '', currentUrl)
    }

    window.addEventListener('popstate', handlePopState)
    window.addEventListener('beforeunload', handleBeforeUnload)
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('beforeunload', handleBeforeUnload)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [gameCompleted, handlePopState, handleBeforeUnload, handleKeyDown])

  // Monitor room status for game end
  useEffect(() => {
    if (room && room.status === "finished") {
      shouldPromptUnloadRef.current = false
      router.push(`/player/${params.roomCode}/result`)
    }
  }, [room?.status, params.roomCode])

  // 🚀 OPTIMIZED: Reduced polling interval for game end detection (fallback only)
  // Primary detection is via Realtime subscription (useRoom) and BroadcastChannel above
  // This polling is only a safety net in case Realtime fails - reduced from 1s to 10s
  useEffect(() => {
    if (params.roomCode) {
      const gameEndPolling = setInterval(async () => {
        try {
          const currentRoom = await roomManager.getRoom(params.roomCode)
          if (currentRoom && currentRoom.status === "finished") {
            clearInterval(gameEndPolling)
            shouldPromptUnloadRef.current = false
            router.push(`/player/${params.roomCode}/result`)
          }
        } catch (error) {
          console.error("[Memory Challenge] Error in game end polling:", error)
        }
      }, 10000) // 🚀 OPTIMIZED: Check every 10 seconds (fallback only, not primary detection)

      return () => clearInterval(gameEndPolling)
    }
  }, [params.roomCode])

  // Listen for immediate game end broadcast
  useEffect(() => {
    if (params.roomCode) {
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
  }, [params.roomCode])

  // Initialize progress from localStorage/Supabase on component mount
  useEffect(() => {
    const loadProgress = async () => {
      if (!playerId) return

      try {
        // 🔄 UPDATED: Load saved progress instead of resetting to 0
        // First try to load from localStorage (card state)
        const savedCardsState = localStorage.getItem(`memory-cards-state-${params.roomCode}`)
        if (savedCardsState) {
          try {
            const parsed = JSON.parse(savedCardsState)
            if (parsed.cards && Array.isArray(parsed.cards)) {
              const matchedCount = parsed.cards.filter((c: any) => c.isMatched).length / 2
              console.log('[Memory Challenge] Loaded saved progress:', matchedCount, 'matches')
              setCorrectMatches(matchedCount)

              // Check if game was already completed
              if (matchedCount >= (parsed.cards.length / 2)) {
                setGameCompleted(true)
              }
              return
            }
          } catch (e) {
            console.error('[Memory Challenge] Error parsing saved cards state:', e)
          }
        }

        // Fallback: No need to load memory progress from Supabase anymore
        // We will rely on localStorage for persistence on refresh
        setCorrectMatches(0)
      } catch (error) {
        console.error("[Memory Challenge] Error loading progress:", error)
        setCorrectMatches(0)
      }
    }

    loadProgress()
  }, [params.roomCode, playerId])

  useEffect(() => {
    const checkAccess = () => {
      try {
        if (canAccessMemoryChallenge(params.roomCode)) {
          const progress = getQuizProgress(params.roomCode)
          if (progress) {
            saveQuizProgress(params.roomCode, { ...progress, pendingMemoryGame: true })
          }
          setHasAccess(true)
          setLoading(false)
          return
        }

        router.push(`/player/${params.roomCode}/quiz`)
      } catch (error) {
        console.error("[Memory Challenge] Error checking access:", error)
        router.push(`/player/${params.roomCode}/quiz`)
      }
    }

    if (playerId !== null) {
      checkAccess()
    }
  }, [params.roomCode, playerId])

  // Removed timer countdown - memory game is now an obstacle without time pressure

  // Timer realtime: hitung mundur berdasarkan setting host (totalTimeLimit)
  // display tetap mm:ss. Jika tidak ada room.startedAt, set ke Number.MAX_SAFE_INTEGER agar tidak flash.
  useEffect(() => {
    if (gameCompleted) return
    if (!room) return

    // Sync server time for memory challenge
    syncServerTime()

    const interval = setInterval(() => {
      const now = getServerNow()
      if (!room.startedAt) {
        setTimeElapsedMs(Number.MAX_SAFE_INTEGER)
        return
      }
      const startedAtMs = new Date(room.startedAt).getTime()
      const totalTimeLimitSeconds = (room.settings?.totalTimeLimit ?? 0) * 60
      const elapsedMs = now - startedAtMs
      const remainingMsExact = Math.max(0, (totalTimeLimitSeconds * 1000) - elapsedMs)

      // kita bulatkan agar timer tampil lebih solid per detik (menghilangkan defisit)
      const remainingMs = Math.ceil(remainingMsExact / 1000) * 1000

      // kita tampilkan sebagai mm:ss (waktu tersisa)
      setTimeElapsedMs(remainingMs)
    }, 250)

    return () => clearInterval(interval)
  }, [gameCompleted, room])


  // Completion logic is now handled in handleCorrectMatch to avoid race conditions

  const handleGameEnd = async () => {
    // Memory game is now just an obstacle - no scoring system
    // No points awarded for completing memory challenge

    // Store return data for quiz page (without score)
    const existing: QuizMemoryProgress = getQuizProgress(params.roomCode) || {
      currentQuestion: 0,
      correctAnswers: 0,
      quizScore: 0,
      questionsAnswered: 0,
      memoryGamesCompleted: 0,
      questionsSinceLastMemory: 0
    }

    const updatedProgress: QuizMemoryProgress = {
      ...existing,
      memoryGamesCompleted: existing.memoryGamesCompleted + 1,
      questionsSinceLastMemory: 0,
      pendingMemoryGame: false
    }

    saveQuizProgress(params.roomCode, updatedProgress)

    localStorage.setItem(
      `memory-return-${params.roomCode}`,
      JSON.stringify({
        // 🔒 SECURITY: skor & jumlah benar TIDAK disimpan di localStorage
        score: 0,
        quizScore: 0,
        correctAnswers: 0,
        questionsAnswered: updatedProgress.questionsAnswered || 0,
        resumeQuestion: updatedProgress.currentQuestion || 0,
        memoryGamesCompleted: updatedProgress.memoryGamesCompleted,
        questionsSinceLastMemory: 0
      })
    )
    localStorage.removeItem(`memory-progress-${params.roomCode}`)
    localStorage.removeItem(`memory-cards-state-${params.roomCode}`) // Clean up matched cards state

    // Check if player has completed all quiz questions
    const totalQuestions = room?.settings.questionCount || 10
    const questionsAnswered = updatedProgress.questionsAnswered || 0

    if (questionsAnswered >= totalQuestions) {
      // Player has completed all questions - end the game
      console.log('[Memory Challenge] All questions completed, ending game...')

      try {
        // Get player info to determine if they're host
        const playerData = localStorage.getItem("currentPlayer")
        const isHost = playerData ? JSON.parse(playerData).isHost : false

        // 🔧 FIX: Only HOST should call updateGameStatus to avoid race condition
        if (isHost) {
          console.log('[Memory Challenge] Host calling updateGameStatus...')
          await roomManager.updateGameStatus(params.roomCode, "finished")
          router.push(`/host/leaderboard?roomCode=${params.roomCode}`)
        } else {
          // Player: Mark finished in DB with calculated duration & set local snapshot before redirecting
          console.log('[Memory Challenge] Player marking finished and redirecting to result...')
          if (playerId) {
            try {
              const gameStartMs = room?.startedAt ? new Date(room.startedAt).getTime() : 0
              const actualDurationSeconds = gameStartMs > 0
                ? Math.max(1, Math.floor((getServerNow() - gameStartMs) / 1000))
                : undefined

              // 🔒 SECURITY: skor & jumlah benar TIDAK dikirim dari client —
              // skor dihitung & disimpan server-side di /api/quiz/submit-answer.
              await roomManager.markPlayerFinished(
                params.roomCode,
                playerId,
                undefined,
                questionsAnswered,
                undefined,
                actualDurationSeconds
              )

              // 🔑 Fallback last-player: jika SEMUA pemain non-host sudah selesai, akhiri game.
              // Menutup celah ketika monitor host tidak aktif sehingga game 1 pemain
              // (atau pemain terakhir) tetap berstatus 'finished'.
              try {
                await roomManager.maybeFinishGameIfLastPlayer(params.roomCode, playerId)
              } catch (lastErr) {
                console.warn('[Memory Challenge] maybeFinishGameIfLastPlayer error:', lastErr)
              }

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
                    quizScore: 0,
                    questionsAnswered: questionsAnswered,
                    correctAnswers: 0,
                    timeSpent: actualDurationSeconds || 0,
                    joinedAt: cp?.joinedAt || null,
                  })
                )
              }
            } catch (err) {
              console.warn('[Memory Challenge] Error marking player finished:', err)
            }
          }
          router.push(`/player/${params.roomCode}/result`)
        }
      } catch (error) {
        console.error("[Memory Challenge] Error ending game:", error)
        // Fallback to quiz page
        router.push(`/player/${params.roomCode}/quiz`)
      }
    } else {
      // Continue to quiz for remaining questions
      console.log('[Memory Challenge] Returning to quiz for remaining questions...')
      try {
        router.push(`/player/${params.roomCode}/quiz`)
      } catch (error) {
        console.error("[Memory Challenge] Redirect failed:", error)
        console.error("[Memory Challenge] Redirect failed:", error)
        console.error("[Memory Challenge] Redirect failed:", error)
        // Fallback redirect
        router.replace(`/player/${params.roomCode}/quiz`)
      }
    }
  }

  // Visual delay execution for game end
  useEffect(() => {
    if (gameCompleted) {
      const timeout = setTimeout(() => {
        handleGameEnd()
      }, 2000) // 2 seconds delay to show victory screen
      return () => clearTimeout(timeout)
    }
  }, [gameCompleted])

  // Backup: Check if we somehow reached targetMatches but gameCompleted isn't true
  useEffect(() => {
    if (correctMatches > 0 && correctMatches >= targetMatches && !gameCompleted) {
      setGameCompleted(true)
    }
  }, [correctMatches, gameCompleted, targetMatches])


  const handleCorrectMatch = async () => {


    const newCount = correctMatches + 1

    // Progress memory game sekarang hanya disimpan secara lokal (LocalStorage)
    // Tidak lagi dikirim ke database untuk menghindari error RPC dan redundansi data


    // Fallback to localStorage
    localStorage.setItem(`memory-progress-${params.roomCode}`, newCount.toString())

    setCorrectMatches(newCount)

    // Check if game is completed after this match
    if (newCount >= targetMatches) {
      setGameCompleted(true)
      // Delay navigation slightly to let the final particle explosion finish
      // The useEffect above will handle the actual redirect
    }
  }


  if (loading || !room) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        {/* Pixel Grid Background */}
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>

        {/* Retro Scanlines */}
        <div className="absolute inset-0 opacity-10">
          <div className="scanlines"></div>
        </div>

        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Target className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t("memoryChallenge.validatingAccess")}</h2>
            <p className="text-sm text-blue-200">{t("memoryChallenge.checkingMemory")}</p>
          </div>
        </div>
      </div>
    )
  }

  if (!hasAccess) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        {/* Pixel Grid Background */}
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>

        {/* Retro Scanlines */}
        <div className="absolute inset-0 opacity-10">
          <div className="scanlines"></div>
        </div>

        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-red-400 to-orange-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Target className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('memoryChallenge.accessDenied')}</h2>
            <p className="text-sm text-red-200">{t('lobby.redirectingToQuiz')}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <FullscreenGuard />
      {/* Pixel Grid Background */}
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>

      {/* Retro Scanlines */}
      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      {/* Animated Background Elements */}
      <div className="absolute inset-0 overflow-hidden">
        {/* Pixel Elements */}
        <PixelBackgroundElements />
        {/* Floating Brain Elements */}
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

        {/* Neural Network Lines */}
        <svg className="absolute inset-0 w-full h-full opacity-20" viewBox="0 0 1000 1000">
          <defs>
            <linearGradient id="neuralGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3b82f6" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
          <g className="animate-pulse">
            <line x1="100" y1="200" x2="300" y2="150" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="300" y1="150" x2="500" y2="300" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="500" y1="300" x2="700" y2="250" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="200" y1="400" x2="400" y2="350" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="400" y1="350" x2="600" y2="500" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="600" y1="500" x2="800" y2="450" stroke="url(#neuralGradient)" strokeWidth="2" />
            <circle cx="100" cy="200" r="4" fill="#3b82f6" className="animate-ping" />
            <circle cx="300" cy="150" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '0.5s' }} />
            <circle cx="500" cy="300" r="4" fill="#06b6d4" className="animate-ping" style={{ animationDelay: '1s' }} />
            <circle cx="700" cy="250" r="4" fill="#3b82f6" className="animate-ping" style={{ animationDelay: '1.5s' }} />
            <circle cx="200" cy="400" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '2s' }} />
            <circle cx="400" cy="350" r="4" fill="#06b6d4" className="animate-ping" style={{ animationDelay: '2.5s' }} />
            <circle cx="600" cy="500" r="4" fill="#3b82f6" className="animate-ping" style={{ animationDelay: '3s' }} />
            <circle cx="800" cy="450" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '3.5s' }} />
          </g>
        </svg>
      </div>

      <PageCornerLogos memoryQuizNoLink position="fixed" />

      <div className={`relative z-10 container mx-auto px-4 py-8 ${pageCornerLogoContentPadding}`}>


        {/* Game Result modal removed - direct redirect after completion */}

        {/* Memory Game */}
        {!gameCompleted ? (
          <div className="max-w-2xl mx-auto">
            <MemoryGame
              onCorrectMatch={handleCorrectMatch}
              disabled={gameCompleted}
              roomCode={params.roomCode}
              gameMode={room?.settings?.gameMode || "easy"}
              timeElapsedMs={timeElapsedMs}
            />
          </div>
        ) : (
          <div className="max-w-md mx-auto text-center animate-fade-in-up min-h-[70vh] flex flex-col items-center justify-center">
            <div className="relative inline-block mb-6">
              <div className="absolute inset-0 bg-yellow-400 blur-xl opacity-50 animate-pulse"></div>
              <div className="w-24 h-24 bg-linear-to-br from-yellow-300 to-orange-500 rounded-2xl flex items-center justify-center border-4 border-white shadow-2xl relative z-10 mx-auto rotate-3">
                <Target className="w-12 h-12 text-white animate-bounce" />
              </div>
            </div>
            <h2 className="text-4xl font-black text-white mb-2 drop-shadow-[0_4px_0_rgba(0,0,0,0.5)] tracking-wider">
              {t("memoryChallenge.unlocked")}
            </h2>
            <div className="flex flex-col items-center gap-2">
              <div className="bg-blue-500/20 text-blue-100 px-4 py-2 rounded-lg border border-blue-400/30 backdrop-blur-sm">
                <p className="font-bold">{t("memoryChallenge.returningToQuiz")}</p>
              </div>

              {/* Loading spinner pixel art style */}
              <div className="flex gap-1 mt-4">
                <div className="w-3 h-3 bg-white animate-bounce" style={{ animationDelay: '0s' }}></div>
                <div className="w-3 h-3 bg-white animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                <div className="w-3 h-3 bg-white animate-bounce" style={{ animationDelay: '0.2s' }}></div>
              </div>
            </div>
          </div>
        )}


      </div>

      {/* Pixel Background Elements */}
      <PixelBackgroundElements />
    </div>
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
