import { supabase, isSupabaseConfigured } from './supabase'
import { participantsApi, sessionsApi, isPlayersSupabaseConfigured, GameParticipant } from './supabase-players'
import { getAnsweredQuestionCount, getTotalQuestions, hasCompletedAllQuizQuestions } from './player-quiz-progress'
import { getServerNow } from './server-time'
import { getRandomAvatar } from './avatar-utils'

export interface Player {
  id: string
  user_id?: string
  nickname: string
  avatar: string
  joinedAt: string
  isReady: boolean
  isHost: boolean
  quizScore?: number
  questionsAnswered?: number
  memoryScore?: number
  correctAnswers?: number
  currentQuestion?: number
  answers?: any[]
  timeSpent?: number
  finishedAt?: string
  phase?: string
}

export interface Room {
  code: string
  hostId: string
  players: Player[]
  settings: {
    questionCount: number
    totalTimeLimit: number
    gameMode?: "easy" | "medium" | "hard"
  }
  status: "waiting" | "countdown" | "quiz" | "memory" | "finished"
  createdAt: string
  startedAt?: string
  gameStarted: boolean
  countdownStartTime?: string
  countdownDuration?: number
  quizId?: string
  quizTitle?: string
  questions?: any[]
  competitionId?: string
  allowedUserIds?: string[]
}

class SupabaseRoomManager {
  private roomCallbacks: Map<string, Set<(room: Room | null) => void>> = new Map()
  private activeUnsubscribers: Map<string, () => void> = new Map()
  private listeners: Set<(room: Room | null) => void> = new Set()
  private subscriptions: Map<string, any> = new Map()
  private connectionStatus: boolean = true
  private debounceTimers: Map<string, NodeJS.Timeout> = new Map()
  private lastRoomData: Map<string, Room | null> = new Map()

  generateRoomCode(): string {
    const chars = "0123456789"
    let result = ""
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return result
  }

  // Map database status to Room status
  // DB status: waiting, active, finished
  // Room status: waiting, countdown, quiz, memory, finished
  // Countdown detected via countdown_started_at
  private mapSessionStatusToRoomStatus(sessionStatus: string, countdownStartedAt?: string | null, startedAt?: string | null): Room["status"] {
    if (sessionStatus === 'finished') {
      return 'finished'
    }

    if (sessionStatus === 'active') {
      return 'quiz'
    }

    // Status 'waiting' - check if countdown has started
    if (sessionStatus === 'waiting') {
      if (countdownStartedAt && countdownStartedAt !== 'null') {
        return 'countdown'
      }
      return 'waiting'
    }

    // Special case for countdown status directly
    if (sessionStatus === 'countdown') {
      return 'countdown'
    }

    return 'waiting'
  }

  // 🆕 NEW: Get profile ID from profiles table by email
  async getProfileIdByEmail(email: string): Promise<string | null> {
    try {
      if (!email) return null

      const { data: profile, error } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', email)
        .single()

      if (error) {
        console.warn('[SupabaseRoomManager] Error fetching profile by email:', error)
        return null
      }

      return profile?.id || null
    } catch (error) {
      console.error('[SupabaseRoomManager] Exception getting profile by email:', error)
      return null
    }
  }

