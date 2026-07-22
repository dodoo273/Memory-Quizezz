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
  // Prefer explicit `questionsAnswered` or actual `answers` array length.
  // Do NOT treat `currentQuestion` as an answered count because clients
  // may send `currentQuestion` as the index of the currently shown question
  // (not yet answered). This ensures the monitor shows "answered / total"
  // and not "currentQuestion / total".
  const fromProgress = Math.max(player.questionsAnswered ?? 0, 0)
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
 * @deprecated Sistem eliminasi sudah dihapus. Gunakan getPlayerScoreStatus() untuk indikator skor.
 * Tereliminasi = permainan selesai (host akhiri / waktu habis) DAN belum menjawab semua soal.
 */
export function isPlayerEliminated(
  player: QuizProgressPlayer,
  room: Pick<QuizProgressRoom, "status" | "questions" | "settings">
): boolean {
  if (room.status !== "finished") return false
  return !hasCompletedAllQuizQuestions(player, room)
}

/**
 * Menentukan status skor pemain untuk indikator warna
 * Returns 'low' jika skor < 75 (berwarna merah), 'high' jika skor >= 75 (berwarna hijau)
 */
export function getPlayerScoreStatus(
  player: QuizProgressPlayer & { quizScore?: number }
): 'low' | 'high' {
  const score = player.quizScore ?? 0
  return score < 75 ? 'low' : 'high'
}

export type LeaderboardSortPlayer = QuizProgressPlayer & {
  quizScore?: number
  timeSpent?: number
  joinedAt?: string
}

/**
 * Urutan leaderboard: skor (tinggi) → waktu (cepat) → masuk room lebih dulu.
 * Sistem eliminasi sudah dihapus, sekarang hanya berdasarkan skor dan waktu.
 */
export function comparePlayersForLeaderboard(
  a: LeaderboardSortPlayer,
  b: LeaderboardSortPlayer,
  room: Pick<QuizProgressRoom, "status" | "questions" | "settings">
): number {
  // 1. Skor Tertinggi
  const aScore = a.quizScore ?? 0
  const bScore = b.quizScore ?? 0
  if (bScore !== aScore) return bScore - aScore

  // 2. Pemain yang sudah menjawab semua soal didahulukan daripada yang belum selesai
  const aDone = hasCompletedAllQuizQuestions(a, room) ? 1 : 0
  const bDone = hasCompletedAllQuizQuestions(b, room) ? 1 : 0
  if (bDone !== aDone) return bDone - aDone

  // 3. Waktu Tercepat (hanya waktu valid > 0 yang dihitung, 0/missing dianggap belum selesai = 999999)
  const aTime = (a.timeSpent && a.timeSpent > 0) ? a.timeSpent : 999999
  const bTime = (b.timeSpent && b.timeSpent > 0) ? b.timeSpent : 999999
  if (aTime !== bTime) return aTime - bTime

  // 4. Join Terlebih Dahulu
  const aJoined = a.joinedAt ? Date.parse(a.joinedAt) : Number.MAX_SAFE_INTEGER
  const bJoined = b.joinedAt ? Date.parse(b.joinedAt) : Number.MAX_SAFE_INTEGER
  if (aJoined !== bJoined) return aJoined - bJoined

  return 0
}

export function sortPlayersForLeaderboard<T extends LeaderboardSortPlayer>(
  players: T[],
  room: Pick<QuizProgressRoom, "status" | "questions" | "settings">
): T[] {
  return [...players].sort((a, b) => comparePlayersForLeaderboard(a, b, room))
}
