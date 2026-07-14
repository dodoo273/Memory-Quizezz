"use client";

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
    supabasePlayers, participantsApi, sessionsApi, isPlayersSupabaseConfigured
} from "@/lib/supabase-players";
import { supabase } from "@/lib/supabase";
import { syncServerTime, getServerNow } from "@/lib/server-time";
import { Play, Trash2, StopCircle, Bot, Users, CheckCircle2, AlertCircle } from "lucide-react";
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogOverlay,
    DialogTitle,
} from "@/components/ui/dialog";
import { useAdminGuard } from "@/lib/admin-guard";
import { BotInstance, abortGlobalQueue } from "@/components/test/BotInstance";
import { useTranslation } from "react-i18next";

// Avatar styles using DiceBear API (same as test-100-players.html)
const AVATAR_STYLES = ['adventurer', 'avataaars', 'bottts', 'fun-emoji', 'lorelei', 'micah', 'pixel-art', 'thumbs'];

// Generate random avatar URL using DiceBear API
const generateAvatarUrl = (seed: string) => {
    const style = AVATAR_STYLES[Math.floor(Math.random() * AVATAR_STYLES.length)];
    return `https://api.dicebear.com/7.x/${style}/svg?seed=${seed}`;
};

import indonesianNames from "@/data/indonesian-names.json";

const pickRandom = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

class UniqueNicknameGenerator {
    private usedNames: Set<string> = new Set();
    private firstNames: string[];
    private middleNames: string[];
    private lastNames: string[];

    constructor() {
        this.firstNames = indonesianNames.firstNames;
        this.middleNames = indonesianNames.middleNames;
        this.lastNames = indonesianNames.lastNames;
    }

    generate(botId: number): string {
        const baseName = this.generateBase();
        // suffix makes the final name unique even if base collides
        const suffix = botId.toString(36).toUpperCase().padStart(2, "0");
        const name = `${baseName} ${suffix}`;
        return name;
    }

    private generateBase(): string {
        for (let attempts = 0; attempts < 50; attempts++) {
            // Bias toward 2-3 word names for variety
            const wordCount = Math.floor(Math.random() * 3) + 1;
            let nickname: string;
            if (wordCount === 1 || !this.lastNames?.length) {
                nickname = pickRandom(this.firstNames);
            } else if (wordCount === 2 || !this.middleNames?.length) {
                nickname = `${pickRandom(this.firstNames)} ${pickRandom(this.lastNames)}`;
            } else {
                nickname = `${pickRandom(this.firstNames)} ${pickRandom(this.middleNames)} ${pickRandom(this.lastNames)}`;
            }
            nickname = nickname.trim();
            if (!this.usedNames.has(nickname)) {
                this.usedNames.add(nickname);
                return nickname;
            }
        }
        // Absolute fallback — guaranteed unique
        return `${pickRandom(this.firstNames)} ${pickRandom(this.lastNames)}${Math.floor(Math.random() * 9999)}`;
    }

    reset(): void {
        this.usedNames.clear();
    }
}

interface BotParticipant {
    id: string;
    nickname: string;
    avatar: string;
}

interface SessionData {
    id: string;
    game_pin: string;
    status: string;
    settings: {
        questionCount: number;
        totalTimeLimit: number;
    };
    questions: any[];
    difficulty?: string;
}

