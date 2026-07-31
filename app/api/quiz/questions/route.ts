import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

/**
 * Membuat server-side Supabase client menggunakan env vars yang sama
 * dengan yang dipakai di client, tetapi diakses dari server sehingga
 * response bisa disanitasi sebelum dikirim ke browser.
 */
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
 * GET /api/quiz/questions?roomCode=XXXXXX
 *
 * Mengambil daftar soal kuis untuk roomCode tertentu dari server.
 * SECURITY: Kunci jawaban (correct_answer / correct / answer) DAN
 * field evaluatif lainnya SELALU DIHAPUS di server sebelum dikirim ke client.
 * Client tidak pernah mengetahui jawaban yang benar.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const roomCode = searchParams.get('roomCode')

    if (!roomCode) {
      return NextResponse.json(
        { success: false, error: 'Missing roomCode parameter' },
        { status: 400 }
      )
    }

    // 1. Coba ambil soal dari Supabase Players DB (primary source)
    const playersClient = createServerClient()
    let rawQuestions: any[] = []
    let questionLimit: number = 0

    if (playersClient) {
      const { data: session, error: sessionError } = await playersClient
        .from('sessions')
        .select('current_questions, question_limit')
        .eq('game_pin', roomCode)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!sessionError && session) {
        rawQuestions = session.current_questions || []
        const limitRaw = session.question_limit
        questionLimit =
          limitRaw != null && String(limitRaw) !== 'all'
            ? parseInt(String(limitRaw), 10) || rawQuestions.length
            : rawQuestions.length
      }
    }

    // 2. Fallback ke Supabase utama (game_sessions) jika Players DB kosong
    if (rawQuestions.length === 0) {
      const mainClient = createMainServerClient()
      if (mainClient) {
        const { data: gameSession, error: gsError } = await mainClient
          .from('game_sessions')
          .select('current_questions, question_limit')
          .eq('game_pin', roomCode)
          .maybeSingle()

        if (!gsError && gameSession) {
          rawQuestions = gameSession.current_questions || []
          const limitRaw = gameSession.question_limit
          questionLimit =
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

    // 3. SANITASI SOAL — HAPUS SEMUA KUNCI JAWABAN DAN FIELD EVALUATIF
    //    Field yang DIHAPUS: correct_answer, correct, answer, points, explanation
    //    Field yang DIKIRIM: id, question, image, answers/options (teks + gambar SAJA)
    const sanitizedQuestions = rawQuestions.map((q: any, index: number) => {
      // Normalize options dari berbagai format (answers, options, choices)
      const rawOpts: any[] = Array.isArray(q.answers)
        ? q.answers
        : Array.isArray(q.options)
        ? q.options
        : Array.isArray(q.choices)
        ? q.choices
        : []

      const sanitizedOptions = rawOpts.map((opt: any) => {
        if (typeof opt === 'object' && opt !== null) {
          // Hanya kirim teks dan gambar — BUKAN field id/is_correct/correct dll
          return {
            answer: opt.answer ?? opt.text ?? opt.value ?? opt.label ?? '',
            image: opt.image ?? opt.img ?? opt.imageUrl ?? opt.src ?? null,
          }
        }
        // Opsi berupa string biasa
        return { answer: String(opt), image: null }
      })

      return {
        // Gunakan id dari DB, fallback ke index 1-based
        id: q.id ?? q.question_id ?? index + 1,
        question: q.question ?? '',
        image: q.image ?? q.img ?? q.imageUrl ?? null,
        options: sanitizedOptions,
        // type boleh dikirim untuk keperluan UI (multiple_choice, true_false, dll)
        type: q.type ?? 'multiple_choice',
      }
    })

    return NextResponse.json({
      success: true,
      questions: sanitizedQuestions,
      questionLimit,
    })
  } catch (err: any) {
    console.error('[GET /api/quiz/questions] Error:', err)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
