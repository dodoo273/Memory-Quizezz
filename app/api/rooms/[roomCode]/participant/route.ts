import { NextRequest, NextResponse } from 'next/server'
import { createPlayersServerClient, generateXid } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

function normalizeStatId(v: string | number | undefined | null): string | number {
  if (v === undefined || v === null) return ''
  if (typeof v === 'number' && Number.isFinite(v)) return v
  return String(v).trim()
}

export async function POST(
  request: NextRequest,
  { params }: { params: { roomCode: string } }
) {
  try {
    const roomCode = params.roomCode?.trim()?.toUpperCase()
    const body = await request.json()
    const { action, playerId } = body || {}

    const playersClient = createPlayersServerClient()
    if (!playersClient) {
      return NextResponse.json({ success: false, error: 'Players DB not configured' }, { status: 500 })
    }

    const getLatestSession = async (pin: string) => {
      const { data } = await playersClient
        .from('sessions')
        .select('*')
        .eq('game_pin', pin)
        .order('created_at', { ascending: false })
        .limit(1)
      return data && data.length > 0 ? data[0] : null
    }

    if (action === 'addParticipant') {
      const { sessionId, nickname, avatar, userId } = body
      let targetSessionId = sessionId
      if (!targetSessionId && roomCode && roomCode !== '_SESSION') {
        const s = await getLatestSession(roomCode)
        targetSessionId = s?.id
      }
      if (!targetSessionId || !playerId || !nickname) {
        return NextResponse.json({ success: false, error: 'Missing required participant fields' }, { status: 400 })
      }

      await playersClient
        .from('participants')
        .delete()
        .eq('session_id', targetSessionId)
        .eq('nickname', nickname)

      const { data, error } = await playersClient
        .from('participants')
        .upsert({
          id: playerId,
          session_id: targetSessionId,
          user_id: userId || null,
          nickname,
          avatar: avatar || '',
          score: 0,
          correct: 0,
          current_question: 0,
          duration: 0,
          started_at: null,
          finished_at: null,
          answers: [],
        }, { onConflict: 'id' })
        .select()
        .single()

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
      }
      return NextResponse.json({ success: true, data })
    }

    if (action === 'markStarted') {
      if (!playerId) return NextResponse.json({ success: false, error: 'playerId required' }, { status: 400 })
      const { data: current } = await playersClient
        .from('participants')
        .select('started_at')
        .eq('id', playerId)
        .maybeSingle()

      if (current?.started_at) {
        return NextResponse.json({ success: true })
      }

      const { error } = await playersClient
        .from('participants')
        .update({ started_at: new Date().toISOString() })
        .eq('id', playerId)

      return NextResponse.json({ success: !error, error: error?.message })
    }

    if (action === 'updateScore') {
      if (!playerId) return NextResponse.json({ success: false, error: 'playerId required' }, { status: 400 })
      const { score, questionsAnswered, current_question, correct } = body
      const { data: current } = await playersClient
        .from('participants')
        .select('score, current_question, correct')
        .eq('id', playerId)
        .maybeSingle()

      const finalScore = current ? Math.max(current.score || 0, Number(score) || 0) : (Number(score) || 0)
      const finalCurrentQuestion = current_question !== undefined
        ? Math.max(current?.current_question || 0, Number(current_question) || 0)
        : Math.max(current?.current_question || 0, Number(questionsAnswered) || 0)
      const finalCorrect = correct !== undefined
        ? Math.max(current?.correct || 0, Number(correct) || 0)
        : (current?.correct || 0)

      const { error } = await playersClient
        .from('participants')
        .update({
          score: finalScore,
          current_question: finalCurrentQuestion,
          correct: finalCorrect,
        })
        .eq('id', playerId)

      return NextResponse.json({ success: !error, error: error?.message })
    }

    if (action === 'markFinished') {
      if (!playerId) return NextResponse.json({ success: false, error: 'playerId required' }, { status: 400 })
      const { finalScore, questionsAnswered, correct, forcedDurationSeconds } = body

      const { data: current } = await playersClient
        .from('participants')
        .select('score, current_question, correct, duration, started_at, answers')
        .eq('id', playerId)
        .maybeSingle()

      const session = roomCode ? await getLatestSession(roomCode) : null
      const nowMs = Date.now()
      let duration = 0

      if (typeof forcedDurationSeconds === 'number' && forcedDurationSeconds > 0) {
        duration = Math.max(0, Math.floor(forcedDurationSeconds))
      } else if (session?.started_at) {
        duration = Math.max(0, Math.floor((nowMs - new Date(session.started_at).getTime()) / 1000))
      } else if (current?.started_at) {
        duration = Math.max(0, Math.floor((nowMs - new Date(current.started_at).getTime()) / 1000))
      } else if (session?.countdown_started_at) {
        const countStartMs = new Date(session.countdown_started_at).getTime()
        const countDurationMs = (session.countdown_duration_seconds || 10) * 1000
        duration = Math.max(1, Math.floor((nowMs - (countStartMs + countDurationMs)) / 1000))
      } else if (current && Array.isArray(current.answers) && current.answers.length > 0) {
        const firstTs = current.answers[0]?.timestamp
        if (typeof firstTs === 'number' && firstTs > 0) {
          duration = Math.max(0, Math.floor((nowMs - firstTs) / 1000))
        }
      }

      if (current?.duration && current.duration > 0 && duration <= current.duration) {
        duration = current.duration
      }

      const updates: Record<string, any> = {
        finished_at: new Date(nowMs).toISOString(),
        duration,
      }
      if (finalScore !== undefined) updates.score = finalScore
      if (questionsAnswered !== undefined) updates.current_question = questionsAnswered
      if (correct !== undefined) updates.correct = correct

      const { error } = await playersClient
        .from('participants')
        .update(updates)
        .eq('id', playerId)

      return NextResponse.json({ success: !error, error: error?.message })
    }

    if (action === 'addAnswer') {
      if (!playerId) return NextResponse.json({ success: false, error: 'playerId required' }, { status: 400 })
      const { answer, score, current_question, nickname, avatar, forcedDurationSeconds } = body

      let { data: participant, error: fetchError } = await playersClient
        .from('participants')
        .select('id, answers, correct, score, current_question, session_id, started_at, duration, finished_at')
        .eq('id', playerId)
        .maybeSingle()

      const session = roomCode ? await getLatestSession(roomCode) : null

      if (!participant && !fetchError && session) {
        const { data: existingPart } = await playersClient
          .from('participants')
          .select('*')
          .eq('session_id', session.id)
          .ilike('nickname', nickname || 'Anonymous Player')
          .maybeSingle()

        if (existingPart) {
          participant = existingPart
        } else {
          const { data: newPart } = await playersClient
            .from('participants')
            .insert({
              id: playerId,
              session_id: session.id,
              nickname: nickname || 'Anonymous Player',
              avatar: avatar || '',
              score: score || 0,
              correct: 0,
              current_question: current_question || 0,
              answers: [],
            })
            .select()
            .maybeSingle()
          participant = newPart
        }
      }

      if (!participant) {
        return NextResponse.json({ success: false, error: 'Participant not found' }, { status: 404 })
      }

      const currentAnswers = Array.isArray(participant.answers) ? participant.answers : []
      const currentCorrect = participant.correct || 0
      const newCorrectCount = answer?.is_correct ? currentCorrect + 1 : currentCorrect

      const newAnswer = {
        id: generateXid(),
        correct: !!answer?.is_correct,
        answer_id: normalizeStatId(answer?.answer_id),
        timestamp: Date.now(),
        question_id: normalizeStatId(answer?.question_id),
      }

      const totalQuestionsFromSession = Array.isArray(session?.current_questions)
        ? session.current_questions.length
        : 0
      let totalQuestions = totalQuestionsFromSession
      const limitRaw = session?.question_limit
      if (totalQuestions <= 0 && limitRaw != null && String(limitRaw) !== 'all') {
        const parsed = parseInt(String(limitRaw), 10)
        if (!Number.isNaN(parsed) && parsed > 0) totalQuestions = parsed
      }

      const updates: Record<string, any> = {
        answers: [...currentAnswers, newAnswer],
        correct: newCorrectCount,
      }

      // Compute proportional score if score wasn't explicitly provided
      if (score !== undefined) {
        updates.score = score
      } else if (totalQuestions > 0) {
        updates.score = Math.round((newCorrectCount / totalQuestions) * 100)
      }

      if (current_question !== undefined) {
        updates.current_question = current_question

        if (current_question === 1 && !participant.started_at) {
          updates.started_at = new Date().toISOString()
          participant.started_at = updates.started_at
        }

        const answeredAfter = Math.max(current_question, currentAnswers.length + 1)
        if (answeredAfter > (updates.current_question ?? current_question)) {
          updates.current_question = answeredAfter
        }

        if (totalQuestions > 0 && answeredAfter >= totalQuestions && participant.started_at) {
          if (!(participant.finished_at && participant.duration && participant.duration > 0)) {
            const finishMs = Date.now()
            updates.finished_at = new Date(finishMs).toISOString()
            if (typeof forcedDurationSeconds === 'number') {
              updates.duration = Math.max(0, Math.floor(forcedDurationSeconds))
            } else if (session?.started_at) {
              updates.duration = Math.max(0, Math.floor((finishMs - new Date(session.started_at).getTime()) / 1000))
            } else {
              updates.duration = Math.max(0, Math.floor((finishMs - new Date(participant.started_at).getTime()) / 1000))
            }
          }
        }
      }

      const { error: updateError } = await playersClient
        .from('participants')
        .update(updates)
        .eq('id', participant.id)

      return NextResponse.json({ success: !updateError, error: updateError?.message })
    }

    if (action === 'removeParticipant') {
      if (!playerId) return NextResponse.json({ success: false, error: 'playerId required' }, { status: 400 })
      const { nickname } = body
      if (nickname && roomCode) {
        const session = await getLatestSession(roomCode)
        if (session) {
          const { error } = await playersClient
            .from('participants')
            .delete()
            .or(`id.eq.${playerId},and(session_id.eq.${session.id},nickname.eq.${nickname})`)
          return NextResponse.json({ success: !error, error: error?.message })
        }
      }
      const { error } = await playersClient.from('participants').delete().eq('id', playerId)
      return NextResponse.json({ success: !error, error: error?.message })
    }

    if (action === 'clearSession') {
      const session = roomCode ? await getLatestSession(roomCode) : null
      if (!session) return NextResponse.json({ success: false, error: 'Session not found' }, { status: 404 })
      const { error } = await playersClient.from('participants').delete().eq('session_id', session.id)
      return NextResponse.json({ success: !error, error: error?.message })
    }

    return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 })
  } catch (err: any) {
    console.error('[POST /api/rooms/[roomCode]/participant] Error:', err)
    return NextResponse.json({ success: false, error: err?.message || 'Internal server error' }, { status: 500 })
  }
}
