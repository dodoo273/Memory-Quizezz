"use client"

import { useState, useEffect, useMemo, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { roomManager } from "@/lib/room-manager"
import { quizApi } from "@/lib/supabase"
import { getRandomAvatar } from "@/lib/avatar-utils"
import { initQuizProgressForSession } from "@/lib/quiz-memory-flow"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import { PageTitle } from '@/components/layout/page-title'
import { GameBackground } from "@/components/layout/game-background"
import { SettingsCard } from "./components/settings-card"
import { SettingsLoadingCard } from "./components/quiz-settings-controls"

function QuizSettingsPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isTryOut = searchParams.get('mode') === 'tryout'
  const [selectedQuiz, setSelectedQuiz] = useState<string | null>(null)
  const [timeLimit, setTimeLimit] = useState("5")
  const [questionCount, setQuestionCount] = useState("5")
  const [availableQuestionCount, setAvailableQuestionCount] = useState<number>(0)
  const [gameMode, setGameMode] = useState<"easy" | "medium" | "hard">("easy")
  const [quiz, setQuiz] = useState<any>(null)
  const [isCreatingRoom, setIsCreatingRoom] = useState(false)
  const [isLoadingQuiz, setIsLoadingQuiz] = useState(true)
  const [createError, setCreateError] = useState<string | null>(null)

  const questionOptions = useMemo(() => {
    const allOptions = [5, 10, 15, 20]
    if (availableQuestionCount <= 0) return allOptions
    const filtered = allOptions.filter(v => v <= availableQuestionCount)
    return filtered.length > 0 ? filtered : [availableQuestionCount]
  }, [availableQuestionCount])

  useEffect(() => {
    if (availableQuestionCount <= 0) return
    const parsed = Number.parseInt(questionCount, 10)
    if (!questionOptions.includes(parsed)) {
      setQuestionCount(String(questionOptions[questionOptions.length - 1]))
    }
  }, [availableQuestionCount, questionCount, questionOptions])

  useEffect(() => {
    if (gameMode === "easy") setTimeLimit("5")
    else if (gameMode === "medium") setTimeLimit("10")
    else setTimeLimit("15")
  }, [gameMode])

  useEffect(() => {
    const quizId = localStorage.getItem("selectedQuizId")
    if (!quizId) {
      router.push("/select-quiz")
      return
    }

    setSelectedQuiz(quizId)

    const fetchQuizData = async () => {
      setIsLoadingQuiz(true)
      setCreateError(null)
      try {
        const quizData = await quizApi.getQuizById(quizId)
        if (quizData) {
          setQuiz(quizData)
          const questionsLen = Array.isArray(quizData.questions) ? quizData.questions.length : 0
          setAvailableQuestionCount(questionsLen)
          if (questionsLen === 0) {
            setCreateError("Kuis ini belum memiliki soal. Silakan pilih kuis lain.")
          } else {
            setQuestionCount(String(Math.min(5, questionsLen)))
          }
        } else {
          setCreateError("Data kuis tidak ditemukan. Silakan pilih kuis lain.")
        }
      } catch (error) {
        console.error("[QuizSettings] Error fetching quiz:", error)
        setCreateError("Gagal memuat detail kuis. Silakan coba lagi.")
      } finally {
        setIsLoadingQuiz(false)
      }
    }

    fetchQuizData()
  }, [router])

  const handleBackClick = () => {
    localStorage.removeItem("selectedQuizId")
    router.push("/select-quiz")
  }

  const handleSettingsComplete = async () => {
    if (!selectedQuiz || isCreatingRoom || availableQuestionCount <= 0) return
    setIsCreatingRoom(true)
    setCreateError(null)

    try {
      const hostId = "host-" + Math.random().toString(36).substring(2, 9)
      const quizTitle = quiz?.title || `Quiz ${selectedQuiz}`
      const parsedCount = Number.parseInt(questionCount, 10) || Math.min(5, availableQuestionCount)

      const room = await roomManager.createRoom(hostId, {
        questionCount: parsedCount,
        totalTimeLimit: parseInt(timeLimit, 10) || 5,
        gameMode: gameMode,
      }, selectedQuiz, quizTitle)

      if (!room) {
        setCreateError("Gagal membuat sesi. Pastikan koneksi dan konfigurasi database aktif.")
        setIsCreatingRoom(false)
        return
      }

      localStorage.setItem("currentHost", JSON.stringify({
        hostId,
        roomCode: room.code,
        quizId: selectedQuiz,
      }))

      localStorage.setItem(`game-${room.code}`, JSON.stringify({
        quizId: selectedQuiz,
        settings: {
          questionCount: parsedCount,
          totalTimeLimit: parseInt(timeLimit, 10) || 5,
          gameMode: gameMode,
        },
      }))

      if (isTryOut) {
        const avatar = getRandomAvatar()
        localStorage.setItem(`gameMode-${room.code}`, "tryout")

        const joined = await roomManager.joinRoom(room.code, {
          nickname: "Latihan",
          avatar,
        })

        if (!joined) {
          setCreateError("Sesi latihan dibuat, tetapi gagal bergabung sebagai pemain.")
          setIsCreatingRoom(false)
          return
        }

        const refreshed = await roomManager.getRoom(room.code)
        const joinedPlayer = refreshed?.players?.[0]
        const playerId = joinedPlayer?.id || hostId

        localStorage.setItem("currentPlayer", JSON.stringify({
          id: playerId,
          nickname: joinedPlayer?.nickname || "Latihan",
          avatar: joinedPlayer?.avatar || avatar,
          roomCode: room.code,
          isHost: false,
          joinedAt: new Date().toISOString(),
        }))

        await roomManager.startGame(room.code, hostId)
        try {
          localStorage.removeItem(`quiz-progress-${room.code}`)
          localStorage.removeItem(`memory-cards-state-${room.code}`)
          localStorage.removeItem(`memory-return-${room.code}`)
          localStorage.removeItem(`memory-progress-${room.code}`)
          localStorage.removeItem(`quiz-last-result-${room.code}`)
        } catch {}
        initQuizProgressForSession(room.code)

        router.push(`/player/${room.code}/game/memory-challenge`)
        return
      }

      router.push(`/host/${room.code}`)
    } catch (error: any) {
      console.error("[QuizSettings] Error creating room:", error)
      setCreateError(error?.message || "Terjadi kesalahan saat membuat sesi. Silakan coba lagi.")
      setIsCreatingRoom(false)
    }
  }

  if (isLoadingQuiz) {
    return (
      <GameBackground>
        <PageCornerLogos />
        <div className={`relative z-10 container mx-auto px-4 py-8 ${pageCornerLogoContentPadding}`}>
          <div className="max-w-2xl mx-auto">
            <PageTitle title="MEMUAT..." />
            <SettingsLoadingCard />
          </div>
        </div>
      </GameBackground>
    )
  }

  return (
    <GameBackground>
      <PageCornerLogos />
      <div className={`relative z-10 container mx-auto px-4 py-8 ${pageCornerLogoContentPadding}`}>
        <div className="max-w-2xl mx-auto">
          <PageTitle title="PENGATURAN KUIS" />
          <SettingsCard
            isLoadingQuiz={isLoadingQuiz}
            quizTitle={quiz?.title}
            timeLimit={timeLimit}
            questionCount={questionCount}
            questionOptions={questionOptions}
            gameMode={gameMode}
            isTryOut={isTryOut}
            isCreatingRoom={isCreatingRoom}
            hasNoQuestions={!isLoadingQuiz && availableQuestionCount <= 0}
            errorMessage={createError}
            onTimeLimitChange={setTimeLimit}
            onQuestionCountChange={setQuestionCount}
            onGameModeChange={setGameMode}
            onBack={handleBackClick}
            onCreateRoom={handleSettingsComplete}
          />
        </div>
      </div>
    </GameBackground>
  )
}

export default function QuizSettingsPage() {
  return (
    <Suspense fallback={
      <GameBackground>
        <PageCornerLogos />
        <div className={`relative z-10 container mx-auto px-4 py-8 ${pageCornerLogoContentPadding}`}>
          <div className="max-w-2xl mx-auto">
            <PageTitle title="MEMUAT..." />
            <SettingsLoadingCard />
          </div>
        </div>
      </GameBackground>
    }>
      <QuizSettingsPageContent />
    </Suspense>
  )
}
