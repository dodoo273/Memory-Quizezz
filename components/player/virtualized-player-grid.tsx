"use client"

import { RobustGoogleAvatar } from '@/components/player/robust-google-avatar'
import PlayerName from '@/components/player/player-name'
import { useTranslation } from 'react-i18next'

export interface VirtualizedPlayer {
    id: string
    nickname: string
    avatar: string
    /** Fullname untuk tooltip (bila nama ter-trim) */
    fullname?: string
    isHost?: boolean
}

function PlayerRow({ player, isCurrentPlayer, compact }: {
    player: VirtualizedPlayer
    isCurrentPlayer: boolean
    compact?: boolean
}) {
    const { t } = useTranslation()
    return (
        <div
            className={`
                min-w-0 p-2 sm:p-3 rounded border-2 pixel-player-card
                ${compact ? 'mb-2' : ''}
                ${isCurrentPlayer ? 'bg-blue-100 border-blue-500' : 'bg-white border-black'}
            `}
        >
            <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 shrink-0">
                    <RobustGoogleAvatar
                        avatarUrl={player.avatar}
                        alt={`${player.nickname} avatar`}
                        className="!w-full !h-full"
                        width={40}
                        height={40}
                    />
                </div>
                <div className="flex-1 min-w-0">
                    <div className="font-bold text-black pixel-font-sm text-xs sm:text-sm flex items-center justify-between gap-1 min-w-0 w-full">
                        <div className="flex-1 min-w-0">
                            <PlayerName
                                name={player.nickname}
                                fullname={player.fullname}
                                className="truncate"
                            />
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            {isCurrentPlayer && (
                                <span className="text-blue-600 text-[10px] sm:text-xs shrink-0">({t('waitingRoom.you')})</span>
                            )}
                            {player.isHost && (
                                <span className="text-orange-600 text-[10px] sm:text-xs shrink-0">({t('waitingRoom.host')})</span>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}

// Vertical list for waiting room
export function VirtualizedPlayerList({
    players,
    currentPlayerId,
    className = ''
}: {
    players: VirtualizedPlayer[]
    currentPlayerId?: string
    className?: string
}) {
    // If few players, render normally
    if (players.length <= 20) {
        return (
            <div className={`grid gap-2 ${className}`}>
                {players.map((player) => (
                    <PlayerRow
                        key={player.id}
                        player={player}
                        isCurrentPlayer={player.id === currentPlayerId}
                    />
                ))}
            </div>
        )
    }

    // Scrollable list for many players
    return (
        <div className={className}>
            <div
                className="overflow-y-auto scrollbar-thin scrollbar-thumb-gray-400"
                style={{ maxHeight: '400px' }}
            >
                {players.map((player) => (
                    <PlayerRow
                        key={player.id}
                        player={player}
                        isCurrentPlayer={player.id === currentPlayerId}
                        compact
                    />
                ))}
            </div>
        </div>
    )
}
