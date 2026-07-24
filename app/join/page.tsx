"use client"

import { useState, useEffect, Suspense, useCallback, useRef } from "react"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Play, Camera } from "lucide-react"
import Image from "next/image"
import { AvatarSelector } from "@/components/avatar-selector"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { roomManager } from "@/lib/room-manager"
import { sessionManager } from "@/lib/supabase-session-manager"
import { QRScanner } from "@/components/qr-scanner"
import { useToast } from "@/hooks/use-toast"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos"
import { useTranslation } from "react-i18next"
import PlayerName from '@/components/player-name'
import getDisplayName from '@/lib/display-name'
import { getRandomAvatar } from '@/lib/avatar-utils'
import { isPlayersSupabaseConfigured } from "@/lib/supabase-players"
import { getServerNow } from "@/lib/server-time"

function JoinPageContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { t } = useTranslation()
  const { toast } = useToast()
  const { user, profile: userProfile, loading: authLoading } = useAuth()

  const isAuthenticated = !!user

  // Use profile if loaded, else fall back to user metadata (available immediately after auth)
  const displayName = userProfile
    ? getDisplayName(userProfile)
    : (user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || 'player')

  // Stable ref: whether this page was opened via a direct URL with room code
  const roomCodeParam = searchParams.get("room")
  const isFromUrlRef = useRef(!!roomCodeParam)
  const isFromUrlDirect = isFromUrlRef.current

  const [roomCode, setRoomCode] = useState(roomCodeParam ? roomCodeParam.toUpperCase() : "")
  const [selectedAvatar, setSelectedAvatar] = useState("")
  const [userChangedAvatar, setUserChangedAvatar] = useState(false)
  const [isJoining, setIsJoining] = useState(false)
  const [roomError, setRoomError] = useState("")
  const [playerId, setPlayerId] = useState<string>("")
  const [roomCodeError, setRoomCodeError] = useState("")
  const [showScanner, setShowScanner] = useState(false)
  const [showAccessDeniedAlert, setShowAccessDeniedAlert] = useState(false)

  // Auto-join state: only relevant for URL-based joins
  const [showAutoJoinScreen, setShowAutoJoinScreen] = useState(isFromUrlDirect)
  const autoJoinFiredRef = useRef(false) // use ref to avoid stale closure issues
  const isJoiningRef = useRef(false)
  const stableAutoJoinAvatarRef = useRef<string>("")

  // Show toast if player was redirected because host left
  useEffect(() => {
    const message = searchParams.get("message")
    if (message === 'host-left') {
      toast({
        title: t('join.sessionEnded'),
        description: t('join.hostLeft'),
        duration: 5000,
      })
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href)
        url.searchParams.delete('message')
        window.history.replaceState({}, '', url.toString())
      }
    }
  }, []) // run once on mount only

  // Redirect unauthenticated users to login
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      if (typeof window !== 'undefined') {
        const redirect = roomCode ? `/join?room=${roomCode}` : '/join'
        sessionStorage.setItem('pendingRedirect', redirect)
      }
      router.push('/login')
    }
  }, [authLoading, isAuthenticated, router, roomCode])

  // Initialize player session from localStorage (fast, no DB queries)
  useEffect(() => {
    // Generate player ID immediately — no async DB calls needed
    const generateXID = () => {
      const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
      const prefix = '01m'
      let result = prefix
      for (let i = 0; i < 20 - prefix.length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length))
      }
      return result
    }
    const newId = isPlayersSupabaseConfigured()
      ? generateXID()
      : Math.random().toString(36).substr(2, 9)
    setPlayerId(newId)

    // Try localStorage for avatar (synchronous, instant)
    if (typeof window !== 'undefined') {
      try {
        const storedPlayer = localStorage.getItem('currentPlayer')
        if (storedPlayer) {
          const player = JSON.parse(storedPlayer)
          if (player.id) setPlayerId(player.id)
          if (!selectedAvatar && player.avatar) setSelectedAvatar(player.avatar)
        }
      } catch { }
    }
  }, []) // run once on mount — fire and forget, no blocking

  // Sync avatar from user profile (only if user hasn't manually changed it and auto-join hasn't fired)
  useEffect(() => {
    if (isAuthenticated && userProfile?.avatar_url && !userChangedAvatar && !autoJoinFiredRef.current) {
      setSelectedAvatar(userProfile.avatar_url)
    }
  }, [isAuthenticated, userProfile, userChangedAvatar])

  const extractRoomCodeFromUrl = (url: string): string => {
    if (!url) return ""
    const match = url.match(/\b\d{6}\b/)
    return match ? match[0] : ""
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    const pastedText = e.clipboardData.getData('text')
    const extractedCode = extractRoomCodeFromUrl(pastedText)
    if (extractedCode) {
      setRoomCode(extractedCode)
      e.preventDefault()
    }
  }

  const handleJoinRoom = useCallback(async (codeToJoin?: string, avatarToUse?: string) => {
    if (isJoiningRef.current) {
      console.log("[Join] Join process already in progress, ignoring duplicate trigger.")
      return
    }
    isJoiningRef.current = true
    setRoomCodeError("")
    setRoomError("")

    const activeCode = (codeToJoin || roomCode).trim().toUpperCase()

    if (!isAuthenticated) {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('pendingRedirect', activeCode ? `/join?room=${activeCode}` : '/join')
      }
      router.push('/login')
      isJoiningRef.current = false
      return
    }

    if (!activeCode) {
      setRoomCodeError(t('join.roomCodeEmpty'))
      isJoiningRef.current = false
      return
    }

    setIsJoining(true)

    // Flag to track whether we triggered navigation on success.
    // If true, we intentionally keep isJoining=true so the spinner
    // stays visible until the component unmounts (navigation completes),
    // preventing the brief flash to the idle "checking" state.
    let didNavigate = false

    try {
      // Fetch room (profileId is already available locally via userProfile?.id)
      const [room, profileId] = await Promise.all([
        roomManager.getRoom(activeCode),
        Promise.resolve(userProfile?.id || null)
      ])

      if (!room) {
        setRoomError(t('join.roomNotFound'))
        setShowAutoJoinScreen(false)
        isJoiningRef.current = false
        return
      }

      if (room.gameStarted) {
        setRoomError(t('join.gameStarted'))
        setShowAutoJoinScreen(false)
        isJoiningRef.current = false
        return
      }

      // Competition whitelist check
      if (room.allowedUserIds && Array.isArray(room.allowedUserIds) && room.allowedUserIds.length > 0) {
        const userId = userProfile?.id
        if (!userId || !room.allowedUserIds.includes(userId)) {
          const translation = t('join.notRegistered')
          setRoomError(translation && translation !== 'join.notRegistered' ? translation : "Access Denied: You are not registered in this competition.")
          setShowAccessDeniedAlert(true)
          setShowAutoJoinScreen(false)
          isJoiningRef.current = false
          return
        }
      }

      const activeAvatar = avatarToUse !== undefined ? avatarToUse : (selectedAvatar || userProfile?.avatar_url || "")
      const activeName = displayName.trim()

      const existingPlayer = room.players.find((p: any) =>
        p.nickname === activeName && p.avatar === activeAvatar
      )

      // Ensure valid, non-empty player ID is available synchronously
      const getOrGeneratePlayerId = (currentId: string): string => {
        if (currentId && currentId.trim() !== '') return currentId
        if (typeof window !== 'undefined') {
          try {
            const stored = localStorage.getItem('currentPlayer')
            if (stored) {
              const p = JSON.parse(stored)
              if (p.id && p.id.trim() !== '') return p.id
            }
          } catch {}
        }
        const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
        const prefix = '01m'
        let res = prefix
        for (let i = 0; i < 20 - prefix.length; i++) {
          res += chars.charAt(Math.floor(Math.random() * chars.length))
        }
        return isPlayersSupabaseConfigured() ? res : Math.random().toString(36).substr(2, 9)
      }

      const validPlayerId = existingPlayer?.id || getOrGeneratePlayerId(playerId)
      setPlayerId(validPlayerId)

      if (existingPlayer) {
        try {
          const existingSessionId = sessionManager.getSessionIdFromStorage()
          if (existingSessionId) {
            await sessionManager.getOrCreateSession(
              'player',
              { id: validPlayerId, nickname: activeName, avatar: activeAvatar, roomCode: activeCode },
              activeCode
            )
          }
        } catch (err) {
          console.warn("[Join] Error updating session:", err)
        }
      }

      const success = existingPlayer
        ? await roomManager.rejoinRoom(activeCode, { id: validPlayerId, nickname: activeName, avatar: activeAvatar }, profileId || undefined)
        : await roomManager.joinRoom(activeCode, { id: validPlayerId, nickname: activeName, avatar: activeAvatar } as any, profileId || undefined)

      if (success) {
        // 🚀 SERVER-CONFIRMED ID: Get the exact player ID confirmed by Supabase DB
        const updatedRoom = roomManager.getCachedRoom(activeCode) || await roomManager.getRoom(activeCode)
        const confirmedPlayer = updatedRoom?.players?.find((p: any) => p.nickname === activeName)
        const finalPlayerId = confirmedPlayer?.id || validPlayerId

        const playerData = {
          id: finalPlayerId,
          nickname: activeName,
          avatar: activeAvatar,
          roomCode: activeCode,
          joinedAt: new Date(getServerNow()).toISOString()
        }

        try {
          await sessionManager.getOrCreateSession('player', playerData, activeCode)
        } catch (err) {
          console.warn("[Join] Error creating session:", err)
        }

        if (typeof window !== 'undefined') {
          localStorage.setItem("currentPlayer", JSON.stringify(playerData))
          console.log(`[Join] 🎯 [ID SERVER-CONFIRMED] Stored currentPlayer to localStorage. ID: "${finalPlayerId}", Nickname: "${activeName}", Room: "${activeCode}"`)
        }

        // Mark as navigating BEFORE router.push so the finally block
        // knows to skip setIsJoining(false) — spinner stays until unmount.
        didNavigate = true
        router.push(`/player/${activeCode}/waiting`)
      } else {
        setRoomError(t('join.failedToJoin'))
        setShowAutoJoinScreen(false)
        isJoiningRef.current = false
      }
    } catch (error) {
      console.error("[Join] Unexpected error:", error)
      setRoomError(t('join.failedToJoin'))
      setShowAutoJoinScreen(false)
      isJoiningRef.current = false
    } finally {
      // Only reset the joining state if we did NOT navigate away.
      // If we did navigate, keep isJoining=true so the auto-join spinner
      // stays alive without flashing to the idle state before unmount.
      if (!didNavigate) {
        setIsJoining(false)
      }
    }
  }, [roomCode, selectedAvatar, isAuthenticated, userProfile, displayName, playerId, router, t])

  const handleQRScan = (data: string) => {
    const extractedCode = extractRoomCodeFromUrl(data)
    if (extractedCode) {
      setRoomCode(extractedCode)
      setShowScanner(false)
      setRoomCodeError("")
      const avatar = selectedAvatar || userProfile?.avatar_url || ""
      if (!selectedAvatar && avatar) setSelectedAvatar(avatar)
      handleJoinRoom(extractedCode, avatar)
    }
  }

  // Auto-join when arriving via URL — fires ONCE as soon as auth is resolved
  useEffect(() => {
    if (autoJoinFiredRef.current) return
    if (!isFromUrlDirect) return
    if (authLoading) return
    if (!isAuthenticated) return

    const code = roomCode.trim().toUpperCase()
    if (code.length !== 6) {
      // Invalid code from URL, hide auto-join screen
      setShowAutoJoinScreen(false)
      return
    }

    // displayName may be empty if profile hasn't loaded yet — wait but cap at 3s
    if (!displayName.trim()) return

    autoJoinFiredRef.current = true
    if (!stableAutoJoinAvatarRef.current) {
      stableAutoJoinAvatarRef.current = userProfile?.avatar_url || selectedAvatar || ""
    }
    const avatar = stableAutoJoinAvatarRef.current
    if (!selectedAvatar && avatar) setSelectedAvatar(avatar)
    handleJoinRoom(code, avatar)
  }, [isFromUrlDirect, authLoading, isAuthenticated, roomCode, displayName, handleJoinRoom])

  // Safety fallback: if auto-join screen shown but join hasn't started in 5s, dismiss it
  useEffect(() => {
    if (!showAutoJoinScreen) return
    const timer = setTimeout(() => {
      if (!autoJoinFiredRef.current) {
        console.warn("[AutoJoin] Timeout — dismissing auto-join screen")
        setShowAutoJoinScreen(false)
      }
    }, 5000)
    return () => clearTimeout(timer)
  }, [showAutoJoinScreen])

  // Loading while auth resolves
  if (authLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
        <div className="absolute inset-0 overflow-hidden"><FloatingPixelElements /></div>
        <PageCornerLogos />
        <div className="relative z-10 text-center">
          <div className="relative inline-block mb-6">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                <Play className="h-8 w-8 text-black animate-spin" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2 pixel-font">{t('common.loading')}</h3>
              <p className="text-white/80 pixel-font-sm">{t('join.checkingAccount')}</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Auto-join loading screen (URL join in progress)
  if (showAutoJoinScreen && isFromUrlDirect && isAuthenticated) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
        <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
        <div className="absolute inset-0 overflow-hidden"><FloatingPixelElements /></div>
        <PageCornerLogos />
        <div className="relative z-10 text-center">
          <div className="relative inline-block mb-6">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                <Play className="h-8 w-8 text-black animate-spin" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2 pixel-font">
                {t('join.joining')}
              </h3>
              <p className="text-white/80 pixel-font-sm">{t('join.welcome')}, {displayName.toUpperCase()}</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>

      <div className="absolute inset-0 overflow-hidden">
        <FloatingPixelElements />
      </div>

      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      <PageCornerLogos />

      <div className={`relative z-10 container mx-auto px-4 py-2 sm:py-4 ${pageCornerLogoContentPadding}`}>
        <div className="max-w-md mx-auto mt-6 sm:-mt-10">
          <div className="relative pixel-card-container">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-card-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl pixel-card-main">
              <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
                <div className="text-center space-y-2">
                  <div className="inline-block bg-white rounded px-3 sm:px-4 py-1 sm:py-2 border-2 border-black transform -rotate-1 shadow-lg">
                    <h2 className="text-lg sm:text-xl font-bold text-black pixel-font">{t('join.joinRoom')}</h2>
                  </div>
                </div>

                {/* Player info */}
                <div className="bg-white border-2 border-black rounded p-3 sm:p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 shrink-0">
                      {selectedAvatar || userProfile?.avatar_url ? (
                        <div className="relative w-full h-full rounded-full border-2 border-black overflow-hidden">
                          <Image
                            src={selectedAvatar || userProfile!.avatar_url!}
                            alt="Avatar"
                            fill
                            className="object-cover"
                            sizes="48px"
                          />
                        </div>
                      ) : (
                        <div className="w-full h-full bg-linear-to-br from-blue-400 to-purple-400 rounded-full flex items-center justify-center border-2 border-white">
                          <span className="text-white text-xl font-bold pixel-font">
                            {displayName.charAt(0).toUpperCase()}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-black/50 font-bold text-xs sm:text-sm">{t('join.playingAs')}</p>
                      <PlayerName name={displayName} className="text-black text-base sm:text-2xl font-bold mt-0.5 truncate w-full block" uppercase={false} />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 sm:space-y-4">
                  {/* Room code input */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="inline-block bg-white rounded px-2 py-1 border border-black">
                        <Label htmlFor="roomCode" className="text-black font-bold text-xs sm:text-sm">{t('join.roomCode')}</Label>
                      </div>
                      <Button
                        type="button"
                        onClick={() => setShowScanner(true)}
                        className="flex items-center gap-2 bg-white hover:bg-gray-100 border-2 border-black rounded px-3 py-1 text-black font-bold text-xs sm:text-sm transform hover:scale-105 transition-all duration-200 min-h-9"
                      >
                        <Camera className="h-4 w-4" />
                        <span>{t('join.scan')}</span>
                      </Button>
                    </div>
                    <div className="relative">
                      <Input
                        id="roomCode"
                        type="text"
                        placeholder={t('join.enterRoomCode')}
                        value={roomCode}
                        onChange={(e) => {
                          const value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                          if (value.length <= 6) setRoomCode(value)
                          if (roomCodeError) setRoomCodeError("")
                        }}
                        onPaste={handlePaste}
                        maxLength={6}
                        className="bg-white border-2 border-black rounded-none shadow-lg font-mono text-black placeholder:text-gray-500 focus:border-blue-600 h-12 sm:h-auto text-center text-xl tracking-wider"
                      />
                    </div>
                    {roomCodeError && (
                      <div className="bg-red-500 border-2 border-black rounded px-3 py-2">
                        <p className="text-xs sm:text-sm text-white font-bold">{roomCodeError}</p>
                      </div>
                    )}
                    {roomError && (
                      <div className="bg-red-500 border-2 border-black rounded px-3 py-2">
                        <p className="text-xs sm:text-sm text-white font-bold">{roomError}</p>
                      </div>
                    )}
                  </div>

                  {/* Avatar selector */}
                  <div className="space-y-2">
                    <div className="inline-block bg-white rounded px-2 py-1 border border-black">
                      <Label className="text-black font-bold text-xs sm:text-sm">{t('join.chooseAvatar')}</Label>
                    </div>
                    <div className="bg-white border-2 border-black rounded p-2 sm:p-3">
                      <AvatarSelector
                        selectedAvatar={selectedAvatar}
                        onAvatarSelect={(a) => { setSelectedAvatar(a); setUserChangedAvatar(true) }}
                        externalAvatar={isAuthenticated && userProfile?.avatar_url ? userProfile.avatar_url : undefined}
                      />
                    </div>
                  </div>

                  {/* Join button */}
                  <div className="pt-3 sm:pt-4">
                    <Button
                      className="w-full bg-green-500 hover:bg-green-600 border-2 border-black rounded-none shadow-lg font-bold text-black text-base sm:text-lg py-3 transform hover:scale-105 transition-all duration-200 min-h-11"
                      onClick={() => handleJoinRoom()}
                      disabled={isJoining || !roomCode.trim()}
                    >
                      {isJoining ? t('join.joining') : t('join.joinRoom')}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Access denied modal */}
      {showAccessDeniedAlert && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs animate-fade-in">
          <div className="relative w-full max-w-sm bg-neutral-900 border-4 border-black text-center p-6 shadow-[8px_8px_0px_#000]">
            <div className="h-1 bg-red-600 w-full mb-4 shadow-[0_0_8px_#dc2626]" />
            <h2 className="text-xl font-bold text-red-500 pixel-font mb-4 uppercase tracking-wider" style={{ textShadow: '2px 2px 0px #000' }}>
              {t('join.accessDenied') || 'ACCESS DENIED'}
            </h2>
            <p className="text-white pixel-font-sm text-xs leading-relaxed mb-6" style={{ textShadow: '1px 1px 0px #000' }}>
              {t('join.notRegistered') || 'You are not registered in this competition. Only registered participants can join.'}
            </p>
            <button
              onClick={() => { setShowAccessDeniedAlert(false); router.replace('/') }}
              className="w-full py-2 bg-red-600 hover:bg-red-700 active:translate-y-1 active:shadow-[2px_2px_0px_#000] text-white border-2 border-black font-bold pixel-font text-sm transition-all duration-100 cursor-pointer"
              style={{ boxShadow: '4px 4px 0px #000' }}
            >
              {t('join.accessDenied') === 'Akses Ditolak' ? 'KEMBALI KE BERANDA' : 'RETURN TO HOME'}
            </button>
          </div>
        </div>
      )}

      {showScanner && (
        <QRScanner
          onScan={handleQRScan}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  )
}

function FloatingPixelElements() {
  const pixels = [
    { id: 1, color: 'bg-red-500', size: 'w-2 h-2', delay: '0s', duration: '3s', x: '10%', y: '20%' },
    { id: 2, color: 'bg-blue-500', size: 'w-3 h-3', delay: '1s', duration: '4s', x: '80%', y: '30%' },
    { id: 3, color: 'bg-green-500', size: 'w-2 h-2', delay: '2s', duration: '3.5s', x: '20%', y: '70%' },
    { id: 4, color: 'bg-yellow-500', size: 'w-4 h-4', delay: '0.5s', duration: '5s', x: '70%', y: '10%' },
    { id: 5, color: 'bg-purple-500', size: 'w-2 h-2', delay: '1.5s', duration: '4.5s', x: '50%', y: '80%' },
    { id: 6, color: 'bg-pink-500', size: 'w-3 h-3', delay: '2.5s', duration: '3s', x: '30%', y: '50%' },
    { id: 7, color: 'bg-cyan-500', size: 'w-2 h-2', delay: '0.8s', duration: '4s', x: '90%', y: '60%' },
    { id: 8, color: 'bg-orange-500', size: 'w-3 h-3', delay: '1.8s', duration: '3.8s', x: '15%', y: '40%' },
    { id: 9, color: 'bg-lime-500', size: 'w-2 h-2', delay: '2.2s', duration: '4.2s', x: '60%', y: '25%' },
    { id: 10, color: 'bg-indigo-500', size: 'w-4 h-4', delay: '0.3s', duration: '5.5s', x: '85%', y: '75%' },
  ]

  return (
    <>
      {pixels.map((pixel) => (
        <div
          key={pixel.id}
          className={`absolute ${pixel.color} ${pixel.size} pixel-float`}
          style={{ left: pixel.x, top: pixel.y, animationDelay: pixel.delay, animationDuration: pixel.duration }}
        />
      ))}
      <div className="absolute top-20 left-10 w-16 h-16 bg-linear-to-br from-blue-400 to-purple-400 opacity-30 pixel-block-float">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute top-40 right-20 w-12 h-12 bg-linear-to-br from-green-400 to-cyan-400 opacity-40 pixel-block-float-delayed">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute bottom-32 left-1/4 w-20 h-20 bg-linear-to-br from-red-400 to-pink-400 opacity-35 pixel-block-float-slow">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute bottom-20 right-1/3 w-14 h-14 bg-linear-to-br from-yellow-400 to-orange-400 opacity-45 pixel-block-float-delayed-slow">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
    </>
  )
}

export default function JoinPage() {
  const { t } = useTranslation()
  return (
    <Suspense fallback={
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 text-center">
          <div className="relative inline-block mb-6">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                <Play className="h-8 w-8 text-black animate-spin" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2 pixel-font">{t('common.loading')}</h3>
              <p className="text-white/80 pixel-font-sm">{t('join.preparingJoinPage')}</p>
            </div>
          </div>
        </div>
      </div>
    }>
      <JoinPageContent />
    </Suspense>
  )
}