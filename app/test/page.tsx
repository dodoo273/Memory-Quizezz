"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
    supabasePlayers, participantsApi, sessionsApi, isPlayersSupabaseConfigured
} from "@/lib/supabase-players";
import { supabase } from "@/lib/supabase";
import { Play, Trash2, StopCircle, Bot, Users, CheckCircle2, AlertCircle, Terminal } from "lucide-react";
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

// Avatar styles using DiceBear API (same as test-100-players.html)
const AVATAR_STYLES = ['adventurer', 'avataaars', 'bottts', 'fun-emoji', 'lorelei', 'micah', 'pixel-art', 'thumbs'];

// Generate random avatar URL using DiceBear API
const generateAvatarUrl = (seed: string) => {
    const style = AVATAR_STYLES[Math.floor(Math.random() * AVATAR_STYLES.length)];
    return `https://api.dicebear.com/7.x/${style}/svg?seed=${seed}`;
};

// Random name generators (same as test-100-players.html)
const adjectives = ['Happy', 'Swift', 'Brave', 'Clever', 'Mighty', 'Silent', 'Cosmic', 'Thunder', 'Shadow', 'Golden'];
const nouns = ['Tiger', 'Dragon', 'Phoenix', 'Wolf', 'Eagle', 'Lion', 'Hawk', 'Bear', 'Shark', 'Falcon'];

interface TestUser {
    id: string;
    nickname: string;
    currentQuestion: number;
    correctAnswers: number;
    score: number;
    completed: boolean;
    startTime?: number;
    duration?: number;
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
}

