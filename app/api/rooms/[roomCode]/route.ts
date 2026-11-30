import { NextRequest, NextResponse } from 'next/server'
import { createMainServerClient, createPlayersServerClient } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function PATCH(
  request: NextRequest,
  { params }: { params: { roomCode: string } }
) {
  try {
    const roomCode = params.roomCode?.trim()?.toUpperCase()
    if (!roomCode) {
      return NextResponse.json({ success: false, error: 'Room code is required' }, { status: 400 })
    }

    const body = await request.json()
    const { action, status, duration, customTime, participants, responses, startedAt } = body || {}

    const playersClient = createPlayersServerClient()
    const mainClient = createMainServerClient()

    let playersOk = false
    let mainOk = false

    // Normalize desired DB status
    let dbStatus: 'waiting' | 'active' | 'finished' = 'waiting'
    if (action === 'start_game' || status === 'active' || status === 'quiz' || status === 'memory') {
      dbStatus = 'active'
    } else if (status === 'finished') {
      dbStatus = 'finished'
    } else {
      dbStatus = 'waiting'
    }

    let nowIso = customTime || new Date().toISOString()
    if (playersClient && dbStatus === 'active' && !customTime) {
      try {
        const { data: serverTimeData } = await playersClient.rpc('get_server_time')
        if (serverTimeData) {
          nowIso = new Date(serverTimeData).toISOString()
        }
      } catch {
        // Fallback to server Date
      }
    }

    // 1. Update Supabase B (memoryquiz.sessions)
    if (playersClient) {
      const updatesB: Record<string, any> = {}
      if (action === 'start_countdown' || status === 'countdown') {
        updatesB.countdown_started_at = nowIso
        updatesB.countdown_duration_seconds = Number(duration) || 10
        updatesB.status = 'waiting'
      } else if (action === 'start_game' || dbStatus === 'active') {
        updatesB.status = 'active'
        updatesB.started_at = nowIso
      } else if (dbStatus === 'finished') {
        updatesB.status = 'finished'
        updatesB.ended_at = nowIso
      } else if (status === 'waiting') {
        updatesB.status = 'waiting'
      }

      if (Object.keys(updatesB).length > 0) {
        const { error } = await playersClient
          .from('sessions')
          .update(updatesB)
          .eq('game_pin', roomCode)

        if (error) {
          console.error('[PATCH /api/rooms/[roomCode]] Supabase B update error:', error)
        } else {
          playersOk = true
        }
      }
    }

    // 2. Best-effort update Supabase A (public.game_sessions) if a row exists
    if (mainClient) {
      const updatesA: Record<string, any> = {}
      if (action === 'sync_results') {
        if (Array.isArray(participants)) updatesA.participants = participants
        if (Array.isArray(responses)) updatesA.responses = responses
        updatesA.status = 'finished'
        updatesA.ended_at = nowIso
        if (startedAt) updatesA.started_at = startedAt
      } else if (action === 'start_countdown' || status === 'countdown') {
        updatesA.countdown_started_at = nowIso
        updatesA.started_at = null
        updatesA.status = 'waiting'
      } else if (action === 'start_game' || dbStatus === 'active') {
        updatesA.status = 'active'
        updatesA.started_at = nowIso
      } else if (dbStatus === 'finished') {
        updatesA.status = 'finished'
        updatesA.ended_at = nowIso
      } else if (status === 'waiting') {
        updatesA.status = 'waiting'
      }

      if (Object.keys(updatesA).length > 0) {
        const { error } = await mainClient
          .from('game_sessions')
          .update(updatesA)
          .eq('game_pin', roomCode)

        if (error) {
          console.warn('[PATCH /api/rooms/[roomCode]] Supabase A update warning:', error.message)
        } else {
          mainOk = true
        }
      }
    }

    if (!playersOk && !mainOk) {
      return NextResponse.json(
        { success: false, error: 'Failed to update room status' },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[PATCH /api/rooms/[roomCode]] Unexpected error:', err)
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { roomCode: string } }
) {
  try {
    const roomCode = params.roomCode?.trim()?.toUpperCase()
    if (!roomCode) {
      return NextResponse.json({ success: false, error: 'Room code is required' }, { status: 400 })
    }

    const playersClient = createPlayersServerClient()
    const mainClient = createMainServerClient()

    let deletedB = false
    let deletedA = false

    if (playersClient) {
      const { data: sessionB } = await playersClient
        .from('sessions')
        .select('id')
        .eq('game_pin', roomCode)
        .maybeSingle()

      if (sessionB?.id) {
        await playersClient.from('participants').delete().eq('session_id', sessionB.id)
      }

      const { error } = await playersClient
        .from('sessions')
        .delete()
        .eq('game_pin', roomCode)

      if (!error) deletedB = true
      else console.warn('[DELETE /api/rooms/[roomCode]] Supabase B delete error:', error.message)
    }

    if (mainClient) {
      const { error } = await mainClient
        .from('game_sessions')
        .delete()
        .eq('game_pin', roomCode)

      if (!error) deletedA = true
      else console.warn('[DELETE /api/rooms/[roomCode]] Supabase A delete warning:', error.message)
    }

    return NextResponse.json({ success: deletedB || deletedA })
  } catch (err: any) {
    console.error('[DELETE /api/rooms/[roomCode]] Unexpected error:', err)
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error' },
      { status: 500 }
    )
  }
}
