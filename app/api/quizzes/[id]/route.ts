import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

/**
 * GET /api/quizzes/[id]
 *
 * Mengambil detail quiz UNTUK DISPLAY/KONFIGURASI di sisi client.
 * 🔒 SECURITY: Kunci jawaban (correct / correct_answer / answer / id opsi),
 * points, dan explanation SELALU DIHAPUS di server sebelum dikirim ke browser.
 * Client tidak pernah mengetahui jawaban yang benar.
 */
export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params
    if (!id) {
      return NextResponse.json({ error: 'Missing quiz id' }, { status: 400 })
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (!url || !key || url.includes('placeholder') || key.includes('placeholder')) {
      return NextResponse.json({ error: 'Supabase not configured' }, { status: 500 })
    }

    const supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const { data: quiz, error } = await supabase
      .from('quizzes')
      .select('id, title, description, category, is_public, created_at, updated_at, language, played, image_url, questions')
      .eq('id', id)
      .single()

    if (error || !quiz) {
      return NextResponse.json({ error: 'Quiz not found' }, { status: 404 })
    }

    const rawQuestions = Array.isArray(quiz.questions) ? quiz.questions : []

    // 🔒 Sanitasi: buang semua kunci jawaban & field evaluatif
    const sanitizedQuestions = rawQuestions.map((q: any) => {
      const rawOpts: any[] = Array.isArray(q.answers)
        ? q.answers
        : Array.isArray(q.options)
        ? q.options
        : Array.isArray(q.choices)
        ? q.choices
        : []

      const options = rawOpts.map((opt: any) => {
        if (typeof opt === 'object' && opt !== null) {
          return {
            answer: opt.answer ?? opt.text ?? opt.value ?? opt.label ?? '',
            image: opt.image ?? opt.img ?? opt.imageUrl ?? opt.src ?? null,
          }
        }
        return { answer: String(opt), image: null }
      })

      return {
        id: q.id ?? q.question_id ?? '',
        question: q.question ?? '',
        image: q.image ?? q.img ?? q.imageUrl ?? null,
        options,
        type: q.type ?? 'multiple_choice',
      }
    })

    const { questions, ...rest } = quiz

    return NextResponse.json({
      ...rest,
      questions: sanitizedQuestions,
      question_count: rawQuestions.length,
    })
  } catch (err: any) {
    console.error('[GET /api/quizzes/[id]] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
