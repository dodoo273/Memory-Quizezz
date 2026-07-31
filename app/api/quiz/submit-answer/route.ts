import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

function createServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY

  if (!url || !key || url.includes('placeholder') || key.includes('placeholder')) {
    return null
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

function createMainServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!url || !key || url.includes('placeholder') || key.includes('placeholder')) {
    return null
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

/**
 * POST /api/quiz/submit-answer
 *
 * Menerima jawaban dari player dan melakukan evaluasi DI SERVER.
 * Client tidak perlu tahu kunci jawaban — server yang membandingkan
 * answerIndex dengan correct_answer di database.
 *
 * Body: {
 *   roomCode: string
 *   playerId: string
 *   questionId: string | number
 *   answerIndex: number        // index opsi yang dipilih (dalam urutan ASLI, sebelum shuffle)
 *   currentQuestion: number    // nomor soal ke-N yang sedang dijawab (1-based)
 * }
 *
 * Response: {
 *   success: boolean
 *   isCorrect: boolean
 *   pointsEarned: number
 *   // Kunci jawaban TIDAK ikut dikirim
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { roomCode, playerId, questionId, answerIndex, currentQuestion } = body

    if (!roomCode || !playerId || questionId === undefined || answerIndex === undefined) {
      return NextResponse.json(
        { success: false, error: 'Missing required parameters' },
        { status: 400 }
      )
    }

    // 1. Ambil soal dari Players DB (primary source)
    const playersClient = createServerClient()
    let rawQuestions: any[] = []
    let totalQuestions = 0

    if (playersClient) {
      const { data: session } = await playersClient
        .from('sessions')
        .select('current_questions, question_limit')
        .eq('game_pin', roomCode)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (session) {
        rawQuestions = session.current_questions || []
        const limitRaw = session.question_limit
        totalQuestions =
          limitRaw != null && String(limitRaw) !== 'all'
            ? parseInt(String(limitRaw), 10) || rawQuestions.length
            : rawQuestions.length
      }
    }

    // 2. Fallback ke Supabase utama
    if (rawQuestions.length === 0) {
      const mainClient = createMainServerClient()
      if (mainClient) {
        const { data: gameSession } = await mainClient
          .from('game_sessions')
          .select('current_questions, question_limit')
          .eq('game_pin', roomCode)
          .maybeSingle()

        if (gameSession) {
          rawQuestions = gameSession.current_questions || []
          const limitRaw = gameSession.question_limit
          totalQuestions =
            limitRaw != null && limitRaw !== 'all'
              ? parseInt(String(limitRaw), 10) || rawQuestions.length
              : rawQuestions.length
        }
      }
    }

    if (rawQuestions.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Session not found or has no questions' },
        { status: 404 }
      )
    }

    // 3. Temukan soal berdasarkan questionId
    const questionObj = rawQuestions.find(
      (q: any) =>
        String(q.id) === String(questionId) ||
        String(q.question_id) === String(questionId) ||
        // Fallback: match by index jika questionId adalah nomor urut
        (Number.isFinite(Number(questionId)) && rawQuestions.indexOf(q) + 1 === Number(questionId))
    )

    if (!questionObj) {
      return NextResponse.json(
        { success: false, error: 'Question not found' },
        { status: 404 }
      )
    }

    // 4. Evaluasi jawaban DI SERVER — client tidak pernah melihat rawCorrectAnswer
    //    Correct answer bisa berupa: index angka, teks opsi, atau id opsi
    const rawCorrectAnswer = questionObj.correct_answer ?? questionObj.correct ?? questionObj.answer

    let isCorrect = false

    if (rawCorrectAnswer !== undefined && rawCorrectAnswer !== null) {
      const correctStr = String(rawCorrectAnswer).trim()
      const rawOpts: any[] = Array.isArray(questionObj.answers)
        ? questionObj.answers
        : Array.isArray(questionObj.options)
        ? questionObj.options
        : Array.isArray(questionObj.choices)
        ? questionObj.choices
        : []

      // Cek 1: Kunci adalah index angka
      if (!isNaN(Number(correctStr)) && Number.isFinite(Number(correctStr))) {
        isCorrect = Number(answerIndex) === Number(correctStr)
      }

      // Cek 2: Kunci adalah teks opsi — cari posisi opsi yang teksnya cocok
      if (!isCorrect && rawOpts.length > 0) {
        const correctIdx = rawOpts.findIndex((opt: any) => {
          const optText =
            typeof opt === 'object'
              ? String(opt.answer ?? opt.text ?? opt.value ?? opt.label ?? '')
              : String(opt)
          return (
            optText.trim() === correctStr ||
            optText.trim().toLowerCase() === correctStr.toLowerCase()
          )
        })
        if (correctIdx !== -1) {
          isCorrect = Number(answerIndex) === correctIdx
        }
      }

      // Cek 3: Kunci adalah id opsi
      if (!isCorrect && rawOpts.length > 0) {
        const correctIdx = rawOpts.findIndex(
          (opt: any) =>
            typeof opt === 'object' && opt !== null && String(opt.id).trim() === correctStr
        )
        if (correctIdx !== -1) {
          isCorrect = Number(answerIndex) === correctIdx
        }
      }
    }

    // 5. Hitung poin (100 total dibagi jumlah soal)
    const effectiveTotalQuestions = totalQuestions > 0 ? totalQuestions : rawQuestions.length
    const pointsPerQuestion =
      effectiveTotalQuestions > 0 ? Math.round(100 / effectiveTotalQuestions) : 0
    const pointsEarned = isCorrect ? pointsPerQuestion : 0

    return NextResponse.json({
      success: true,
      isCorrect,
      pointsEarned,
    })
  } catch (err: any) {
    console.error('[POST /api/quiz/submit-answer] Error:', err)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
