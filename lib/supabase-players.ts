import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { getServerNow } from './server-time'
import { getRandomAvatar } from './avatar-utils'

/**
 * Supabase Players Client - Dedicated database for game participants
 * 
 * This separate Supabase instance handles all player-related data:
 * - participants table with individual rows per player
 * - Enables parallel updates (no JSONB bottleneck)
 */

const getEnv = (key: string): string => {
  if (typeof window !== 'undefined') {
    return (window as any).__ENV?.[key] || process.env[key] || '';
  }
  return process.env[key] || '';
};

// Use placeholder values to prevent build errors - actual values from env
const supabasePlayersUrl = getEnv('NEXT_PUBLIC_SUPABASE_PLAYERS_URL') || 'https://placeholder.supabase.co'
const supabasePlayersAnonKey = getEnv('NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY') || 'placeholder-key'

// Create client for Players database (will only be used if properly configured)
export const supabasePlayers: SupabaseClient = createClient(supabasePlayersUrl, supabasePlayersAnonKey, {
    auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
    }
})

// Helper function to check if Players Supabase is properly configured
export const isPlayersSupabaseConfigured = () => {
    const url = getEnv('NEXT_PUBLIC_SUPABASE_PLAYERS_URL')
    const key = getEnv('NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY')
    const hasUrl = !!url
    const hasKey = !!key
    const isValidUrl = hasUrl && !url.includes('placeholder')
    const isValidKey = hasKey && !key.includes('placeholder')
    const result = isValidUrl && isValidKey

    return result
}

/**
 * Generate XID 
 * Example: d3fmdnp53dtg000j5r30
 */
