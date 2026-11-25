import { createClient } from "@supabase/supabase-js"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ""
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export const isSupabaseConfigured = () => Boolean(supabaseUrl && supabaseAnonKey)

export interface QuizCategory {
  name: string
  description: string
  icon: string
  color: string
}

export interface QuestionData {
  id: string
  question: string
  type: "multiple_choice" | "true_false" | "text"
  options?: string[]
  correct_answer: string
  explanation?: string
  points: number
}

export interface Quiz {
  id: string
  title: string
  description?: string
  category: "General" | "Science" | "Mathematics" | "History" | "Geography" | "Language" | "Technology" | "Sports" | "Entertainment" | "Business"
  questions: QuestionData[]
  metadata?: any
  played?: number
  created_at: string
  updated_at: string
}

export const quizApi = {
  async getQuizzes(): Promise<Quiz[]> {
    const { data, error } = await supabase
      .from("quizzes")
      .select("*")
      .order("created_at", { ascending: false })
    if (error) throw error
    return data || []
  },

  async getQuizById(id: string): Promise<Quiz | null> {
    const { data, error } = await supabase
      .from("quizzes")
      .select("*")
      .eq("id", id)
      .single()
    if (error) return null
    return data
  },

  async getQuizzesPaginated(options: {
    page: number
    limit: number
    category?: string
    searchQuery?: string
    language?: string
  }): Promise<{ quizzes: Quiz[]; totalCount: number; totalPages: number }> {
    let query = supabase.from("quizzes").select("*", { count: "exact" })

    if (options.category && options.category !== "all") {
      query = query.ilike("category", options.category)
    }
    if (options.searchQuery && options.searchQuery.trim()) {
      const q = `%${options.searchQuery.trim()}%`
      query = query.or(`title.ilike.${q},description.ilike.${q}`)
    }

    const from = (options.page - 1) * options.limit
    const to = from + options.limit - 1
    const { data, count, error } = await query
      .order("created_at", { ascending: false })
      .range(from, to)

    if (error) throw error
    const totalCount = count || 0
    return {
      quizzes: data || [],
      totalCount,
      totalPages: Math.ceil(totalCount / options.limit) || 1
    }
  }
}
