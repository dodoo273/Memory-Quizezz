"use client"

import { useState, useEffect, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Trophy, Users, Home, Star, Medal, BarChart3 } from "lucide-react"
import { roomManager } from "@/lib/room-manager"
import { sessionManager } from "@/lib/supabase-session-manager"
import { RobustGoogleAvatar } from "@/components/robust-google-avatar"
import { useTranslation } from "react-i18next"
import { supabase } from "@/lib/supabase"
import { GameForSmartLogo } from "@/components/gameforsmart-logo"
import { MemoryQuizLogo } from "@/components/memoryquiz-logo"
import { Metadata } from "next"
import { PageTitle } from '@/components/PageTitle'


interface Player {
  id: string
  nickname: string
  avatar: string
  quizScore?: number
  isHost: boolean
  timeSpent?: number
  questionsAnswered?: number
}

interface Room {
  code: string
  hostId: string
  players: Player[]
  settings: {
    questionCount: number
    totalTimeLimit: number
  }
  status: "waiting" | "countdown" | "quiz" | "memory" | "finished"
  createdAt: string
  startedAt?: string
  gameStarted: boolean
  countdownStartTime?: string
  countdownDuration?: number
}

function ResultPageContent() {
  const { t } = useTranslation()
  const [room, setRoom] = useState<Room | null>(null)
  const [loading, setLoading] = useState(true)
  const [playerRanking, setPlayerRanking] = useState<{
    rank: number
    totalScore: number
    player: Player
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const searchParams = useSearchParams()
  const router = useRouter()
  const roomCode = searchParams.get("roomCode")

  // 🚀 PROFESSIONAL RETRY SYSTEM: Increase to 10 attempts for slow syncs
  const fetchRoom = async (attempt = 1, maxAttempts = 10) => {
    try {
      if (!roomCode) {
        setError(t('result.roomCodeNotFound'))
        return
      }

      const roomData = await roomManager.getRoom(roomCode)

      if (roomData) {
        setRoom(roomData)

        // Find current player
        let player = null
        const storedSessionId = sessionManager.getSessionIdFromStorage()
        if (storedSessionId) {
          try {
            const sessionData = await sessionManager.getSessionData(storedSessionId)
            console.log("[ResultPage] sessionData:", sessionData)
            console.log("[ResultPage] sessionData.id (ULID):", sessionData?.id)

            if (sessionData && sessionData.user_type === 'player') {
              player = sessionData.user_data
              // 🔥 KRUSIAL: Pakai sessionData.id (ULID), BUKAN storedSessionId
              if (sessionData.id) {
                setSessionId(sessionData.id)
                console.log("[ResultPage] Set sessionId to ULID:", sessionData.id)
              }
            }
          } catch (error) {
            console.warn("Error getting session data:", error)
          }
        }

        if (!player && typeof window !== 'undefined') {
          const playerData = localStorage.getItem("currentPlayer")
          if (playerData) {
            player = JSON.parse(playerData)
          }
        }

        if (player) {
          let allPlayers = roomData.players.filter(p => !p.isHost)

          // Pemain yang selesai duluan bisa sampai ke /result sebelum baris mereka muncul di getRoom — gabung snapshot lokal
          let finishSnap: {
            id: string
            nickname: string
            avatar: string
            quizScore: number
            questionsAnswered: number
          } | null = null
          let localProgress: { quizScore?: number; questionsAnswered?: number; timeSpent?: number } | null = null

          try {
            const raw = typeof window !== 'undefined'
              ? localStorage.getItem(`quiz-last-result-${roomCode}`)
              : null
            if (raw) finishSnap = JSON.parse(raw)
          } catch {
            finishSnap = null
          }

          try {
            const rawProgress = typeof window !== 'undefined'
              ? localStorage.getItem(`quiz-progress-${roomCode}`)
              : null
            if (rawProgress) localProgress = JSON.parse(rawProgress)
          } catch {
            localProgress = null
          }

          if (
            finishSnap &&
            finishSnap.id === player.id &&
            !allPlayers.some((p) => p.id === finishSnap!.id)
          ) {
            allPlayers = [
              ...allPlayers,
              {
                id: finishSnap.id,
                nickname: finishSnap.nickname || player.nickname || 'Player',
                avatar: finishSnap.avatar || player.avatar || '/ava1.webp',
                quizScore: finishSnap.quizScore ?? 0,
                isHost: false,
                timeSpent: 0,
                questionsAnswered: finishSnap.questionsAnswered ?? 0,
                joinedAt: new Date().toISOString(),
                isReady: true
              }
            ]
          }

          // Sort players by total score
          const sortedPlayers = [...allPlayers].sort((a, b) => {
            const aTotal = a.quizScore || 0
            const bTotal = b.quizScore || 0
            if (bTotal !== aTotal) return bTotal - aTotal
            // Tie-breaker: faster time (lower duration) is better
            const aTime = a.timeSpent || 999999
            const bTime = b.timeSpent || 999999
            return aTime - bTime
          })

          const playerIndex = sortedPlayers.findIndex(p =>
            p.id === player.id ||
            (p.nickname && player.nickname && p.nickname.trim().toLowerCase() === player.nickname.trim().toLowerCase())
          )
          if (playerIndex !== -1) {
            const playerObj = sortedPlayers[playerIndex]
            const adjustedQuizScore = localProgress?.quizScore != null && localProgress.quizScore > (playerObj.quizScore || 0)
              ? localProgress.quizScore
              : (playerObj.quizScore || 0)
            const adjustedTimeSpent = localProgress?.timeSpent != null
              ? localProgress.timeSpent
              : playerObj.timeSpent
            const playerWithCorrectAvatar = {
              ...playerObj,
              avatar: player.avatar || playerObj.avatar,
              quizScore: adjustedQuizScore,
              timeSpent: adjustedTimeSpent
            }

            setError(null)
            setPlayerRanking({
              rank: playerIndex + 1,
              totalScore: adjustedQuizScore,
              player: playerWithCorrectAvatar
            })
            try {
              if (typeof window !== 'undefined' && roomCode) {
                localStorage.removeItem(`quiz-last-result-${roomCode}`)
                if (localProgress) {
                  localStorage.removeItem(`quiz-progress-${roomCode}`)
                }
              }
            } catch {
              // ignore
            }
          } else if (localProgress) {
            // If room data is still syncing, show the player's local progress
            allPlayers = [
              ...allPlayers,
              {
                id: player.id || `local-${player.nickname}`,
                nickname: player.nickname || 'Player',
                avatar: player.avatar || '/ava1.webp',
                quizScore: localProgress.quizScore || 0,
                isHost: false,
                timeSpent: localProgress.timeSpent || 0,
                questionsAnswered: localProgress.questionsAnswered || 0,
                joinedAt: new Date().toISOString(),
                isReady: true
              }
            ]
            const fallbackSortedPlayers = [...allPlayers].sort((a, b) => {
              const aTotal = a.quizScore || 0
              const bTotal = b.quizScore || 0
              if (bTotal !== aTotal) return bTotal - aTotal
              const aTime = a.timeSpent || 999999
              const bTime = b.timeSpent || 999999
              return aTime - bTime
            })
            const fallbackIndex = fallbackSortedPlayers.findIndex(p => p.id === (player.id || `local-${player.nickname}`))
            if (fallbackIndex !== -1) {
              const playerObj = fallbackSortedPlayers[fallbackIndex]
              setError(null)
              setPlayerRanking({
                rank: fallbackIndex + 1,
                totalScore: playerObj.quizScore || 0,
                player: playerObj
              })
              try {
                if (typeof window !== 'undefined' && roomCode) {
                  localStorage.removeItem(`quiz-progress-${roomCode}`)
                }
              } catch {
                // ignore
              }
              return
            }
          } else {
            // Player tidak ditemukan di room, coba lagi dengan pesan syncing
            if (attempt < maxAttempts) {
              setError(t('result.syncingProgress', { attempt, maxAttempts }))
              setTimeout(() => fetchRoom(attempt + 1), 1500)
            } else {
              setError(roomData.status !== "finished" ? t('result.calculatingRank') : t('result.playerDataNotFound'))
            }
          }
        } else {
          setError(t('result.noPlayerSession'))
        }
      } else {
        // Room not found, could be syncing or already deleted
        if (attempt < maxAttempts) {
          setError(t('result.connectingToServer', { attempt, maxAttempts }))
          setTimeout(() => fetchRoom(attempt + 1), 1500)
        } else {
          setError(t('result.roomNotFound'))
        }
      }
    } catch (error) {
      console.error("Error fetching room:", error)
      if (attempt < maxAttempts) {
        setTimeout(() => fetchRoom(attempt + 1), 1000 * attempt)
      } else {
        setError(t('result.failedToLoad'))
      }
    } finally {
      if (attempt === 1) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    if (!roomCode) {
      router.push("/")
      return
    }

    fetchRoom()
  }, [roomCode, router, retryCount])

  // ✅ Fungsi untuk membuka statistik player - VERSION FIX
  const openPlayerStatistics = async () => {
    console.log("[ResultPage] Opening statistics")
    console.log("[ResultPage] roomCode (PIN):", roomCode)

    // 🔥 PRIORITAS 1: Kalau sessionId sudah ada, langsung pakai
    if (sessionId) {
      window.open(`https://app.gameforsmart.com/stat/${sessionId}`, '_blank')
      return
    }

    // 🔥 PRIORITAS 2: Query langsung ke database pakai game_pin
    if (roomCode) {
      try {
        console.log("[ResultPage] Querying game_sessions with game_pin:", roomCode)

        const { data, error } = await supabase
          .from('game_sessions')
          .select('id')
          .eq('game_pin', roomCode)
          .maybeSingle()

        if (error) {
          console.error("[ResultPage] Supabase error:", error)
          alert(`${t('common.error')}: ${error.message}`)
          return
        }

        if (data?.id) {
          console.log("[ResultPage] ✅ Found session ID:", data.id)
          // Simpan ke state untuk下次 akses lebih cepat
          setSessionId(data.id)
          window.open(`https://app.gameforsmart.com/stat/${data.id}`, '_blank')
        } else {
          console.warn("[ResultPage] ❌ No session found for game_pin:", roomCode)
          alert(t('result.sessionNotFound', { roomCode }))
        }
      } catch (err) {
        console.error("[ResultPage] Error:", err)
        alert(`${t('common.error')}: ${err}`)
      }
    } else {
      alert(t('result.noRoomCode'))
    }
  }

  // Add retry button if error
  if (error) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen px-4">
          <div className="bg-linear-to-br from-red-500/20 to-orange-500/20 border-2 border-white/30 rounded-lg p-8 text-center max-w-md">
            <div className="w-16 h-16 bg-red-400 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-white text-2xl">⚠️</span>
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('common.error')}</h2>
            <p className="text-red-200 mb-4">{error}</p>
            <button
              onClick={() => {
                setLoading(true)
                setError(null)
                setRetryCount(prev => prev + 1)
              }}
              className="bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 border-2 border-white/30 rounded-lg px-6 py-3 text-white font-bold transition-all duration-300"
            >
              {t('common.tryAgain')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>

        <div className="absolute inset-0 opacity-10">
          <div className="scanlines"></div>
        </div>

        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
              <Trophy className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-xl font-bold text-white mb-2">{t('result.loadingResults')}</h2>
            <p className="text-sm text-blue-200">{t('result.calculatingScore')}</p>
          </div>
        </div>
      </div>
    )
  }

  if (!room || !playerRanking) {
    return (
      <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="text-center">
            <h2 className="text-xl font-bold text-white mb-2">{t('result.resultsNotFound')}</h2>
            <p className="text-sm text-red-200">{t('result.redirectingToHome')}</p>
          </div>
        </div>
      </div>
    )
  }

  // Get rank display
  const getRankDisplay = (rank: number) => {
    if (rank === 1) {
      return {
        text: t('result.champion'),
        icon: "#1",
        color: "from-amber-400 to-yellow-500",
        borderColor: "border-amber-400/60",
        glowColor: "shadow-amber-400/30",
        badgeClass: "bg-gradient-to-r from-amber-500 to-yellow-500"
      }
    }
    if (rank === 2) {
      return {
        text: t('result.secondPlace'),
        icon: "#2",
        color: "from-slate-300 to-slate-400",
        borderColor: "border-slate-400/50",
        glowColor: "shadow-slate-300/20",
        badgeClass: "bg-gradient-to-r from-slate-400 to-slate-500"
      }
    }
    if (rank === 3) {
      return {
        text: t('result.thirdPlace'),
        icon: "#3",
        color: "from-orange-500 to-amber-600",
        borderColor: "border-orange-500/50",
        glowColor: "shadow-orange-500/25",
        badgeClass: "bg-gradient-to-r from-orange-500 to-amber-600"
      }
    }
    return {
      text: t('result.rankPlace', { rank }),
      icon: `#${rank}`,
      color: "from-cyan-400 to-blue-500",
      borderColor: "border-cyan-400/50",
      glowColor: "shadow-cyan-400/20",
      badgeClass: "bg-gradient-to-r from-cyan-500 to-blue-500"
    }
  }

  const rankDisplay = getRankDisplay(playerRanking.rank)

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

      {/* Animated Background Elements */}
      <div className="absolute inset-0 overflow-hidden">
        <PixelBackgroundElements />
        <div className="absolute top-20 left-10 w-32 h-32 opacity-20 animate-float">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-blue-400 to-purple-400 blur-xl"></div>
        </div>
        <div className="absolute top-40 right-20 w-24 h-24 opacity-30 animate-float-delayed">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-400 blur-lg"></div>
        </div>
        <div className="absolute bottom-32 left-1/4 w-40 h-40 opacity-25 animate-float-slow">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-purple-400 to-pink-400 blur-2xl"></div>
        </div>
        <div className="absolute bottom-20 right-1/3 w-28 h-28 opacity-35 animate-float-delayed-slow">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-green-400 to-cyan-400 blur-xl"></div>
        </div>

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

      {/* Logos */}
      <div className="absolute top-4 left-4 sm:top-6 sm:left-6 md:top-8 md:left-8 z-20">
        <MemoryQuizLogo />
      </div>
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 md:top-8 md:right-8 z-20">
        <GameForSmartLogo />
      </div>

      <div className="relative z-10 container mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-4">
            <div className="w-12 h-12 bg-gradient-to-r from-yellow-400 to-amber-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain">
              <Trophy className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-3xl font-bold text-white pixel-header-title">{t('result.gameResults')}</h1>
          </div>
        </div>

        {/* Player Result Card */}
        <div className="max-w-md mx-auto mb-8">
          <div className={`bg-gradient-to-br from-slate-800/35 to-slate-900/45 backdrop-blur-xl border-2 border-slate-400/25 rounded-lg p-8 pixel-lobby-card text-center relative shadow-2xl`}>
            <div className="absolute inset-0 bg-gradient-to-br from-cyan-400/8 to-blue-400/8 rounded-lg blur-xl -z-10"></div>
            <div className="absolute inset-0 bg-gradient-to-t from-white/5 to-transparent rounded-lg"></div>

            {/* Player Avatar with Glow */}
            <div className="w-24 h-24 rounded-full border-3 border-slate-300/50 overflow-hidden mx-auto mb-6 relative shadow-lg">
              <div className="absolute inset-0 bg-gradient-to-r from-cyan-400/25 to-blue-400/25 rounded-full blur-lg"></div>
              <div className="absolute inset-0 ring-1 ring-white/20 rounded-full"></div>
              {/^https?:\/\//.test(playerRanking.player.avatar) ? (
                <RobustGoogleAvatar
                  avatarUrl={playerRanking.player.avatar}
                  alt={`${playerRanking.player.nickname}'s avatar`}
                  width={96}
                  height={96}
                  className="w-full h-full relative z-10"
                />
              ) : (
                <img
                  src={playerRanking.player.avatar}
                  alt={`${playerRanking.player.nickname}'s avatar`}
                  className="w-full h-full object-cover relative z-10"
                  onError={(e) => {
                    e.currentTarget.src = "/ava1.webp"
                  }}
                />
              )}
            </div>

            {/* Player Name */}
            <h2 className="text-2xl font-bold text-white/95 mb-4 drop-shadow-lg line-clamp-2 leading-tight">{playerRanking.player.nickname}</h2>

            {/* Rank Display */}
            <div className="mb-6">
              <div className={`w-20 h-20 mx-auto mb-3 rounded-lg ${rankDisplay.badgeClass} flex items-center justify-center shadow-lg ${rankDisplay.glowColor} border-white border-3`}>
                <span className="text-4xl font-black text-white drop-shadow-md">{rankDisplay.icon}</span>
              </div>
              <div className={`text-2xl font-bold bg-gradient-to-r ${rankDisplay.color} bg-clip-text text-transparent drop-shadow-sm`}>
                {rankDisplay.text}
              </div>
            </div>

            {/* Score and Time Display with Glow */}
            <div className="bg-gradient-to-r from-slate-700/60 to-slate-800/70 backdrop-blur-sm rounded-lg px-8 py-4 mb-6 relative border border-slate-400/30 shadow-lg">
              <div className="absolute inset-0 bg-gradient-to-r from-cyan-400/15 to-blue-400/15 rounded-lg blur-sm"></div>
              <div className="absolute inset-0 bg-gradient-to-t from-white/5 to-transparent rounded-lg"></div>
              <div className="flex flex-col items-center gap-2 relative z-10">
                <div className="text-4xl font-bold text-cyan-100 drop-shadow-lg">{playerRanking.totalScore}</div>
                {playerRanking.player.timeSpent !== undefined && (
                  <div className="flex items-center gap-2 text-cyan-300/80 font-bold text-sm">
                    <span>{Math.floor(playerRanking.player.timeSpent / 60).toString().padStart(2, '0')}:{(playerRanking.player.timeSpent % 60).toString().padStart(2, '0')}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Buttons: Statistics + Back to Dashboard */}
        <div className="text-center flex flex-col sm:flex-row gap-4 justify-center">
          {/* ✅ STATISTICS BUTTON */}
          <button
            onClick={openPlayerStatistics}
            className="bg-gradient-to-r from-pink-500 to-rose-500 hover:from-pink-600 hover:to-rose-600 border-4 border-white/30 rounded-lg px-8 py-4 text-white font-bold text-lg transition-all duration-300 hover:scale-105 pixel-button flex items-center justify-center gap-3"
          >
            <BarChart3 className="w-5 h-5" />
            {t('leaderboard.statistics') || 'STATISTICS'}
          </button>

          {/* Back to Dashboard Button */}
          <button
            className="bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 border-4 border-white/30 rounded-lg px-8 py-4 text-white font-bold text-lg transition-all duration-300 hover:scale-105 pixel-button flex items-center justify-center gap-3"
            onClick={() => {
              router.push("/")
            }}
          >
            <Home className="w-5 h-5" />
            {t('result.backToHome')}
          </button>
        </div>
      </div>

      <PixelBackgroundElements />
    </div>
  )
}

export default function ResultPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle title="Result" />
      <Suspense fallback={
        <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
          <div className="relative z-10 flex items-center justify-center min-h-screen">
            <div className="text-center">
              <div className="w-12 h-12 bg-gradient-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
                <Trophy className="w-6 h-6 text-white" />
              </div>
              <h2 className="text-xl font-bold text-white mb-2">{t('result.loading')}</h2>
              <p className="text-sm text-blue-200">{t('result.preparingResults')}</p>
            </div>
          </div>
        </div>
      }>
        <ResultPageContent />
      </Suspense>
    </>
  )
}

// Pixel Background Elements Component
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