export interface Player {
  id: string
  nickname: string
  avatar: string
  quizScore?: number
  isHost: boolean
  timeSpent?: number
  questionsAnswered?: number
  correctAnswers?: number
  currentQuestion?: number
  answers?: unknown[]
  joinedAt?: string
  isReady?: boolean
  user_id?: string
  profile_id?: string
}

export interface Room {
  code: string
  hostId: string
  players: Player[]
  questions?: unknown[]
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

export interface PlayerRanking {
  rank: number
  totalScore: number
  player: Player
}
