import { NextRequest, NextResponse } from 'next/server'
import { createMainServerClient, createPlayersServerClient, generateXid } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

/**
 * POST /api/rooms/[roomCode]/join
 *
 * Menangani proses bergabungnya pemain ke ruang permainan secara SERVER-SIDE.
 * - Menggunakan Service Role Key + schema `memoryquiz` pada Supabase B.
 * - Otomatis mensinkronkan sesi dari Supabase A ke B jika baru ada di A.
 * - Best-effort menyinkronkan peserta ke JSONB Supabase A jika sesi juga ada di A.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { roomCode: string } }
) {
  try {
    const roomCode = params.roomCode?.trim()?.toUpperCase()
    if (!roomCode) {
      return NextResponse.json({ success: false, error: 'Room code is required' }, { status: 400 })
    }

    const body = await request.json()
    const { player, userId } = body

    if (!player || !player.nickname) {
      return NextResponse.json({ success: false, error: 'Player nickname is required' }, { status: 400 })
    }

    const playersClient = createPlayersServerClient()
    const mainClient = createMainServerClient()

    let sessionBId: string | null = null
    let sessionStatus = ''
    let sessionDataA: any = null

    // 1. Fetch session dari Supabase B (schema: memoryquiz)
    if (playersClient) {
      const { data: sessionB } = await playersClient
        .from('sessions')
        .select('id, status')
        .eq('game_pin', roomCode)
        .order('created_at', { ascending: false })
        .limit(1)

      if (sessionB && sessionB.length > 0) {
        sessionBId = sessionB[0].id
        sessionStatus = sessionB[0].status
      }
    }

    // 2. Fetch session dari Supabase A jika belum ada di B atau untuk sync JSONB
    if (mainClient) {
      const { data: dataA } = await mainClient
        .from('game_sessions')
        .select('*')
        .eq('game_pin', roomCode)
        .maybeSingle()

      sessionDataA = dataA
      if (!sessionStatus && sessionDataA) {
        sessionStatus = sessionDataA.status
      }
    }

    // Jika sesi tidak ditemukan di database mana pun
    if (!sessionBId && !sessionDataA) {
      return NextResponse.json({ success: false, error: 'Room not found' }, { status: 404 })
    }

    if (sessionStatus === 'finished') {
      return NextResponse.json({ success: false, error: 'Game has already finished' }, { status: 400 })
    }

    // 3. Auto-create session di Supabase B jika belum ada (gunakan ID yang sama dengan Supabase A)
    if (playersClient && !sessionBId && sessionDataA) {
      try {
        const { data: newSessionB, error: insertSessionErr } = await playersClient
          .from('sessions')
          .insert({
            id: sessionDataA.id,
            game_pin: roomCode,
            host_id: sessionDataA.host_id || '',
            quiz_id: sessionDataA.quiz_id || '',
            status: sessionDataA.status || 'waiting',
            question_limit: parseInt(sessionDataA.question_limit || '10', 10) || 10,
            total_time_minutes: sessionDataA.total_time_minutes || 5,
            current_questions: sessionDataA.current_questions || [],
            max_players: 1000,
            difficulty: sessionDataA.difficulty || 'easy',
          })
          .select('id')
          .single()

        if (insertSessionErr) {
          console.error('[JoinAPI] Error inserting session B:', insertSessionErr)
        }

        if (newSessionB) {
          sessionBId = newSessionB.id
        }
      } catch (err) {
        console.warn('[JoinAPI] Exception auto-creating session B:', err)
      }
    }

    const playerId = player.id || generateXid()
    const newPlayer = {
      id: playerId,
      user_id: userId || player.user_id || null,
      nickname: player.nickname,
      avatar: player.avatar || '',
      joined_at: new Date().toISOString(),
      is_ready: true,
      is_host: false,
      score: 0,
      current_question: 0,
      correct: 0,
      memory_score: 0,
    }

    // 4. Upsert participant ke Supabase B (memoryquiz.participants)
    let playersInsertSuccess = false
    let playersInsertError: string | null = null

    if (playersClient && sessionBId) {
      try {
        // Only remove stale duplicate nickname while still in lobby waiting state;
        // during an active game preserve existing participant row for mid-game rejoin.
        if (sessionStatus === 'waiting') {
          await playersClient
            .from('participants')
            .delete()
            .eq('session_id', sessionBId)
            .eq('nickname', player.nickname)

          const { error: upsertErr } = await playersClient
            .from('participants')
            .upsert({
              id: playerId,
              session_id: sessionBId,
              user_id: userId || player.user_id || null,
              nickname: player.nickname,
              avatar: player.avatar || '',
              score: 0,
              correct: 0,
              current_question: 0,
              duration: 0,
              started_at: null,
              finished_at: null,
              answers: [],
            }, { onConflict: 'id' })

          if (upsertErr) {
            playersInsertError = upsertErr.message
            console.error('[JoinAPI] Supabase B upsert error:', upsertErr)
          } else {
            playersInsertSuccess = true
          }
        } else {
          // Active game rejoin: update profile metadata without resetting progress/answers
          const { data: existingById } = await playersClient
            .from('participants')
            .select('id')
            .eq('id', playerId)
            .eq('session_id', sessionBId)
            .maybeSingle()

          if (existingById) {
            const { error: updateErr } = await playersClient
              .from('participants')
              .update({
                nickname: player.nickname,
                avatar: player.avatar || '',
              })
              .eq('id', playerId)

            if (updateErr) {
              playersInsertError = updateErr.message
            } else {
              playersInsertSuccess = true
            }
          } else {
            playersInsertError = 'Game already started'
          }
        }
      } catch (err: any) {
        playersInsertError = err?.message || String(err)
        console.error('[JoinAPI] Exception upserting to Supabase B:', err)
      }
    }

    // 5. Best-effort update Supabase A (JSONB game_sessions.participants)
    let mainUpdateSuccess = false
    let mainUpdateError: string | null = null

    if (mainClient && sessionDataA) {
      try {
        const existingParticipants = Array.isArray(sessionDataA.participants)
          ? sessionDataA.participants
          : []

        let latestParticipants: any[]
        if (sessionStatus === 'waiting') {
          latestParticipants = existingParticipants.filter((p: any) => p.nickname !== player.nickname)
          latestParticipants.push(newPlayer)
        } else {
          const existingIdx = existingParticipants.findIndex((p: any) => p.id === playerId)
          if (existingIdx !== -1) {
            latestParticipants = [...existingParticipants]
            latestParticipants[existingIdx] = {
              ...latestParticipants[existingIdx],
              nickname: player.nickname,
              avatar: player.avatar || '',
              is_ready: true,
            }
          } else {
            latestParticipants = existingParticipants
          }
        }

        const { error: updateError } = await mainClient
          .from('game_sessions')
          .update({ participants: latestParticipants })
          .eq('game_pin', roomCode)

        if (updateError) {
          mainUpdateError = updateError.message
          console.warn('[JoinAPI] Supabase A JSONB update warning:', updateError.message)
        } else {
          mainUpdateSuccess = true
        }
      } catch (err: any) {
        mainUpdateError = err?.message || String(err)
        console.warn('[JoinAPI] Exception updating Supabase A JSONB:', err)
      }
    }

    const isSuccessful = playersInsertSuccess || mainUpdateSuccess

    if (!isSuccessful) {
      return NextResponse.json({
        success: false,
        error: playersInsertError || mainUpdateError || 'Failed to join game session',
      }, { status: playersInsertError === 'Game already started' ? 400 : 500 })
    }

    return NextResponse.json({
      success: true,
      player: newPlayer,
      roomCode,
    })
  } catch (err: any) {
    console.error('[POST /api/rooms/[roomCode]/join] Error:', err)
    return NextResponse.json({ success: false, error: err?.message || 'Internal server error' }, { status: 500 })
  }
}
