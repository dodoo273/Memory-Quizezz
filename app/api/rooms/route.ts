import { NextRequest, NextResponse } from 'next/server'
import {
  createMainServerClient,
  createPlayersServerClient,
  generatePin,
  isValidXidOrUuid,
} from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

function shuffleArray<T>(array: T[]): T[] {
  const copy = [...array]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function buildQuestionSubset(originalQuestions: any[], requestedCount: number): any[] {
  if (originalQuestions.length === 0) return []
  const target = requestedCount === 0
    ? originalQuestions.length
    : Math.min(requestedCount, originalQuestions.length)
  return shuffleArray(originalQuestions).slice(0, target)
}

async function generateUniquePin(playersClient: ReturnType<typeof createPlayersServerClient>): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generatePin()
    if (!playersClient) return candidate
    const { data } = await playersClient
      .from('sessions')
      .select('id, status')
      .eq('game_pin', candidate)
      .maybeSingle()
    if (!data) return candidate
  }
  return generatePin()
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      hostId,
      settings,
      quizId,
      quizTitle,
      gamePin: requestedPin,
      sessionId: requestedSessionId,
      questions: prebuiltQuestions,
      syncOnly,
    } = body || {}

    const mainClient = createMainServerClient()
    const playersClient = createPlayersServerClient()

    if (!mainClient && !playersClient) {
      return NextResponse.json(
        { success: false, error: 'Database Supabase belum terkonfigurasi.' },
        { status: 500 }
      )
    }

    const effectiveHostId = typeof hostId === 'string' && hostId.trim()
      ? hostId.trim()
      : 'host-' + Math.random().toString(36).substring(2, 9)
    const effectiveQuizId = typeof quizId === 'string' ? quizId.trim() : ''
    const gameMode: 'easy' | 'medium' | 'hard' =
      settings?.gameMode === 'medium' || settings?.gameMode === 'hard' ? settings.gameMode : 'easy'
    const totalTimeLimit = Math.max(1, Number(settings?.totalTimeLimit) || 5)
    const requestedQuestionCount = Number(settings?.questionCount) || 0

    let quizData: any = null
    if (!syncOnly && effectiveQuizId && mainClient) {
      const { data, error: quizError } = await mainClient
        .from('quizzes')
        .select('id, title, description, category, language, image_url, questions')
        .eq('id', effectiveQuizId)
        .maybeSingle()

      if (quizError) {
        console.warn('[POST /api/rooms] Failed to fetch quiz from Supabase A:', quizError.message)
      } else {
        quizData = data
      }
    }

    const originalQuestions = Array.isArray(quizData?.questions) ? quizData.questions : []
    const sessionQuestions = Array.isArray(prebuiltQuestions)
      ? prebuiltQuestions
      : buildQuestionSubset(originalQuestions, requestedQuestionCount)

    if (!syncOnly && originalQuestions.length === 0 && sessionQuestions.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Kuis ini belum memiliki soal atau tidak ditemukan.' },
        { status: 400 }
      )
    }

    const roomCode = typeof requestedPin === 'string' && requestedPin.trim()
      ? requestedPin.trim().toUpperCase()
      : await generateUniquePin(playersClient)

    const effectiveQuestionLimit = sessionQuestions.length > 0
      ? sessionQuestions.length
      : (requestedQuestionCount > 0 ? requestedQuestionCount : 5)

    let createdAt: string | null = null
    let sessionCreated = false
    let playersErrorMsg: string | null = null
    let mainErrorMsg: string | null = null

    // 1. Primary realtime session: Supabase B (memoryquiz.sessions)
    if (playersClient) {
      // Only remove stale finished/expired collision if caller explicitly requested a pin (e.g. sync)
      if (requestedPin) {
        await playersClient.from('sessions').delete().eq('game_pin', roomCode)
      }

      const insertPayload: Record<string, any> = {
        game_pin: roomCode,
        host_id: effectiveHostId,
        quiz_id: effectiveQuizId || '',
        status: 'waiting',
        question_limit: effectiveQuestionLimit,
        total_time_minutes: totalTimeLimit,
        current_questions: sessionQuestions,
        max_players: 1000,
        difficulty: gameMode,
      }
      if (requestedSessionId) {
        insertPayload.id = requestedSessionId
      }

      const { data: sessionB, error: sessionBError } = await playersClient
        .from('sessions')
        .insert(insertPayload)
        .select('id, created_at')
        .single()

      if (sessionBError) {
        playersErrorMsg = sessionBError.message
        console.error('[POST /api/rooms] Supabase B insert failed:', sessionBError)
      } else if (sessionB) {
        sessionCreated = true
        createdAt = sessionB.created_at || createdAt
      }
    }

    // 2. Optional historical backup: Supabase A (public.game_sessions)
    // public.game_sessions enforces check_user_references_and_xid() & FK to profiles(id).
    // Only attempt backup when both hostId (or configured SUPABASE_GUEST_HOST_ID) and quizId are valid XID/UUID.
    const backupHostId = isValidXidOrUuid(effectiveHostId)
      ? effectiveHostId
      : (isValidXidOrUuid(process.env.SUPABASE_GUEST_HOST_ID) ? process.env.SUPABASE_GUEST_HOST_ID! : null)

    if (!syncOnly && mainClient && backupHostId && isValidXidOrUuid(effectiveQuizId)) {
      const questionLimitText = requestedQuestionCount === 0 ? 'all' : String(effectiveQuestionLimit)
      const { data: sessionA, error: sessionAError } = await mainClient
        .from('game_sessions')
        .insert({
          game_pin: roomCode,
          host_id: backupHostId,
          quiz_id: effectiveQuizId,
          quiz_detail: {
            title: quizTitle || quizData?.title || '',
            description: quizData?.description || '',
            category: quizData?.category || '',
            language: quizData?.language || 'id',
            image: quizData?.image_url || '',
            gameMode,
          },
          total_time_minutes: totalTimeLimit,
          question_limit: questionLimitText,
          status: 'waiting',
          participants: [],
          responses: [],
          current_questions: sessionQuestions,
          application: 'MemoryQuiz',
          game_end_mode: 'manual',
        })
        .select('id, created_at')
        .single()

      if (sessionAError) {
        mainErrorMsg = sessionAError.message
        console.warn('[POST /api/rooms] Supabase A backup insert skipped/failed:', sessionAError.message)
      } else if (sessionA) {
        sessionCreated = true
        createdAt = sessionA.created_at || createdAt
      }
    }

    if (!sessionCreated) {
      return NextResponse.json(
        {
          success: false,
          error: playersErrorMsg || mainErrorMsg || 'Gagal membuat sesi permainan di database.',
        },
        { status: 500 }
      )
    }

    const room = {
      code: roomCode,
      hostId: effectiveHostId,
      players: [],
      settings: {
        questionCount: effectiveQuestionLimit,
        totalTimeLimit,
        gameMode,
      },
      status: 'waiting' as const,
      createdAt: createdAt || new Date().toISOString(),
      startedAt: undefined,
      gameStarted: false,
      quizId: effectiveQuizId,
      quizTitle: quizTitle || quizData?.title || '',
      questions: [],
    }

    return NextResponse.json({ success: true, room })
  } catch (err: any) {
    console.error('[POST /api/rooms] Unexpected error:', err)
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error' },
      { status: 500 }
    )
  }
}
