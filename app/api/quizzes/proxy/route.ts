import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

// This API route acts as a server-side proxy to fetch quizzes.
// It fetches the 'questions' array to calculate its length,
// but strips the array before sending the response to the client
// to prevent leaking correct answers.

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const isQuizPublic = (quiz: any) => {
  if (quiz.is_hidden === true) return false
  if (quiz.status === 'inactive' || quiz.status === 'archived') return false
  return quiz.is_public === true
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { action, payload } = body

    let dataResult, errorResult

    if (action === 'getQuizzes') {
      const { data, error } = await supabase
        .from('quizzes')
        .select('id, title, description, category, is_public, created_at, updated_at, language, played, questions')
        .order('created_at', { ascending: false })
      dataResult = data
      errorResult = error
    } 
    else if (action === 'searchQuizzes') {
      const { data, error } = await supabase
        .from('quizzes')
        .select('id, title, description, category, is_public, created_at, updated_at, language, played, questions')
        .or(`title.ilike.%${payload.query}%,description.ilike.%${payload.query}%`)
        .order('created_at', { ascending: false })
      dataResult = data
      errorResult = error
    }
    else if (action === 'getQuizzesByCategory') {
      const { data, error } = await supabase
        .from('quizzes')
        .select('id, title, description, category, is_public, created_at, updated_at, language, played, questions')
        .eq('category', payload.category)
        .order('created_at', { ascending: false })
      dataResult = data
      errorResult = error
    }
    else if (action === 'getQuizzesByCreator') {
      const { data, error } = await supabase
        .from('quizzes')
        .select('id, title, description, category, is_public, created_at, updated_at, language, played, questions')
        .eq('creator_id', payload.creatorId)
        .order('created_at', { ascending: false })
      dataResult = data
      errorResult = error
    }
    else if (action === 'getQuizzesPaginated') {
      const { page = 1, limit = 10, category = 'all', searchQuery = '', language = 'all' } = payload
      
      let dataQuery = supabase
        .from('quizzes')
        .select('id, title, description, category, is_public, created_at, updated_at, language, played, questions')
        .order('created_at', { ascending: false })

      if (category && category !== 'all') {
        dataQuery = dataQuery.ilike('category', category)
      }
      if (searchQuery && searchQuery.trim() !== '') {
        dataQuery = dataQuery.or(`title.ilike.%${searchQuery}%,description.ilike.%${searchQuery}%`)
      }

      const { data, error } = await dataQuery
      
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      let allFilteredQuizzes = (data || []).filter(isQuizPublic)

      if (language && language !== 'all') {
        const filterLang = language.toLowerCase()
        allFilteredQuizzes = allFilteredQuizzes.filter(quiz => {
          const quizLang = (quiz.language || '').toLowerCase()
          return quizLang === filterLang || quizLang.startsWith(filterLang) || filterLang.startsWith(quizLang)
        })
      }

      const totalCount = allFilteredQuizzes.length
      const totalPages = Math.ceil(totalCount / limit)
      const offset = (page - 1) * limit
      const paginatedQuizzes = allFilteredQuizzes.slice(offset, offset + limit)

      // Map to calculate question_count and remove questions
      const finalQuizzes = paginatedQuizzes.map(quiz => {
        const qCount = quiz.questions?.length || 0
        const { questions, ...rest } = quiz
        return { ...rest, question_count: qCount }
      })

      return NextResponse.json({
        data: { quizzes: finalQuizzes, totalCount, totalPages }
      })
    }
    else {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
    }

    if (errorResult) {
      return NextResponse.json({ error: errorResult.message }, { status: 500 })
    }

    // For non-paginated actions, process the result
    let finalData = dataResult || []
    
    // For actions that need to filter public quizzes
    if (action === 'getQuizzes' || action === 'searchQuizzes' || action === 'getQuizzesByCategory') {
      finalData = finalData.filter(isQuizPublic)
    }

    // Map to calculate question_count and remove questions
    finalData = finalData.map((quiz: any) => {
      const qCount = quiz.questions?.length || 0
      const { questions, ...rest } = quiz
      return { ...rest, question_count: qCount }
    })

    return NextResponse.json({ data: finalData })

  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
