import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

/**
 * POST /api/game/prepare-session
 *
 * Menyiapkan sesi permainan SEPENUHNYA DI SERVER.
 * - Mengambil soal dari tabel `quizzes` (raw, termasuk kunci jawaban) TANPA
 *   pernah mengirimnya ke browser host.
 * - Membangun subset soal yang diacak sesuai settings.
 * - Menyimpan ke Supabase B (sessions) dan Supabase A (game_sessions).
 * - Hanya metadata yang dikembalikan ke client — soal DAN kunci jawaban
 *   TIDAK pernah meninggalkan server.
 *
 * Body: {
 *   roomCode: string
 *   hostId: string
 *   quizId: string
 *   quizTitle: string
 *   settings: { questionCount: number; totalTimeLimit: number; gameMode?: string }
 * }
 *
 * Response: { success, roomCode, createdAt, startedAt, questionCount, sessionIdA, sessionIdB }
 * (TIDAK mengandung questions / correct answer)
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { roomCode, hostId, quizId, quizTitle, settings } = body

    if (!roomCode || !hostId || !quizId || !settings) {
      return NextResponse.json(
        { success: false, error: 'Missing required parameters' },
        { status: 400 }
      )
    }

    const playersUrl = process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_URL
    const playersKey = process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY
    const mainUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const mainKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    // 🔑 Token auth host (dikirim browser via Authorization header) agar RLS
    // game_sessions (Supabase A) lolos. Tanpa token, fallback ke anon.
    const authHeader = request.headers.get('authorization')
    const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null

    const playersConfigured = !!(playersUrl && playersKey && !playersUrl.includes('placeholder') && !playersKey.includes('placeholder'))
    const mainConfigured = !!(mainUrl && mainKey && !mainUrl.includes('placeholder') && !mainKey.includes('placeholder'))

    if (!playersConfigured && !mainConfigured) {
      return NextResponse.json(
        { success: false, error: 'Supabase not configured' },
        { status: 500 }
      )
    }

    const playersClient = playersConfigured ? createClient(playersUrl!, playersKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    }) : null
    const mainClient = mainConfigured ? createClient(mainUrl!, mainKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
    }) : null

    // 1. Ambil soal quiz di SERVER (raw, tidak pernah ke browser)
    let quizData: any = null
    if (mainClient) {
      const { data, error } = await mainClient
        .from('quizzes')
        .select('title, description, category, language, image_url, questions')
        .eq('id', quizId)
        .single()

      if (!error && data) {
        quizData = data
      }
    }

    const originalQuestions = Array.isArray(quizData?.questions) ? quizData.questions : []

    // 2. Bangun subset soal yang diacak (logika sama seperti createRoom lama)
    const shuffle = (array: any[]) => {
      const newArray = [...array]
      for (let i = newArray.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[newArray[i], newArray[j]] = [newArray[j], newArray[i]]
      }
      return newArray
    }

    let sessionQuestions: any[] = []
    const requestedCount = settings.questionCount === 0 ? originalQuestions.length : settings.questionCount
    const targetCount = Math.min(requestedCount, originalQuestions.length)

    if (originalQuestions.length > 0) {
      let currentCount = 0
      if (targetCount <= originalQuestions.length) {
        sessionQuestions = shuffle(originalQuestions).slice(0, targetCount)
      } else {
        while (currentCount < targetCount) {
          const shuffled = shuffle(originalQuestions)
          const needed = targetCount - currentCount
          const toAdd = shuffled.slice(0, needed)
          sessionQuestions = [...sessionQuestions, ...toAdd]
          currentCount += toAdd.length
        }
      }
    }

    const questionLimit = settings.questionCount === 0 ? 'all' : String(settings.questionCount)
    const normalizedQuestionCount = Math.min(
      settings.questionCount === 0 ? originalQuestions.length : settings.questionCount,
      originalQuestions.length
    )

    // 3. Simpan ke Supabase B (sessions) — primary untuk realtime
    let sessionIdB: string | null = null
    let createdAt: string | null = null
    if (playersClient) {
      try {
        await playersClient
          .from('sessions')
          .delete()
          .eq('game_pin', roomCode)

        const { data: sessionB, error: sessionBError } = await playersClient
          .from('sessions')
          .insert({
            game_pin: roomCode,
            host_id: hostId,
            quiz_id: quizId || '',
            status: 'waiting',
            question_limit: normalizedQuestionCount,
            total_time_minutes: settings.totalTimeLimit || 5,
            current_questions: sessionQuestions,
            max_players: 1000,
            difficulty: settings.gameMode || 'easy',
          })
          .select('id, created_at')
          .single()

        if (!sessionBError && sessionB) {
          sessionIdB = sessionB.id
          createdAt = sessionB.created_at
        } else {
          console.error('[PrepareSession] Error creating session in Supabase B:', sessionBError)
        }
      } catch (bErr) {
        console.warn('[PrepareSession] Supabase B session creation failed:', bErr)
      }
    }

    // 4. Simpan ke Supabase A (game_sessions) — backup / historical
    let sessionIdA: string | null = null
    if (mainClient) {
      const { data: sessionA, error: sessionAError } = await mainClient
        .from('game_sessions')
        .insert({
          game_pin: roomCode,
          host_id: hostId,
          quiz_id: quizId,
          quiz_detail: {
            title: quizTitle || quizData?.title || '',
            description: quizData?.description || '',
            category: quizData?.category || '',
            language: quizData?.language || 'id',
            image: quizData?.image_url || '',
            gameMode: settings.gameMode || 'easy',
          },
          total_time_minutes: settings.totalTimeLimit,
          question_limit: questionLimit,
          status: 'waiting',
          participants: [],
          responses: [],
          current_questions: sessionQuestions,
          application: 'MemoryQuiz',
          game_end_mode: 'manual',
        })
        .select('id, created_at')
        .single()

      if (!sessionAError && sessionA) {
        sessionIdA = sessionA.id
        createdAt = sessionA.created_at || createdAt
      } else {
        console.error('[PrepareSession] Error creating session in Supabase A:', sessionAError)
      }
    }

    if (!sessionIdB && !sessionIdA) {
      return NextResponse.json(
        { success: false, error: 'Failed to create game session' },
        { status: 500 }
      )
    }

    // 🔒 Response HANYA metadata — tanpa questions, tanpa kunci jawaban
    return NextResponse.json({
      success: true,
      roomCode,
      createdAt,
      startedAt: null,
      questionCount: sessionQuestions.length,
      sessionIdA,
      sessionIdB,
    })
  } catch (err: any) {
    console.error('[POST /api/game/prepare-session] Error:', err)
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    )
  }
}
