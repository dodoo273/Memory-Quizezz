type QuizProgressRoom = {
  questions?: unknown[]
  settings?: { questionCount?: number }
  status?: string
}

type QuizProgressPlayer = {
  questionsAnswered?: number
  currentQuestion?: number
  answers?: unknown[]
}

/** Jumlah soal yang harus dijawab di sesi ini (prioritas daftar soal aktual di sesi) */
export function getTotalQuestions(room: Pick<QuizProgressRoom, "questions" | "settings">): number {
  const fromQuestions = room.questions?.length ?? 0
  const fromSettings = room.settings?.questionCount ?? 0
  if (fromQuestions > 0) return fromQuestions
  if (fromSettings > 0) return fromSettings
  return 10
}

/**
 * Estimasi berapa soal sudah dijawab (ambil nilai terbesar dari sumber yang ada).
 * DB kadang hanya mengisi `current_question` atau `answers` lebih lengkap dari field progress.
 */
export function getAnsweredQuestionCount(
  player: QuizProgressPlayer
): number {
  const fromProgress = Math.max(player.questionsAnswered ?? 0, player.currentQuestion ?? 0)
  const fromAnswers = Array.isArray(player.answers) ? player.answers.length : 0
  return Math.max(fromProgress, fromAnswers)
}

export function hasCompletedAllQuizQuestions(
  player: QuizProgressPlayer,
  room: Pick<QuizProgressRoom, "questions" | "settings">
): boolean {
  const total = getTotalQuestions(room)
  return getAnsweredQuestionCount(player) >= total
}

/**
 * Tereliminasi = permainan selesai (host akhiri / waktu habis) DAN belum menjawab semua soal.
 */
export function isPlayerEliminated(
  player: QuizProgressPlayer,
  room: Pick<QuizProgressRoom, "status" | "questions" | "settings">
): boolean {
  if (room.status !== "finished") return false
  return !hasCompletedAllQuizQuestions(player, room)
}