export default function StressTestPage() {
    const { isAdmin, loading: adminLoading } = useAdminGuard();
    const { t } = useTranslation();

    const [roomCode, setRoomCode] = useState("");
    const [userCount, setUserCount] = useState(100);
    const [isRunning, setIsRunning] = useState(false);
    const [session, setSession] = useState<SessionData | null>(null);
    const [logs, setLogs] = useState<string[]>([]);
    const [errorLogs, setErrorLogs] = useState<string[]>([]);
    const [logFilter, setLogFilter] = useState<'all' | 'errors'>('all');

    const filteredLogs = useMemo(() => {
        if (logFilter === 'all') return logs;
        if (logFilter === 'errors') return errorLogs;
        return logs;
    }, [logs, errorLogs, logFilter]);

    const [gameEnded, setGameEnded] = useState(false);
    const [showCleanupDialog, setShowCleanupDialog] = useState(false);
    const [isCleaningUp, setIsCleaningUp] = useState(false);

    const [botParticipants, setBotParticipants] = useState<BotParticipant[]>([]);
    const [originalQuestions, setOriginalQuestions] = useState<any[]>([]);

    const [joinedCount, setJoinedCount] = useState(0);
    const [answeringCount, setAnsweringCount] = useState(0);
    const [completedCount, setCompletedCount] = useState(0);
    const [errorCount, setErrorCount] = useState(0);

    // Keep session.id even after stop, so CLEANUP can still delete participants
    const lastSessionIdRef = useRef<string | null>(null);

    const stopRef = useRef(false);
    const sessionChannelRef = useRef<any>(null);
    const channelCounterRef = useRef(0);
    const nicknameGeneratorRef = useRef(new UniqueNicknameGenerator());
    const isStartingRef = useRef(false);

    const completedCountRef = useRef(0);
    const errorCountRef = useRef(0);
    const joinedCountRef = useRef(0);
    const answeringCountRef = useRef(0);
    const statsDirtyRef = useRef(false);
    const totalBotsRef = useRef(0);
    const sessionStartedAtRef = useRef<number | null>(null);
    const allBotsDoneRef = useRef(false);
    const gameStatusRef = useRef<string>("waiting");
    const sessionRef = useRef<SessionData | null>(null);
    const runIdRef = useRef<number>(0);
    const [currentRunId, setCurrentRunId] = useState<number>(0);

    const activeInsertsRef = useRef<Set<string>>(new Set());

    const handleRegisterInsert = useCallback((id: string) => {
        activeInsertsRef.current.add(id);
    }, []);

    const handleUnregisterInsert = useCallback((id: string) => {
        activeInsertsRef.current.delete(id);
    }, []);

    // Logs (batched to reduce re-renders during high-concurrency tests)
    const pendingLogsRef = useRef<string[]>([]);
    const pendingErrorLogsRef = useRef<string[]>([]);

    const addLog = useCallback((message: string) => {
        const timestamp = new Date().toLocaleTimeString();
        const fullMsg = `[${timestamp}] ${message}`;
        pendingLogsRef.current.unshift(fullMsg);
        
        const isActualError = (
            message.includes("❌") || 
            message.includes("⚠️") || 
            message.includes("[Error]") || 
            message.includes("[Failure]")
        ) && !message.includes("❌ [Q");

        if (isActualError) {
            pendingErrorLogsRef.current.unshift(fullMsg);
        }
    }, []);

    useEffect(() => {
        const flushInterval = setInterval(() => {
            if (pendingLogsRef.current.length > 0) {
                const batch = pendingLogsRef.current;
                pendingLogsRef.current = [];
                setLogs((prev) => [...batch, ...prev].slice(0, 1000));
            }
            if (pendingErrorLogsRef.current.length > 0) {
                const batch = pendingErrorLogsRef.current;
                pendingErrorLogsRef.current = [];
                setErrorLogs((prev) => [...batch, ...prev].slice(0, 1000));
            }
            if (statsDirtyRef.current) {
                statsDirtyRef.current = false;
                setJoinedCount(joinedCountRef.current);
                setAnsweringCount(answeringCountRef.current);
                setCompletedCount(completedCountRef.current);
                setErrorCount(errorCountRef.current);
            }
        }, 300);
        return () => clearInterval(flushInterval);
    }, []);

    const isLoadedRef = useRef(false);

    // Load from localStorage on mount (client-side only)
    useEffect(() => {
        let savedRoomCode = "";
        let savedUserCount = 100;
        let savedLogs: string[] = [];
        let savedErrorLogs: string[] = [];
        let savedJoined = 0;
        let savedAnswering = 0;
        let savedCompleted = 0;
        let savedError = 0;
        let savedIsRunning = false;
        let savedSession: SessionData | null = null;
        let savedBotParticipants: BotParticipant[] = [];
        let savedOriginalQuestions: any[] = [];
        let savedGameEnded = false;

        try {
            savedRoomCode = localStorage.getItem("memoryquiz_test_roomCode") || "";
            savedUserCount = Number(localStorage.getItem("memoryquiz_test_userCount")) || 100;
            
            const logsStr = localStorage.getItem("memoryquiz_test_logs");
            if (logsStr && logsStr !== "undefined") savedLogs = JSON.parse(logsStr);
            
            const errLogsStr = localStorage.getItem("memoryquiz_test_errorLogs");
            if (errLogsStr && errLogsStr !== "undefined") savedErrorLogs = JSON.parse(errLogsStr);
            
            savedJoined = Number(localStorage.getItem("memoryquiz_test_joinedCount")) || 0;
            savedAnswering = Number(localStorage.getItem("memoryquiz_test_answeringCount")) || 0;
            savedCompleted = Number(localStorage.getItem("memoryquiz_test_completedCount")) || 0;
            savedError = Number(localStorage.getItem("memoryquiz_test_errorCount")) || 0;
            savedIsRunning = localStorage.getItem("memoryquiz_test_isRunning") === "true";
            
            const sessStr = localStorage.getItem("memoryquiz_test_session");
            if (sessStr && sessStr !== "undefined") savedSession = JSON.parse(sessStr);
            
            const botsStr = localStorage.getItem("memoryquiz_test_botParticipants");
            if (botsStr && botsStr !== "undefined") savedBotParticipants = JSON.parse(botsStr);
            
            const qStr = localStorage.getItem("memoryquiz_test_originalQuestions");
            if (qStr && qStr !== "undefined") savedOriginalQuestions = JSON.parse(qStr);
            
            savedGameEnded = localStorage.getItem("memoryquiz_test_gameEnded") === "true";
        } catch (e) {
            console.error("Error loading state from localStorage:", e);
        }

        setRoomCode(savedRoomCode);
        setUserCount(savedUserCount);
        setLogs(savedLogs);
        setErrorLogs(savedErrorLogs);
        setJoinedCount(savedJoined);
        setAnsweringCount(savedAnswering);
        setCompletedCount(savedCompleted);
        setErrorCount(savedError);
        setIsRunning(savedIsRunning);
        setSession(savedSession);
        setBotParticipants(savedBotParticipants);
        setOriginalQuestions(savedOriginalQuestions);
        setGameEnded(savedGameEnded);

        joinedCountRef.current = savedJoined;
        answeringCountRef.current = savedAnswering;
        completedCountRef.current = savedCompleted;
        errorCountRef.current = savedError;
        totalBotsRef.current = savedBotParticipants.length;
        if (savedSession) {
            gameStatusRef.current = savedSession.status;
            sessionRef.current = savedSession;
        }

        isLoadedRef.current = true;
    }, []);

    // Save to localStorage on change (gated by isLoadedRef to prevent overwrite on initial mount)
    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_roomCode", roomCode);
    }, [roomCode]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_userCount", String(userCount));
    }, [userCount]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_isRunning", String(isRunning));
    }, [isRunning]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        if (session) {
            localStorage.setItem("memoryquiz_test_session", JSON.stringify(session));
        } else {
            localStorage.removeItem("memoryquiz_test_session");
        }
    }, [session]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_logs", JSON.stringify(logs));
    }, [logs]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_errorLogs", JSON.stringify(errorLogs));
    }, [errorLogs]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_joinedCount", String(joinedCount));
    }, [joinedCount]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_answeringCount", String(answeringCount));
    }, [answeringCount]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_completedCount", String(completedCount));
    }, [completedCount]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_errorCount", String(errorCount));
    }, [errorCount]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_botParticipants", JSON.stringify(botParticipants));
    }, [botParticipants]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_originalQuestions", JSON.stringify(originalQuestions));
    }, [originalQuestions]);

    useEffect(() => {
        if (!isLoadedRef.current) return;
        localStorage.setItem("memoryquiz_test_gameEnded", String(gameEnded));
    }, [gameEnded]);

    // ── handleGameFinished (NitroQuiz pattern) ──────────────────────────────
    // Single, atomic termination point. Sets both flags synchronously so no
    // bot callback that fires in the same tick can still write to DB.
    const handleGameFinished = useCallback((isTimeout: boolean, wasAllBotsDone: boolean) => {
        if (gameStatusRef.current === "finished") return;
        gameStatusRef.current = "finished";
        stopRef.current = true;
        setIsRunning(false);
        isStartingRef.current = false;
        abortGlobalQueue(); // drain all pending DB writes instantly

        const endMsg = isTimeout
            ? `⏰ ${t("test.logs.game_ended_timeout")}`
            : wasAllBotsDone
                ? `🏁 ${t("test.logs.all_completed")}`
                : `🛑 ${t("test.logs.game_ended_host")}`;
        addLog(endMsg);
        setGameEnded(true);
    }, [addLog, t]);

    // Auto-mark session finished in DB when all bots complete
    const autoFinishSession = useCallback(async () => {
        if (!session?.id) return;
        try {
            await supabasePlayers
                .from("sessions")
                .update({ status: "finished", ended_at: new Date(getServerNow()).toISOString() })
                .eq("id", session.id);
        } catch (e) {
            console.error("Auto finish session failed:", e);
        }
    }, [session?.id]);

    // ── subscribeToSession (NitroQuiz pattern) ────────────────────────────────
    // Direct supabase channel instead of sessionsApi abstraction:
    // - Sets sessionStartedAtRef from DB started_at (not wall clock) for accuracy
    // - Parses started_at/ended_at to detect timeout vs host-end
    const subscribeToSession = useCallback((sessionId: string) => {
        if (sessionChannelRef.current) {
            try { supabasePlayers.removeChannel(sessionChannelRef.current); } catch {}
            sessionChannelRef.current = null;
        }

        // Use unique channel name each time to prevent Supabase reusing a subscribed channel
        channelCounterRef.current += 1;
        const uniqueName = `test-session-${sessionId}-${channelCounterRef.current}`;
        const channel = supabasePlayers
            .channel(uniqueName)
            .on(
                "postgres_changes",
                { event: "UPDATE", schema: "public", table: "sessions", filter: `id=eq.${sessionId}` },
                (payload) => {
                    const newStatus = payload.new?.status as string | undefined;
                    if (!newStatus) return;

                    if (newStatus === "active" && gameStatusRef.current !== "active") {
                        gameStatusRef.current = "active";
                        if (payload.new?.started_at && !sessionStartedAtRef.current) {
                            sessionStartedAtRef.current = new Date(payload.new.started_at as string).getTime();
                        } else if (!sessionStartedAtRef.current) {
                            sessionStartedAtRef.current = getServerNow();
                        }
                        addLog(`🎮 ${t("test.logs.game_started")}`);
                    } else if (newStatus === "finished" && gameStatusRef.current !== "finished") {
                        const startedAtStr = payload.new?.started_at as string | null;
                        const endedAtStr = payload.new?.ended_at as string | null;
                        const timeLimitSec = sessionRef.current?.settings?.totalTimeLimit || 300;
                        let isTimeout = false;
                        if (startedAtStr && endedAtStr) {
                            const totalDuration = (new Date(endedAtStr).getTime() - new Date(startedAtStr).getTime()) / 1000;
                            isTimeout = totalDuration >= timeLimitSec - 5;
                        } else {
                            const startMs = sessionStartedAtRef.current;
                            const elapsedSec = startMs ? (getServerNow() - startMs) / 1000 : 0;
                            isTimeout = elapsedSec >= timeLimitSec - 5;
                        }
                        handleGameFinished(isTimeout, allBotsDoneRef.current);
                    }
                }
            )
            .on(
                "postgres_changes",
                { event: "DELETE", schema: "public", table: "sessions", filter: `id=eq.${sessionId}` },
                () => {
                    addLog(`🗑️ ${t("test.logs.session_deleted")}`);
                    handleGameFinished(false, false);
                }
            )
            .subscribe();

        sessionChannelRef.current = channel;
    }, [addLog, handleGameFinished, t]);

    // Re-subscribe only on mount if session was restored from localStorage (isRunning=true but no channel)
    useEffect(() => {
        if (!isLoadedRef.current) return;
        // Only re-subscribe on mount restore — do NOT put subscribeToSession in deps to avoid re-runs
        if (isRunning && session?.id && !sessionChannelRef.current) {
            subscribeToSession(session.id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isRunning, session?.id]);

    // Polling fallback — guards against Realtime websocket drops under high load
    useEffect(() => {
        if (!isRunning || !session?.id) return;

        const interval = setInterval(async () => {
            if (gameStatusRef.current === "finished") return;
            try {
                const { data } = await supabasePlayers
                    .from("sessions")
                    .select("status, started_at, ended_at, total_time_minutes")
                    .eq("id", session.id)
                    .maybeSingle();

                if (!data) {
                    handleGameFinished(false, false);
                    return;
                }

                const newStatus = data.status as string;
                if (newStatus === "active" && gameStatusRef.current !== "active") {
                    gameStatusRef.current = "active";
                    if (data.started_at && !sessionStartedAtRef.current) {
                        sessionStartedAtRef.current = new Date(data.started_at as string).getTime();
                    } else if (!sessionStartedAtRef.current) {
                        sessionStartedAtRef.current = getServerNow();
                    }
                    addLog(`🎮 ${t("test.logs.game_started")}`);
                } else if (newStatus === "finished" && gameStatusRef.current !== "finished") {
                    const startedAtStr = data.started_at as string | null;
                    const endedAtStr = data.ended_at as string | null;
                    const timeLimitSec = (data.total_time_minutes as number ?? 5) * 60;
                    let isTimeout = false;
                    if (startedAtStr && endedAtStr) {
                        const dur = (new Date(endedAtStr).getTime() - new Date(startedAtStr).getTime()) / 1000;
                        isTimeout = dur >= timeLimitSec - 5;
                    } else {
                        const startMs = sessionStartedAtRef.current;
                        isTimeout = startMs ? (getServerNow() - startMs) / 1000 >= timeLimitSec - 5 : false;
                    }
                    handleGameFinished(isTimeout, allBotsDoneRef.current);
                }
            } catch (err) {
                console.error("Polling fallback error:", err);
            }
        }, 4000);

        return () => clearInterval(interval);
    }, [isRunning, session?.id, addLog, handleGameFinished, t]);



    // Fetch session - try Supabase B first, create from Supabase A if needed
    const fetchSession = async (code: string): Promise<SessionData | null> => {
        if (!isPlayersSupabaseConfigured()) {
            addLog(`❌ Players Supabase not configured`);
            return null;
        }

        let sessionB = await sessionsApi.getSession(code);

        if (sessionB) {
            return {
                id: sessionB.id,
                game_pin: sessionB.game_pin,
                status: sessionB.status,
                settings: {
                    questionCount: sessionB.question_limit || 10,
                    totalTimeLimit: sessionB.total_time_minutes ? sessionB.total_time_minutes * 60 : 5 * 60
                },
                questions: sessionB.current_questions || [],
                difficulty: sessionB.difficulty || 'easy'
            };
        }

        addLog(`⚠️ Session not in Supabase B, checking Supabase A...`);

        const { data: sessionA, error } = await supabase
            .from("game_sessions")
            .select("id, game_pin, host_id, quiz_id, quiz_detail, status, total_time_minutes, question_limit, current_questions")
            .eq("game_pin", code)
            .single();

        if (error || !sessionA) {
            addLog(`❌ Session not found in any database: ${code}`);
            return null;
        }

        addLog(`📋 Found session in Supabase A, creating in Supabase B...`);

        const questionCount = sessionA.question_limit === 'all'
            ? (sessionA.current_questions?.length || 0)
            : parseInt(sessionA.question_limit || '10');

        const newSessionB = await sessionsApi.createSession({
            game_pin: sessionA.game_pin,
            host_id: sessionA.host_id,
            quiz_id: sessionA.quiz_id,
            settings: {
                questionCount,
                totalTimeLimit: (sessionA.total_time_minutes || 5) * 60
            },
            questions: sessionA.current_questions || [],
            difficulty: sessionA.quiz_detail?.gameMode || 'easy'
        });

        if (!newSessionB) {
            addLog(`❌ Failed to create session in Supabase B`);
            return null;
        }

        if (sessionA.status !== 'waiting') {
            await sessionsApi.updateStatus(sessionA.game_pin, sessionA.status as any);
        }

        addLog(`✅ Session synced to Supabase B`);
        return {
            id: newSessionB.id,
            game_pin: newSessionB.game_pin,
            status: sessionA.status,
            settings: {
                questionCount: newSessionB.question_limit || 10,
                totalTimeLimit: newSessionB.total_time_minutes ? newSessionB.total_time_minutes * 60 : 5 * 60
            },
            questions: newSessionB.current_questions || [],
            difficulty: newSessionB.difficulty || 'easy'
        };
    };

    // (handleGameFinished, autoFinishSession, subscribeToSession defined above)

    // ── Bot callbacks (NitroQuiz pattern) ───────────────────────────────────
    const handleBotJoined = useCallback((nickname: string) => {
        if (stopRef.current) return;
        joinedCountRef.current += 1;
        statsDirtyRef.current = true;
        addLog(`📥 ${t("test.logs.join")}: ${nickname}`);
    }, [addLog, t]);

    const handleBotAnswered = useCallback((nickname: string, questionIndex: number, isCorrect?: boolean, score?: number) => {
        if (stopRef.current) return;
        answeringCountRef.current += 1;
        statsDirtyRef.current = true;
        if (isCorrect || questionIndex % 5 === 0) {
            const emoji = isCorrect ? "✅" : "❌";
            addLog(`${emoji} [Q${questionIndex}] ${nickname} - ${score ?? 0}`);
        }
    }, [addLog]);

    const handleBotCompleted = useCallback((nickname: string) => {
        if (stopRef.current) return;
        const next = completedCountRef.current + 1;
        completedCountRef.current = next;
        statsDirtyRef.current = true;
        const total = totalBotsRef.current;
        // Log every 10th completion or final one — avoids flooding 1000-bot logs
        if (next % 10 === 0 || next === total) {
            addLog(`🏁 ${t("test.logs.finished")}: ${nickname}`);
        }
        if (total > 0 && next + errorCountRef.current >= total) {
            allBotsDoneRef.current = true;
            if (gameStatusRef.current === "active") {
                void autoFinishSession();
                handleGameFinished(false, true);
            }
        }
    }, [addLog, autoFinishSession, handleGameFinished, t]);

    const handleBotError = useCallback((nickname: string, error: string, isFatal?: boolean) => {
        if (stopRef.current) return;
        if (isFatal) {
            const next = errorCountRef.current + 1;
            errorCountRef.current = next;
            statsDirtyRef.current = true;
            const total = totalBotsRef.current;
            if (total > 0 && completedCountRef.current + next >= total) {
                allBotsDoneRef.current = true;
                if (gameStatusRef.current === "active") {
                    void autoFinishSession();
                    handleGameFinished(false, true);
                }
            }
        }
        if (isFatal) {
            addLog(`❌ [FATAL] ${nickname}: ${error}`);
        } else {
            addLog(`❌ ${nickname}: ${error}`);
        }
    }, [addLog, autoFinishSession, handleGameFinished]);

    const handleBotStatus = useCallback((_nickname: string, _status: string) => {
        // Neutralized to reduce log clutter during gameplay
    }, []);

    const safeDeleteParticipants = async (sessId: string): Promise<{ success: boolean; error: any }> => {
        // Silent cleanup — no logs for normal startup purge
        for (let attempt = 1; attempt <= 3; attempt++) {
            const { error } = await supabasePlayers
                .from("participants")
                .delete()
                .eq("session_id", sessId);
            if (!error) return { success: true, error: null };
            await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        }
        return { success: false, error: new Error("Failed to delete participants after 3 attempts") };
    };

    const batchJoinBots = async (
        sessId: string,
        count: number,
    ): Promise<BotParticipant[] | null> => {
        nicknameGeneratorRef.current.reset();

        const bots: BotParticipant[] = [];
        const dbParticipants: Record<string, unknown>[] = [];

        for (let i = 0; i < count; i++) {
            const id = participantsApi.generatePlayerId();
            const nickname = nicknameGeneratorRef.current.generate(i);
            const avatar = generateAvatarUrl(`bot-${id}`);
            bots.push({ id, nickname, avatar });
            dbParticipants.push({
                id,
                session_id: sessId,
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
        }

        const chunkSize = 100;
        const successfullyJoinedBots: BotParticipant[] = [];

        try {
            for (let i = 0; i < dbParticipants.length; i += chunkSize) {
                if (stopRef.current) {
                    addLog(`🛑 ${t("test.logs.simulation_stopped")}`);
                    return successfullyJoinedBots.length > 0 ? successfullyJoinedBots : null;
                }
                const chunk = dbParticipants.slice(i, i + chunkSize);
                const chunkBots = bots.slice(i, i + chunkSize);
                
                let success = false;
                let lastError = null;
                for (let attempt = 1; attempt <= 3; attempt++) {
                    if (stopRef.current) break;
                    
                    const { error } = await supabasePlayers.from("participants").upsert(chunk);

                    if (!error) {
                        success = true;
                        break;
                    }
                    lastError = error;
                    await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
                }

                if (!success) {
                    throw new Error(lastError?.message || "Failed to batch insert bots");
                }

                successfullyJoinedBots.push(...chunkBots);

                // Log each bot individually as joined
                for (const bot of chunkBots) {
                    addLog(`📥 ${t("test.logs.join")}: ${bot.nickname}`);
                }

                await new Promise((resolve) => setTimeout(resolve, 100));
            }

            // Set joined count ONCE after all chunks — prevents inflation from stale bots calling onJoined
            joinedCountRef.current = successfullyJoinedBots.length;
            statsDirtyRef.current = true;
            return successfullyJoinedBots;
        } catch (err: any) {
            addLog(`❌ Batch join failed: ${err.message || err}`);
            return null;
        }
    };

    // Main test runner
    const startTest = async () => {
        if (isStartingRef.current || isRunning) return;
        if (!roomCode.trim()) {
            addLog(`❌ ${t("test.logs.enter_pin")}`);
            return;
        }

        if (!isPlayersSupabaseConfigured()) {
            addLog("❌ Players Supabase not configured");
            return;
        }

        isStartingRef.current = true;
        stopRef.current = true; // Signal old bots to abort immediately
        abortGlobalQueue(); // ← Instantly drain all pending DB writes from the previous run
        runIdRef.current += 1;
        const newRunId = runIdRef.current;
        setCurrentRunId(newRunId);

        // Sync server time before starting so all timing is server-accurate
        await syncServerTime().catch(() => {});

        // 1. Immediately reset states to unmount old bots
        setBotParticipants([]);
        setSession(null);
        sessionRef.current = null;
        gameStatusRef.current = "waiting"; // ← CRITICAL: reset so new bots don't exit lobby loop immediately
        lastSessionIdRef.current = null;
        setIsRunning(false);

        setLogs([]);
        setErrorLogs([]);
        setJoinedCount(0);
        setAnsweringCount(0);
        setCompletedCount(0);
        setErrorCount(0);

        completedCountRef.current = 0;
        errorCountRef.current = 0;
        joinedCountRef.current = 0;
        answeringCountRef.current = 0;
        statsDirtyRef.current = true;
        totalBotsRef.current = 0;
        sessionStartedAtRef.current = null;
        allBotsDoneRef.current = false;
        setGameEnded(false);

        // Force-clear any lingering activeInserts without blocking
        activeInsertsRef.current.clear();

        // Remove old session channel correctly
        if (sessionChannelRef.current) {
            try {
                await supabasePlayers.removeChannel(sessionChannelRef.current);
            } catch (err) {}
            sessionChannelRef.current = null;
        }

        addLog(`🧪 ${t("test.logs.starting_sim", { code: roomCode })}`);

        const sess = await fetchSession(roomCode);
        if (!sess) {
            isStartingRef.current = false;
            return;
        }

        if (!sess.questions || sess.questions.length === 0) {
            addLog(`❌ ${t("test.logs.questions_empty")}`);
            isStartingRef.current = false;
            return;
        }

        setOriginalQuestions(sess.questions);
        subscribeToSession(sess.id); // ← use session UUID, not game_pin — filter is id=eq.{uuid}
        addLog(`✅ Session found: ${sess.status}`);

        // Single cleanup attempt — simplified, no retry loop
        const { success: cleanupSuccess, error: cleanupErr } = await safeDeleteParticipants(sess.id);
        if (!cleanupSuccess) {
            addLog(`⚠️ Cleanup had issues (${cleanupErr?.message || cleanupErr}), proceeding anyway.`);
        }

        await new Promise((resolve) => setTimeout(resolve, 300));

        // Enable new run
        stopRef.current = false;
        gameStatusRef.current = sess.status;

        const joinedBots = await batchJoinBots(sess.id, userCount);
        if (stopRef.current) {
            addLog("🛑 Start aborted: Stop was requested during bot joining.");
            isStartingRef.current = false;
            return;
        }
        if (!joinedBots || joinedBots.length === 0) {
            isStartingRef.current = false;
            return;
        }

        setBotParticipants(joinedBots);
        totalBotsRef.current = joinedBots.length;
        lastSessionIdRef.current = sess.id; // Persist for post-stop CLEANUP
        setSession(sess);
        sessionRef.current = sess;
        if (sess.status === "active") {
            // Use server-synced time so elapsed duration calculations are accurate
            sessionStartedAtRef.current = getServerNow();
        }
        setIsRunning(true);

        isStartingRef.current = false;
    };

    const stopTest = () => {
        stopRef.current = true;
        abortGlobalQueue(); // ← Instantly drain all pending DB writes — stops all bot activity NOW
        runIdRef.current += 1;
        setCurrentRunId(0);
        gameStatusRef.current = "finished";
        if (sessionChannelRef.current) {
            try {
                sessionChannelRef.current();
            } catch (err) {}
            sessionChannelRef.current = null;
        }
        addLog(`⛔ ${t("test.logs.simulation_stopped")}`);
        setIsRunning(false);
        isStartingRef.current = false;
        // Don't null out session here — keep it so CLEANUP button can still delete participants
        // setSession(null) intentionally omitted
        sessionRef.current = null;
    };

    useEffect(() => {
        return () => {
            if (sessionChannelRef.current) {
                try {
                    sessionChannelRef.current();
                } catch (err) {}
                sessionChannelRef.current = null;
            }
        };
    }, []);

    const cleanupUsers = async () => {
        const sessionId = session?.id || lastSessionIdRef.current;
        if (!sessionId) {
            addLog("❌ No session to clean up");
            setShowCleanupDialog(false);
            return;
        }
        setIsCleaningUp(true);
        addLog(`🧹 ${t("test.logs.purging_records")}`);

        const { error } = await supabasePlayers
            .from("participants")
            .delete()
            .eq("session_id", sessionId);

        if (error) {
            addLog(`❌ ${t("test.logs.purge_failed", { error: error.message })}`);
        } else {
            addLog(`✅ ${t("test.logs.purged_all")}`);
        }

        joinedCountRef.current = 0;
        answeringCountRef.current = 0;
        completedCountRef.current = 0;
        errorCountRef.current = 0;
        statsDirtyRef.current = true;
        allBotsDoneRef.current = false;
        setBotParticipants([]);
        setSession(null);
        sessionRef.current = null;
        lastSessionIdRef.current = null;
        setIsCleaningUp(false);
        setShowCleanupDialog(false);
    };

    if (adminLoading) {
        return (
            <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
                <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
                <div className="relative z-10 text-center">
                    <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-white shadow-xl flex items-center justify-center mx-auto mb-4 animate-pulse">
                        <Bot className="w-8 h-8 text-white" />
                    </div>
                    <p className="text-white font-bold pixel-font">Checking permissions...</p>
                </div>
            </div>
        );
    }

    if (!isAdmin) {
        return (
            <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
                <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
                <div className="relative z-10 text-center">
                    <div className="w-16 h-16 bg-gradient-to-br from-red-600 to-red-800 rounded-lg border-4 border-white shadow-xl flex items-center justify-center mx-auto mb-4">
                        <AlertCircle className="w-8 h-8 text-white" />
                    </div>
                    <p className="text-red-400 font-bold pixel-font text-lg">Access Denied</p>
                    <p className="text-gray-400 text-sm mt-2">Admin role required</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
            {/* Pixel Grid */}
            <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
            {/* Scanlines */}
            <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
            {/* Floating glow orbs */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
                <div className="absolute top-20 left-10 w-32 h-32 opacity-20 animate-float"><div className="w-full h-full rounded-full bg-gradient-to-r from-blue-400 to-purple-400 blur-xl"></div></div>
                <div className="absolute top-40 right-20 w-24 h-24 opacity-30 animate-float-delayed"><div className="w-full h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-400 blur-lg"></div></div>
                <div className="absolute bottom-32 left-1/4 w-40 h-40 opacity-20 animate-float-slow"><div className="w-full h-full rounded-full bg-gradient-to-r from-purple-400 to-pink-400 blur-2xl"></div></div>
            </div>

            <PageCornerLogos memoryQuizNoLink />

            <div className={`relative z-10 min-h-screen overflow-y-auto ${pageCornerLogoContentPadding}`}>
                <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">

                    {/* Control Panel */}
                    <div className="bg-linear-to-br from-blue-500/20 to-purple-500/20 border-2 sm:border-4 border-white/30 rounded-lg p-4 sm:p-6 pixel-lobby-card">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                            <div>
                                <label className="text-xs text-slate-300 font-bold pixel-font uppercase tracking-widest block mb-1.5">{t("test.room_pin")}</label>
                                <Input
                                    value={roomCode}
                                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                                    placeholder="XXXXXX"
                                    className="bg-black/40 border-2 border-white/20 text-white font-mono font-bold text-lg tracking-widest placeholder:text-white/30 focus:border-cyan-400/60 rounded-lg"
                                    disabled={isRunning}
                                />
                            </div>
                            <div>
                                <label className="text-xs text-slate-300 font-bold pixel-font uppercase tracking-widest block mb-1.5">
                                    {t("test.bots_count")}: <span className="text-cyan-400">{userCount}</span>
                                </label>
                                <Slider
                                    value={[userCount]}
                                    onValueChange={([v]) => setUserCount(v)}
                                    min={50} max={1000} step={50}
                                    disabled={isRunning}
                                    className="mt-3"
                                />
                            </div>
                        </div>



                        <div className="flex gap-3">
                            {!isRunning ? (
                                <button
                                    onClick={startTest}
                                    className="flex-1 bg-gradient-to-br from-cyan-500 to-blue-600 border border-cyan-400/50 rounded-lg shadow-[0_0_15px_rgba(34,211,238,0.3)] font-bold text-white hover:shadow-[0_0_25px_rgba(34,211,238,0.5)] transform hover:-translate-y-0.5 transition-all px-4 py-3 flex items-center justify-center gap-2 pixel-font tracking-widest text-sm sm:text-base"
                                >
                                    <Play className="w-5 h-5 fill-white" /> {t("test.start_sim")}
                                </button>
                            ) : (
                                <button
                                    onClick={stopTest}
                                    className="flex-1 bg-gradient-to-br from-red-500 to-red-700 border border-red-400/50 rounded-lg shadow-[0_0_15px_rgba(239,68,68,0.3)] font-bold text-white hover:shadow-[0_0_25px_rgba(239,68,68,0.5)] transform hover:-translate-y-0.5 transition-all px-4 py-3 flex items-center justify-center gap-2 animate-pulse pixel-font tracking-widest text-sm sm:text-base"
                                >
                                    <StopCircle className="w-5 h-5" /> {t("test.stop_sim")}
                                </button>
                            )}
                             <button
                                onClick={() => setShowCleanupDialog(true)}
                                disabled={isRunning || isCleaningUp || (!session && !lastSessionIdRef.current)}
                                className="bg-gradient-to-br from-purple-500 to-purple-700 border border-purple-400/50 rounded-lg shadow-[0_0_15px_rgba(168,85,247,0.3)] font-bold text-white hover:shadow-[0_0_25px_rgba(168,85,247,0.5)] transform hover:-translate-y-0.5 transition-all px-6 py-3 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-[0_0_15px_rgba(168,85,247,0.3)] pixel-font tracking-widest text-sm sm:text-base"
                            >
                                <Trash2 className="w-5 h-5" /> {t("test.purge_records")}
                            </button>
                        </div>
                    </div>

                    {/* Stats Grid */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {[
                            { count: joinedCount, label: t("test.joined"), icon: <Users className="w-4 h-4" />, color: 'from-cyan-500/20 to-blue-500/20 border-cyan-400/50', iconColor: 'text-cyan-400' },
                            { count: answeringCount, label: t("test.answers"), icon: <Bot className="w-4 h-4" />, color: 'from-blue-500/20 to-purple-500/20 border-purple-400/50', iconColor: 'text-purple-400' },
                            { count: completedCount, label: t("test.completed"), icon: <CheckCircle2 className="w-4 h-4" />, color: 'from-emerald-600/20 to-green-600/20 border-emerald-400/50', iconColor: 'text-emerald-400' },
                            { count: errorCount, label: t("test.errors"), icon: <AlertCircle className="w-4 h-4" />, color: 'from-red-600/20 to-red-800/20 border-red-400/50', iconColor: 'text-red-400' },
                        ].map(({ count, label, icon, color, iconColor }) => (
                            <div key={label} className={`bg-gradient-to-br ${color} border-2 rounded-lg p-3 sm:p-4 pixel-lobby-card text-center flex flex-col items-center justify-center`}>
                                <div className={`flex items-center justify-center mb-1 ${iconColor}`}>{icon}</div>
                                <div className={`text-4xl sm:text-5xl font-black text-white pixel-font leading-none py-1`}>{count}</div>
                                <div className={`text-xs font-bold text-white/90 pixel-font uppercase tracking-widest mt-1`}>{label}</div>
                            </div>
                        ))}
                    </div>

                    {/* Logs */}
                    <div className="bg-linear-to-br from-blue-500/20 to-purple-500/20 border-2 sm:border-4 border-white/30 rounded-lg p-4 sm:p-6 pixel-lobby-card">
                        <div className="flex items-center justify-between mb-4 border-b border-white/10 pb-3">
                            <div className="flex items-center gap-2">
                                {isRunning && <div className="w-2.5 h-2.5 rounded-full bg-green-400 animate-pulse"></div>}
                                <h2 className="text-sm font-bold text-purple-400 pixel-font uppercase tracking-widest">{t("test.telemetry_title")}</h2>
                            </div>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => setLogFilter('all')}
                                    className={`px-3 py-1 text-[10px] font-bold uppercase tracking-wider rounded pixel-font transition-all ${
                                        logFilter === 'all'
                                            ? 'bg-purple-600 text-white font-extrabold shadow-[0_0_10px_rgba(168,85,247,0.4)] border border-purple-500'
                                            : 'bg-black/40 text-slate-400 border border-white/10 hover:bg-black/60 hover:text-white'
                                    }`}
                                >
                                    {t("test.filter_all")}
                                </button>
                                <button
                                    onClick={() => setLogFilter('errors')}
                                    className={`px-3 py-1 text-[10px] font-bold uppercase tracking-wider rounded pixel-font transition-all ${
                                        logFilter === 'errors'
                                            ? 'bg-red-600 text-white font-extrabold shadow-[0_0_10px_rgba(239,68,68,0.4)] border border-red-500'
                                            : 'bg-black/40 text-slate-400 border border-white/10 hover:bg-black/60 hover:text-white'
                                    }`}
                                >
                                    {t("test.filter_errors")}
                                </button>
                            </div>
                        </div>
                        <div className="h-64 overflow-y-auto bg-black/50 rounded-lg p-3 font-mono text-xs space-y-0.5 border-2 border-white/10">
                            {filteredLogs.length === 0 ? (
                                <div className="text-slate-500 italic">
                                    {logFilter === 'errors' ? t("test.logs.no_errors") : t("test.telemetry_idle")}
                                </div>
                            ) : (
                                filteredLogs.map((log, i) => (
                                    <div key={i} className={`leading-relaxed ${
                                        log.includes("✓") || log.includes("✅") ? "text-green-400" :
                                        log.includes("❌") ? "text-red-400" :
                                        log.includes("🏁") ? "text-yellow-400" :
                                        log.includes("🎮") ? "text-purple-400" :
                                        log.includes("🧠") ? "text-blue-400" :
                                        log.includes("⚠️") ? "text-yellow-300" :
                                        "text-slate-300"
                                    }`}>
                                        {log}
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                </div>
            </div>

            {/* Render Bot Instances (Invisible) */}
            {isRunning && session && botParticipants.length > 0 && (
                <>
                    {botParticipants.map((bot, i) => (
                        <BotInstance
                            key={`bot-${bot.id}`}
                            botId={i}
                            totalBots={botParticipants.length}
                            completedCountRef={completedCountRef}
                            errorCountRef={errorCountRef}
                            sessionId={session.id}
                            roomCode={roomCode}
                            participantId={bot.id}
                            nickname={bot.nickname}
                            avatar={bot.avatar}
                            avatarOptions={AVATAR_STYLES}
                            onJoined={handleBotJoined}
                            onAnswered={handleBotAnswered}
                            onCompleted={handleBotCompleted}
                            onError={handleBotError}
                            onRegisterInsert={handleRegisterInsert}
                            onUnregisterInsert={handleUnregisterInsert}
                            onStatus={handleBotStatus}
                            stopSignal={stopRef}
                            gameStatus={gameStatusRef}
                            originalQuestions={originalQuestions}
                            sessionStartedAt={sessionStartedAtRef}
                            sessionTotalTimeMinutes={session.settings?.totalTimeLimit ? session.settings.totalTimeLimit / 60 : 5}
                            difficulty={session.difficulty || 'easy'}
                            botRunId={currentRunId}
                            activeRunIdRef={runIdRef}
                            skipJoinInsert={true}
                        />
                    ))}
                </>
            )}

            {/* Cleanup Confirmation Dialog */}
            <Dialog open={showCleanupDialog} onOpenChange={setShowCleanupDialog}>
                <DialogOverlay className="bg-black/70 backdrop-blur-sm fixed inset-0 z-50" />
                <DialogContent showCloseButton={false} className="bg-slate-900 border-2 sm:border-4 border-white/30 max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-xl text-white font-bold pixel-font text-center">
                            🗑️ {t("test.dialog_title")}
                        </DialogTitle>
                        <DialogDescription className="text-center text-slate-300 text-sm mt-3">
                            {t("test.dialog_desc")}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="flex gap-3 mt-6">
                        <button
                            onClick={() => setShowCleanupDialog(false)}
                            disabled={isCleaningUp}
                            className="flex-1 bg-black/40 border-2 border-white/20 text-white font-bold pixel-font py-2 rounded-lg hover:bg-white/10 transition-all disabled:opacity-50"
                        >
                            {t("test.cancel")}
                        </button>
                        <button
                            onClick={cleanupUsers}
                            disabled={isCleaningUp}
                            className="flex-1 bg-gradient-to-br from-red-500 to-red-700 border-2 border-black text-white font-bold pixel-font py-2 rounded-lg hover:opacity-90 transition-all disabled:opacity-50"
                        >
                            {isCleaningUp ? t("test.purging") : t("test.confirm_purge")}
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
