import { supabase, isSupabaseConfigured } from './supabase'
import { participantsApi, sessionsApi, isPlayersSupabaseConfigured, GameParticipant } from './supabase-players'
import { getAnsweredQuestionCount, hasCompletedAllQuizQuestions } from './player-quiz-progress'
import { getServerNow } from './server-time'
import { getRandomAvatar } from './avatar-utils'

export interface Player {
  id: string
  user_id?: string
  profile_id?: string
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

  private mapSessionStatusToRoomStatus(sessionStatus: string, countdownStartedAt?: string | null, _startedAt?: string | null): Room["status"] {
    if (sessionStatus === 'finished') {
      return 'finished'
    }

    if (sessionStatus === 'active') {
      return 'quiz'
    }

    if (sessionStatus === 'waiting') {
      if (countdownStartedAt && countdownStartedAt !== 'null') {
        return 'countdown'
      }
      return 'waiting'
    }

    if (sessionStatus === 'countdown') {
      return 'countdown'
    }

    return 'waiting'
  }

  async createRoom(hostId: string, settings: Room["settings"], quizId: string, quizTitle: string): Promise<Room | null> {
    try {
      if (!isSupabaseConfigured() && !isPlayersSupabaseConfigured()) {
        console.warn('[SupabaseRoomManager] Supabase not configured, returning null')
        return null
      }

      if (typeof window !== 'undefined') {
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostId, settings, quizId, quizTitle }),
        })

        const payload = await res.json().catch(() => null)
        if (!res.ok || !payload?.success || !payload?.room) {
          console.error('[SupabaseRoomManager] Server-side createRoom failed:', payload?.error || res.statusText)
          return null
        }

        const createdRoom = payload.room as Room
        this.setCachedRoom(createdRoom.code, createdRoom)
        return createdRoom
      }

      const roomCode = this.generateRoomCode()

      const { data: quizData } = await supabase
        .from('quizzes')
        .select('title, description, category, language, image_url, questions')
        .eq('id', quizId)
        .maybeSingle()

      const originalQuestions = Array.isArray(quizData?.questions) ? quizData.questions : []
      const shuffle = (array: any[]) => {
        const newArray = [...array]
        for (let i = newArray.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[newArray[i], newArray[j]] = [newArray[j], newArray[i]]
        }
        return newArray
      }

      const requestedCount = settings.questionCount === 0 ? originalQuestions.length : settings.questionCount
      const targetCount = Math.min(requestedCount, originalQuestions.length)
      const sessionQuestions = originalQuestions.length > 0
        ? shuffle(originalQuestions).slice(0, targetCount)
        : []

      const sessionB = await sessionsApi.createSession({
        game_pin: roomCode,
        host_id: hostId,
        quiz_id: quizId || '',
        settings: { questionCount: targetCount, totalTimeLimit: settings.totalTimeLimit },
        questions: sessionQuestions,
        difficulty: (settings.gameMode || 'easy') as 'easy' | 'medium' | 'hard',
      })

      if (!sessionB) {
        console.error('[SupabaseRoomManager] Failed to create game session in Supabase B')
        return null
      }

      const room: Room = {
        code: roomCode,
        hostId,
        players: [],
        settings,
        status: 'waiting',
        createdAt: sessionB.created_at || new Date().toISOString(),
        startedAt: undefined,
        gameStarted: false,
        quizId,
        quizTitle,
        questions: [],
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
      id: p.id,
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
      finishedAt: p.finished_at || undefined,
    }
  }

  setCachedRoom(roomCode: string, room: Room) {
    if (!roomCode || !room) return
    const code = roomCode.trim().toUpperCase()
    this.lastRoomData.set(code, room)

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
            user_id: p.user_id,
            nickname: p.nickname,
            avatar: p.avatar,
            joinedAt: p.joinedAt,
            isReady: p.isReady,
            isHost: p.isHost,
            quizScore: p.quizScore || 0,
            correctAnswers: p.correctAnswers ?? 0,
            questionsAnswered: p.questionsAnswered || 0,
            memoryScore: p.memoryScore || 0,
            phase: p.phase,
          })),
          createdAt: room.createdAt || new Date().toISOString(),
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

    const memoryRoom = this.lastRoomData.get(code)
    if (memoryRoom) {
      return memoryRoom
    }

    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('mq_cached_room')
        if (stored) {
          const parsed = JSON.parse(stored)
          if (parsed && parsed.code === code) {
            this.lastRoomData.set(code, parsed as Room)
            return parsed as Room
          } else {
            sessionStorage.removeItem('mq_cached_room')
          }
        }
      } catch (err) {
        console.warn('[SupabaseRoomManager] Error reading sessionStorage:', err)
      }
    }

    return null
  }

  async getRoom(roomCode: string): Promise<Room | null> {
    try {
      if (!isSupabaseConfigured() && !isPlayersSupabaseConfigured()) {
        console.warn('[SupabaseRoomManager] Supabase not configured, returning null')
        return null
      }

      let sessionB: any = null
      let playersFromB: GameParticipant[] = []
      let sessionDataA: any = null

      try {
        const [sessionFromB, sessionResultA] = await Promise.all([
          isPlayersSupabaseConfigured() ? sessionsApi.getSession(roomCode) : Promise.resolve(null),
          isSupabaseConfigured()
            ? supabase
                .from('game_sessions')
                .select('id, game_pin, quiz_id, status, question_limit, total_time_minutes, created_at, started_at, ended_at, countdown_started_at, host_id, difficulty, competition_id, allowed_user_ids, participants, quiz_detail')
                .eq('game_pin', roomCode)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        ])

        sessionB = sessionFromB
        sessionDataA = sessionResultA?.data || null

        if (isPlayersSupabaseConfigured() && sessionB?.id) {
          playersFromB = await participantsApi.getParticipantsBySessionId(sessionB.id)
        }
      } catch (err) {
        console.warn('[SupabaseRoomManager] Error during parallel fetch:', err)
        if (!sessionDataA && isSupabaseConfigured()) {
          const { data } = await supabase
            .from('game_sessions')
            .select('id, game_pin, quiz_id, status, question_limit, total_time_minutes, created_at, started_at, ended_at, countdown_started_at, host_id, difficulty, competition_id, allowed_user_ids, participants, quiz_detail')
            .eq('game_pin', roomCode)
            .maybeSingle()
          sessionDataA = data
        }
      }

      const sessionData = sessionB || sessionDataA
      if (!sessionData) {
        return null
      }

      let players: Player[] = []
      const playerMap = new Map<string, Player>()
      const cachedRoom = this.lastRoomData.get(roomCode) || this.getCachedRoom(roomCode)

      if (playersFromB && playersFromB.length > 0) {
        playersFromB.forEach((p: GameParticipant) => {
          const key = p.id
          if (!key) return

          const playerObj = this._convertParticipantToPlayer(p)
          if (cachedRoom && cachedRoom.players) {
            const cachedPlayer = cachedRoom.players.find(cp => cp.id === key)
            if (cachedPlayer && cachedPlayer.phase && !playerObj.phase) {
              playerObj.phase = cachedPlayer.phase
            }
          }

          playerMap.set(key, playerObj)
        })
      }

      if (playersFromB.length === 0) {
        const participantsA = Array.isArray(sessionDataA?.participants) ? sessionDataA.participants : []
        participantsA.forEach((p: any) => {
          const key = p.id
          if (key && !playerMap.has(key)) {
            const answerCount = Array.isArray(p.answers) ? p.answers.length : 0
            const questionsAnswered = Math.max(answerCount, p.questions_answered ?? p.current_question ?? 0)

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
              correctAnswers: p.correct ?? p.correct_answers ?? 0,
              questionsAnswered,
              memoryScore: p.memory_score || 0,
              phase: preservedPhase,
            })
          }
        })
      }

      players = Array.from(playerMap.values()).filter((p) => !p || !p.isHost)

      const quizTitle = sessionDataA?.quiz_detail?.title || sessionData?.quiz_title || cachedRoom?.quizTitle || ''
      const gameMode = sessionData?.difficulty || sessionDataA?.quiz_detail?.gameMode || 'easy'
      const questionLimit = sessionB
        ? sessionB.question_limit
        : (sessionDataA?.question_limit === 'all' ? 0 : parseInt(sessionDataA?.question_limit || '0', 10))
      const timeLimit = sessionB ? (sessionB.total_time_minutes || 5) : (sessionDataA?.total_time_minutes || 30)

      const roomResult: Room = {
        code: roomCode,
        hostId: sessionData.host_id || '',
        players,
        settings: {
          questionCount: questionLimit,
          totalTimeLimit: timeLimit,
          gameMode,
        },
        status: this.mapSessionStatusToRoomStatus(sessionData.status, sessionData.countdown_started_at, sessionData.started_at),
        createdAt: sessionData.created_at,
        startedAt: sessionData.started_at || undefined,
        gameStarted: sessionData.status !== 'waiting' && sessionData.status !== null,
        countdownStartTime: sessionData.countdown_started_at || undefined,
        countdownDuration: 10,
        quizId: sessionData.quiz_id || undefined,
        quizTitle,
        questions: [],
        competitionId: sessionData.competition_id || undefined,
        allowedUserIds: sessionData.allowed_user_ids || undefined,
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
      const apiRes = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player, userId }),
      })
      const apiData = await apiRes.json().catch(() => null)
      if (apiRes.ok && apiData?.success) {
        await this.getRoom(roomCode)
        return true
      }

      if (apiRes.status === 400 || apiRes.status === 404) {
        return false
      }

      return false
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in joinRoom:', error)
      return false
    }
  }

  async rejoinRoom(roomCode: string, player: Omit<Player, "joinedAt" | "isReady" | "isHost">, userId?: string): Promise<boolean> {
    try {
      const apiRes = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player, userId }),
      })
      const apiData = await apiRes.json().catch(() => null)
      if (apiRes.ok && apiData?.success) {
        await this.getRoom(roomCode)
        return true
      }

      return false
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in rejoinRoom:', error)
      return false
    }
  }

  updateLocalPlayerProgress(roomCode: string, playerId: string, updateData: {
    nickname?: string
    quizScore?: number
    questionsAnswered?: number
    currentQuestion?: number
    correctAnswers?: number
    answers?: any[]
    phase?: string
  }) {
    const lastRoom = this.lastRoomData.get(roomCode)
    if (lastRoom && lastRoom.players) {
      let hasChanges = false
      const updatedPlayers = lastRoom.players.map(p => {
        const isMatchById = p.id === playerId
        const isMatchByNickname = updateData.nickname && (p.nickname.trim().toLowerCase() === updateData.nickname.trim().toLowerCase())

        if (isMatchById || isMatchByNickname) {
          hasChanges = true
          return {
            ...p,
            quizScore: updateData.quizScore !== undefined ? Math.max(p.quizScore || 0, updateData.quizScore) : p.quizScore,
            questionsAnswered: updateData.questionsAnswered !== undefined ? Math.max(p.questionsAnswered || 0, updateData.questionsAnswered) : p.questionsAnswered,
            currentQuestion: updateData.currentQuestion !== undefined ? Math.max(p.currentQuestion || 0, updateData.currentQuestion) : p.currentQuestion,
            correctAnswers: updateData.correctAnswers !== undefined ? Math.max(p.correctAnswers || 0, updateData.correctAnswers) : p.correctAnswers,
            answers: updateData.answers !== undefined ? updateData.answers : p.answers,
            phase: updateData.phase !== undefined ? updateData.phase : p.phase,
          }
        }
        return p
      })

      if (!hasChanges && updateData.nickname) {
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
          phase: updateData.phase,
        })
        hasChanges = true
      }

      if (hasChanges) {
        const updatedRoom: Room = { ...lastRoom, players: updatedPlayers }
        this.lastRoomData.set(roomCode, updatedRoom)

        const activeCallbacks = this.roomCallbacks.get(roomCode)
        if (activeCallbacks) {
          activeCallbacks.forEach(cb => {
            try { cb(updatedRoom) } catch (e) { console.error('Subscription error', e) }
          })
        }
      }
    } else if (lastRoom) {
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
        phase: updateData.phase,
      }
      const updatedRoom: Room = { ...lastRoom, players: [newPlayer] }
      this.lastRoomData.set(roomCode, updatedRoom)

      const activeCallbacks = this.roomCallbacks.get(roomCode)
      if (activeCallbacks) {
        activeCallbacks.forEach(cb => {
          try { cb(updatedRoom) } catch (e) { console.error('Subscription error', e) }
        })
      }
    }
  }

  async updatePlayerScore(roomCode: string, playerId: string, quizScore?: number, questionsAnswered?: number, currentQuestion?: number, correctAnswers?: number): Promise<boolean> {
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
        if (success) return true
      } catch (error) {
        console.warn('[SupabaseRoomManager] Players DB update failed:', error)
      }
    }
    return false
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
        return await participantsApi.markFinished(
          roomCode,
          playerId,
          quizScore as number,
          questionsAnswered,
          correctAnswers,
          forcedDurationSeconds
        )
      } catch (error) {
        console.warn('[SupabaseRoomManager] Players DB markFinished failed:', error)
      }
    }
    return false
  }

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

  private async finalizeIncompleteQuizPlayers(roomCode: string): Promise<void> {
    if (!isPlayersSupabaseConfigured()) return

    try {
      const room = await this.getRoom(roomCode)
      if (!room?.players?.length) return

      const totalQuestions =
        (room.questions && room.questions.length > 0)
          ? room.questions.length
          : (room.settings?.questionCount || 10)

      const incomplete = room.players.filter((p) => {
        if (getAnsweredQuestionCount(p) >= totalQuestions) return false
        if (p.finishedAt) return false
        return true
      })

      if (incomplete.length === 0) return

      const session = await sessionsApi.getSession(roomCode)
      const rawStart = session?.started_at || room.startedAt || null
      let startMs = rawStart ? new Date(rawStart).getTime() : 0

      if (startMs <= 0 && session?.countdown_started_at) {
        const countStartMs = new Date(session.countdown_started_at).getTime()
        const countDurationMs = (session.countdown_duration_seconds || 10) * 1000
        startMs = countStartMs + countDurationMs
      }

      const forcedDurationSeconds = startMs > 0
        ? Math.max(1, Math.floor((getServerNow() - startMs) / 1000))
        : 1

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

  async startCountdown(roomCode: string, _hostId: string, duration: number = 10): Promise<boolean> {
    try {
      return await sessionsApi.startCountdown(roomCode, duration)
    } catch (error) {
      console.error('[SupabaseRoomManager] Error starting countdown:', error)
      return false
    }
  }

  async startGame(roomCode: string, _hostId: string): Promise<boolean> {
    try {
      return await sessionsApi.updateStatus(roomCode, 'active')
    } catch (error) {
      console.error('[SupabaseRoomManager] Error starting game:', error)
      return false
    }
  }

  async updateGameStatus(roomCode: string, status: Room["status"]): Promise<boolean> {
    try {
      let dbStatus: 'waiting' | 'active' | 'finished' = 'waiting'
      if (status === 'quiz' || status === 'memory') dbStatus = 'active'
      if (status === 'finished') dbStatus = 'finished'

      const updated = await sessionsApi.updateStatus(roomCode, dbStatus)
      if (!updated) {
        console.error('[SupabaseRoomManager] ❌ Failed to update status via API')
        return false
      }

      if (status === 'finished') {
        try {
          await this.finalizeIncompleteQuizPlayers(roomCode)
        } catch (e) {
          console.error('[SupabaseRoomManager] Error finalizing incomplete players:', e)
        }

        if (isPlayersSupabaseConfigured() && typeof window !== 'undefined') {
          try {
            const playersFromB = await participantsApi.getParticipants(roomCode)
            const session = await sessionsApi.getSession(roomCode)
            const gameStartTime = session?.started_at ? new Date(session.started_at).getTime() : 0
            const sessionQuestionLimit = session?.question_limit || (Array.isArray(session?.current_questions) ? session.current_questions.length : 0)

            if (playersFromB.length > 0) {
              const participantsForJsonb = playersFromB.map(p => {
                const totalQ = sessionQuestionLimit || p.current_question || 0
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
                    accuracy: totalQ > 0 ? ((correctCount / totalQ) * 100).toFixed(2) : "0.00",
                  }
                })

                const responsesForJsonb = playersFromB.map((p, index) => {
                  const calculatedDuration = participantsForJsonb[index].duration
                  const normalizedAnswers = Array.isArray(p.answers)
                    ? p.answers
                        .filter((a: any) => a && a.question_id !== undefined && a.answer_id !== undefined)
                        .map((a: any) => ({
                          id: a.id,
                          correct: !!a.correct,
                          answer_id: a.answer_id ?? null,
                          question_id: a.question_id ?? null,
                          timestamp: a.timestamp,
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
                    total_question: participantsForJsonb[index].total_question,
                    accuracy: participantsForJsonb[index].accuracy,
                    completion: calculatedDuration > 0 || (p.current_question || 0) > 0,
                    duration: calculatedDuration,
                  }
                })

                await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'sync_results',
                    participants: participantsForJsonb,
                    responses: responsesForJsonb,
                    startedAt: session?.started_at || undefined,
                  }),
                })
              }
            } catch (syncError) {
              console.warn('[SupabaseRoomManager] Results sync warning:', syncError)
            }
        }
      }

      return true
    } catch (error) {
      console.error('[SupabaseRoomManager] Error updating game status:', error)
      return false
    }
  }

  async leaveRoom(roomCode: string, playerId: string, nickname?: string): Promise<boolean> {
    try {
      if (isPlayersSupabaseConfigured()) {
        return await participantsApi.removeParticipant(roomCode, playerId, nickname)
      }
      return true
    } catch (error) {
      console.error('[SupabaseRoomManager] Error leaving room:', error)
      return false
    }
  }

  async kickPlayer(roomCode: string, playerId: string, _hostId: string): Promise<boolean> {
    try {
      const removed = await this.leaveRoom(roomCode, playerId)

      try {
        const roomChannel = supabase.channel(`room-${roomCode}`)
        await roomChannel.send({
          type: 'broadcast',
          event: 'player-kicked',
          payload: { playerId },
        })
      } catch (bcErr) {
        console.warn('[SupabaseRoomManager] Broadcast kick signal warning:', bcErr)
      }

      await this.getRoom(roomCode)
      return removed
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in kickPlayer:', error)
      return false
    }
  }

  async isPlayerKicked(_roomCode: string, _nickname: string): Promise<boolean> {
    return false
  }

  async deleteRoom(roomCode: string, _hostId: string): Promise<boolean> {
    try {
      if (typeof window !== 'undefined') {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
          method: 'DELETE',
        })
        return res.ok
      }

      if (isPlayersSupabaseConfigured()) {
        await participantsApi.clearSession(roomCode)
        return await sessionsApi.deleteSession(roomCode)
      }
      return true
    } catch (error) {
      console.error('[SupabaseRoomManager] Error deleting room:', error)
      return false
    }
  }

  async subscribe(roomCode: string, callback: (room: Room | null) => void) {
    if (!this.roomCallbacks.has(roomCode)) {
      this.roomCallbacks.set(roomCode, new Set())
    }
    const callbacks = this.roomCallbacks.get(roomCode)!
    callbacks.add(callback)

    if (callbacks.size > 1) {
      const cached = this.lastRoomData.get(roomCode)
      if (cached) {
        callback(cached)
      }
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

    const initialRoom = await this.getRoom(roomCode)
    if (initialRoom) {
      this.lastRoomData.set(roomCode, initialRoom)
      callbacks.forEach(cb => cb(initialRoom))
    }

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
          memoryScore: p.memoryScore,
        })).sort((a, b) => a.id.localeCompare(b.id))) !==
        JSON.stringify(updatedRoom?.players?.map(p => ({
          id: p.id,
          quizScore: p.quizScore,
          questionsAnswered: p.questionsAnswered,
          memoryScore: p.memoryScore,
        })).sort((a, b) => a.id.localeCompare(b.id)))

      if (hasChanged) {
        if (updatedRoom) {
          this.lastRoomData.set(roomCode, updatedRoom)
        } else {
          this.lastRoomData.delete(roomCode)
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
        const activeCallbacks = this.roomCallbacks.get(roomCode)
        if (activeCallbacks) {
          activeCallbacks.forEach(cb => cb(updatedRoom ?? null))
        }
      }
    }

    const roomSubscription = supabase
      .channel(`room-${roomCode}`)
      .on('postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'game_sessions',
          filter: `game_pin=eq.${roomCode}`,
        },
        async () => {
          try {
            const updatedRoom = await this.getRoom(roomCode)
            instantCallback(updatedRoom)
          } catch (err) {
            console.error('[SupabaseRoomManager] Error handling session update:', err)
          }
        }
      )
      .on('broadcast', { event: 'player-kicked' }, (payload) => {
        const kickEvent = new CustomEvent(`kick-detected-${roomCode}`, {
          detail: { playerId: payload.payload.playerId },
        })
        window.dispatchEvent(kickEvent)
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.connectionStatus = true
        } else if (status === 'CHANNEL_ERROR' || status === 'CLOSED') {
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
                gameStarted: session.status !== 'waiting',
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
              const updatedRoom: Room = { ...lastRoom, players: updatedPlayers }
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

    const cleanup = () => {
      const timer = this.debounceTimers.get(roomCode)
      if (timer) {
        clearTimeout(timer)
        this.debounceTimers.delete(roomCode)
      }

      roomSubscription.unsubscribe()
      this.subscriptions.delete(roomCode)

      if (sessionsUnsubscribe) sessionsUnsubscribe()
      if (playersUnsubscribe) playersUnsubscribe()
    }
    this.activeUnsubscribers.set(roomCode, cleanup)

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
    this.debounceTimers.forEach(timer => clearTimeout(timer))
    this.debounceTimers.clear()
    this.lastRoomData.clear()
    this.subscriptions.forEach(subscription => subscription.unsubscribe())
    this.subscriptions.clear()
    this.listeners.clear()
  }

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
    this.updateLocalPlayerProgress(roomCode, playerId, {
      quizScore: progress.quizScore,
      questionsAnswered: progress.questionsAnswered,
      currentQuestion: progress.currentQuestion,
      correctAnswers: progress.correctAnswers,
      phase: progress.phase,
    })
    return true
  }

  async getPlayerGameProgress(roomCode: string, playerId: string): Promise<any> {
    try {
      if (isPlayersSupabaseConfigured()) {
        const participant = await participantsApi.getParticipant(roomCode, playerId)
        if (participant) {
          return {
            quiz_score: participant.score || 0,
            questions_answered: participant.current_question || 0,
            correct_answers: participant.correct || 0,
          }
        }
      }

      const { data: sessionData, error } = await supabase
        .from('game_sessions')
        .select('participants')
        .eq('game_pin', roomCode)
        .maybeSingle()

      if (error || !sessionData) {
        return null
      }

      const participants = Array.isArray(sessionData.participants) ? sessionData.participants : []
      const player = participants.find((p: any) => p.id === playerId)

      if (!player) return null

      return {
        quiz_score: player.score || player.quiz_score || 0,
        questions_answered: player.current_question || player.questions_answered || 0,
        correct_answers: player.correct || player.correct_answers || 0,
      }
    } catch (error) {
      console.error('[SupabaseRoomManager] Error in getPlayerGameProgress:', error)
      return null
    }
  }
}

export const supabaseRoomManager = new SupabaseRoomManager()
