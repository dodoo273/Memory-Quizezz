"use client"

import { useState, useEffect, useRef, Suspense } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Settings, AlertTriangle } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { roomManager } from "@/lib/room-manager"
import { getQuizById } from "@/lib/quiz-data"
import { quizApi, supabase } from "@/lib/supabase"
import { sessionManager } from "@/lib/supabase-session-manager"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Clock, HelpCircle, Zap } from "lucide-react"
import { useTranslation } from "react-i18next"
import { BackButton } from "@/components/back-button"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos"
import { PageTitle } from '@/components/PageTitle'

// halo gais

function QuizSettingsPageContent() {

  const router = useRouter()
  const { t } = useTranslation()
  const [selectedQuiz, setSelectedQuiz] = useState<string | null>(null)
  const [hostId, setHostId] = useState<string | null>(null)
  const [timeLimit, setTimeLimit] = useState("5")
  const [questionCount, setQuestionCount] = useState("5")
  const [availableQuestionCount, setAvailableQuestionCount] = useState<number>(0)
  const [gameMode, setGameMode] = useState<"easy" | "medium" | "hard">("easy")
  const [quiz, setQuiz] = useState<any>(null)
  const [isCreatingRoom, setIsCreatingRoom] = useState(false)
  const [isLoadingQuiz, setIsLoadingQuiz] = useState(true)

  const questionOptions = (() => {
    if (availableQuestionCount <= 0) return [5]
    const values = [5, 10, 20].filter(v => v <= availableQuestionCount)
    if (!values.includes(availableQuestionCount)) {
      values.push(availableQuestionCount)
    }
    return [...new Set(values)]
  })()

  useEffect(() => {
    if (availableQuestionCount <= 0) return
    const parsed = Number.parseInt(questionCount, 10)
    if (!questionOptions.includes(parsed)) {
      setQuestionCount(String(questionOptions[questionOptions.length - 1]))
    }
  }, [availableQuestionCount, questionCount])

  // Set default time limit based on selected game mode (difficulty)
  useEffect(() => {
    if (gameMode === "easy") {
      setTimeLimit("5")
    } else if (gameMode === "medium") {
      setTimeLimit("10")
    } else if (gameMode === "hard") {
      setTimeLimit("15")
    }
  }, [gameMode])

  const [showBackDialog, setShowBackDialog] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const pendingNavigation = useRef<string | null>(null)
  const isNavigating = useRef(false)

  useEffect(() => {
    const getHostId = async () => {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) {
          console.error("[QuizSettings] Error getting user:", authError)
          alert("You must be logged in to create a room. Please log in first.")
          router.push("/login")
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('id')
          .eq('auth_user_id', user.id)
          .single()

        if (profileError || !profile) {
          console.error("[QuizSettings] Error getting profile:", profileError)
          alert("Profile not found. Please complete your profile first.")
          router.push("/login")
          return
        }

        setHostId(profile.id)
      } catch (error) {
        console.error("[QuizSettings] Error in getHostId:", error)
        alert("Error getting user information. Please try again.")
      }
    }

    getHostId()
  }, [router])

  useEffect(() => {
    const quizId = localStorage.getItem("selectedQuizId")
    if (!quizId) {
      router.push("/select-quiz")
      return
    }

    setSelectedQuiz(quizId)

    const fetchQuizData = async () => {
      setIsLoadingQuiz(true)
      try {
        const quizData = await quizApi.getQuizById(quizId)
        if (quizData) {
          setQuiz(quizData)

          const total = Array.isArray(quizData?.questions) ? quizData.questions.length : 0
          setAvailableQuestionCount(total)

          const maxAllowed = total > 0 ? Math.min(5, total) : 0
          const next = String(
            [5, 10, 20]
              .filter(v => v <= maxAllowed)
              .sort((a, b) => b - a)[0] ?? 5
          )

          setQuestionCount(next)
          setIsLoadingQuiz(false)
          return
        }
      } catch (error) {
        console.error("[QuizSettings] Error fetching quiz:", error)
      }

      const localQuizData = getQuizById(quizId)

      if (localQuizData) {
        setQuiz(localQuizData)

        const total = Array.isArray(localQuizData?.questions) ? localQuizData.questions.length : 0
        setAvailableQuestionCount(total)

        const maxAllowed = total > 0 ? Math.min(20, total) : 0
        const next = String(
          [5, 10, 20]
            .filter(v => v <= maxAllowed)
            .sort((a, b) => b - a)[0] ?? 5
        )
        setQuestionCount(next)
      } else {
        console.warn("[QuizSettings] Quiz not found in both Supabase and local data for ID:", quizId)
        const fallbackQuiz = {
          id: quizId,
          title: "Custom Quiz",
          description: "A custom quiz created by the host",
          icon: "HelpCircle",
          color: "bg-primary/10 text-primary",
          difficulty: "Medium" as const,
          questions: []
        }
        setQuiz(fallbackQuiz)
        setAvailableQuestionCount(0)
        setQuestionCount("5")
      }

      setIsLoadingQuiz(false)
    }

    fetchQuizData()
  }, [router])

  const handleBackClick = () => {
    setShowBackDialog(true)
  }

  const confirmBack = async () => {
    setIsDeleting(true)

    try {
      const sessionId = sessionManager.getSessionIdFromStorage()
      if (sessionId) {
        await sessionManager.deleteSession(sessionId)
        console.log("[QuizSettings] Session deleted:", sessionId)
      }

      localStorage.removeItem("selectedQuizId")
      localStorage.removeItem("currentHost")

      isNavigating.current = true
      router.push("/select-quiz")
    } catch (error) {
      console.error("[QuizSettings] Error deleting session:", error)
      router.push("/select-quiz")
    } finally {
      setIsDeleting(false)
      setShowBackDialog(false)
    }
  }

  const cancelBack = () => {
    setShowBackDialog(false)
    pendingNavigation.current = null
    window.history.forward()
  }

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isNavigating.current) return
      e.preventDefault()
      e.returnValue = t('quizSettings.deleteSessionDesc')
      return t('quizSettings.deleteSessionDesc')
    }

    const handlePopState = () => {
      if (isNavigating.current) return
      window.history.pushState(null, '', window.location.href)
      setShowBackDialog(true)
      pendingNavigation.current = "browser-back"
    }

    window.history.pushState(null, '', window.location.href)
    window.addEventListener('popstate', handlePopState)
    window.addEventListener('beforeunload', handleBeforeUnload)

    return () => {
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('beforeunload', handleBeforeUnload)
    }
  }, [t])

  const handleSettingsComplete = async () => {
    if (!selectedQuiz || isCreatingRoom || !hostId) {
      if (!hostId) {
        alert("Please wait for authentication to complete, or log in first.")
      }
      return
    }

    setIsCreatingRoom(true)

    try {
      const quizTitle = quiz?.title || `Quiz ${selectedQuiz}`

      const parsedCount = Number.parseInt(questionCount, 10)
      const finalQuestionCount = availableQuestionCount > 0
        ? Math.min(Math.max(parsedCount, 1), availableQuestionCount)
        : Math.max(parsedCount, 1)


      const room = await roomManager.createRoom(hostId, {
        questionCount: finalQuestionCount,
        totalTimeLimit: parseInt(timeLimit),
        gameMode: gameMode,
      }, selectedQuiz, quizTitle)

      if (!room) {
        console.error("[QuizSettings] Failed to create room")
        alert("Failed to create room. Please try again.")
        setIsCreatingRoom(false)
        return
      }

      const verifyRoom = await roomManager.getRoom(room.code)
      if (!verifyRoom) {
        console.error("[QuizSettings] Room verification failed")
        alert("Room was created but verification failed. Please try again.")
        setIsCreatingRoom(false)
        return
      }

      try {
        await sessionManager.createOrUpdateSession(
          null,
          'host',
          {
            id: hostId,
            roomCode: room.code,
            quizId: selectedQuiz,
          },
          room.code
        )

      } catch (error) {
        console.error("[QuizSettings] Error creating host session:", error)
      }

      localStorage.setItem(
        "currentHost",
        JSON.stringify({
          hostId,
          roomCode: room.code,
          quizId: selectedQuiz,
        }),
      )

      localStorage.setItem(
        `game-${room.code}`,
        JSON.stringify({
          quizId: selectedQuiz,
          settings: {
            questionCount: parseInt(questionCount),
            totalTimeLimit: parseInt(timeLimit),
            gameMode: gameMode,
          },
        }),
      )

      setTimeout(() => {
        isNavigating.current = true
        router.push(`/lobby?roomCode=${room.code}`)
      }, 100)

    } catch (error) {
      console.error("[QuizSettings] Error creating room:", error)
      alert("An error occurred while creating the room. Please try again.")
      setIsCreatingRoom(false)
    }
  }

  if (!selectedQuiz) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>
        <div className="absolute inset-0 opacity-10">
          <div className="scanlines"></div>
        </div>
        <div className="absolute inset-0 overflow-hidden">
          <PixelBackgroundElements />
        </div>

        <div className="relative z-10 text-center">
          <div className="relative inline-block mb-6">
            <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-gradient-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                <Settings className="h-8 w-8 text-black animate-spin" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2 pixel-font">{t('quizSettings.loading')}</h3>
              <p className="text-white/80 pixel-font-sm">{t('quizSettings.preparingSettings')}</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>

      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      <div className="absolute inset-0 overflow-hidden">
        <PixelBackgroundElements />
      </div>

      <PageCornerLogos memoryQuizNoLink />

      <div className={`relative z-10 container mx-auto px-4 py-4 sm:py-1 ${pageCornerLogoContentPadding}`}>
        <div className="max-w-md mx-auto">
          <div className="relative pixel-settings-container">
            <div className="absolute inset-0 bg-gradient-to-br from-purple-600 to-pink-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-gradient-to-br from-purple-500 to-pink-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl pixel-settings-card">
              <div className="p-4 sm:p-5 space-y-4">

                {/* Header */}
                <div className="text-center">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 bg-white border-2 sm:border-4 border-black rounded-lg flex items-center justify-center mx-auto mb-3 pixel-settings-icon">
                    <Settings className="h-6 w-6 sm:h-7 sm:w-7 text-black" />
                  </div>

                  {isLoadingQuiz ? (
                    <div className="bg-white border-2 border-black rounded-lg p-2 sm:p-3 pixel-quiz-info">
                      <div className="text-center">
                        <div className="animate-pulse">
                          <div className="h-5 bg-gray-300 rounded mb-1"></div>
                          <div className="h-3 bg-gray-200 rounded"></div>
                        </div>
                        <p className="text-[8px] text-gray-500 pixel-font mt-1">{t('quizSettings.loadingQuizData')}</p>
                      </div>
                    </div>
                  ) : quiz ? (
                    <div className="bg-white border-2 border-black rounded-lg p-2 sm:p-3 pixel-quiz-info">
                      <h2 className="text-xs sm:text-sm font-bold text-black pixel-font leading-tight text-center break-words">
                        {quiz.title}
                      </h2>
                    </div>
                  ) : null}
                </div>

                {/* Settings Grid - 2 kolom untuk desktop, 1 kolom untuk mobile */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                  {/* Time Limit */}
                  <div className="bg-white border-2 border-black rounded p-2 sm:p-3 pixel-setting-section">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-5 h-5 bg-blue-500 border border-black rounded flex items-center justify-center shrink-0">
                        <Clock className="h-3 w-3 text-black" />
                      </div>
                      <span className="font-bold text-[8px] sm:text-[9px] pixel-font bg-blue-500 border border-black rounded px-2 py-0.5">
                        {t('quizSettings.timeLimit')}
                      </span>
                    </div>
                    <Select value={timeLimit} onValueChange={setTimeLimit}>
                      <SelectTrigger className="w-full bg-white border-2 border-black rounded-none shadow-sm font-bold text-[9px] sm:text-[10px] pixel-font text-black h-8 sm:h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-white border-2 border-black">
                        <SelectItem value="5" className="pixel-font text-[9px] sm:text-[10px]">5 {t('quizSettings.minutes')}</SelectItem>
                        <SelectItem value="10" className="pixel-font text-[9px] sm:text-[10px]">10 {t('quizSettings.minutes')}</SelectItem>
                        <SelectItem value="15" className="pixel-font text-[9px] sm:text-[10px]">15 {t('quizSettings.minutes')}</SelectItem>
                        <SelectItem value="20" className="pixel-font text-[9px] sm:text-[10px]">20 {t('quizSettings.minutes')}</SelectItem>
                        <SelectItem value="25" className="pixel-font text-[9px] sm:text-[10px]">25 {t('quizSettings.minutes')}</SelectItem>
                        <SelectItem value="30" className="pixel-font text-[9px] sm:text-[10px]">30 {t('quizSettings.minutes')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Question Count */}
                  <div className="bg-white border-2 border-black rounded p-2 sm:p-3 pixel-setting-section">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-5 h-5 bg-blue-300 border border-black rounded flex items-center justify-center shrink-0">
                        <HelpCircle className="h-3 w-3 text-black" />
                      </div>
                      <span className="font-bold text-[8px] sm:text-[9px] pixel-font bg-blue-300 border border-black rounded px-2 py-0.5">
                        {t('quizSettings.questions')}
                      </span>
                    </div>
                    <Select value={questionCount} onValueChange={setQuestionCount}>
                      <SelectTrigger className="w-full bg-white border-2 border-black rounded-none shadow-sm font-bold text-[9px] sm:text-[10px] pixel-font text-black h-8 sm:h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-white border-2 border-black">
                        {questionOptions.map(v => (
                          <SelectItem key={v} value={String(v)} className="pixel-font text-[9px] sm:text-[10px]">
                            {v} {t('quizSettings.questionsShort')}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Game Mode - 3 Tombol Easy, Medium, Hard */}
                  <div className="bg-white border-2 border-black rounded p-2 sm:p-3 pixel-setting-section sm:col-span-2">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-5 h-5 bg-yellow-400 border border-black rounded flex items-center justify-center shrink-0">
                        <Zap className="h-3 w-3 text-black" />
                      </div>
                      <span className="font-bold text-[8px] sm:text-[9px] pixel-font bg-yellow-400 border border-black rounded px-2 py-0.5">
                        {t('quizSettings.gameMode')}
                      </span>
                    </div>

                    {/* 3 Tombol Game Mode */}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setGameMode("easy")}
                        className={`
                          flex-1 py-2 px-2 border-2 border-black rounded-lg font-bold text-[9px] sm:text-[10px] pixel-font transition-all duration-200
                          ${gameMode === "easy"
                            ? 'bg-green-500 text-white shadow-[2px_2px_0px_rgba(0,0,0,0.5)]'
                            : 'bg-white text-black hover:bg-gray-100'
                          }
                        `}
                      >
                        {t('quizSettings.easy')}
                      </button>

                      <button
                        type="button"
                        onClick={() => setGameMode("medium")}
                        className={`
                          flex-1 py-2 px-2 border-2 border-black rounded-lg font-bold text-[9px] sm:text-[10px] pixel-font transition-all duration-200
                          ${gameMode === "medium"
                            ? 'bg-yellow-500 text-white shadow-[2px_2px_0px_rgba(0,0,0,0.5)]'
                            : 'bg-white text-black hover:bg-gray-100'
                          }
                        `}
                      >
                        {t('quizSettings.medium')}
                      </button>

                      <button
                        type="button"
                        onClick={() => setGameMode("hard")}
                        className={`
                          flex-1 py-2 px-2 border-2 border-black rounded-lg font-bold text-[9px] sm:text-[10px] pixel-font transition-all duration-200
                          ${gameMode === "hard"
                            ? 'bg-red-500 text-white shadow-[2px_2px_0px_rgba(0,0,0,0.5)]'
                            : 'bg-white text-black hover:bg-gray-100'
                          }
                        `}
                      >
                        {t('quizSettings.hard')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <BackButton
                    onClick={handleBackClick}
                    label={t("quizSettings.back")}
                    variant="labeled"
                    tone="danger"
                    fullWidth
                    className="flex-1"
                  />
                  <div className="flex-1 relative pixel-button-container">
                    <div className="absolute inset-0 bg-gradient-to-br from-green-600 to-emerald-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                    <Button
                      onClick={handleSettingsComplete}
                      disabled={isCreatingRoom || isLoadingQuiz}
                      className="relative w-full bg-gradient-to-br from-green-500 to-emerald-500 border-2 border-black rounded-lg text-black hover:bg-gradient-to-br hover:from-green-400 hover:to-emerald-400 transform hover:scale-105 transition-all duration-200 font-bold disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100 min-h-[40px] sm:min-h-[44px]"
                    >
                      <span className="pixel-font text-[10px] sm:text-xs">
                        {isLoadingQuiz
                          ? (t('common.loading') || "LOADING...")
                          : isCreatingRoom
                            ? t('quizSettings.creating')
                            : t('quizSettings.createRoom')}
                      </span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirm Back Dialog */}
      <Dialog open={showBackDialog} onOpenChange={setShowBackDialog}>
        <DialogContent className="max-w-md bg-transparent border-none p-0 z-50 [&>button:last-child]:hidden">
          <div className="relative pixel-dialog-container">
            <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg border-4 border-black shadow-2xl p-6">
              <div className="text-center mb-6">
                <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                  <AlertTriangle className="h-8 w-8 text-red-600" />
                </div>
                <DialogTitle className="text-xl font-bold text-white mb-2 pixel-font">
                  {t('quizSettings.deleteSessionTitle')}
                </DialogTitle>
                <DialogDescription className="text-white/90 text-sm pixel-font-sm leading-relaxed">
                  {t('quizSettings.deleteSessionDesc')}
                </DialogDescription>
              </div>

              <div className="flex gap-4 justify-center">
                <div className="relative pixel-button-container">
                  <div className="absolute inset-0 bg-gradient-to-br from-gray-600 to-gray-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                  <Button
                    onClick={cancelBack}
                    className="relative bg-gradient-to-br from-gray-500 to-gray-600 border-2 border-black rounded-lg text-white hover:bg-gradient-to-br hover:from-gray-400 hover:to-gray-500 transform hover:scale-105 transition-all duration-200 font-bold px-6 py-2"
                  >
                    <span className="pixel-font-sm">{t('common.cancel')}</span>
                  </Button>
                </div>

                <div className="relative pixel-button-container">
                  <div className="absolute inset-0 bg-gradient-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                  <Button
                    onClick={confirmBack}
                    disabled={isDeleting}
                    className="relative bg-gradient-to-br from-red-500 to-red-600 border-2 border-black rounded-lg text-white hover:bg-gradient-to-br hover:from-red-400 hover:to-red-500 transform hover:scale-105 transition-all duration-200 font-bold px-6 py-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span className="pixel-font-sm">
                      {isDeleting ? t('common.deleting') : t('quizSettings.delete')}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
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

      <div className="absolute top-20 left-10 w-16 h-16 bg-gradient-to-br from-blue-400 to-purple-400 opacity-30 pixel-block-float">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute top-40 right-20 w-12 h-12 bg-gradient-to-br from-green-400 to-cyan-400 opacity-40 pixel-block-float-delayed">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute bottom-32 left-1/4 w-20 h-20 bg-gradient-to-br from-red-400 to-pink-400 opacity-35 pixel-block-float-slow">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute bottom-20 right-1/3 w-14 h-14 bg-gradient-to-br from-yellow-400 to-orange-400 opacity-45 pixel-block-float-delayed-slow">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
    </>
  )
}

export default function QuizSettingsPage() {
  return (
    <>
      <PageTitle title={`Settings`} />
      <Suspense fallback={
        <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
          <div className="relative z-10 text-center">
            <div className="relative inline-block mb-6">
              <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <div className="relative bg-gradient-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
                <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                  <Settings className="h-8 w-8 text-black animate-spin" />
                </div>
                <h3 className="text-lg font-bold text-white mb-2 pixel-font">LOADING...</h3>
                <p className="text-white/80 pixel-font-sm">PREPARING QUIZ SETTINGS</p>
              </div>
            </div>
          </div>
        </div>
      }>
        <QuizSettingsPageContent />
      </Suspense>
    </>
  )
}