export default function StressTestPage() {
    // Admin guard - only admins can access this page
    const { isAdmin, loading: adminLoading } = useAdminGuard();

    const [roomCode, setRoomCode] = useState("");
    const [userCount, setUserCount] = useState(100);
    const [isRunning, setIsRunning] = useState(false);
    const [session, setSession] = useState<SessionData | null>(null);
    const [logs, setLogs] = useState<string[]>([]);

    const [joinedCount, setJoinedCount] = useState(0);
    const [answeringCount, setAnsweringCount] = useState(0);
    const [completedCount, setCompletedCount] = useState(0);
    const [errorCount, setErrorCount] = useState(0);
    const [gameEnded, setGameEnded] = useState(false);
    const [showCleanupDialog, setShowCleanupDialog] = useState(false);
    const [isCleaningUp, setIsCleaningUp] = useState(false);

    // Answer interval settings (in seconds)
    const [answerIntervalMin, setAnswerIntervalMin] = useState(3);
    const [answerIntervalMax, setAnswerIntervalMax] = useState(10);

    const stopRef = useRef(false);
    const usersRef = useRef<TestUser[]>([]);
    const sessionChannelRef = useRef<any>(null);
    const firstBotFinishedRef = useRef(false);

    const addLog = useCallback((message: string) => {
        const timestamp = new Date().toLocaleTimeString();
        setLogs(prev => [`[${timestamp}] ${message}`, ...prev.slice(0, 199)]);
    }, []);

    // Random delay between min and max milliseconds
    const randomDelayRange = (minMs: number, maxMs: number) =>
        new Promise(resolve => setTimeout(resolve, minMs + Math.random() * (maxMs - minMs)));

    // Fetch session - try Supabase B first, create from Supabase A if needed
    const fetchSession = async (code: string): Promise<SessionData | null> => {
        if (!isPlayersSupabaseConfigured()) {
            addLog(`❌ Players Supabase not configured`);
            return null;
        }

        // Try Supabase B first
        let sessionB = await sessionsApi.getSession(code);

        if (sessionB) {
            // Don't log every time - only first time is logged by caller
            return {
                id: sessionB.id,
                game_pin: sessionB.game_pin,
                status: sessionB.status,
                settings: {
                    questionCount: sessionB.question_limit || 10,
                    totalTimeLimit: sessionB.total_time_minutes ? sessionB.total_time_minutes * 60 : 5 * 60
                },
                questions: sessionB.current_questions || []
            };
        }

        // Not found in Supabase B - try to get from Supabase A and create in B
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

        // Calculate settings
        const questionCount = sessionA.question_limit === 'all'
            ? (sessionA.current_questions?.length || 0)
            : parseInt(sessionA.question_limit || '10');

        // Create session in Supabase B
        const newSessionB = await sessionsApi.createSession({
            game_pin: sessionA.game_pin,
            host_id: sessionA.host_id,
            quiz_id: sessionA.quiz_id,
            settings: {
                questionCount,
                totalTimeLimit: (sessionA.total_time_minutes || 5) * 60
            },
            questions: sessionA.current_questions || []
        });

        if (!newSessionB) {
            addLog(`❌ Failed to create session in Supabase B`);
            return null;
        }

        // Update status if needed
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
            questions: newSessionB.current_questions || []
        };
    };

    // Subscribe to session changes (detect game end)
    const subscribeToSession = (gamePin: string) => {
        sessionChannelRef.current = sessionsApi.subscribeToSession(gamePin, (sessionUpdate) => {
            if (!sessionUpdate) {
                addLog("🗑️ Session deleted by host!");
                setGameEnded(true);
                stopRef.current = true;
            } else if (sessionUpdate.status === "finished") {
                addLog("🛑 Host ended the game!");
                setGameEnded(true);
                stopRef.current = true;
            } else if (sessionUpdate.status === "active") {
                addLog("🎮 Game started by host!");
            }
        });
    };

    // Phase 1: Join all users CONCURRENTLY with random delays (1-10s each)
    const joinUsersConcurrently = async (gamePin: string) => {
        addLog(`🚀 Joining ${userCount} users concurrently (1-10s delays)...`);

        const joinPromises = Array.from({ length: userCount }, async (_, i) => {
            // Tiap bot diberi jeda acak sangat cepat (50 - 1000ms) agar semua bot langsung masuk dengan cepat
            await randomDelayRange(50, 1000);

            if (stopRef.current) return null;

            const playerId = participantsApi.generatePlayerId();
            // Generate random nickname like test-100-players.html
            const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
            const noun = nouns[Math.floor(Math.random() * nouns.length)];
            const num = Math.floor(Math.random() * 1000);
            const nickname = `${adj}${noun}${num}`;
            const avatar = generateAvatarUrl(`bot-${playerId}`);

            const result = await participantsApi.addParticipant(
                gamePin,
                playerId,
                nickname,
                avatar,
                false // not host
            );

            if (!result) {
                setErrorCount(prev => prev + 1);
                addLog(`❌ ${nickname} failed to join`);
                return null;
            }

            setJoinedCount(prev => prev + 1);
            addLog(`✅ ${nickname} joined`);
            return {
                id: playerId,
                nickname,
                currentQuestion: 0,
                correctAnswers: 0,
                score: 0,
                completed: false
            } as TestUser;
        });

        const results = await Promise.all(joinPromises);
        const users = results.filter(Boolean) as TestUser[];
        usersRef.current = users;
        addLog(`📊 Total joined: ${users.length} users`);
    };

    // Phase 2: Lobby - Wait for game to start (silent polling)
    const waitForGameStart = async () => {
        addLog("⏳ Waiting for host to start game...");

        while (!stopRef.current) {
            // Silent check - don't log every poll
            const sess = await sessionsApi.getSession(roomCode);
            if (sess?.status === "active") {
                addLog("🎮 Game started! Bots will answer...");
                break;
            }
            // Check every 3 seconds
            await randomDelayRange(2500, 3500);
        }
    };

    // Phase 3: Each bot answers independently with configurable intervals
    const answerQuestionsIndependently = async (questions: any[]) => {
        const totalQuestions = questions.length;
        const scorePerQuestion = Math.max(1, Math.round(100 / totalQuestions));

        addLog(`📝 Starting quiz with ${totalQuestions} questions...`);
        addLog(`🤖 Each bot thinks independently (${answerIntervalMin}-${answerIntervalMax}s per answer)...`);

        // Each bot runs independently
        const botPromises = usersRef.current.map(async (user) => {
            let localCorrectAnswers = 0;
            let localScore = 0;
            user.startTime = Date.now();

            for (let qIndex = 0; qIndex < totalQuestions; qIndex++) {
                if (stopRef.current || user.completed) break;

                // Random thinking time based on user settings
                await randomDelayRange(answerIntervalMin * 1000, answerIntervalMax * 1000);
                if (stopRef.current) break;

                const question = questions[qIndex];

                // Generate random answer (0-3 for 4 options, or based on options length)
                const optionsCount = question.options?.length || 4;
                const randomAnswer = Math.floor(Math.random() * optionsCount);

                // Determine if correct (50% chance for simulation)
                const isCorrect = Math.random() > 0.5;
                const pointsEarned = isCorrect ? scorePerQuestion : 0;

                if (isCorrect) {
                    localCorrectAnswers++;
                    localScore = Math.round((localCorrectAnswers / totalQuestions) * 100);
                }

                // Save answer to Supabase B
                const answerData = {
                    question_id: String(question.id || qIndex + 1),
                    answer_id: String(randomAnswer),
                    is_correct: isCorrect,
                    points_earned: pointsEarned
                };

                // Check if game already ended before submitting
                if (stopRef.current) break;

                try {
                    // Add answer to player's answers array
                    await participantsApi.addAnswer(
                        roomCode,
                        user.id,
                        answerData,
                        localScore,
                        qIndex + 1
                    );

                    // Check again after DB operation
                    if (stopRef.current) break;

                    // Update score (this updates questionsAnswered)
                    await participantsApi.updateScore(
                        roomCode,
                        user.id,
                        localScore,
                        qIndex + 1
                    );

                    // Check again - game might have ended
                    if (stopRef.current) break;

                    user.currentQuestion = qIndex + 1;
                    user.correctAnswers = localCorrectAnswers;
                    user.score = localScore;

                    // Only log every 5 answers or correct answers to reduce noise
                    if (isCorrect || (qIndex + 1) % 5 === 0 || qIndex === totalQuestions - 1) {
                        addLog(`${user.nickname}: Q${qIndex + 1}/${totalQuestions}${isCorrect ? ' ✓' : ''} (${localScore}pts)`);
                    }
                    setAnsweringCount(prev => Math.max(prev, qIndex + 1));

                    if (qIndex === totalQuestions - 1) {
                        user.completed = true;
                        user.duration = Math.floor((Date.now() - (user.startTime || Date.now())) / 1000);
                        
                        setCompletedCount(prev => {
                            const newCompletedCount = prev + 1;
                            const totalUsers = usersRef.current.length;

                            if (newCompletedCount === totalUsers && !stopRef.current) {
                                addLog(`🏁 All bots completed! Syncing data before ending game...`);

                                void (async () => {
                                    try {
                                        // 🚀 SYNC TO SUPABASE A: Forward final scores AND responses to main database
                                        addLog(`📤 Syncing to main database...`);
                                        const allParticipants = await participantsApi.getParticipants(roomCode);

                                        // Get current session from Supabase A
                                        const { data: sessionA } = await supabase
                                            .from("game_sessions")
                                            .select("participants, responses")
                                            .eq("game_pin", roomCode)
                                            .single();

                                        // Merge bot scores into participants JSONB
                                        const existingParticipants = Array.isArray(sessionA?.participants)
                                            ? [...sessionA.participants]
                                            : [];

                                        // Existing responses (keep real user responses)
                                        const existingResponses = Array.isArray(sessionA?.responses)
                                            ? [...sessionA.responses]
                                            : [];

                                        // Update or add bot participants AND build responses
                                        for (const bot of allParticipants) {
                                            // Participant data
                                            const existingIndex = existingParticipants.findIndex(
                                                (p: any) => p.id === bot.id || p.nickname === bot.nickname
                                            );
                                            
                                            const localUser = usersRef.current.find(u => u.id === bot.id);
                                            
                                            // Calculate duration once
                                            let calculatedDuration = bot.duration || (bot.started_at ? Math.floor((Date.now() - new Date(bot.started_at).getTime()) / 1000) : 0);
                                            
                                            // Fallback to local tracking to ensure it never stays 0 if they played
                                            if ((!calculatedDuration || calculatedDuration <= 0) && localUser) {
                                                if (localUser.duration) {
                                                    calculatedDuration = localUser.duration;
                                                } else if (localUser.startTime) {
                                                    calculatedDuration = Math.floor((Date.now() - localUser.startTime) / 1000);
                                                }
                                            }

                                            const botData = {
                                                id: bot.id,
                                                nickname: bot.nickname,
                                                avatar: '/avatars/default.webp',
                                                is_host: false,
                                                is_ready: true,
                                                score: bot.score,
                                                questions_answered: bot.current_question,
                                                joined_at: bot.joined_at,
                                                duration: calculatedDuration
                                            };
                                            if (existingIndex >= 0) {
                                                existingParticipants[existingIndex] = botData;
                                            } else {
                                                existingParticipants.push(botData);
                                            }

                                            // Response data (answers)
                                            const answers = Array.isArray(bot.answers) ? bot.answers : [];
                                            const correctCount = answers.filter((a: any) => a.is_correct).length;
                                            const responseData = {
                                                id: bot.id,
                                                participant: bot.id,
                                                nickname: bot.nickname,
                                                score: bot.score,
                                                answers: answers,
                                                correct: correctCount,
                                                accuracy: answers.length > 0
                                                    ? ((correctCount / answers.length) * 100).toFixed(2)
                                                    : "0.00",
                                                duration: calculatedDuration,
                                                completion: true,
                                                total_question: answers.length
                                            };

                                            // Update or add response
                                            const responseIndex = existingResponses.findIndex(
                                                (r: any) => r.id === bot.id || r.participant === bot.id
                                            );
                                            if (responseIndex >= 0) {
                                                existingResponses[responseIndex] = responseData;
                                            } else {
                                                existingResponses.push(responseData);
                                            }

                                            // 🚀 SYNC BACK TO SUPABASE B: Ensure duration is saved in realtime DB
                                            if (calculatedDuration > 0) {
                                                await participantsApi.markFinished(
                                                    roomCode,
                                                    bot.id,
                                                    bot.score,
                                                    bot.current_question,
                                                    correctCount,
                                                    calculatedDuration
                                                ).catch(err => console.error("[Test] Error marking bot finished in Supabase B:", err));
                                            }
                                        }

                                        // Update Supabase A with participants AND responses
                                        const { error: syncError } = await supabase
                                            .from("game_sessions")
                                            .update({
                                                participants: existingParticipants,
                                                responses: existingResponses,
                                                status: 'finished'
                                            })
                                            .eq("game_pin", roomCode);

                                        if (syncError) {
                                            addLog(`⚠️ Sync warning: ${syncError.message}`);
                                        } else {
                                            addLog(`✅ ${allParticipants.length} participants + responses synced`);
                                        }

                                        // 🚀 NOW TRIGGER GAME END: After all data is safely written
                                        await sessionsApi.updateStatus(roomCode, 'finished');
                                        addLog(`🛑 Game ended & broadcast sent`);

                                        setGameEnded(true);
                                    } catch (err) {
                                        console.error('Error ending game:', err);
                                        addLog(`❌ Error: ${err}`);
                                    }
                                })();
                            }
                            return newCompletedCount;
                        });
                    }
                } catch (err) {
                    if (!stopRef.current) {
                        setErrorCount(prev => prev + 1);
                        console.error(`Error for ${user.nickname}:`, err);
                    }
                }
            }
        });

        await Promise.all(botPromises);
        if (!firstBotFinishedRef.current) {
            addLog(`🎉 All bots completed!`);
        }
    };

    // Main test runner
    const startTest = async () => {
        if (!roomCode.trim()) {
            addLog("❌ Enter room code");
            return;
        }

        if (!isPlayersSupabaseConfigured()) {
            addLog("❌ Players Supabase not configured");
            return;
        }

        setIsRunning(true);
        setGameEnded(false);
        stopRef.current = false;
        setLogs([]);
        setJoinedCount(0);
        setAnsweringCount(0);
        setCompletedCount(0);
        setErrorCount(0);
        usersRef.current = [];

        addLog(`🧪 Starting stress test: ${roomCode}`);

        const sess = await fetchSession(roomCode);
        if (!sess) {
            setIsRunning(false);
            return;
        }
        setSession(sess);
        subscribeToSession(sess.game_pin);
        addLog(`✅ Session found: ${sess.status}`);

        await joinUsersConcurrently(sess.game_pin);
        if (stopRef.current) { setIsRunning(false); return; }

        if (sess.status === "waiting") {
            await waitForGameStart();
        }
        if (stopRef.current) { setIsRunning(false); return; }

        // Refetch session to get latest questions
        const updatedSess = await fetchSession(roomCode);
        if (!updatedSess?.questions?.length) {
            addLog("❌ No questions found");
            setIsRunning(false);
            return;
        }

        await answerQuestionsIndependently(updatedSess.questions);

        setIsRunning(false);
        if (!stopRef.current) addLog("🎉 Test completed successfully!");
    };

    const stopTest = () => {
        stopRef.current = true;
        addLog("⛔ Test stopped");
    };

    const cleanupUsers = async () => {
        if (!session?.game_pin) return;
        setIsCleaningUp(true);
        addLog("🧹 Cleaning up bots...");

        // Delete non-host participants from Supabase B
        // This removes all bots created by stress test (they are not hosts)
        const botIds = usersRef.current.map(u => u.id);

        if (botIds.length > 0) {
            // Try to delete by IDs first (more precise)
            const { error } = await supabasePlayers
                .from("game_participants")
                .delete()
                .eq("game_pin", session.game_pin)
                .in("id", botIds);

            if (error) {
                addLog(`❌ Cleanup error: ${error.message}`);
            } else {
                addLog(`✅ Cleaned up ${botIds.length} bots`);
            }
        } else {
            // Fallback: delete all non-host participants
            const { error } = await supabasePlayers
                .from("game_participants")
                .delete()
                .eq("game_pin", session.game_pin)
                .eq("is_host", false);

            if (error) {
                addLog(`❌ Cleanup error: ${error.message}`);
            } else {
                addLog("✅ Cleanup complete");
            }
        }

        usersRef.current = [];
        setJoinedCount(0);
        setCompletedCount(0);
        setIsCleaningUp(false);
        setShowCleanupDialog(false);
    };

    // Show loading state while checking admin status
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

    // If not admin, useAdminGuard will redirect - this is just a fallback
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
                                <label className="text-xs text-slate-300 font-bold pixel-font uppercase tracking-widest block mb-1.5">Room Code</label>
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
                                    Bots: <span className="text-cyan-400">{userCount}</span>
                                </label>
                                <Slider
                                    value={[userCount]}
                                    onValueChange={([v]) => setUserCount(v)}
                                    min={50} max={500} step={50}
                                    disabled={isRunning}
                                    className="mt-3"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 mb-5">
                            <div>
                                <label className="text-xs text-slate-300 font-bold pixel-font uppercase tracking-widest block mb-1.5">
                                    Min Interval: <span className="text-purple-400">{answerIntervalMin}s</span>
                                </label>
                                <Slider
                                    value={[answerIntervalMin]}
                                    onValueChange={([v]) => { setAnswerIntervalMin(v); if (v > answerIntervalMax) setAnswerIntervalMax(v); }}
                                    min={1} max={30} step={1}
                                    disabled={isRunning}
                                    className="mt-3"
                                />
                            </div>
                            <div>
                                <label className="text-xs text-slate-300 font-bold pixel-font uppercase tracking-widest block mb-1.5">
                                    Max Interval: <span className="text-purple-400">{answerIntervalMax}s</span>
                                </label>
                                <Slider
                                    value={[answerIntervalMax]}
                                    onValueChange={([v]) => { setAnswerIntervalMax(v); if (v < answerIntervalMin) setAnswerIntervalMin(v); }}
                                    min={1} max={60} step={1}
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
                                    <Play className="w-5 h-5 fill-white" /> START TEST
                                </button>
                            ) : (
                                <button
                                    onClick={stopTest}
                                    className="flex-1 bg-gradient-to-br from-red-500 to-red-700 border border-red-400/50 rounded-lg shadow-[0_0_15px_rgba(239,68,68,0.3)] font-bold text-white hover:shadow-[0_0_25px_rgba(239,68,68,0.5)] transform hover:-translate-y-0.5 transition-all px-4 py-3 flex items-center justify-center gap-2 animate-pulse pixel-font tracking-widest text-sm sm:text-base"
                                >
                                    <StopCircle className="w-5 h-5" /> STOP
                                </button>
                            )}
                            <button
                                onClick={() => setShowCleanupDialog(true)}
                                disabled={isRunning || !session}
                                className="bg-gradient-to-br from-purple-500 to-purple-700 border border-purple-400/50 rounded-lg shadow-[0_0_15px_rgba(168,85,247,0.3)] font-bold text-white hover:shadow-[0_0_25px_rgba(168,85,247,0.5)] transform hover:-translate-y-0.5 transition-all px-6 py-3 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-[0_0_15px_rgba(168,85,247,0.3)] pixel-font tracking-widest text-sm sm:text-base"
                            >
                                <Trash2 className="w-5 h-5" /> CLEANUP
                            </button>
                        </div>
                    </div>

                    {/* Stats Grid */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        {[
                            { count: joinedCount, label: 'JOINED', icon: <Users className="w-4 h-4" />, color: 'from-cyan-500/20 to-blue-500/20 border-cyan-400/50', iconColor: 'text-cyan-400' },
                            { count: answeringCount, label: 'ANSWERING', icon: <Bot className="w-4 h-4" />, color: 'from-blue-500/20 to-purple-500/20 border-purple-400/50', iconColor: 'text-purple-400' },
                            { count: completedCount, label: 'COMPLETED', icon: <CheckCircle2 className="w-4 h-4" />, color: 'from-emerald-600/20 to-green-600/20 border-emerald-400/50', iconColor: 'text-emerald-400' },
                            { count: errorCount, label: 'ERRORS', icon: <AlertCircle className="w-4 h-4" />, color: 'from-red-600/20 to-red-800/20 border-red-400/50', iconColor: 'text-red-400' },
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
                        <div className="flex items-center gap-2 mb-3">
                            <h2 className="text-sm font-bold text-purple-400 pixel-font uppercase tracking-widest">Logs</h2>
                            {isRunning && <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse ml-auto"></div>}
                        </div>
                        <div className="h-64 overflow-y-auto bg-black/50 rounded-lg p-3 font-mono text-xs space-y-0.5 border-2 border-white/10">
                            {logs.length === 0 ? (
                                <div className="text-slate-500 italic">Waiting for test to start...</div>
                            ) : (
                                logs.map((log, i) => (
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

            {/* Cleanup Confirmation Dialog */}
            <Dialog open={showCleanupDialog} onOpenChange={setShowCleanupDialog}>
                <DialogOverlay className="bg-black/70 backdrop-blur-sm fixed inset-0 z-50" />
                <DialogContent className="bg-slate-900 border-2 sm:border-4 border-white/30 max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-xl text-white font-bold pixel-font text-center">
                            🗑️ CLEANUP BOTS
                        </DialogTitle>
                        <DialogDescription className="text-center text-slate-300 text-sm mt-3">
                            Are you sure you want to delete all bots from this session?
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="flex gap-3 mt-6">
                        <button
                            onClick={() => setShowCleanupDialog(false)}
                            disabled={isCleaningUp}
                            className="flex-1 bg-black/40 border-2 border-white/20 text-white font-bold pixel-font py-2 rounded-lg hover:bg-white/10 transition-all disabled:opacity-50"
                        >
                            CANCEL
                        </button>
                        <button
                            onClick={cleanupUsers}
                            disabled={isCleaningUp}
                            className="flex-1 bg-gradient-to-br from-red-500 to-red-700 border-2 border-black text-white font-bold pixel-font py-2 rounded-lg hover:opacity-90 transition-all disabled:opacity-50"
                        >
                            {isCleaningUp ? "CLEANING..." : "DELETE ALL"}
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
