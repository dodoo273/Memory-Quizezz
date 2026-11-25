export interface WaitingPlayerInfo {
  nickname: string
  avatar: string
  playerId: string
}

export interface WaitingRoomPlayer {
  id: string
  nickname: string
  avatar?: string
  isHost?: boolean
}
