"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import { supabasePlayers } from "@/lib/supabase-players";
import { syncServerTime, getServerNow } from "@/lib/server-time";

function generateXID(): string {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    const prefix = "01m";
    let result = prefix;
    for (let i = 0; i < 20 - prefix.length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

// ========== BOT BRAIN (IQ-based intelligence) ==========
class BotBrain {
    iq: number;

    constructor(seed?: number) {
        if (seed !== undefined) {
            const x = (seed * 9301 + 49297) % 233280;
            const u1 = Math.max(0.0001, x / 233280);
            const u2 = Math.max(0.0001, ((x * 1337 + 7) % 233280) / 233280);
            const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
            this.iq = Math.max(70, Math.min(130, Math.round(100 + z * 15)));
        } else {
            const u1 = Math.max(0.0001, Math.random());
            const u2 = Math.max(0.0001, Math.random());
            const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
            this.iq = Math.max(70, Math.min(130, Math.round(100 + z * 15)));
        }
    }

    getAnswerDelay(difficulty: string): number {
        const diff = (difficulty || "easy").toLowerCase();
        let baseSec = 6;
        if (diff === "hard") baseSec = 20;
        else if (diff === "medium" || diff === "normal") baseSec = 12;

        const iqFactor = (this.iq - 100) / 60; // range from -0.5 (IQ 70) to 0.5 (IQ 130)
        const iqModifier = 1 - (iqFactor * 0.4); // IQ 130 -> 0.8x (faster), IQ 70 -> 1.2x (slower)

        const finalDelayMs = (baseSec * iqModifier * 1000) + (Math.random() * 2000);
        return Math.max(1000, finalDelayMs);
    }

    // IQ 70 -> 40%, IQ 100 -> 67.5%, IQ 130 -> 95%
    getAccuracy(): number {
        return 0.4 + ((this.iq - 70) / 60) * 0.55;
    }
}

// ========== HELPERS ==========
// Interruptible delay: resolves early when isKilled() returns true.
// This is critical for high-concurrency scenarios where bots may be sleeping
// for 20-70 seconds during memory phases — plain setTimeout cannot be cancelled.
const abortableDelay = (
    ms: number,
    isKilled: () => boolean
): Promise<void> => {
    return new Promise<void>((resolve) => {
        const deadline = getServerNow() + ms;
        const tick = () => {
            if (isKilled() || getServerNow() >= deadline) {
                resolve();
            } else {
                setTimeout(tick, Math.min(250, deadline - getServerNow()));
            }
        };
        setTimeout(tick, Math.min(250, ms));
    });
};

// Thin wrapper kept for backward compatibility with short delays
// where the overhead of polling would dominate.
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const seededShuffle = <T,>(array: T[], seedStr: string): T[] => {
    let seed = 0;
    for (let i = 0; i < seedStr.length; i++) {
        seed = ((seed << 5) - seed) + seedStr.charCodeAt(i);
        seed |= 0; // Convert to 32bit integer
    }

    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const x = Math.sin(seed + i) * 10000;
        const r = x - Math.floor(x);
        const j = Math.floor(r * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
};

// ========== DEBUG INSTRUMENTATION ==========
const _qm = {
    peakRunning: 0, peakDepth: 0,
    waitCount: 0, waitSumMs: 0, waitMaxMs: 0,
    execCount: 0, execSumMs: 0, execMaxMs: 0,
    ops: {} as Record<string, { n: number; ws: number; wmax: number; es: number; emax: number }>,
    gameActiveTime: null as number | null,
    firstAnswerTime: null as number | null,
    firstAnswerBotId: null as number | null,
};
let _mqTimer: ReturnType<typeof setInterval> | null = null;

function _mqReport() {
    const m = _qm;
    const aw = m.waitCount > 0 ? (m.waitSumMs / m.waitCount).toFixed(0) : "–";
    const ae = m.execCount > 0 ? (m.execSumMs / m.execCount).toFixed(0) : "–";
    const ttfa = m.firstAnswerTime && m.gameActiveTime
        ? `${((m.firstAnswerTime - m.gameActiveTime) / 1000).toFixed(2)}s (bot#${m.firstAnswerBotId})`
        : "pending…";
    console.log(
        `%c[BotQueue] peakRunning=${m.peakRunning} peakDepth=${m.peakDepth} | ` +
        `wait avg=${aw}ms max=${m.waitMaxMs.toFixed(0)}ms | ` +
        `exec avg=${ae}ms max=${m.execMaxMs.toFixed(0)}ms | ` +
        `TTFA=${ttfa}`,
        "color:#00ffff;font-weight:bold;background:#0a001a;padding:2px 8px;border-radius:4px"
    );
    const rows = Object.entries(m.ops).map(([op, s]) => ({
        operation: op, calls: s.n,
        "avgWait(ms)": s.n > 0 ? +(s.ws / s.n).toFixed(1) : 0,
        "maxWait(ms)": +s.wmax.toFixed(1),
        "avgExec(ms)": s.n > 0 ? +(s.es / s.n).toFixed(1) : 0,
        "maxExec(ms)": +s.emax.toFixed(1),
    }));
    if (rows.length > 0) console.table(rows);
}

function _mqStart() {
    if (_mqTimer) return;
    _mqTimer = setInterval(_mqReport, 5000);
    if (typeof window !== "undefined") {
        (window as any).__botMetrics = _qm;
        (window as any).__stopBotMetrics = () => {
            if (_mqTimer) { clearInterval(_mqTimer); _mqTimer = null; }
            _mqReport();
        };
    }
}

function _mqRecord(label: string, waitMs: number, execMs: number, running: number, depth: number) {
    _mqStart();
    if (running > _qm.peakRunning) _qm.peakRunning = running;
    if (depth > _qm.peakDepth) _qm.peakDepth = depth;
    _qm.waitCount++; _qm.waitSumMs += waitMs; if (waitMs > _qm.waitMaxMs) _qm.waitMaxMs = waitMs;
    _qm.execCount++; _qm.execSumMs += execMs; if (execMs > _qm.execMaxMs) _qm.execMaxMs = execMs;
    if (!_qm.ops[label]) _qm.ops[label] = { n: 0, ws: 0, wmax: 0, es: 0, emax: 0 };
    const o = _qm.ops[label];
    o.n++; o.ws += waitMs; if (waitMs > o.wmax) o.wmax = waitMs; o.es += execMs; if (execMs > o.emax) o.emax = execMs;
    if (waitMs > 3000) {
        console.warn(`%c[BotQueue] SLOW WAIT: "${label}" waited ${waitMs.toFixed(0)}ms (running=${running} queued=${depth})`, "color:#ff4444;font-weight:bold");
    }
}

// ========== CONCURRENCY QUEUE ==========
class ConcurrencyQueue {
    private maxConcurrency: number;
    private running = 0;
    private queue: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
    private aborted = false;

    constructor(maxConcurrency = 40) {
        this.maxConcurrency = maxConcurrency;
    }

    abortAll() {
        this.aborted = true;
        const pending = this.queue.splice(0);
        for (const item of pending) item.reject(new Error("Stopped"));
    }

    reset() { this.aborted = false; }

    async run<T>(task: () => Promise<T>, label = "unknown", isAborted?: () => boolean): Promise<T> {
        if (this.aborted || isAborted?.()) throw new Error("Stopped");
        const t0 = performance.now();
        const depthOnEntry = this.queue.length;
        if (this.running >= this.maxConcurrency) {
            await new Promise<void>((resolve, reject) => { this.queue.push({ resolve, reject }); });
        }
        if (this.aborted || isAborted?.()) {
            if (this.queue.length > 0) this.queue.shift()?.resolve();
            throw new Error("Stopped");
        }
        const t1 = performance.now();
        this.running++;
        try {
            const result = await task();
            _mqRecord(label, t1 - t0, performance.now() - t1, this.running, depthOnEntry);
            return result;
        } finally {
            this.running--;
            if (this.queue.length > 0) this.queue.shift()?.resolve();
        }
    }
}

let globalQueue = new ConcurrencyQueue(40);
export function abortGlobalQueue() {
    globalQueue.abortAll();
    globalQueue = new ConcurrencyQueue(40);
}

// ========== SAFE SUPABASE CALL WITH RETRY ==========
async function safeSupabaseCall<T extends { data: any; error: any }>(
    callFn: () => PromiseLike<T> | Promise<T>,
    isAborted?: () => boolean,
    retries = 4,
    delayMs = 800,
    label = "unknown"
): Promise<T> {
    try {
        return await globalQueue.run(async () => {
            if (isAborted?.()) return { data: null, error: { message: "Stopped" } } as unknown as T;
            let lastError: any = null;
            for (let attempt = 1; attempt <= retries; attempt++) {
                if (isAborted?.()) return { data: null, error: { message: "Stopped" } } as unknown as T;
                let timeoutId: ReturnType<typeof setTimeout> | undefined;
                try {
                    const timeoutPromise = new Promise<never>((_, reject) => {
                        timeoutId = setTimeout(() => reject(new Error("Supabase call timed out after 30s")), 30000);
                    });
                    const res = await Promise.race([callFn(), timeoutPromise]);
                    clearTimeout(timeoutId);
                    if (!res.error) return res as T;
                    lastError = res.error;
                    const errMsg = res.error.message || "";
                    const isNet = errMsg.includes("Failed to fetch") || errMsg.includes("network") ||
                        errMsg.includes("timed out") || res.error.status === 429 ||
                        (res.error.status >= 500 && res.error.status <= 599);
                    if (!isNet || attempt === retries) return res as T;
                } catch (err: any) {
                    clearTimeout(timeoutId);
                    lastError = err;
                    const errMsg = err.message || "";
                    const isNet = errMsg.includes("Failed to fetch") || errMsg.includes("network") || errMsg.includes("timed out");
                    if (!isNet || attempt === retries) throw err;
                }
                await delay(delayMs * Math.pow(2, attempt - 1) + Math.random() * 400);
            }
            return { data: null, error: lastError || { message: "Max retries exceeded" } } as unknown as T;
        }, label, isAborted);
    } catch (err: any) {
        if (err.message === "Stopped") return { data: null, error: { message: "Stopped" } } as unknown as T;
        throw err;
    }
}

// ========== BOT INSTANCE COMPONENT ==========
export interface BotInstanceProps {
    botId: number;
    totalBots: number;
    completedCountRef: React.MutableRefObject<number>;
    errorCountRef: React.MutableRefObject<number>;
    sessionId: string;
    roomCode: string;
    participantId: string;
    nickname: string;
    avatar: string;
    avatarOptions: string[];
    onAnswered: (nickname: string, questionIndex: number, isCorrect?: boolean, score?: number) => void;
    onCompleted: (nickname: string) => void;
    onError: (nickname: string, error: string, isFatal?: boolean) => void;
    onJoined?: (nickname: string) => void;
    onRegisterInsert?: (id: string) => void;
    onUnregisterInsert?: (id: string) => void;
    onStatus?: (nickname: string, status: string) => void;
    stopSignal: React.MutableRefObject<boolean>;
    gameStatus: React.MutableRefObject<string>;
    originalQuestions: any[];
    sessionStartedAt: React.MutableRefObject<number | null>;
    sessionTotalTimeMinutes: number;
    difficulty?: string;
    botRunId: number;
    activeRunIdRef: React.MutableRefObject<number>;
    skipJoinInsert?: boolean;
}

/**
 * MemoryGame BotInstance — Axiom architecture patterns:
 * - Simple delay() instead of polling checkDelay() (10.000× lighter at 1000 bots)
 * - startupStagger = botId * 25ms prevents thundering herd on game start
 * - Questions from props (originalQuestions + seeded shuffle) — no per-bot DB fetch
 * - skipFinallyUpdate + hasFatalError flags to prevent duplicate writes
 * - Memory-Game schema: supabasePlayers, avatar, numeric answer index, individual join stagger
 */
export const BotInstance = memo(function BotInstance({
    botId,
    totalBots,
    sessionId,
    participantId,
    nickname,
    avatar,
    onAnswered,
    onCompleted,
    onError,
    onJoined,
    onRegisterInsert,
    onUnregisterInsert,
    stopSignal,
    gameStatus,
    originalQuestions,
    sessionStartedAt,
    sessionTotalTimeMinutes,
    difficulty = "easy",
    botRunId,
    activeRunIdRef,
    skipJoinInsert = false,
}: BotInstanceProps) {
    const brain = useMemo(() => new BotBrain(botId), [botId]);
    const hasStarted = useRef(false);

    const sessionTotalTimeMinutesRef = useRef(sessionTotalTimeMinutes);
    useEffect(() => {
        sessionTotalTimeMinutesRef.current = sessionTotalTimeMinutes;
    }, [sessionTotalTimeMinutes]);

    useEffect(() => {
        if (hasStarted.current) return;
        hasStarted.current = true;

        let mounted = true;
        let completedNormally = false;
        let hasFatalError = false;
        let skipFinallyUpdate = false;
        // Captured when game goes active — used for duration calc in finally block.
        // Declared at outer scope so finally can always access it.
        let gameStartedAtMs = 0;

        const isAborted = () =>
            !mounted ||
            stopSignal.current ||
            activeRunIdRef.current !== botRunId ||
            gameStatus.current === "finished";

        const runBot = async () => {
            try {
                syncServerTime().catch(() => {});

                // ── JOIN PHASE (individual stagger, Memory-Game pattern) ──
                if (!skipJoinInsert) {
                    const joinPhaseDurationMs = 15000;
                    const joinStaggerMs = totalBots > 1 ? (botId / (totalBots - 1)) * joinPhaseDurationMs : 0;
                    await delay(joinStaggerMs);
                    if (isAborted()) return;

                    if (onRegisterInsert) onRegisterInsert(participantId);
                    try {
                        const { error: joinError } = await safeSupabaseCall(
                            () => {
                                if (isAborted()) return Promise.resolve({ data: null, error: { message: "Stopped" } } as any);
                                return supabasePlayers.from("participants").insert({
                                    id: participantId,
                                    session_id: sessionId,
                                    nickname,
                                    avatar,
                                    score: 0,
                                    correct: 0,
                                    current_question: 0,
                                    duration: 0,
                                    started_at: null,
                                    finished_at: null,
                                    answers: [],
                                });
                            },
                            isAborted, 4, 800, "insert:join"
                        );
                        if (joinError) throw new Error(`Lobby join failed: ${joinError.message}`);
                    } finally {
                        if (onUnregisterInsert) onUnregisterInsert(participantId);
                    }

                    if (isAborted()) {
                        void supabasePlayers.from("participants").delete().eq("id", participantId);
                        return;
                    }
                    onJoined?.(nickname);
                }

                // ── WAIT FOR HOST START ──
                const lobbyStartTime = getServerNow();
                while (gameStatus.current === "waiting" && !isAborted()) {
                    if (getServerNow() - lobbyStartTime > 600000) throw new Error("Lobby wait timed out");
                    await delay(500);
                }

                // ── WAIT THROUGH COUNTDOWN ──
                const activeWaitStart = getServerNow();
                while (gameStatus.current !== "active" && !isAborted()) {
                    if (getServerNow() - activeWaitStart > 120000) throw new Error("Timeout waiting for active phase");
                    await delay(500);
                }
                if (isAborted()) return;

                if (!_qm.gameActiveTime) _qm.gameActiveTime = performance.now();

                // ── STARTUP STAGGER (Axiom pattern) ──
                // Spreads 1000 bots over 25s so DB queue never overloads.
                const startupStagger = botId * 25;
                await abortableDelay(startupStagger, isAborted);
                if (isAborted()) return;

                // Game start timestamp — from sessionStartedAt ref (actual DB started_at),
                // so duration includes initial memory phase, not just answering time.
                // Falls back to getServerNow() only if ref not yet populated.
                // Also write to outer-scoped gameStartedAtMs so finally block can use it.
                gameStartedAtMs = sessionStartedAt.current ?? getServerNow();

                // ── PREPARE QUESTIONS ──
                if (!originalQuestions || !originalQuestions.length) {
                    if (!isAborted()) { hasFatalError = true; onError(nickname, "No questions available", true); }
                    return;
                }
                const questions = seededShuffle(originalQuestions, participantId);
                const totalQuestions = questions.length;

                let startQIndex = 0;
                const localAnswers: any[] = [];
                let correctAnswers = 0;

                // Fetch existing progress from Supabase B to support page refresh/tab recovery
                try {
                    const { data: dbBot, error: fetchError } = await safeSupabaseCall(
                        () => supabasePlayers.from("participants")
                            .select("current_question, answers, score, correct")
                            .eq("id", participantId)
                            .maybeSingle(),
                        isAborted, 3, 500, "select:resume"
                    );
                    if (dbBot && !fetchError) {
                        const dbQ = Number(dbBot.current_question || 0);
                        if (dbQ > 0) {
                            startQIndex = dbQ;
                            correctAnswers = Number(dbBot.correct || 0);
                            if (Array.isArray(dbBot.answers)) {
                                localAnswers.push(...dbBot.answers);
                            }
                        }
                    }
                } catch (e) {
                    console.warn(`Failed to fetch resume state for bot ${nickname}:`, e);
                }

                if (startQIndex >= totalQuestions) {
                    completedNormally = true;
                    skipFinallyUpdate = true;
                    return;
                }

                const diff = (difficulty || "easy").toLowerCase();

                // ── INITIAL MEMORY GAME PHASE (Memory-Game specific, difficulty-based) ──
                // Skip completely if resuming from question > 0
                if (startQIndex === 0) {
                    let targetMemoryTime: number;
                    if (diff === "hard") {
                        targetMemoryTime = 55000 + Math.random() * 15000; // 55-70s
                    } else if (diff === "medium" || diff === "normal") {
                        targetMemoryTime = 35000 + Math.random() * 15000; // 35-50s
                    } else {
                        targetMemoryTime = 20000 + Math.random() * 10000;  // 20-30s
                    }
                    // Subtract startup stagger so total pre-answer time stays realistic
                    const initialMemoryTime = Math.max(1000, targetMemoryTime - startupStagger);
                    await abortableDelay(initialMemoryTime, isAborted);
                    if (isAborted()) return;
                }

                const origQuestionsMap = new Map<string, any>();
                for (const q of originalQuestions) origQuestionsMap.set(String(q.id), q);

                // ── ANSWER LOOP ──
                for (let qIndex = startQIndex; qIndex < totalQuestions; qIndex++) {
                    if (isAborted()) break;

                    // Difficulty determines base speed; IQ adds small variance (+/- 20%)
                    let answerDelay = brain.getAnswerDelay(diff);
                    await abortableDelay(answerDelay, isAborted);
                    if (isAborted()) break;

                    const question = questions[qIndex];
                    const totalOptions = question.options?.length || 4;
                    const questionId = String(question.id);
                    const origQuestion = origQuestionsMap.get(questionId);

                    // MemoryGame: correct answer is numeric index stored in origQuestion.correct
                    let chosenAnswerIndex = 0;
                    const willAnswerCorrectly = Math.random() < brain.getAccuracy();
                    if (origQuestion) {
                        const correctIndex = typeof origQuestion.correct === "number"
                            ? origQuestion.correct
                            : parseInt(origQuestion.correct, 10);
                        if (willAnswerCorrectly && !isNaN(correctIndex)) {
                            chosenAnswerIndex = correctIndex;
                        } else {
                            const wrongOptions = Array.from({ length: totalOptions }, (_, idx) => idx)
                                .filter((idx) => idx !== correctIndex);
                            chosenAnswerIndex = wrongOptions.length > 0
                                ? wrongOptions[Math.floor(Math.random() * wrongOptions.length)]
                                : Math.floor(Math.random() * totalOptions);
                        }
                    } else {
                        chosenAnswerIndex = Math.floor(Math.random() * totalOptions);
                    }

                    const isCorrect = origQuestion
                        ? chosenAnswerIndex === (typeof origQuestion.correct === "number"
                            ? origQuestion.correct : parseInt(origQuestion.correct, 10))
                        : false;

                    if (isCorrect) correctAnswers++;
                    const botScore = Math.round((correctAnswers / totalQuestions) * 100);
                    const nextIndex = qIndex + 1;
                    const isLastQuestion = qIndex === totalQuestions - 1;

                    const newAnswer = {
                        id: generateXID(),
                        correct: isCorrect,
                        answer_id: String(chosenAnswerIndex),
                        timestamp: getServerNow(),
                        question_id: questionId,
                    };
                    localAnswers.push(newAnswer);

                    const updates: Record<string, any> = {
                        answers: localAnswers,
                        correct: correctAnswers,
                        score: botScore,
                        current_question: nextIndex,
                    };
                    if (nextIndex === 1) {
                        updates.started_at = new Date(gameStartedAtMs).toISOString();
                    }
                    if (isLastQuestion) {
                        const now = getServerNow();
                        const elapsed = Math.floor((now - gameStartedAtMs) / 1000);
                        const durationLimitSec = sessionTotalTimeMinutesRef.current
                            ? sessionTotalTimeMinutesRef.current * 60 : 300;
                        updates.finished_at = new Date(now).toISOString();
                        updates.duration = Math.max(1, Math.min(elapsed, durationLimitSec));
                    }

                    // Submit with up to 3 retries
                    let success = false;
                    let lastQuestionError: any = null;
                    for (let attempt = 1; attempt <= 3; attempt++) {
                        if (isAborted()) break;
                        try {
                            if (!_qm.firstAnswerTime && qIndex === 0) {
                                _qm.firstAnswerTime = performance.now();
                                _qm.firstAnswerBotId = botId;
                            }
                            const { error: updateErr } = await safeSupabaseCall(
                                () => {
                                    if (isAborted()) return Promise.resolve({ data: null, error: { message: "Stopped" } } as any);
                                    return supabasePlayers.from("participants").update(updates).eq("id", participantId);
                                },
                                isAborted, 4, 800, "patch:answer"
                            );
                            if (updateErr) throw new Error(updateErr.message);
                            success = true;
                            break;
                        } catch (err: any) {
                            lastQuestionError = err;
                            if (attempt < 3) await delay(1000 * attempt + Math.random() * 500);
                        }
                    }

                    if (!success && !isAborted()) {
                        hasFatalError = true;
                        onError(nickname, lastQuestionError?.message || "Answer failed after 3 retries", true);
                        return;
                    }
                    if (isAborted()) break;

                    onAnswered(nickname, nextIndex, isCorrect, botScore);

                    if (isLastQuestion) {
                        completedNormally = true;
                        skipFinallyUpdate = true;
                        onCompleted(nickname);
                    }

                    // ── MEMORY CHALLENGE every 3 questions (Memory-Game specific) ──
                    if (success && !isLastQuestion && nextIndex % 3 === 0) {
                        let challengeTime: number;
                        if (diff === "hard") challengeTime = 45000 + Math.random() * 15000; // 45-60s
                        else if (diff === "medium" || diff === "normal") challengeTime = 30000 + Math.random() * 10000; // 30-40s
                        else challengeTime = 20000 + Math.random() * 8000; // 20-28s
                        await abortableDelay(challengeTime, isAborted);
                        if (isAborted()) break;
                    }
                }
            } catch (err: any) {
                if (!isAborted() && !err.message?.includes("Stopped")) {
                    hasFatalError = true;
                    onError(nickname || `Bot#${botId}`, err.message || "Unknown error", true);
                }
            } finally {
                // Write finished_at + duration to DB in all exit scenarios EXCEPT:
                // 1. Bot completed normally (already written in the answer loop)
                // 2. Bot had a fatal error (already marked)
                // 3. A new run started (activeRunIdRef mismatch) — stale bot, skip
                // NOTE: We intentionally write even when stopped/game-finished so the
                // leaderboard shows a real duration instead of 00:00.
                const isStaleRun = activeRunIdRef.current !== botRunId;
                if (!isStaleRun && !completedNormally && !hasFatalError) {
                    try {
                        const now = getServerNow();
                        const durationLimitSec = sessionTotalTimeMinutesRef.current
                            ? sessionTotalTimeMinutesRef.current * 60 : 300;
                        // gameStartedAtMs is 0 only if bot never reached the active phase
                        // (aborted in lobby). In that case skip — no meaningful duration.
                        if (gameStartedAtMs > 0) {
                            const elapsed = Math.floor((now - gameStartedAtMs) / 1000);
                            const duration = Math.max(1, Math.min(elapsed, durationLimitSec));
                            await safeSupabaseCall(
                                () => supabasePlayers.from("participants").update({
                                    finished_at: new Date(now).toISOString(),
                                    duration,
                                }).eq("id", participantId),
                                // Don't use isAborted here — we want this write to succeed
                                // even after the game has officially ended.
                                undefined, 3, 600, "patch:finished_at_finally"
                            );
                        }
                    } catch (dbErr) {
                        console.error("Failed to mark bot as finished on exit:", dbErr);
                    }
                }
            }
        };

        runBot();
        return () => { mounted = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return null;
});