  // Helper function untuk mendapatkan user info dari profiles
  private async getUserInfo(userId?: string): Promise<{ user_id: string | null; nickname: string; avatar: string }> {
    try {
      if (!userId) {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          userId = user.id
        }
      }

      if (!userId) {
        return {
          user_id: null,
          nickname: 'Guest',
          avatar: getRandomAvatar()
        }
      }

      // Fetch dari profiles table - query berdasarkan auth_user_id (UUID)
      const { data: profile, error } = await supabase
        .from('profiles')
        // Gunakan kolom yang pasti ada di schema: username, full_name (atau fullname di beberapa deployment), avatar_url, nickname
        // Di sini kita select username, full_name, nickname, fullname, avatar_url lalu handle kedua kemungkinan nama kolom di bawah
        .select('id, username, full_name, nickname, fullname, avatar_url')
        .eq('auth_user_id', userId)
        .single()

      if (error || !profile) {
        return {
          user_id: null,
          nickname: 'User',
          avatar: getRandomAvatar()
        }
      }

      // Need to use getDisplayName instead of local parsing logic
      const { getDisplayName } = await import('@/lib/display-name');
      const nickname = getDisplayName(profile) || 'User'
      const avatar = profile.avatar_url || getRandomAvatar()

      return {
        user_id: profile.id,
        nickname,
        avatar
      }
    } catch (error) {
      console.error('[SupabaseRoomManager] Error getting user info:', error)
      return {
        user_id: null,
        nickname: 'Guest',
        avatar: getRandomAvatar()
      }
    }
  }

  async createRoom(hostId: string, settings: Room["settings"], quizId: string, quizTitle: string): Promise<Room | null> {
    try {
      if (!isSupabaseConfigured()) {
        console.warn('[SupabaseRoomManager] Supabase not configured, returning null')
        return null
      }

      const roomCode = this.generateRoomCode()

      // 🔒 SECURITY: Persiapan sesi (fetch soal, acak subset, simpan ke DB)
      // dipindahkan ke server (/api/game/prepare-session) agar kunci jawaban
      // TIDAK PERNAH dikirim ke browser host.
      let prepareData: any = null
      try {
        // 🔑 Bawa identitas host ke server (Authorization) agar insert ke
        // game_sessions (Supabase A) lolos RLS seperti saat dijalankan di browser.
        let authToken: string | null = null
        try {
          const { data: authData } = await supabase.auth.getSession()
          authToken = authData?.session?.access_token ?? null
        } catch (authErr) {
          console.warn('[SupabaseRoomManager] Could not read auth session:', authErr)
        }

        const prepareRes = await fetch('/api/game/prepare-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({
            roomCode,
            hostId,
            quizId,
            quizTitle,
            settings: {
              questionCount: settings.questionCount,
              totalTimeLimit: settings.totalTimeLimit,
              gameMode: settings.gameMode || 'easy',
            },
          }),
        })
        prepareData = await prepareRes.json()
      } catch (prepErr) {
        console.error('[SupabaseRoomManager] Error preparing session:', prepErr)
      }

      if (!prepareData || !prepareData.success) {
        console.error('[SupabaseRoomManager] Failed to prepare session:', prepareData?.error || 'unknown error')
        return null
      }

      const room: Room = {
        code: roomCode,
        hostId,
        players: [],
        settings,
        status: 'waiting',
        createdAt: prepareData.createdAt || new Date().toISOString(),
        startedAt: prepareData.startedAt || undefined,
        gameStarted: false,
        quizId: quizId,
        quizTitle: quizTitle,
        questions: []
      }

      return room
    } catch (error) {
      console.error('[SupabaseRoomManager] Error creating room:', error)
      return null
    }
  }

  private _convertParticipantToPlayer(p: GameParticipant, hostIdOrIsHost?: string | boolean): Player {
    const questionsAnswered = getAnsweredQuestionCount({ answers: p.answers, currentQuestion: p.current_question || 0 })
    const isHost = typeof hostIdOrIsHost === 'boolean'
      ? hostIdOrIsHost
      : (!!hostIdOrIsHost && (p.user_id === hostIdOrIsHost || p.id === hostIdOrIsHost))

    return {
      id: p.id,  // XID format
      user_id: p.user_id || undefined,
      nickname: p.nickname,
      avatar: p.avatar || '',
      joinedAt: p.joined_at,
      isReady: true,
      isHost,
      quizScore: p.score || 0,
      questionsAnswered,
      currentQuestion: p.current_question || 0,
      correctAnswers: p.correct || 0,
      answers: p.answers || [],
      timeSpent: p.duration || 0,
      memoryScore: 0,
      phase: (p as any).phase || undefined,
      finishedAt: p.finished_at || undefined
    }
  }


  // Helper to parse session data into Room object
  // Now supports both JSONB (legacy) and Players DB (new)
  private _parseSessionDataToRoom(sessionData: any, playersFromDB?: GameParticipant[]): Room {
    let players: Player[]

    // 🚀 DUAL DB: If we have players from Players DB, use those (more up-to-date scores)
    if (playersFromDB && playersFromDB.length > 0) {
      players = playersFromDB.map(p => this._convertParticipantToPlayer(p))
    } else {
      // Fallback to JSONB participants (backward compatible)
      // Supabase A JSONB uses: score, current_question, correct
      const participants = Array.isArray(sessionData.participants) ? sessionData.participants : []
      players = participants.map((p: any) => {
        const answerCount = Array.isArray(p.answers) ? p.answers.length : 0
        const questionsAnswered = Math.max(answerCount, p.questions_answered ?? p.current_question ?? 0)

        return {
          id: p.id || '',
          user_id: p.user_id || null,
          nickname: p.nickname || 'Guest',
          avatar: p.avatar || '',
          joinedAt: p.joined_at || new Date().toISOString(),
          isReady: true,
          isHost: false,
          quizScore: p.score || p.quiz_score || 0,
          questionsAnswered,
          answers: p.answers || [],
          timeSpent: p.time_spent || p.duration || 0,
          memoryScore: p.memory_score || 0,
          phase: p.phase || undefined
        }
      })
    }

    // Extract quiz title and question count
    const quizTitle = sessionData.quiz_detail?.title || ''
    const gameMode = sessionData.difficulty || sessionData.quiz_detail?.gameMode || 'easy'
    const questionCount = sessionData.question_limit === 'all' ? 0 : parseInt(sessionData.question_limit || '0')

    return {
      code: sessionData.game_pin,
      hostId: sessionData.host_id,
      players,
      settings: {
        questionCount,
        totalTimeLimit: sessionData.total_time_minutes || 60,
        gameMode
      },
      status: this.mapSessionStatusToRoomStatus(sessionData.status, sessionData.countdown_started_at, sessionData.started_at),
      createdAt: sessionData.created_at,
      startedAt: sessionData.started_at,
      gameStarted: sessionData.status !== 'waiting' && sessionData.status !== null,
      countdownStartTime: sessionData.countdown_started_at,
      countdownDuration: 10,
      quizId: sessionData.quiz_id,
      quizTitle: quizTitle,
      // 🔒 SECURITY: soal & kunci jawaban TIDAK pernah dikirim ke client.
      // Player/ host membaca soal via /api/quiz/questions (server-side, sanitized).
      questions: [],
      competitionId: sessionData.competition_id || undefined,
      allowedUserIds: sessionData.allowed_user_ids || undefined
    }
  }

  setCachedRoom(roomCode: string, room: Room) {
    if (!roomCode || !room) return
    const code = roomCode.trim().toUpperCase()
    this.lastRoomData.set(code, room)

    console.log(`[SupabaseRoomManager] 💾 [CACHE WRITE] Room ${code} saved to Memory & sessionStorage. Players count: ${room.players?.length || 0}`)

    if (typeof window !== 'undefined') {
      try {
        const snapshot = {
          code: room.code || code,
          hostId: room.hostId || '',
          status: room.status || 'waiting',
          gameStarted: !!room.gameStarted,
          settings: room.settings || { questionCount: 0, totalTimeLimit: 5, gameMode: 'easy' },
          quizTitle: room.quizTitle || '',
          quizId: room.quizId || '',
          players: (room.players || []).map(p => ({
            id: p.id,
            nickname: p.nickname,
            avatar: p.avatar,
            joinedAt: p.joinedAt,
            isReady: p.isReady,
            isHost: p.isHost,
            quizScore: p.quizScore || 0,
            questionsAnswered: p.questionsAnswered || 0,
            memoryScore: p.memoryScore || 0,
            phase: p.phase
          })),
          createdAt: room.createdAt || new Date().toISOString()
        }
        sessionStorage.setItem('mq_cached_room', JSON.stringify(snapshot))
      } catch (err) {
        console.warn('[SupabaseRoomManager] Failed to write to sessionStorage:', err)
      }
    }
  }

  getCachedRoom(roomCode: string): Room | null {
    if (!roomCode) return null
    const code = roomCode.trim().toUpperCase()

    // 1. Check memory cache first
    const memoryRoom = this.lastRoomData.get(code)
    if (memoryRoom) {
      console.log(`[SupabaseRoomManager] ⚡ [CACHE HIT - MEMORY] Room ${code} found in memory. Players: ${memoryRoom.players?.length || 0}`)
      return memoryRoom
    }

    // 2. Check sessionStorage fallback (e.g. F5 refresh)
    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('mq_cached_room')
        if (stored) {
          const parsed = JSON.parse(stored)
          if (parsed && parsed.code === code) {
            console.log(`[SupabaseRoomManager] 💾 [CACHE HIT - SESSIONSTORAGE] Room ${code} restored from sessionStorage. Players: ${parsed.players?.length || 0}`)
            // Sync memory cache
            this.lastRoomData.set(code, parsed as Room)
            return parsed as Room
          } else {
            console.log(`[SupabaseRoomManager] 🧹 [CACHE INVALIDATED] Stored room code (${parsed?.code}) differs from requested (${code}). Clearing sessionStorage.`)
            sessionStorage.removeItem('mq_cached_room')
          }
        }
      } catch (err) {
        console.warn('[SupabaseRoomManager] Error reading sessionStorage:', err)
      }
    }

    console.log(`[SupabaseRoomManager] ❌ [CACHE MISS] Room ${code} not in memory or sessionStorage.`)
    return null
  }

  async getRoom(roomCode: string): Promise<Room | null> {
    try {
      if (!isSupabaseConfigured()) {
        console.warn('[SupabaseRoomManager] Supabase not configured, returning null')
        return null
      }

      // Fetch from BOTH databases simultaneously for robustness
      let sessionB: any = null
      let playersFromB: GameParticipant[] = []
      let sessionDataA: any = null

      try {
        // Fetch session from B and A in parallel first
        const [sessionFromB, sessionResultA] = await Promise.all([
          isPlayersSupabaseConfigured() ? sessionsApi.getSession(roomCode) : Promise.resolve(null),
          supabase.from('game_sessions').select('id, game_pin, quiz_id, status, question_limit, total_time_minutes, created_at, started_at, ended_at, countdown_started_at, host_id, difficulty, competition_id, allowed_user_ids, participants, quiz_detail').eq('game_pin', roomCode).single()
        ])

        sessionB = sessionFromB
        sessionDataA = sessionResultA.data

        // Now fetch participants using session_id directly (avoids redundant getSession call)
        if (isPlayersSupabaseConfigured() && sessionB?.id) {
          playersFromB = await participantsApi.getParticipantsBySessionId(sessionB.id)
        }
      } catch (err) {
        console.warn('[SupabaseRoomManager] Error during parallel fetch:', err)
        // If the parallel fetch fails, try to at least get the main session data
        if (!sessionDataA) {
          const { data } = await supabase.from('game_sessions').select('id, game_pin, quiz_id, status, question_limit, total_time_minutes, created_at, started_at, ended_at, countdown_started_at, host_id, difficulty, competition_id, allowed_user_ids, participants, quiz_detail').eq('game_pin', roomCode).single()
          sessionDataA = data
        }
      }

      const sessionData = sessionB || sessionDataA
      if (!sessionData) {
        return null
      }

      // Merge players from both databases
      let players: Player[] = []
      const playerMap = new Map<string, Player>()

      // 1. Process players from Supabase B (Realtime DB) - Primary Source
      if (playersFromB && playersFromB.length > 0) {
        // Retrieve cached room to preserve volatile properties like phase
        const cachedRoom = this.lastRoomData.get(roomCode)
        
        playersFromB.forEach((p: GameParticipant) => {
          // Deduplication MUST use stable player id (NOT nickname)
          const key = p.id
          if (!key) return
          
          const playerObj = this._convertParticipantToPlayer(p)
          
          // Preserve phase from cache if available and not present in DB
          if (cachedRoom && cachedRoom.players) {
            const cachedPlayer = cachedRoom.players.find(cp => cp.id === key)
            if (cachedPlayer && cachedPlayer.phase && !playerObj.phase) {
              playerObj.phase = cachedPlayer.phase
            }
          }
          
          playerMap.set(key, playerObj)
        })
      }

      // 2. Process players from Supabase A (JSONB fallback)
      // Fallback when B has no players — covers admin-created rooms where session only exists in A
      if (playersFromB.length === 0) {
        const participantsA = Array.isArray(sessionDataA?.participants) ? sessionDataA.participants : []
        participantsA.forEach((p: any) => {
          const key = p.id
          if (key && !playerMap.has(key)) {
            console.log(`[SupabaseRoomManager] Fallback: adding player ${p.nickname} from JSONB`)
            const answerCount = Array.isArray(p.answers) ? p.answers.length : 0
            const questionsAnswered = Math.max(answerCount, p.questions_answered ?? p.current_question ?? 0)

            const cachedRoom = this.lastRoomData.get(roomCode)
            let preservedPhase = p.phase || undefined
            if (cachedRoom && cachedRoom.players && !preservedPhase) {
              const cachedPlayer = cachedRoom.players.find(cp => cp.id === key)
              if (cachedPlayer && cachedPlayer.phase) {
                preservedPhase = cachedPlayer.phase
              }
            }

            playerMap.set(key, {
              id: p.id || '',
              user_id: p.user_id || null,
              nickname: p.nickname || 'Guest',
              avatar: p.avatar || getRandomAvatar(),
              joinedAt: p.joined_at || new Date().toISOString(),
              isReady: true,
              isHost: false,
              quizScore: p.score || p.quiz_score || 0,
              questionsAnswered,
              memoryScore: p.memory_score || 0,
              phase: preservedPhase
            })
          }
        })
      }

      players = Array.from(playerMap.values())

      // Host tidak boleh masuk ke daftar player card.
      // Buang player yang terdeteksi host berdasarkan hostId (baik match by user_id maupun by participant id).
      players = players.filter((p) => {
        if (!p || !p.isHost) return true;
        return false;
      });

      // 🔧 FIX: ALWAYS try to get quiz title from Supabase A if available, don't set to undefined
      const quizTitle = sessionDataA?.quiz_detail?.title || sessionData?.quiz_title || ''

      const gameMode = sessionData?.difficulty || sessionDataA?.quiz_detail?.gameMode || 'easy'
      const questionLimit = sessionB ? sessionB.question_limit : (sessionDataA?.question_limit === 'all' ? 0 : parseInt(sessionDataA?.question_limit || '0'))
      const timeLimit = sessionB ? (sessionB.total_time_minutes || 5) : (sessionDataA?.total_time_minutes || 30)

      const roomResult: Room = {
        code: roomCode,
        hostId: sessionData.host_id || '',
        players,
        settings: {
          questionCount: questionLimit,
          totalTimeLimit: timeLimit,
          gameMode
        },
        status: this.mapSessionStatusToRoomStatus(sessionData.status, sessionData.countdown_started_at, sessionData.started_at),
        createdAt: sessionData.created_at,
        startedAt: sessionData.started_at || undefined,
        gameStarted: sessionData.status !== 'waiting' && sessionData.status !== null,
        countdownStartTime: sessionData.countdown_started_at || undefined,
        countdownDuration: 10,
        quizId: sessionData.quiz_id || undefined,
        quizTitle: quizTitle,
        // 🔒 SECURITY: soal & kunci jawaban tidak pernah dikirim ke client.
        questions: [],
        competitionId: sessionData.competition_id || undefined,
        allowedUserIds: sessionData.allowed_user_ids || undefined
      }

      if (roomCode) {
        this.setCachedRoom(roomCode, roomResult)
      }

      return roomResult
    } catch (error) {
      console.error('[SupabaseRoomManager] Error getting room:', error)
      return null
    }
  }



  async joinRoom(roomCode: string, player: Omit<Player, "id" | "joinedAt" | "isReady" | "isHost">, userId?: string): Promise<boolean> {
    try {
      // 🚀 SERVER-SIDE API CALL FIRST: Reliable join with Service Role privilege
      try {
        const apiRes = await fetch(`/api/rooms/${roomCode}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ player, userId })
        })
        const apiData = await apiRes.json()
        if (apiRes.ok && apiData.success) {
          console.log(`[SupabaseRoomManager] 🚀 Server-side join successful for ${player.nickname}`)
          await this.getRoom(roomCode)
          return true
        }
      } catch (apiErr) {
        console.warn('[SupabaseRoomManager] Server-side join API call failed, using client fallback:', apiErr)
      }

      if (!isSupabaseConfigured() && !isPlayersSupabaseConfigured()) return false

      let sessionStatus: string = ''
      let participants: any[] = []
      let useSupabaseB = false
      let sessionBId: string | null = null // Cache session_id for later use

      // 🚀 SUPABASE B FIRST: Check if session exists in Players DB (faster)
      if (isPlayersSupabaseConfigured()) {
        try {
          const sessionB = await sessionsApi.getSession(roomCode)
          if (sessionB) {
            useSupabaseB = true
            sessionStatus = sessionB.status
            sessionBId = sessionB.id // Cache for addParticipant

            // Get existing participants using session_id directly (avoids redundant getSession call)
            const existingPlayers = await participantsApi.getParticipantsBySessionId(sessionB.id)
            participants = existingPlayers.map(p => ({
              id: p.id,
              nickname: p.nickname,
              avatar: p.avatar || '',
              joined_at: p.joined_at,
              is_ready: true,
              is_host: false,
              score: p.score || 0,
              current_question: p.current_question || 0,
              correct: p.correct || 0,
              memory_score: 0
            }))

            console.log('[SupabaseRoomManager] Using Supabase B for joinRoom validation')
          }
        } catch (error) {
          console.warn('[SupabaseRoomManager] Supabase B check failed, falling back to A:', error)
        }
      }

      // Fallback to Supabase A if B not available or failed
      if (!useSupabaseB && isSupabaseConfigured()) {
        const { data: sessionData, error: sessionError } = await supabase
          .from('game_sessions')
          .select('status, participants')
          .eq('game_pin', roomCode)
          .single()

        if (sessionError || !sessionData) {
          console.error('[SupabaseRoomManager] Room not found in any database:', roomCode)
          return false
        }

        sessionStatus = sessionData.status
        participants = Array.isArray(sessionData.participants) ? [...sessionData.participants] : []
      }

      // Room not found in either database
      if (!sessionStatus) {
        console.error('[SupabaseRoomManager] Room not found:', roomCode)
        return false
      }

      if (sessionStatus !== 'waiting') {
        console.warn('[SupabaseRoomManager] Game already started')
        return false
      }

      // 🔧 FIX: Instead of rejecting duplicate nicknames, we now allow rejoin by cleaning up old entries
      // This handles the case when a player leaves and rejoins with the same nickname
      // The cleanup is done in addParticipant for Supabase B, and below for Supabase A (JSONB)

      // Use provided ID or generate player ID using XID format if Players DB configured, otherwise use short ID
      const playerId = (player as any).id || (isPlayersSupabaseConfigured()
        ? participantsApi.generatePlayerId()
        : Math.random().toString(36).substr(2, 9))

      // Create player object for JSONB (matches Supabase A schema)
      const newPlayer = {
        id: playerId,
        user_id: userId || null,
        nickname: player.nickname,
        avatar: player.avatar,
        joined_at: new Date().toISOString(),
        is_ready: true,
        is_host: false,
        score: 0,
        current_question: 0,
        correct: 0,
        memory_score: 0
      }

      // 🚀 WRITE TO SUPABASE B FIRST (Players DB) - Primary source
      // addParticipant now handles cleanup of old entries with same nickname
      if (isPlayersSupabaseConfigured()) {
        try {
          // Use cached session_id to avoid redundant getSession() call
          if (sessionBId) {
            await participantsApi.addParticipantDirect(
              sessionBId,
              playerId,
              player.nickname,
              player.avatar,
              userId || null // user_id from profiles table
            )
          } else {
            // Fallback to standard addParticipant if session not found earlier
            await participantsApi.addParticipant(
              roomCode,
              playerId,
              player.nickname,
              player.avatar,
              false,
              userId || null
            )
          }
          console.log(`[SupabaseRoomManager] Player ${player.nickname} added to Supabase B with user_id: ${userId || 'null'}`)
        } catch (error) {
          console.error('[SupabaseRoomManager] Players DB insert failed:', error)
          // Try to continue with Supabase A
        }
      }

      // 🔄 ALSO WRITE TO SUPABASE A (JSONB) - For Realtime updates to host
      if (isSupabaseConfigured()) {
        // Refetch participants to ensure we have latest data for JSONB update
        const { data: latestSession } = await supabase
          .from('game_sessions')
          .select('participants')
          .eq('game_pin', roomCode)
          .single()

        // 🔧 FIX: Remove any existing participant with the same nickname before adding new one
        const latestParticipants = Array.isArray(latestSession?.participants)
          ? latestSession.participants.filter((p: any) => p.nickname !== player.nickname)
          : []
        latestParticipants.push(newPlayer)

        const { error: updateError } = await supabase
          .from('game_sessions')
          .update({ participants: latestParticipants })
          .eq('game_pin', roomCode)

        if (updateError) {
          console.warn('[SupabaseRoomManager] Error updating Supabase A (non-critical if B succeeded):', updateError)
          // If Supabase B succeeded, we can still return true
          if (isPlayersSupabaseConfigured()) {
            return true
          }
          return false
        }
      }

      console.log(`[SupabaseRoomManager] Player ${player.nickname} joined room ${roomCode} successfully`)
      // 🚀 Refresh cache (Memory + sessionStorage) so waiting room has latest player list immediately
      await this.getRoom(roomCode)
      return true
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in joinRoom:', error)
      return false
    }
  }

  async rejoinRoom(roomCode: string, player: Omit<Player, "joinedAt" | "isReady" | "isHost">, userId?: string): Promise<boolean> {
    try {
      // 🚀 SERVER-SIDE API CALL FIRST: Reliable rejoin with Service Role privilege
      try {
        const apiRes = await fetch(`/api/rooms/${roomCode}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ player, userId })
        })
        const apiData = await apiRes.json()
        if (apiRes.ok && apiData.success) {
          console.log(`[SupabaseRoomManager] 🚀 Server-side rejoin successful for ${player.nickname}`)
          await this.getRoom(roomCode)
          return true
        }
      } catch (apiErr) {
        console.warn('[SupabaseRoomManager] Server-side rejoin API call failed, using client fallback:', apiErr)
      }

      const { data: sessionData, error: sessionError } = await supabase
        .from('game_sessions')
        .select('participants')
        .eq('game_pin', roomCode)
        .single()

      if (sessionError || !sessionData) return false

      let participants = Array.isArray(sessionData.participants) ? [...sessionData.participants] : []
      const playerIndex = participants.findIndex((p: any) => p.id === player.id)

      if (playerIndex === -1) {
        // If player not found by ID, try by nickname (fallback)
        const nicknameIndex = participants.findIndex((p: any) => p.nickname === player.nickname)
        if (nicknameIndex === -1) return false

        // Update the found player
        participants[nicknameIndex] = {
          ...participants[nicknameIndex],
          avatar: player.avatar, // Update avatar if changed
          is_ready: true
        }
      } else {
        participants[playerIndex] = {
          ...participants[playerIndex],
          nickname: player.nickname,
          avatar: player.avatar,
          is_ready: true
        }
      }

      const { error: updateError } = await supabase
        .from('game_sessions')
        .update({ participants })
        .eq('game_pin', roomCode)

      if (!updateError) {
        // 🚀 Refresh cache (Memory + sessionStorage) so waiting room has latest player list immediately
        await this.getRoom(roomCode)
        return true
      }
      return false
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in rejoinRoom:', error)
      return false
    }
  }

  /**
   * Update internal cache and trigger listeners for a specific player's progress
   * Used for local broadcast results to avoid waiting for DB roundtrip
   */
  updateLocalPlayerProgress(roomCode: string, playerId: string, updateData: {
    nickname?: string;
    quizScore?: number;
    questionsAnswered?: number;
    currentQuestion?: number;
    correctAnswers?: number;
    answers?: any[];
    phase?: string;
  }) {
    const lastRoom = this.lastRoomData.get(roomCode)
    if (lastRoom && lastRoom.players) {
      console.log(`[SupabaseRoomManager] Local update for ${playerId} in room ${roomCode}`)
      let hasChanges = false
      const updatedPlayers = lastRoom.players.map(p => {
        // Robust match: Search by ID or Nickname (trimmed/lowercase)
        const isMatchById = p.id === playerId
        const isMatchByNickname = updateData.nickname && (p.nickname.trim().toLowerCase() === updateData.nickname.trim().toLowerCase())

        if (isMatchById || isMatchByNickname) {
          hasChanges = true
          console.log(`[SupabaseRoomManager] Local update for ${p.nickname} (ID: ${p.id}, Match: ${isMatchById ? 'ID' : 'Nickname'})`)
          return {
            ...p,
            quizScore: updateData.quizScore !== undefined ? Math.max(p.quizScore || 0, updateData.quizScore) : p.quizScore,
            questionsAnswered: updateData.questionsAnswered !== undefined ? Math.max(p.questionsAnswered || 0, updateData.questionsAnswered) : p.questionsAnswered,
            currentQuestion: updateData.currentQuestion !== undefined ? Math.max(p.currentQuestion || 0, updateData.currentQuestion) : p.currentQuestion,
            correctAnswers: updateData.correctAnswers !== undefined ? Math.max(p.correctAnswers || 0, updateData.correctAnswers) : p.correctAnswers,
            answers: updateData.answers !== undefined ? updateData.answers : p.answers,
            phase: updateData.phase !== undefined ? updateData.phase : p.phase
          }
        }
        return p
      })

      // 🔧 FIX: If player not found, ADD them to the list (handles late joiners or sync gaps)
      if (!hasChanges && updateData.nickname) {
        console.log(`[SupabaseRoomManager] ✨ Adding new player from local broadcast: ${updateData.nickname}`)
        updatedPlayers.push({
          id: playerId,
          user_id: undefined,
          nickname: updateData.nickname || 'Unknown',
          avatar: getRandomAvatar(),
          quizScore: updateData.quizScore || 0,
          questionsAnswered: updateData.questionsAnswered || 0,
          currentQuestion: updateData.currentQuestion || 0,
          correctAnswers: updateData.correctAnswers || 0,
          memoryScore: 0,
          isReady: true,
          isHost: false,
          joinedAt: new Date().toISOString(),
          phase: updateData.phase
        })
        hasChanges = true
      }

      if (hasChanges) {
        console.log(`[SupabaseRoomManager] 🚀 Applying local update to room state for ${playerId}`)
        const updatedRoom: Room = {
          ...lastRoom,
          players: updatedPlayers
        }
        this.lastRoomData.set(roomCode, updatedRoom)

        // Trigger all active hooks/subscriptions immediately
        const activeCallbacks = this.roomCallbacks.get(roomCode)
        if (activeCallbacks) {
          activeCallbacks.forEach(cb => {
            try { cb(updatedRoom) } catch (e) { console.error('Subscription error', e) }
          })
        }
      }
    } else if (lastRoom) {
      // If lastRoom exists but players list is empty/null, initialize it
      console.log(`[SupabaseRoomManager] 🎁 Initializing players list for room ${roomCode} from broadcast`)
      const newPlayer: Player = {
        id: playerId,
        user_id: undefined,
        nickname: updateData.nickname || 'Player',
        avatar: getRandomAvatar(),
        quizScore: updateData.quizScore || 0,
        questionsAnswered: updateData.questionsAnswered || 0,
        currentQuestion: updateData.currentQuestion || 0,
        correctAnswers: updateData.correctAnswers || 0,
        memoryScore: 0,
        isReady: true,
        isHost: false,
        joinedAt: new Date().toISOString(),
        phase: updateData.phase
      }
      const updatedRoom: Room = {
        ...lastRoom,
        players: [newPlayer]
      }
      this.lastRoomData.set(roomCode, updatedRoom)
      
      const activeCallbacks = this.roomCallbacks.get(roomCode)
      if (activeCallbacks) {
        activeCallbacks.forEach(cb => {
          try { cb(updatedRoom) } catch (e) { console.error('Subscription error', e) }
        })
      }
    } else {
      console.warn('[SupabaseRoomManager] ⚠️ lastRoomData not found for', roomCode)
    }
  }

  async updatePlayerScore(roomCode: string, playerId: string, quizScore?: number, questionsAnswered?: number, currentQuestion?: number, correctAnswers?: number): Promise<boolean> {
    // 🚀 FULL SUPABASE B: Only update Players DB during game
    // Data will be synced to Supabase A (JSONB) when game finishes
    if (isPlayersSupabaseConfigured() && quizScore !== undefined && questionsAnswered !== undefined) {
      try {
        const success = await participantsApi.updateScore(
          roomCode,
          playerId,
          quizScore,
          questionsAnswered,
          currentQuestion,
          correctAnswers
        )

        if (success) {
          return true
        }
      } catch (error) {
        console.warn('[SupabaseRoomManager] Players DB update failed, falling back to JSONB:', error)
      }
    }

    // Fallback to JSONB update only if Players DB not configured or failed
    return this.updateGameProgress(roomCode, playerId, { quizScore, questionsAnswered })
  }

  async markPlayerFinished(
    roomCode: string,
    playerId: string,
    quizScore?: number,
    questionsAnswered?: number,
    correctAnswers?: number,
    forcedDurationSeconds?: number
  ): Promise<boolean> {
    if (isPlayersSupabaseConfigured()) {
      try {
        const success = await participantsApi.markFinished(
          roomCode,
          playerId,
          quizScore,
          questionsAnswered,
          correctAnswers,
          forcedDurationSeconds
        )
        return success
      } catch (error) {
        console.warn('[SupabaseRoomManager] Players DB markFinished failed:', error)
      }
    }
    return this.updatePlayerScore(roomCode, playerId, quizScore, questionsAnswered, undefined, correctAnswers)
  }

  /**
   * Fallback "last player finishes": dipanggil dari sisi pemain (non-host) SETELAH
   * dirinya ditandai selesai. Jika SEMUA pemain non-host sudah menyelesaikan seluruh
   * soal dan status masih aktif (quiz/memory), langsung selesaikan game.
   *
   * - Aman/idempoten: hanya berjalan ketika semua pemain sudah kelar; tidak akan
   *   menimpa status yang sudah 'finished'.
   * - Menutup celah di mana monitor host tidak aktif/stale sehingga game 1 pemain
   *   (atau pemain terakhir) tidak pernah berstatus 'finished'.
   */
  async maybeFinishGameIfLastPlayer(roomCode: string, playerId: string): Promise<boolean> {
    try {
      const room = await this.getRoom(roomCode)
      if (!room) return false
      if (room.status === 'finished') return true
      if (room.status !== 'quiz' && room.status !== 'memory') return false

      const nonHostPlayers = room.players.filter(p => !p.isHost)
      if (nonHostPlayers.length === 0) return false

      const allDone = nonHostPlayers.every(p =>
        hasCompletedAllQuizQuestions(p, room) || !!p.finishedAt
      )
      if (!allDone) return false

      console.log(`[SupabaseRoomManager] ✅ Semua pemain selesai (${nonHostPlayers.length}) — pemain ${playerId} mengakhiri game.`)
      await this.updateGameStatus(roomCode, 'finished')
      return true
    } catch (error) {
      console.warn('[SupabaseRoomManager] maybeFinishGameIfLastPlayer error:', error)
      return false
    }
  }

  /**
   * When the session ends before everyone finishes all questions, persist finished_at + duration
   * for players still in progress (host ends early, timer, etc.) so time is not 00:00 on results/leaderboard.
   */
  private async finalizeIncompleteQuizPlayers(roomCode: string): Promise<void> {
    if (!isPlayersSupabaseConfigured()) return

    try {
      const room = await this.getRoom(roomCode)
      if (!room?.players?.length) return

      const totalQuestions =
        (room.questions && room.questions.length > 0)
          ? room.questions.length
          : (room.settings?.questionCount || 10)

      const incomplete = room.players.filter(
        (p) => {
          if (getAnsweredQuestionCount(p) >= totalQuestions) return false
          if (p.finishedAt) return false
          return true
        }
      )

      if (incomplete.length === 0) return

      const session = await sessionsApi.getSession(roomCode)
      const rawStart = session?.started_at || room.startedAt || null
      let startMs = rawStart ? new Date(rawStart).getTime() : 0

      // If started_at is missing, fallback to countdown_started_at + 10s countdown duration offset
      if (startMs <= 0 && session?.countdown_started_at) {
        const countStartMs = new Date(session.countdown_started_at).getTime()
        const countDurationMs = ((session.countdown_duration_seconds || 10) * 1000)
        startMs = countStartMs + countDurationMs
      }

      const forcedDurationSeconds = startMs > 0
        ? Math.max(1, Math.floor((getServerNow() - startMs) / 1000))
        : 1

      console.log(
        `[SupabaseRoomManager] 🕒 Finalizing ${incomplete.length} incomplete player(s) with duration ${forcedDurationSeconds}s...`
      )

      await Promise.all(
        incomplete.map((player) =>
          this.markPlayerFinished(
            roomCode,
            player.id,
            player.quizScore ?? 0,
            getAnsweredQuestionCount(player),
            player.correctAnswers,
            forcedDurationSeconds
          )
        )
      )
    } catch (error) {
      console.error('[SupabaseRoomManager] finalizeIncompleteQuizPlayers error:', error)
    }
  }

  async startCountdown(roomCode: string, hostId: string, duration: number = 10): Promise<boolean> {
    try {
      const countdownStartTime = new Date(getServerNow()).toISOString()

      // 🚀 SUPABASE B FIRST: Update for instant realtime
      if (isPlayersSupabaseConfigured()) {
        try {
          await sessionsApi.startCountdown(roomCode, duration)
          console.log('[SupabaseRoomManager] ✅ Countdown started in Supabase B')
        } catch (error) {
          console.warn('[SupabaseRoomManager] Failed to start countdown in Supabase B:', error)
        }
      }

      // Also update Supabase A - NOTE: Keep status as 'waiting' during countdown
      // Status 'active' should only be set when countdown finishes and quiz actually starts
      // Countdown is detected via countdown_started_at field
      // Update Supabase A (Main DB) - Ensure countdown_started_at is set
      const { error, count } = await supabase
        .from('game_sessions')
        .update({
          countdown_started_at: countdownStartTime,
          started_at: null,
          status: 'waiting' // Keep as waiting in DB, detected via countdown_started_at
        }, { count: 'exact' }) // Request exact count to verify update
        .eq('game_pin', roomCode)
        .eq('host_id', hostId)

      if (error) {
        console.error('[SupabaseRoomManager] Error updating Supabase A countdown:', error)
      }

      // If update with host_id failed, try once more with just game_pin if it's the right room
      if (!error && count === 0) {
        console.warn('[SupabaseRoomManager] Host mismatch during countdown, verifying ownership...')
        // Real check: does this room exist?
        const { data: verifyRoom } = await supabase.from('game_sessions').select('host_id').eq('game_pin', roomCode).single()
        if (verifyRoom) {
          // If we are here, we might have a hostId discrepancy. Update anyway if pin matches
          // for the sake of starting the game (pin is unique enough)
          await supabase.from('game_sessions')
            .update({ countdown_started_at: countdownStartTime, status: 'waiting' })
            .eq('game_pin', roomCode)
        }
      }

      return !error
    } catch (error) {
      console.error('[SupabaseRoomManager] Error starting countdown:', error)
      return false
    }
  }

  async startGame(roomCode: string, hostId: string): Promise<boolean> {
    try {
      // 🚀 SUPABASE B FIRST: Update for instant realtime
      if (isPlayersSupabaseConfigured()) {
        try {
          await sessionsApi.updateStatus(roomCode, 'active')
          console.log('[SupabaseRoomManager] ✅ Game started in Supabase B')
        } catch (error) {
          console.warn('[SupabaseRoomManager] Failed to start game in Supabase B:', error)
        }
      }

      // Also update Supabase A
      const { error } = await supabase
        .from('game_sessions')
        .update({
          status: 'active',
          started_at: new Date(getServerNow()).toISOString()
        })
        .eq('game_pin', roomCode)
        .eq('host_id', hostId)

      return !error
    } catch (error) {
      console.error('[SupabaseRoomManager] Error starting game:', error)
      return false
    }
  }

  async updateGameStatus(roomCode: string, status: Room["status"]): Promise<boolean> {
    try {
      // Map Room status to DB status
      let dbStatus = 'waiting'
      if (status === 'quiz' || status === 'memory') dbStatus = 'active'
      if (status === 'finished') dbStatus = 'finished'

      // 🚀 SUPABASE B FIRST: Update status immediately for instant realtime signal to all clients/bots
      if (isPlayersSupabaseConfigured()) {
        try {
          await sessionsApi.updateStatus(roomCode, dbStatus as any)
          console.log('[SupabaseRoomManager] ✅ Status updated in Supabase B:', status)
        } catch (error) {
          console.warn('[SupabaseRoomManager] Failed to update status in Supabase B:', error)
        }
      }

      const updateData: any = { status: dbStatus }

      if (status === 'countdown') {
        updateData.countdown_started_at = new Date(getServerNow()).toISOString()
      } else if (status === 'quiz' || status === 'memory') {
        updateData.started_at = new Date(getServerNow()).toISOString()
      } else if (status === 'finished') {
        updateData.ended_at = new Date(getServerNow()).toISOString()
      }

      // 🚀 UPDATE STATUS/TIMESTAMPS IN SUPABASE A IMMEDIATELY to secure session state
      console.log('[SupabaseRoomManager] Updating status/timestamps in Supabase A:', updateData)
      const { error: statusError } = await supabase
        .from('game_sessions')
        .update(updateData)
        .eq('game_pin', roomCode)

      if (statusError) {
        console.error('[SupabaseRoomManager] ❌ Failed to update status in Supabase A:', statusError)
        return false
      }
      console.log('[SupabaseRoomManager] ✅ Status successfully updated in Supabase A')

      // Now finalize incomplete players AFTER session status is already marked finished
      if (status === 'finished') {
        try {
          await this.finalizeIncompleteQuizPlayers(roomCode)
        } catch (e) {
          console.error('[SupabaseRoomManager] Error finalizing incomplete players:', e)
        }
      }

      // 🚀 GAME FINISHED: Sync all player data from Supabase B to Supabase A as a separate step (background task)
      if (status === 'finished' && isPlayersSupabaseConfigured()) {
        (async () => {
          try {
            console.log('[SupabaseRoomManager] Game finished - syncing players to main database...')

            // Get all players from Supabase B
            const playersFromB = await participantsApi.getParticipants(roomCode)
            console.log('[SupabaseRoomManager] Players from Supabase B:', playersFromB.length)

            // We need the game started_at time for calculating accurate durations
            const { data: sessionData } = await supabase.from('game_sessions').select('started_at').eq('game_pin', roomCode).maybeSingle()
            const gameStartTime = sessionData?.started_at ? new Date(sessionData.started_at).getTime() : 0

            if (playersFromB.length > 0) {
              // Convert to JSONB format matching Supabase A schema
              const participantsForJsonb = playersFromB.map(p => {
                const totalQ = p.current_question || 0
                const correctCount = p.correct || 0
                const calculatedDuration = (() => {
                  if (p.duration && p.duration > 0) return p.duration
                  const startMs = p.started_at
                    ? new Date(p.started_at).getTime()
                    : gameStartTime > 0
                      ? gameStartTime
                      : p.joined_at
                        ? new Date(p.joined_at).getTime()
                        : 0

                  if (startMs > 0) {
                    const endMs = p.finished_at ? new Date(p.finished_at).getTime() : getServerNow()
                    return Math.max(1, Math.floor((endMs - startMs) / 1000))
                  }
                  return 0
                })()

                return {
                  id: p.id,
                  user_id: p.user_id || null,
                  nickname: p.nickname,
                  avatar: p.avatar || '/avatars/default.webp',
                  joined_at: p.joined_at,
                  started: p.started_at,
                  ended: p.finished_at || (p.started_at ? new Date(getServerNow()).toISOString() : null),
                  is_ready: true,
                  is_host: false,
                  score: p.score || 0,
                  correct: correctCount,
                  current_question: totalQ,
                  total_question: totalQ,
                  duration: calculatedDuration,
                  time_spent: calculatedDuration,
                  accuracy: totalQ > 0 ? ((correctCount / totalQ) * 100).toFixed(2) : "0.00"
                }
              })

              // 🆕 Build responses array with answers for history
              const responsesForJsonb = playersFromB
                .map((p, index) => {
                  const calculatedDuration = participantsForJsonb[index].duration
                  const normalizedAnswers = Array.isArray(p.answers)
                    ? p.answers
                      .filter((a: any) => a && a.question_id !== undefined && a.answer_id !== undefined)
                      .map((a: any) => ({
                        id: a.id,
                        correct: !!a.correct,
                        answer_id: a.answer_id !== undefined && a.answer_id !== null ? a.answer_id : null,
                        question_id: a.question_id !== undefined && a.question_id !== null ? a.question_id : null,
                        timestamp: a.timestamp
                      }))
                    : []
                  return {
                    id: p.id,
                    user_id: p.user_id || null,
                    participant: p.id,
                    nickname: p.nickname,
                    score: p.score || 0,
                    answers: normalizedAnswers,
                    correct: p.correct || 0,
                    total_question: p.current_question || 0,
                    accuracy: p.current_question > 0
                      ? ((p.correct || 0) / p.current_question * 100).toFixed(2)
                      : "0.00",
                    completion: calculatedDuration > 0 || (p.current_question || 0) > 0,
                    duration: calculatedDuration
                  }
                })

              console.log(`[SupabaseRoomManager] Syncing ${playersFromB.length} players and ${responsesForJsonb.length} responses to Supabase A...`)

              const { error: syncError } = await supabase
                .from('game_sessions')
                .update({
                  participants: participantsForJsonb,
                  responses: responsesForJsonb
                })
                .eq('game_pin', roomCode)

              if (syncError) {
                console.error('[SupabaseRoomManager] ❌ Error updating players sync in Supabase A:', syncError)
              } else {
                console.log('[SupabaseRoomManager] ✅ Telemetry successfully synced to Supabase A')
              }
            }
          } catch (syncError) {
            console.error('[SupabaseRoomManager] ❌ Error syncing players on game finish:', syncError)
          }
        })()
      }

      return true
    } catch (error) {
      console.error('[SupabaseRoomManager] Error updating game status:', error)
      return false
    }
  }

  async leaveRoom(roomCode: string, playerId: string, nickname?: string): Promise<boolean> {
    try {
      // 🔄 WRITE TO SUPABASE A (JSONB) - For Realtime updates to host
      const { data: sessionData } = await supabase
        .from('game_sessions')
        .select('participants')
        .eq('game_pin', roomCode)
        .single()

      if (sessionData) {
        const participants = Array.isArray(sessionData.participants)
          ? sessionData.participants.filter((p: any) => p.id !== playerId && (!nickname || p.nickname !== nickname))
          : []

        const { error } = await supabase
          .from('game_sessions')
          .update({ participants })
          .eq('game_pin', roomCode)

        if (error) {
          console.error('[SupabaseRoomManager] Error leaving room (JSONB):', error)
        }
      }

      // 🚀 ALSO REMOVE FROM SUPABASE B (Players DB)
      if (isPlayersSupabaseConfigured()) {
        try {
          await participantsApi.removeParticipant(roomCode, playerId, nickname)
          console.log(`[SupabaseRoomManager] Player ${playerId} (${nickname || ''}) removed from both databases`)
        } catch (error) {
          console.warn('[SupabaseRoomManager] Players DB remove failed (non-critical):', error)
        }
      }

      return true
    } catch (error) {
      console.error('[SupabaseRoomManager] Error leaving room:', error)
      return false
    }
  }

  async kickPlayer(roomCode: string, playerId: string, hostId: string): Promise<boolean> {
    try {
      console.log(`[SupabaseRoomManager] 👢 Kicking player ${playerId} from room ${roomCode}`)

      // 1. Remove from database (A & B) using existing leaveRoom logic
      const removed = await this.leaveRoom(roomCode, playerId)

      // 2. 🚀 REALTIME BROADCAST: Send kick signal directly on room-${roomCode} channel
      try {
        const roomChannel = supabase.channel(`room-${roomCode}`)
        await roomChannel.send({
          type: 'broadcast',
          event: 'player-kicked',
          payload: { playerId }
        })
        console.log(`[SupabaseRoomManager] 📡 Kick signal broadcasted on room-${roomCode} for player ${playerId}`)
      } catch (bcErr) {
        console.warn('[SupabaseRoomManager] Broadcast kick signal warning:', bcErr)
      }

      // Refresh local room cache
      await this.getRoom(roomCode)

      return removed
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in kickPlayer:', error)
      return false
    }
  }

  async isPlayerKicked(roomCode: string, nickname: string): Promise<boolean> {
    // Placeholder as we don't have kicked_players column yet
    return false
  }

  /**
   * Delete a room when host leaves
   * This will remove the session from both Supabase A and B
   * Players will be automatically kicked out when they detect room is null
   */
  async deleteRoom(roomCode: string, hostId: string): Promise<boolean> {
    try {
      console.log(`[SupabaseRoomManager] 🗑️ Host leaving - deleting room ${roomCode}`)

      // 🚀 SUPABASE B FIRST: Delete session and all participants
      if (isPlayersSupabaseConfigured()) {
        try {
          // Delete all participants first (foreign key constraint)
          await participantsApi.clearSession(roomCode)
          console.log(`[SupabaseRoomManager] ✅ Cleared participants from Supabase B`)

          // Delete session
          await sessionsApi.deleteSession(roomCode)
          console.log(`[SupabaseRoomManager] ✅ Deleted session from Supabase B`)
        } catch (error) {
          console.warn('[SupabaseRoomManager] Supabase B cleanup failed (non-critical):', error)
        }
      }

      // 🔄 DELETE FROM SUPABASE A (game_sessions)
      const { error } = await supabase
        .from('game_sessions')
        .delete()
        .eq('game_pin', roomCode)
        .eq('host_id', hostId)

      if (error) {
        console.error('[SupabaseRoomManager] Error deleting room from Supabase A:', error)
        return false
      }

      console.log(`[SupabaseRoomManager] ✅ Room ${roomCode} deleted successfully from all databases`)
      return true
    } catch (error) {
      console.error('[SupabaseRoomManager] Error deleting room:', error)
      return false
    }
  }

  async subscribe(roomCode: string, callback: (room: Room | null) => void) {
    // 1. Initialize callback registry for this roomCode
    if (!this.roomCallbacks.has(roomCode)) {
      this.roomCallbacks.set(roomCode, new Set())
    }
    const callbacks = this.roomCallbacks.get(roomCode)!
    callbacks.add(callback)

    // 2. If it is already subscribed, just trigger callback with current cached room data and exit
    if (callbacks.size > 1) {
      const cached = this.lastRoomData.get(roomCode)
      if (cached) {
        callback(cached)
      }
      // Return a unsubscribe function that only removes this callback
      return () => {
        callbacks.delete(callback)
        if (callbacks.size === 0) {
          this.roomCallbacks.delete(roomCode)
          const cleanup = this.activeUnsubscribers.get(roomCode)
          if (cleanup) {
            cleanup()
            this.activeUnsubscribers.delete(roomCode)
          }
          this.lastRoomData.delete(roomCode)
        }
      }
    }

    // 3. Otherwise, this is the FIRST subscriber. Do the initial fetch
    const initialRoom = await this.getRoom(roomCode)
    if (initialRoom) {
      this.lastRoomData.set(roomCode, initialRoom)
      // Notify all current registered callbacks
      callbacks.forEach(cb => cb(initialRoom))
    }

    // 4. Setup instant callback helper
    const instantCallback = (updatedRoom: Room | null) => {
      const lastRoom = this.lastRoomData.get(roomCode)
      const hasChanged = !lastRoom ||
        lastRoom.status !== updatedRoom?.status ||
        lastRoom.players?.length !== updatedRoom?.players?.length ||
        lastRoom.countdownStartTime !== updatedRoom?.countdownStartTime ||
        JSON.stringify(lastRoom.players?.map(p => p.id).sort()) !== JSON.stringify(updatedRoom?.players?.map(p => p.id).sort()) ||
        JSON.stringify(lastRoom.players?.map(p => ({
          id: p.id,
          quizScore: p.quizScore,
          questionsAnswered: p.questionsAnswered,
          memoryScore: p.memoryScore
        })).sort((a, b) => a.id.localeCompare(b.id))) !==
        JSON.stringify(updatedRoom?.players?.map(p => ({
          id: p.id,
          quizScore: p.quizScore,
          questionsAnswered: p.questionsAnswered,
          memoryScore: p.memoryScore
        })).sort((a, b) => a.id.localeCompare(b.id)))

      if (hasChanged) {
        if (updatedRoom) {
          this.lastRoomData.set(roomCode, updatedRoom)
        } else {
          this.lastRoomData.delete(roomCode)
          // Clear sessionStorage cache when room is deleted
          if (typeof window !== 'undefined') {
            try {
              const stored = sessionStorage.getItem('mq_cached_room')
              if (stored) {
                const parsed = JSON.parse(stored)
                if (parsed?.code === roomCode) {
                  sessionStorage.removeItem('mq_cached_room')
                }
              }
            } catch { /* ignore */ }
          }
        }
        // Notify all registered callbacks — including null when room is deleted
        const activeCallbacks = this.roomCallbacks.get(roomCode)
        if (activeCallbacks) {
          activeCallbacks.forEach(cb => cb(updatedRoom ?? null))
        }
      }
    }

    // 5. Setup subscriptions
    const roomSubscription = supabase
      .channel(`room-${roomCode}`)
      .on('postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_sessions',
          filter: `game_pin=eq.${roomCode}`
        },
        async (payload) => {
          try {
            // 🚀 Always fetch fresh room data (including updated players list) on DB changes
            // When room is deleted, getRoom() returns null — propagate to callbacks
            const updatedRoom = await this.getRoom(roomCode)
            instantCallback(updatedRoom)
          } catch (err) {
            console.error('[SupabaseRoomManager] Error handling session update:', err)
          }
        }
      )
      .on('broadcast', { event: 'player-kicked' }, (payload) => {
        console.log('[SupabaseRoomManager] 👢 Realtime Kick Signal received:', payload)
        const kickEvent = new CustomEvent(`kick-detected-${roomCode}`, {
          detail: { playerId: payload.payload.playerId }
        })
        window.dispatchEvent(kickEvent)
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.connectionStatus = true
        } else if (status === 'CHANNEL_ERROR') {
          console.error('[SupabaseRoomManager] ❌ Subscription error:', roomCode)
          this.connectionStatus = false
        } else if (status === 'CLOSED') {
          console.warn('[SupabaseRoomManager] ⚠️ Subscription closed:', roomCode)
          this.connectionStatus = false
        }
      })

    this.subscriptions.set(roomCode, roomSubscription)

    let sessionsUnsubscribe: (() => void) | null = null
    if (isPlayersSupabaseConfigured()) {
      sessionsUnsubscribe = sessionsApi.subscribeToSession(
        roomCode,
        async (session) => {
          try {
            const lastRoom = this.lastRoomData.get(roomCode)
            if (lastRoom && session) {
              const updatedRoom: Room = {
                ...lastRoom,
                status: this.mapSessionStatusToRoomStatus(session.status, session.countdown_started_at, session.started_at),
                countdownStartTime: session.countdown_started_at || undefined,
                startedAt: session.started_at || undefined,
                gameStarted: session.status !== 'waiting'
              }
              instantCallback(updatedRoom)
            } else {
              const updatedRoom = await this.getRoom(roomCode)
              instantCallback(updatedRoom)
            }
          } catch (err) {
            console.error('[SupabaseRoomManager] Error on session update:', err)
          }
        }
      )
    }

    let playersUnsubscribe: (() => void) | null = null
    if (isPlayersSupabaseConfigured()) {
      playersUnsubscribe = participantsApi.subscribeToParticipants(
        roomCode,
        async (participants) => {
          try {
            const lastRoom = this.lastRoomData.get(roomCode)
            if (lastRoom) {
              const updatedPlayers = participants.map(p => this._convertParticipantToPlayer(p))
              const updatedRoom: Room = {
                ...lastRoom,
                players: updatedPlayers
              }
              instantCallback(updatedRoom)
            } else {
              const updatedRoom = await this.getRoom(roomCode)
              if (updatedRoom) {
                instantCallback(updatedRoom)
              }
            }
          } catch (err) {
            console.error('[SupabaseRoomManager] Error on players update:', err)
          }
        }
      )
    }

    // Save the cleanup function for this roomCode
    const cleanup = () => {
      const timer = this.debounceTimers.get(roomCode)
      if (timer) {
        clearTimeout(timer)
        this.debounceTimers.delete(roomCode)
      }

      roomSubscription.unsubscribe()
      this.subscriptions.delete(roomCode)

      if (sessionsUnsubscribe) {
        sessionsUnsubscribe()
      }
      if (playersUnsubscribe) {
        playersUnsubscribe()
      }
    }
    this.activeUnsubscribers.set(roomCode, cleanup)

    // Return the unsubscribe function for this specific subscriber
    return () => {
      callbacks.delete(callback)
      if (callbacks.size === 0) {
        this.roomCallbacks.delete(roomCode)
        const cleanupFn = this.activeUnsubscribers.get(roomCode)
        if (cleanupFn) {
          cleanupFn()
          this.activeUnsubscribers.delete(roomCode)
        }
        this.lastRoomData.delete(roomCode)
      }
    }
  }

  isChannelConnected(): boolean {
    return this.connectionStatus
  }

  cleanup() {
    // Clear all debounce timers
    this.debounceTimers.forEach(timer => {
      clearTimeout(timer)
    })
    this.debounceTimers.clear()

    // Clear cached room data
    this.lastRoomData.clear()

    // Unsubscribe from all channels
    this.subscriptions.forEach(subscription => {
      subscription.unsubscribe()
    })
    this.subscriptions.clear()
    this.listeners.clear()
  }

  // Update detailed game progress
  async updateGameProgress(
    roomCode: string,
    playerId: string,
    progress: {
      currentQuestion?: number
      correctAnswers?: number
      quizScore?: number
      questionsAnswered?: number
      memoryProgress?: {
        correct_matches: number
        last_updated: string
      }
      phase?: string
    }
  ): Promise<boolean> {
    try {
      // Get current game session (JSONB sync)
      const { data: sessionData, error: sessionError } = await supabase
        .from('game_sessions')
        .select('participants')
        .eq('game_pin', roomCode)
        .single()

      if (sessionError || !sessionData) {
        console.error('[SupabaseRoomManager] Game session not found:', roomCode)
        return false
      }

      // Update participant in array
      const participants = Array.isArray(sessionData.participants) ? [...sessionData.participants] : []
      const playerIndex = participants.findIndex((p: any) => p.id === playerId)

      if (playerIndex === -1) {
        console.error('[SupabaseRoomManager] Player not found:', playerId)
        return false
      }

      // Update player progress (monotonic - never decrease)
      const currentPlayer = participants[playerIndex]
      let hasChanged = false

      // OPTIMIZATION: Delta Updates - Only update if values actually changed
      // Note: While Supabase uses JSON (not Protobuf), this logic minimizes data transfer
      // by preventing redundant writes, achieving the same goal of bandwidth conservation.

      if (progress.quizScore !== undefined) {
        const newScore = Math.max(currentPlayer.score || currentPlayer.quiz_score || 0, progress.quizScore)
        if (newScore !== (currentPlayer.score || currentPlayer.quiz_score || 0)) {
          currentPlayer.score = newScore
          hasChanged = true
        }
      }

      if (progress.questionsAnswered !== undefined) {
        const newAnswered = Math.max(currentPlayer.current_question || currentPlayer.questions_answered || 0, progress.questionsAnswered)
        if (newAnswered !== (currentPlayer.current_question || currentPlayer.questions_answered || 0)) {
          currentPlayer.current_question = newAnswered
          hasChanged = true
        }
      }

      if (progress.memoryProgress !== undefined) {
        // Deep compare for object
        if (JSON.stringify(currentPlayer.memory_progress) !== JSON.stringify(progress.memoryProgress)) {
          currentPlayer.memory_progress = progress.memoryProgress
          hasChanged = true
        }
      }

      if (progress.phase !== undefined) {
        if (currentPlayer.phase !== progress.phase) {
          currentPlayer.phase = progress.phase
          hasChanged = true
        }
      }

      if (!hasChanged) {
        // No changes needed, skip database write
        return true
      }

      currentPlayer.last_active = new Date().toISOString()
      participants[playerIndex] = currentPlayer

      // Update game session
      const { error: updateError } = await supabase
        .from('game_sessions')
        .update({ participants })
        .eq('game_pin', roomCode)

      if (updateError) {
        console.error('[SupabaseRoomManager] Error updating game progress:', updateError)
        return false
      }

      return true
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in updateGameProgress:', error)
      return false
    }
  }

  // Get player game progress
  async getPlayerGameProgress(roomCode: string, playerId: string): Promise<any> {
    try {
      const { data: sessionData, error } = await supabase
        .from('game_sessions')
        .select('participants')
        .eq('game_pin', roomCode)
        .single()

      if (error || !sessionData) {
        console.error('[SupabaseRoomManager] Error getting player game progress:', error)
        return null
      }

      const participants = Array.isArray(sessionData.participants) ? sessionData.participants : []
      const player = participants.find((p: any) => p.id === playerId)

      if (!player) {
        return null
      }

      return {
        quiz_score: player.score || player.quiz_score || 0,
        questions_answered: player.current_question || player.questions_answered || 0,
        correct_answers: player.correct || player.correct_answers || 0
      }
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in getPlayerGameProgress:', error)
      return null
    }
  }
}

export const supabaseRoomManager = new SupabaseRoomManager()
