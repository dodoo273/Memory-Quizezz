"use client"

import { getRandomAvatar } from "@/lib/avatar-utils"
import { sortPlayersForLeaderboard } from "@/lib/player-quiz-progress"
import type { Player, Room, PlayerRanking } from "./types"

export interface FinishSnap {
  at?: number
  id: string
  nickname: string
  avatar: string
  quizScore: number
  questionsAnswered: number
  timeSpent?: number
  joinedAt?: string
}

export interface LocalProgress {
  quizScore?: number
  questionsAnswered?: number
  timeSpent?: number
}

export interface RankingResolution {
  status: "ranking" | "no-result"
  ranking: PlayerRanking | null
  usedLocalFallback: boolean
}

export async function resolvePlayerForResult(
  roomData: Room,
  roomCode: string,
  isTryOut: boolean,
  profile?: { id: string; nickname?: string | null; fullname?: string | null; username?: string | null; avatar_url?: string | null } | null
): Promise<Player | null> {
  if (typeof window === 'undefined') return null

  if (profile?.id) {
    const matched = roomData.players.find(
      p => p.user_id === profile.id || p.profile_id === profile.id || p.id === profile.id
    )
    if (matched) return { ...matched, user_id: profile.id }
  }

  try {
    const raw = localStorage.getItem("currentPlayer")
    if (raw) {
      const cp = JSON.parse(raw)
      const matched = roomData.players.find(
        p => p.id === cp.id || (p.nickname && cp.nickname && p.nickname.trim().toLowerCase() === cp.nickname.trim().toLowerCase())
      )
      if (matched) return { ...matched, user_id: matched.user_id || cp.userId || profile?.id }
      if (profile?.id) {
        return {
          ...cp,
          nickname: profile.nickname || profile.fullname || profile.username || cp.nickname,
          avatar: profile.avatar_url || cp.avatar,
          user_id: profile.id,
        }
      }
      return cp
    }
  } catch {}

  if (isTryOut && roomData.players.length > 0) {
    return roomData.players[0]
  }
  return null
}

export function readLocalResultData(roomCode: string): {
  finishSnap: FinishSnap | null
  localProgress: LocalProgress | null
} {
  let finishSnap: FinishSnap | null = null
  let localProgress: LocalProgress | null = null

  try {
    const raw = typeof window !== 'undefined'
      ? localStorage.getItem(`quiz-last-result-${roomCode}`)
      : null
    if (raw) finishSnap = JSON.parse(raw)
  } catch {
    finishSnap = null
  }

  try {
    const rawProgress = typeof window !== 'undefined'
      ? localStorage.getItem(`quiz-progress-${roomCode}`)
      : null
    if (rawProgress) localProgress = JSON.parse(rawProgress)
  } catch {
    localProgress = null
  }

  return { finishSnap, localProgress }
}

export function clearLocalResultData(roomCode: string, clearProgress: boolean): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.removeItem(`quiz-last-result-${roomCode}`)
    if (clearProgress) {
      localStorage.removeItem(`quiz-progress-${roomCode}`)
    }
  } catch {
    // ignore
  }
}

export function buildResultRanking(
  allPlayers: Player[],
  roomData: Room,
  player: Player,
  finishSnap: FinishSnap | null,
  localProgress: LocalProgress | null
): RankingResolution {
  let players = allPlayers

  if (
    finishSnap &&
    finishSnap.id === player.id &&
    !players.some((p) => p.id === finishSnap.id)
  ) {
    players = [
      ...players,
      {
        id: finishSnap.id,
        nickname: finishSnap.nickname || player.nickname || 'Player',
        avatar: finishSnap.avatar || player.avatar || getRandomAvatar(),
        quizScore: finishSnap.quizScore ?? 0,
        isHost: false,
        timeSpent: finishSnap.timeSpent ?? 0,
        questionsAnswered: finishSnap.questionsAnswered ?? 0,
        joinedAt: finishSnap.joinedAt || new Date(finishSnap.at ?? Date.now()).toISOString(),
        isReady: true,
      }
    ]
  }

  let sortedPlayers = sortPlayersForLeaderboard(players, roomData)

  const playerIndex = sortedPlayers.findIndex(p =>
    p.id === player.id ||
    (p.nickname && player.nickname && p.nickname.trim().toLowerCase() === player.nickname.trim().toLowerCase())
  )

  if (playerIndex !== -1) {
    const playerObj = sortedPlayers[playerIndex]
    const quizScore = playerObj.quizScore || localProgress?.quizScore || 0
    const timeSpent = localProgress?.timeSpent != null
      ? localProgress.timeSpent
      : playerObj.timeSpent
    const playerWithCorrectAvatar = {
      ...playerObj,
      avatar: player.avatar || playerObj.avatar,
      quizScore,
      timeSpent,
    }

    return {
      status: "ranking",
      ranking: {
        rank: playerIndex + 1,
        totalScore: quizScore,
        player: playerWithCorrectAvatar,
      },
      usedLocalFallback: false,
    }
  }

  if (localProgress) {
    const fallbackPlayer: Player = {
      id: player.id || `local-${player.nickname}`,
      nickname: player.nickname || 'Player',
      avatar: player.avatar || getRandomAvatar(),
      quizScore: localProgress.quizScore || 0,
      isHost: false,
      timeSpent: localProgress.timeSpent || 0,
      questionsAnswered: localProgress.questionsAnswered || 0,
      joinedAt: new Date().toISOString(),
      isReady: true,
    }

    sortedPlayers = sortPlayersForLeaderboard([...players, fallbackPlayer], roomData)
    const fallbackIndex = sortedPlayers.findIndex(p => p.id === (player.id || `local-${player.nickname}`))

    if (fallbackIndex !== -1) {
      const playerObj = sortedPlayers[fallbackIndex]
      return {
        status: "ranking",
        ranking: {
          rank: fallbackIndex + 1,
          totalScore: playerObj.quizScore || 0,
          player: playerObj,
        },
        usedLocalFallback: true,
      }
    }
  }

  return {
    status: "no-result",
    ranking: null,
    usedLocalFallback: !!localProgress,
  }
}