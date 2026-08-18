export interface Question {
  id: number
  /** ID soal di bank data (untuk statistik GameForSmart / integrasi eksternal) */
  statsQuestionId?: string | number
  /** ID opsi per indeks `options`, selaras dengan statsQuestionId */
  optionStatsIds?: (string | number)[]
  question: string
  options: (string | { text: string; image?: string })[]
  correct: number
  explanation?: string
  image?: string
}

export interface Quiz {
  id: string
  title: string
  description: string
  icon?: string
  color?: string
  category: "General" | "Science" | "Mathematics" | "History" | "Geography" | "Language" | "Technology" | "Sports" | "Entertainment" | "Business"
  questions?: Question[]
  is_public?: boolean
  created_at?: string
  updated_at?: string
  language?: string
  played?: number
  question_count?: number
}

export const quizzes: Quiz[] = []

export const getQuizById = (id: string): Quiz | undefined => quizzes.find(q => q.id === id)

export const getRandomQuestions = (quiz: Quiz, count: number): Question[] => {
  const shuffled = [...(quiz.questions || [])].sort(() => 0.5 - Math.random())
  return shuffled.slice(0, count)
}
