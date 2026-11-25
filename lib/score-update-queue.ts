import { roomManager } from './room-manager'

export const scoreUpdateQueue = {
  enqueue(roomCode: string, playerId: string, quizScore: number, questionsAnswered: number): void {
    void roomManager.updatePlayerScore(roomCode, playerId, quizScore, questionsAnswered)
  },
  async flushNow(): Promise<void> {}
}