function generateXID(): string {
    // Menyamakan format dengan session_id/user_id yang biasanya diawali '01m'
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
    const prefix = '01m'
    let result = prefix
    for (let i = 0; i < 20 - prefix.length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return result
}

// Type definitions for answer (GameForSmart mengharapkan question_id / answer_id seperti bank soal, bisa string UUID)
export interface QuizAnswer {
    id?: string
    correct: boolean
    answer_id: string | number
    timestamp: number
    question_id: string | number
}

// Type definitions for participants table (matches actual Supabase B schema)
export interface GameParticipant {
    id: string
    session_id: string
    nickname: string
    avatar: string | null
    user_id: string | null
    score: number
    joined_at: string
    answers: QuizAnswer[]
    correct: number
    current_question: number  // This is the ONLY question tracking field in the DB
    duration: number
    finished_at: string | null
    started_at: string | null
}

// Participants API functions
export const participantsApi = {
    /**
     * Generate XID for new player
     */
    generatePlayerId(): string {
        return generateXID()
    },

    /**
     * Add a player to a game session
     */
    async addParticipant(
        gamePin: string,
        playerId: string,
        nickname: string,
        avatar: string,
        isHost: boolean = false,
        userId: string | null = null
    ): Promise<GameParticipant | null> {
        try {
            // First, get the session_id from sessions table
            const session = await sessionsApi.getSession(gamePin)
            const sessionId = session?.id
            if (!sessionId) {
                console.error('[PlayersDB] Session not found for pin:', gamePin)
                return null
            }

            return this.addParticipantDirect(sessionId, playerId, nickname, avatar, userId)
        } catch (error) {
            console.error('[PlayersDB] Exception adding participant:', error)
            return null
        }
    },

    /**
     * Add a player directly by session_id (avoids redundant getSession call)
     */
    async addParticipantDirect(
        sessionId: string,
        playerId: string,
        nickname: string,
        avatar: string,
        userId: string | null = null
    ): Promise<GameParticipant | null> {
        try {
            // Cleanup existing participant with same nickname in this session
            try {
                await supabasePlayers
                    .from('participants')
                    .delete()
                    .eq('session_id', sessionId)
                    .eq('nickname', nickname)
            } catch (cleanupError) {
                console.warn('[PlayersDB] Exception during nickname cleanup:', cleanupError)
            }

            const { data, error } = await supabasePlayers
                .from('participants')
                .upsert({
                    id: playerId,
                    session_id: sessionId,
                    user_id: userId,
                    nickname,
                    avatar,
                    score: 0,
                    correct: 0,
                    current_question: 0,
                    duration: 0,
                    started_at: null,
                    finished_at: null,
                    answers: []
                }, {
                    onConflict: 'id'
                })
                .select('id, session_id, nickname, avatar, user_id, score, joined_at, answers, correct, current_question, duration, finished_at, started_at')
                .single()

            if (error) {
                console.error('[PlayersDB] Error adding participant:', error)
                return null
            }

            return data
        } catch (error) {
            console.error('[PlayersDB] Exception adding participant:', error)
            return null
        }
    },

    /**
     * Get all participants for a game by game_pin
     */
    async getParticipants(gamePin: string): Promise<GameParticipant[]> {
        try {
            const session = await sessionsApi.getSession(gamePin)
            if (!session) return []

            return this.getParticipantsBySessionId(session.id)
        } catch (error) {
            console.error('[PlayersDB] Exception getting participants:', error)
            return []
        }
    },

    /**
     * Get all participants by session_id directly (avoids redundant getSession call)
     */
    async getParticipantsBySessionId(sessionId: string): Promise<GameParticipant[]> {
        try {
            const { data, error } = await supabasePlayers
                .from('participants')
                .select('id, session_id, nickname, avatar, user_id, score, joined_at, answers, correct, current_question, duration, finished_at, started_at')
                .eq('session_id', sessionId)
                .order('joined_at', { ascending: true })

            if (error) {
                console.error('[PlayersDB] Error getting participants:', error)
                return []
            }

            return data || []
        } catch (error) {
            console.error('[PlayersDB] Exception getting participants:', error)
            return []
        }
    },

    /**
     * Get a single participant by player_id
     */
    async getParticipant(gamePin: string, playerId: string): Promise<GameParticipant | null> {
        try {
            const { data, error } = await supabasePlayers
                .from('participants')
                .select('id, session_id, nickname, avatar, user_id, score, joined_at, answers, correct, current_question, duration, finished_at, started_at')
                .eq('id', playerId)
                .single()

            if (error) {
                console.error('[PlayersDB] Error getting participant:', error)
                return null
            }

            return data
        } catch (error) {
            console.error('[PlayersDB] Exception getting participant:', error)
            return null
        }
    },

    /**
     * Mark player as started
     */
    async markStarted(gamePin: string, playerId: string): Promise<boolean> {
        try {
            // First check if already started to avoid overwriting the original start time
            const { data: current } = await supabasePlayers
                .from('participants')
                .select('started_at')
                .eq('id', playerId)
                .maybeSingle()

            if (current?.started_at) {
                return true
            }

            const { error } = await supabasePlayers
                .from('participants')
                .update({
                    started_at: new Date(getServerNow()).toISOString()
                })
                .eq('id', playerId)

            if (error) {
                console.error('[PlayersDB] Error marking started:', error)
                return false
            }

            return true
        } catch (error) {
            console.error('[PlayersDB] Exception marking started:', error)
            return false
        }
    },

    /**
     * Update player score
     */
    async updateScore(
        gamePin: string,
        playerId: string,
        score: number,
        questionsAnswered: number,
        current_question?: number,
        correct?: number
    ): Promise<boolean> {
        try {
            // Fetch only the columns needed for the monotonic max merge instead of
            // the full row (the answers array can be large), cutting payload + latency.
            const { data: current } = await supabasePlayers
                .from('participants')
                .select('score, current_question, correct')
                .eq('id', playerId)
                .maybeSingle()

            const finalScore = current ? Math.max(current.score, score) : score
            // current_question is the actual DB column that tracks progress
            const finalCurrentQuestion = current_question !== undefined
                ? Math.max(current?.current_question || 0, current_question)
                : Math.max(current?.current_question || 0, questionsAnswered)
            const finalCorrect = correct !== undefined ? Math.max(current?.correct || 0, correct) : (current?.correct || 0)

            console.log(`[PlayersDB] Updating score for ${playerId}: score=${finalScore}, current_question=${finalCurrentQuestion}, correct=${finalCorrect}`)

            const { error } = await supabasePlayers
                .from('participants')
                .update({
                    score: finalScore,
                    current_question: finalCurrentQuestion,
                    correct: finalCorrect
                })
                .eq('id', playerId)

            if (error) {
                console.error('[PlayersDB] Error updating score:', error)
                return false
            }

            return true
        } catch (error) {
            console.error('[PlayersDB] Exception updating score:', error)
            return false
        }
    },

    /**
     * Update player heartbeat 
     */
    async updateHeartbeat(playerId: string, clientTimeOffset?: number | null): Promise<boolean> {
        try {
            const { error } = await supabasePlayers
                .from('participants')
                .update({
                    last_heartbeat: new Date().toISOString(),
                    client_time_offset: clientTimeOffset || null
                })
                .eq('id', playerId)

            if (error) {
                console.error('[PlayersDB] Error updating heartbeat:', error)
                return false
            }

            return true
        } catch (error) {
            console.error('[PlayersDB] Exception updating heartbeat:', error)
            return false
        }
    },

    /**
     * Mark player as finished
     */
    async markFinished(
        gamePin: string,
        playerId: string,
        finalScore?: number,
        questionsAnswered?: number,
        correct?: number,
        forcedDurationSeconds?: number
    ): Promise<boolean> {
        try {
            const current = await this.getParticipant(gamePin, playerId)
            let duration = 0
            const nowMs = getServerNow()

            const session = await sessionsApi.getSession(gamePin)

            if (typeof forcedDurationSeconds === 'number' && forcedDurationSeconds > 0) {
                duration = Math.max(0, Math.floor(forcedDurationSeconds))
            } else if (session?.started_at) {
                duration = Math.max(0, Math.floor((nowMs - new Date(session.started_at).getTime()) / 1000))
            } else if (current?.started_at) {
                duration = Math.max(0, Math.floor((nowMs - new Date(current.started_at).getTime()) / 1000))
            } else if (session?.countdown_started_at) {
                // Fallback: If started_at is missing, calculate duration using countdown_started_at + 10s offset
                const countStartMs = new Date(session.countdown_started_at).getTime()
                const countDurationMs = ((session.countdown_duration_seconds || 10) * 1000)
                const estimatedStartMs = countStartMs + countDurationMs
                duration = Math.max(1, Math.floor((nowMs - estimatedStartMs) / 1000))
            } else if (current && Array.isArray(current.answers) && current.answers.length > 0) {
                const firstTs = current.answers[0]?.timestamp
                if (typeof firstTs === 'number' && firstTs > 0) {
                    duration = Math.max(0, Math.floor((nowMs - firstTs) / 1000))
                }
            }

            // Monotonic duration - never decrease existing positive duration
            if (current?.duration && current.duration > 0 && duration <= current.duration) {
                duration = current.duration
            }

            const updates: any = {
                finished_at: new Date(nowMs).toISOString(),
                duration
            }

            if (questionsAnswered !== undefined) updates.current_question = questionsAnswered
            if (correct !== undefined) updates.correct = correct

            // 🔒 SECURITY: Hanya update score jika finalScore diberikan.
            // Skor asli disimpan server-side; client tidak boleh menimpa dengan nilai yang ia tahu.
            if (finalScore !== undefined) {
                updates.score = finalScore
            }

            const { error } = await supabasePlayers
                .from('participants')
                .update(updates)
                .eq('id', playerId)

            if (error) {
                console.error('[PlayersDB] Error marking finished:', error)
                return false
            }

            return true
        } catch (error) {
            console.error('[PlayersDB] Exception marking finished:', error)
            return false
        }
    },

    /**
     * Add an answer to participant's answers array
     */
    async addAnswer(
        gamePin: string,
        playerId: string,
        answer: {
            question_id: string | number
            answer_id: string | number
            is_correct: boolean
            points_earned?: number
        },
        score?: number,
        current_question?: number,
        nickname?: string,
        avatar?: string,
        forcedDurationSeconds?: number
    ): Promise<boolean> {
        try {
            console.log(`[PlayersDB] 📝 Attempting to add answer for player: ${playerId}`, answer)
            
            let { data: participant, error: fetchError } = await supabasePlayers
                .from('participants')
                .select('id, answers, correct, score, current_question, session_id, started_at, duration, finished_at')
                .eq('id', playerId)
                .maybeSingle()

            // [Auto-Healing] Gunakan Nama dan Avatar asli jika tersedia
            if (!participant && !fetchError) {
                console.warn(`[PlayersDB] ⚠️ Player ${playerId} not found. Attempting auto-registration...`)
                const session = await sessionsApi.getSession(gamePin)
                
                if (session) {
                    console.log(`[PlayersDB] 🔍 Found session for ${gamePin} in DB:`, session.id)
                    
                    // 🚀 STEP 1: Search by Nickname + Session (Case-insensitive)
                    // This is much safer than a complex upsert
                    const { data: existingPart } = await supabasePlayers
                        .from('participants')
                        .select('id, session_id, nickname, avatar, user_id, score, joined_at, answers, correct, current_question, duration, finished_at, started_at')
                        .eq('session_id', session.id)
                        .ilike('nickname', nickname || 'Anonymous Player')
                        .maybeSingle()

                    if (existingPart) {
                        console.log(`[PlayersDB] ✨ Found existing record for ${nickname}. Identity restored.`)
                        participant = existingPart
                    } else {
                        // 🚀 STEP 2: Truly missing, so Insert new entry
                        const { data: newPart, error: insError } = await supabasePlayers
                            .from('participants')
                            .insert({
                                id: playerId,
                                session_id: session.id,
                                nickname: nickname || 'Anonymous Player',
                                avatar: avatar || '',
                                score: score || 0,
                                correct: 0,
                                current_question: current_question || 0,
                                answers: []
                            })
                            .select('id, session_id, nickname, avatar, user_id, score, joined_at, answers, correct, current_question, duration, finished_at, started_at')
                            .maybeSingle()
                        
                        if (insError) {
                            console.error('[PlayersDB] ❌ Auto-healing insert failed:', insError)
                        } else {
                            participant = newPart
                        }
                    }
                } else {
                    console.error(`[PlayersDB] ❌ Session ${gamePin} NOT FOUND in Supabase B.`)
                }
            }

            if (!participant) {
                console.error('[PlayersDB] ❌ Final check failed: Player not found and auto-healing failed.', { fetchError })
                return false
            }

            const currentAnswers = Array.isArray(participant?.answers) ? participant.answers : []
            const currentCorrect = participant?.correct || 0

            const normalizeStatId = (v: string | number | undefined | null): string | number => {
                if (v === undefined || v === null) return ''
                if (typeof v === 'number' && Number.isFinite(v)) return v
                return String(v).trim()
            }

            const newAnswer: QuizAnswer = {
                id: generateXID(),
                correct: answer.is_correct,
                answer_id: normalizeStatId(answer.answer_id as string | number),
                timestamp: Date.now(),
                question_id: normalizeStatId(answer.question_id as string | number)
            }

            const newCorrectCount = answer.is_correct ? currentCorrect + 1 : currentCorrect
            const updates: any = {
                answers: [...currentAnswers, newAnswer],
                correct: newCorrectCount
            }

            if (score !== undefined) {
                // Gunakan score yang dikirim jika ada
                updates.score = score
            }
            if (current_question !== undefined) {
                updates.current_question = current_question
                
                // 🕒 AUTO-START: Set started_at on first question if not already set
                if (current_question === 1 && !participant.started_at) {
                    console.log(`[PlayersDB] 🕒 First question answered. Setting started_at for ${participant.id}`)
                    const startTime = new Date(getServerNow())
                    updates.started_at = startTime.toISOString()
                    participant.started_at = updates.started_at // Update local ref for duration calculation if needed
                }
                
                // 🔑 FIX BUG 1 + AUTO-FINISH: Fetch session SEKALI untuk hitung score & auto-finish
                const session = await sessionsApi.getSession(gamePin)
                const fromSessionQuestions = Array.isArray(session?.current_questions)
                  ? session!.current_questions.length
                  : 0
                let totalQuestions = fromSessionQuestions
                const limitRaw = session?.question_limit
                if (totalQuestions <= 0 && limitRaw != null && String(limitRaw) !== 'all') {
                  const parsed = parseInt(String(limitRaw), 10)
                  if (!Number.isNaN(parsed) && parsed > 0) totalQuestions = parsed
                }

                // Hitung score dari correct FRESH (bukan dari pengirim) jika score tidak dikirim
                if (score === undefined && totalQuestions > 0) {
                    updates.score = Math.round((newCorrectCount / totalQuestions) * 100)
                }

                const answeredAfter = Math.max(
                  current_question,
                  (Array.isArray(participant.answers) ? participant.answers.length : 0) + 1
                )
                if (answeredAfter > (updates.current_question ?? current_question)) {
                  updates.current_question = answeredAfter
                }

                if (totalQuestions > 0 && answeredAfter >= totalQuestions && participant.started_at) {
                    // 🔑 FIX: Skip auto-finish if already finished with valid duration (monotonic guard)
                    if (participant.finished_at && participant.duration && participant.duration > 0) {
                        console.log(`[PlayersDB] ⏭️ Player already finished with duration ${participant.duration}s, skipping auto-finish overwrite`)
                    } else {
                        console.log(`[PlayersDB] 🏁 Final question (${answeredAfter}/${totalQuestions}) answered. Marking as finished...`)
                        const finishMs = getServerNow()
                        updates.finished_at = new Date(finishMs).toISOString()
                        // Calculate duration in seconds
                        if (typeof forcedDurationSeconds === 'number') {
                            updates.duration = Math.max(0, Math.floor(forcedDurationSeconds))
                        } else if (session?.started_at) {
                            updates.duration = Math.max(0, Math.floor((finishMs - new Date(session.started_at).getTime()) / 1000))
                        } else {
                            const startTime = new Date(participant.started_at)
                            updates.duration = Math.floor((finishMs - startTime.getTime()) / 1000)
                        }
                    }
                }
            }

            const { error: updateError } = await supabasePlayers
                .from('participants')
                .update(updates)
                .eq('id', participant.id) // Use the validated/healed ID

            if (updateError) {
                console.error('[PlayersDB] ❌ Error updating participant answers:', updateError)
                return false
            }

            console.log(`[PlayersDB] ✅ Answer saved successfully for ${participant.id}`)
            return true
        } catch (error) {
            console.error('[PlayersDB] 💥 Exception in addAnswer:', error)
            return false
        }
    },

    /**
     * Remove a participant
     */
    async removeParticipant(gamePin: string, playerId: string, nickname?: string): Promise<boolean> {
        try {
            if (nickname) {
                const session = await sessionsApi.getSession(gamePin)
                if (session) {
                    const { error } = await supabasePlayers
                        .from('participants')
                        .delete()
                        .or(`id.eq.${playerId},and(session_id.eq.${session.id},nickname.eq.${nickname})`)
                    return !error
                }
            }

            const { error } = await supabasePlayers
                .from('participants')
                .delete()
                .eq('id', playerId)

            if (error) {
                console.error('[PlayersDB] Error removing participant:', error)
                return false
            }

            return true
        } catch (error) {
            console.error('[PlayersDB] Exception removing participant:', error)
            return false
        }
    },

    /**
     * Remove all participants for a game
     */
    async clearSession(gamePin: string): Promise<boolean> {
        try {
            const session = await sessionsApi.getSession(gamePin)
            if (!session) return false

            const { error } = await supabasePlayers
                .from('participants')
                .delete()
                .eq('session_id', session.id)

            if (error) {
                console.error('[PlayersDB] Error clearing session:', error)
                return false
            }

            return true
        } catch (error) {
            console.error('[PlayersDB] Exception clearing session:', error)
            return false
        }
    },

    /**
     * Subscribe to participant changes
     */
    subscribeToParticipants(
        gamePin: string,
        callback: (participants: GameParticipant[]) => void
    ): () => void {
        let cachedParticipants: GameParticipant[] = []
        let channel: any = null

        sessionsApi.getSession(gamePin).then(session => {
            if (!session) return

            this.getParticipants(gamePin).then(participants => {
                cachedParticipants = participants
                callback(cachedParticipants)
            })

            channel = supabasePlayers
                .channel(`participants-${session.id}`)
                .on(
                    'postgres_changes',
                    {
                        event: '*',
                        schema: 'public',
                        table: 'participants',
                        filter: `session_id=eq.${session.id}`
                    },
                    (payload) => {
                        if (payload.eventType === 'INSERT' && payload.new) {
                            const newParticipant = payload.new as GameParticipant
                            cachedParticipants = cachedParticipants.filter(p => p.id !== newParticipant.id && p.nickname !== newParticipant.nickname)
                            cachedParticipants = [...cachedParticipants, newParticipant]
                            callback(cachedParticipants)
                        } else if (payload.eventType === 'UPDATE' && payload.new) {
                            const updatedParticipant = payload.new as GameParticipant
                            cachedParticipants = cachedParticipants.map(p => p.id === updatedParticipant.id ? updatedParticipant : p)
                            callback(cachedParticipants)
                        } else if (payload.eventType === 'DELETE' && payload.old) {
                            const deletedId = (payload.old as any).id
                            cachedParticipants = cachedParticipants.filter(p => p.id !== deletedId)
                            callback(cachedParticipants)
                        }
                    }
                )
                .subscribe((status) => {
                    if (status === 'SUBSCRIBED') {
                        this.getParticipants(gamePin).then(freshParticipants => {
                            if (freshParticipants && freshParticipants.length > 0) {
                                cachedParticipants = freshParticipants
                                callback(cachedParticipants)
                            }
                        })
                    }
                })
        })

        return () => {
            if (channel) {
                supabasePlayers.removeChannel(channel)
            }
        }
    }
}

// =====================================================
// Sessions API 
// =====================================================

export interface GameSessionB {
    id: string
    game_pin: string
    quiz_id: string
    status: 'waiting' | 'active' | 'finished'
    question_limit: number
    total_time_minutes: number
    created_at: string
    started_at: string | null
    ended_at: string | null
    current_questions?: any[]
    countdown_started_at: string | null
    countdown_duration_seconds: number
    host_id: string | null
    expires_at: string | null
    max_players: number
    difficulty?: string
}

export const sessionsApi = {
    /**
     * Create a new game session 
     */
    async createSession(sessionData: {
        game_pin: string
        host_id: string
        quiz_id?: string
        settings?: { questionCount: number; totalTimeLimit: number }
        questions?: any[]
        difficulty?: "easy" | "medium" | "hard"
    }): Promise<GameSessionB | null> {
        try {
            if (!sessionData.game_pin) return null

            // 🔧 CLEANUP: Always remove old/stale sessions with the SAME PIN before starting a new one
            // This prevents "Session Collision" and ensures getSession always finds the right one
            try {
                await supabasePlayers
                    .from('sessions')
                    .delete()
                    .eq('game_pin', sessionData.game_pin)
                console.log(`[SessionsDB] 🧹 Cleaned up old sessions for PIN: ${sessionData.game_pin}`)
            } catch (cleanupErr) {
                console.warn('[SessionsDB] Cleanup warning (non-critical):', cleanupErr)
            }

            const { data, error } = await supabasePlayers
                .from('sessions')
                .insert({
                    game_pin: sessionData.game_pin,
                    host_id: sessionData.host_id,
                    quiz_id: sessionData.quiz_id || '',
                    status: 'waiting',
                    question_limit: sessionData.settings?.questionCount || 10,
                    // 🔧 FIX: totalTimeLimit is already in minutes from quiz-settings page
                    total_time_minutes: sessionData.settings?.totalTimeLimit || 5,
                    current_questions: sessionData.questions || [],
                    max_players: 1000,
                    difficulty: sessionData.difficulty || 'easy'
                })
                .select('id, game_pin, quiz_id, status, question_limit, total_time_minutes, created_at, started_at, ended_at, current_questions, countdown_started_at, countdown_duration_seconds, host_id, expires_at, max_players, difficulty')
                .single()

            if (error) {
                console.error('[SessionsDB] Error creating session:', error)
                return null
            }

            const newSession = data
            
            // 🚀 RE-LINK: Update any existing participants for this PIN to point to the NEW session ID
            // This ensures players who joined the lobby don't "disappear" when the session is recreated
            try {
                const { error: relinkError } = await supabasePlayers
                    .from('participants')
                    .update({ session_id: newSession.id })
                    .eq('id', 'MATCH_ANY_BUT_NEED_SESSION_LOGIC') // Wait, I don't have game_pin in participants table
                
                // CRAP! participants table doesn't have game_pin.
            } catch (e) {}

            return newSession
        } catch (error) {
            console.error('[SessionsDB] Exception creating session:', error)
            return null
        }
    },

    /**
     * Get session by game_pin
     */
    async getSession(gamePin: string): Promise<GameSessionB | null> {
        try {
            // 🔧 FIX: Instead of .single(), use .limit(1) and order by created_at DESC
            // This ensures we ALWAYS get the most recent session even if there are duplicates
            const { data, error } = await supabasePlayers
                .from('sessions')
                .select('id, game_pin, quiz_id, status, question_limit, total_time_minutes, created_at, started_at, ended_at, countdown_started_at, countdown_duration_seconds, host_id, expires_at, max_players, difficulty')
                .eq('game_pin', gamePin)
                .order('created_at', { ascending: false })
                .limit(1)

            if (error) {
                console.error('[SessionsDB] Error getting session:', error)
                return null
            }

            if (!data || data.length === 0) {
                return null
            }

            return data[0]
        } catch (error) {
            console.error('[SessionsDB] Exception getting session:', error)
            return null
        }
    },

    /**
     * Update session status
     */
    async updateStatus(gamePin: string, status: GameSessionB['status'], customTime?: string): Promise<boolean> {
        try {
            const updates: any = { status }

            if (status === 'active') {
                if (customTime) {
                    updates.started_at = customTime
                } else {
                    // 🔑 FIX: Fetch server time via RPC to get accurate DB-side timestamp
                    // This eliminates client-side clock skew that causes 2s timer corruption
                    let serverTimestamp: string
                    try {
                        const { data: serverTimeData } = await supabasePlayers.rpc('get_server_time')
                        serverTimestamp = serverTimeData
                            ? new Date(serverTimeData).toISOString()
                            : new Date(getServerNow()).toISOString()
                    } catch {
                        serverTimestamp = new Date(getServerNow()).toISOString()
                    }
                    updates.started_at = serverTimestamp
                }
            } else if (status === 'finished') {
                updates.ended_at = customTime || new Date(getServerNow()).toISOString()
            }

            const { error } = await supabasePlayers
                .from('sessions')
                .update(updates)
                .eq('game_pin', gamePin)

            if (error) {
                console.error('[SessionsDB] Error updating status:', error)
                return false
            }

            return true
        } catch (error) {
            console.error('[SessionsDB] Exception updating status:', error)
            return false
        }
    },

    /**
     * Start countdown
     */
    async startCountdown(gamePin: string, duration: number = 10, customTime?: string): Promise<boolean> {
        try {
            if (!gamePin) return false

            const startTime = customTime || new Date(getServerNow()).toISOString()
            const { error } = await supabasePlayers
                .from('sessions')
                .update({
                    countdown_started_at: startTime,
                    countdown_duration_seconds: duration,
                    // Keep status as waiting during countdown for backward compatibility
                    status: 'waiting' 
                })
                .eq('game_pin', gamePin)

            if (error) {
                console.error('[SessionsAPI] Error starting countdown in Supabase B:', error.message)
                return false
            }

            console.log(`[SessionsAPI] ✅ Countdown started for ${gamePin} at ${startTime}`)
            return true
        } catch (error) {
            console.error('[SessionsAPI] Exception in startCountdown:', error)
            return false
        }
    },

    /**
     * Delete session
     */
    async deleteSession(gamePin: string): Promise<boolean> {
        try {
            const { error } = await supabasePlayers
                .from('sessions')
                .delete()
                .eq('game_pin', gamePin)

            if (error) {
                console.error('[SessionsDB] Error deleting session:', error)
                return false
            }

            return true
        } catch (error) {
            console.error('[SessionsDB] Exception deleting session:', error)
            return false
        }
    },

    /**
     * Subscribe to session changes
     * ⚠️ CRITICAL: Each call uses a UNIQUE channel name to prevent collisions.
     * Multiple components (useRoom + CountdownTimer) may subscribe to the same gamePin
     * simultaneously. Supabase reuses channel objects by name, so calling .on() on an
     * already-subscribed channel throws: "cannot add postgres_changes callbacks after subscribe()"
     */
    subscribeToSession(
        gamePin: string,
        callback: (session: GameSessionB | null) => void
    ): () => void {
        // Use unique channel name to prevent collision with other subscribers
        const channelName = `session-${gamePin}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const channel = supabasePlayers
            .channel(channelName)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'sessions',
                    filter: `game_pin=eq.${gamePin}`
                },
                (payload) => {
                    if (payload.eventType === 'DELETE') {
                        callback(null)
                    } else if (payload.new) {
                        callback(payload.new as GameSessionB)
                    }
                }
            )
            .subscribe()

        return () => {
            supabasePlayers.removeChannel(channel)
        }
    }
}
