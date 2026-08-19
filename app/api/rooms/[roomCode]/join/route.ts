import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

/**
 * POST /api/rooms/[roomCode]/join
 *
 * Menangani proses bergabungnya pemain ke ruang permainan secara SERVER-SIDE.
 * - Menggunakan Service Role Key untuk melewati batasan RLS pada Supabase A (game_sessions).
 * - Menjamin sesi permainan otomatis dibuat/disinkronkan di Supabase B (sessions) jika belum ada.
 * - Meng-upsert pemain ke tabel `participants` di Supabase B untuk sinkronisasi Realtime.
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

    const playersUrl = process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_URL
    const playersKey = process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY
    const mainUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    const playersConfigured = !!(playersUrl && playersKey && !playersUrl.includes('placeholder'))
    const mainConfigured = !!(mainUrl && serviceRoleKey && !mainUrl.includes('placeholder'))

    const playersClient = playersConfigured ? createClient(playersUrl!, playersKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    }) : null

    const mainClient = mainConfigured ? createClient(mainUrl!, serviceRoleKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    }) : null

    let sessionBId: string | null = null
    let sessionStatus = 'waiting'
    let sessionDataA: any = null

    // 1. Fetch session dari Supabase B
    if (playersClient) {
      const { data: sessionB } = await playersClient
        .from('sessions')
        .select('*')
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
      return NextResponse.json({ success: false, error: 'Room not found' }, { status: 444 })
    }

    // 3. Auto-create session di Supabase B jika belum ada (gunakan ID yang sama dengan Supabase A)
    if (playersClient && !sessionBId && sessionDataA) {
      try {
        const { data: newSessionB, error: insertSessionErr } = await playersClient
          .from('sessions')
          .insert({
            id: sessionDataA.id, // Gunakan ID yang sama persis
            game_pin: roomCode,
            host_id: sessionDataA.host_id || '',
            quiz_id: sessionDataA.quiz_id || '',
            status: sessionDataA.status || 'waiting',
            question_limit: parseInt(sessionDataA.question_limit || '10') || 10,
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

    const playerId = player.id || '01m' + Math.random().toString(36).substring(2, 15)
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

    // 4. Upsert participant ke Supabase B (tabel participants)
    let playersInsertSuccess = false
    let playersInsertError = null

    if (playersClient && sessionBId) {
      try {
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
      } catch (err: any) {
        playersInsertError = err.message || String(err)
        console.error('[JoinAPI] Exception upserting to Supabase B:', err)
      }
    }

    // 5. Update Supabase A (JSONB game_sessions.participants via Service Role Client)
    let mainUpdateSuccess = false
    let mainUpdateError = null

    if (mainClient && sessionDataA) {
      try {
        const latestParticipants = Array.isArray(sessionDataA.participants)
          ? sessionDataA.participants.filter((p: any) => p.nickname !== player.nickname)
          : []
        latestParticipants.push(newPlayer)

        const { error: updateError } = await mainClient
          .from('game_sessions')
          .update({ participants: latestParticipants })
          .eq('game_pin', roomCode)

        if (updateError) {
          mainUpdateError = updateError.message
          console.error('[JoinAPI] Supabase A JSONB update error:', updateError)
        } else {
          mainUpdateSuccess = true
        }
      } catch (err: any) {
        mainUpdateError = err.message || String(err)
        console.error('[JoinAPI] Exception updating Supabase A JSONB:', err)
      }
    }

    // Mengembalikan sukses jika minimal salah satu database berhasil terupdate
    const isSuccessful = playersInsertSuccess || mainUpdateSuccess

    if (!isSuccessful) {
      return NextResponse.json({
        success: false,
        error: 'Failed to join game session in all databases',
        details: {
          playersDbError: playersInsertError || (playersClient ? 'Session B ID missing' : 'Supabase B not configured'),
          mainDbError: mainUpdateError || (mainClient ? 'Session A missing' : 'Supabase A not configured')
        }
      }, { status: 500 })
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
