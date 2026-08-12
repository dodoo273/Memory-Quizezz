export interface UserSession {
  id: string
  session_id: string
  user_type: 'host' | 'player'
  user_data: any
  room_code?: string
  device_info?: any
  created_at: string
  last_active: string
  expires_at: string
  is_active: boolean
}

export interface GameSession {
  id: string
  session_id: string
  user_type: 'host' | 'player'
  user_data: any
  room_code?: string
  device_info: any
  created_at: string
  last_active: string
  expires_at: string
  is_active: boolean
}

class SupabaseSessionManager {
  private generateSessionId(): string {
    return 'session_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now()
  }

  async createOrUpdateSession(
    sessionId: string | null,
    userType: 'host' | 'player',
    userData: any,
    roomCode?: string
  ): Promise<string> {
    // Sesi disimpan di localStorage (perangkat) saja.
    // Persistensi sesi via tabel DB dihapus karena tabel `rooms` sudah tidak ada
    // di Supabase (error PGRST205). Data sesi (id, user_type, user_data, room_code)
    // tidak bersifat rahasia dan memang sudah dimiliki oleh client.
    // Kunci jawaban & evaluasi skor tetap sepenuhnya server-side, tidak terpengaruh.
    return sessionId || this.generateSessionId()
  }

  async getSessionData(sessionId: string): Promise<UserSession | null> {
    // Sesi tidak lagi dipersist di database (tabel `rooms` sudah tidak ada).
    // Mengembalikan null — data sesi tersedia di localStorage / state aplikasi.
    return null
  }

  async deleteSession(sessionId: string): Promise<boolean> {
    // Tidak ada operasi DB — sesi hanya disimpan di localStorage.
    return true
  }

  // Helper method to get session ID from browser storage (fallback)
  getSessionIdFromStorage(): string | null {
    if (typeof window === 'undefined') return null
    return localStorage.getItem('sessionId')
  }

  // Helper method to set session ID in browser storage (fallback)
  setSessionIdInStorage(sessionId: string): void {
    if (typeof window === 'undefined') return
    localStorage.setItem('sessionId', sessionId)
  }

  // Helper method to remove session ID from browser storage
  removeSessionIdFromStorage(): void {
    if (typeof window === 'undefined') return
    localStorage.removeItem('sessionId')
  }

  async getSessionByRoom(roomCode: string, userType: 'host' | 'player'): Promise<GameSession | null> {
    // Sesi tidak lagi dipersist di database (tabel `rooms` sudah tidak ada).
    // Mengembalikan null — data sesi tersedia di localStorage / state aplikasi.
    return null
  }

  // Update session activity
  async updateSessionActivity(sessionId: string): Promise<void> {
    // Tidak ada operasi DB — sesi hanya disimpan di localStorage.
    return
  }

  // Get or create session with automatic session ID management
  async getOrCreateSession(
    userType: 'host' | 'player',
    userData: any,
    roomCode?: string
  ): Promise<{ sessionId: string; sessionData: UserSession | null }> {
    try {
      // Try to get existing session ID from storage
      let sessionId = this.getSessionIdFromStorage()

      // Create or update session
      sessionId = await this.createOrUpdateSession(sessionId, userType, userData, roomCode)

      // Store session ID in browser storage for persistence
      this.setSessionIdInStorage(sessionId)

      // Get the session data
      const sessionData = await this.getSessionData(sessionId)

      return { sessionId, sessionData }
    } catch (error) {
      console.error('[SupabaseSessionManager] Error in getOrCreateSession:', error)
      throw error
    }
  }

  // Clear session and storage
  async clearSession(): Promise<void> {
    try {
      const sessionId = this.getSessionIdFromStorage()
      if (sessionId) {
        await this.deleteSession(sessionId)
      }
      this.removeSessionIdFromStorage()
    } catch (error) {
      console.error('[SupabaseSessionManager] Error clearing session:', error)
    }
  }
}

export const sessionManager = new SupabaseSessionManager()
