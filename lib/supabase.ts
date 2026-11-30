import { createClient } from "@supabase/supabase-js"
import { createBrowserClient } from "@supabase/ssr"
import { getSharedCookieDomain, isSecureAuthHost } from "@/lib/auth-redirect"

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ""
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""

function createGFSClient() {
  if (typeof window === "undefined") {
    return createClient(supabaseUrl, supabaseAnonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  }
  const domain = getSharedCookieDomain(window.location.hostname)
  const secure = isSecureAuthHost(window.location.hostname)
  return createBrowserClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: { domain, path: "/", sameSite: "lax", secure },
    cookieEncoding: "raw",
    cookies: { encode: "tokens-only" },
    auth: { autoRefreshToken: true },
  })
}

export const supabase = createGFSClient()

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
  language?: string
  is_public?: boolean
  questions: QuestionData[]
  metadata?: any
  played?: number
  created_at: string
  updated_at: string
}

const publicQuizzesQuery = (withCount = false) =>
  supabase
    .from("quizzes")
    .select("*", withCount ? { count: "exact" } : undefined)
    .eq("is_public", true)
    .eq("is_hidden", false)
    .eq("status", "active")
    .is("deleted_at", null)

export const quizApi = {
  async getQuizzes(): Promise<Quiz[]> {
    const { data, error } = await publicQuizzesQuery()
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
    let query = publicQuizzesQuery(true)

    if (options.category && options.category !== "all") {
      query = query.ilike("category", options.category)
    }
    if (options.language && options.language !== "all") {
      query = query.ilike("language", options.language.trim())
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
