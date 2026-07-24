/** Setiap N soal terjawab (benar/salah) → memory game */
export const QUESTIONS_PER_MEMORY_BLOCK = 3

export interface QuizMemoryProgress {
  currentQuestion: number
  correctAnswers: number
  quizScore: number
  questionsAnswered: number
  memoryGamesCompleted: number
  questionsSinceLastMemory: number
  pendingMemoryGame?: boolean
  /** Internal: session key (roomCode:startedAt) used to detect stale data across replays */
  _sessionKey?: string
}

const defaultProgress = (): QuizMemoryProgress => ({
  currentQuestion: 0,
  correctAnswers: 0,
  quizScore: 0,
  questionsAnswered: 0,
  memoryGamesCompleted: 0,
  questionsSinceLastMemory: 0,
  pendingMemoryGame: false
})

export function getQuizProgress(roomCode: string): QuizMemoryProgress | null {
  if (typeof window === "undefined") return null
  const raw = localStorage.getItem(`quiz-progress-${roomCode}`)
  if (!raw) return null
  try {
    return { ...defaultProgress(), ...JSON.parse(raw) }
  } catch {
    return null
  }
}

export function saveQuizProgress(roomCode: string, progress: QuizMemoryProgress, sessionKey?: string): void {
  if (typeof window === "undefined") return
  const existingKey = progress._sessionKey || sessionKey || (getQuizProgress(roomCode)?._sessionKey)
  const toSave = existingKey ? { ...progress, _sessionKey: existingKey } : progress
  localStorage.setItem(`quiz-progress-${roomCode}`, JSON.stringify(toSave))
}

export function initQuizProgressForSession(roomCode: string, sessionKey?: string): QuizMemoryProgress {
  const progress: QuizMemoryProgress = {
    ...defaultProgress(),
    pendingMemoryGame: true
  }
  saveQuizProgress(roomCode, progress, sessionKey)
  return progress
}


/** Memory game wajib di awal (belum selesai memory pertama) */
export function shouldRedirectToInitialMemory(roomCode: string): boolean {
  const progress = getQuizProgress(roomCode)
  if (!progress) return true
  return progress.memoryGamesCompleted < 1
}

/**
 * Loop: setiap 3 soal terjawab → memory (selama masih ada soal tersisa).
 * Tidak peduli benar/salah.
 */
export function shouldTriggerMemoryGameAfterAnswers(
  progress: QuizMemoryProgress,
  questionsAnsweredAfterThis: number,
  totalQuestions: number
): boolean {
  if (progress.questionsSinceLastMemory < QUESTIONS_PER_MEMORY_BLOCK) return false
  if (questionsAnsweredAfterThis >= totalQuestions) return false
  return true
}

export function canAccessMemoryChallenge(roomCode: string): boolean {
  const progress = getQuizProgress(roomCode)
  // 🔑 FIX: If no progress exists at all, this is the very first visit (brand new game).
  // Allow access so the game flow works: countdown → memory game → quiz → ...
  if (!progress) return true

  if (progress.pendingMemoryGame) return true
  if (progress.memoryGamesCompleted < 1) return true

  const cardsState = localStorage.getItem(`memory-cards-state-${roomCode}`)
  if (cardsState) {
    try {
      const parsed = JSON.parse(cardsState)
      const matchedCount =
        parsed.cards?.filter((c: { isMatched?: boolean }) => c.isMatched).length / 2 || 0
      const target = (parsed.cards?.length || 12) / 2
      if (matchedCount > 0 && matchedCount < target) return true
    } catch {
      // ignore
    }
  }

  return false
}

export function hasUnfinishedMemoryGame(roomCode: string): boolean {
  const progress = getQuizProgress(roomCode)
  if (!progress?.pendingMemoryGame) return false

  const cardsState = localStorage.getItem(`memory-cards-state-${roomCode}`)
  if (!cardsState) return true

  try {
    const parsed = JSON.parse(cardsState)
    const matchedCount =
      parsed.cards?.filter((c: { isMatched?: boolean }) => c.isMatched).length / 2 || 0
    const target = (parsed.cards?.length || 12) / 2
    return matchedCount < target
  } catch {
    return true
  }
}

export function memoryChallengePath(roomCode: string): string {
  return `/player/${roomCode}/game/memory-challenge`
}
