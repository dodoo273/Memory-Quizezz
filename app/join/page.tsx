"use client"

import { useState, useEffect, Suspense, useCallback } from "react"
import { useSearchParams, usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ArrowLeft, Play, Camera, LogIn } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { AvatarSelector } from "@/components/avatar-selector"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { roomManager } from "@/lib/room-manager"
import { sessionManager } from "@/lib/supabase-session-manager"
import { QRScanner } from "@/components/qr-scanner"
import { useToast } from "@/hooks/use-toast"
import { BackButton } from "@/components/back-button"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos"
import { useTranslation } from "react-i18next"
import PlayerName from '@/components/player-name'
import getDisplayName from '@/lib/display-name'
import { getRandomAvatar } from '@/lib/avatar-utils'

function JoinPageContent() {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useTranslation()

  const roomCodeParam = searchParams.get("room")
  const pathParts = pathname?.split('/').filter(Boolean) || []
  const roomCodePath = (pathParts[0] === 'join' && pathParts[1] && /^[A-Z0-9]{6}$/i.test(pathParts[1])) ? pathParts[1] : null
  const isFromUrlDirect = !!(roomCodeParam || roomCodePath)

  const { toast } = useToast()
  const { user, profile: userProfile, loading: authLoading } = useAuth()
  const isAuthenticated = !!user
  const isInitialLoading = authLoading || (isAuthenticated && !userProfile)

  const displayName = getDisplayName(userProfile ?? undefined)

  const [showAccessDeniedAlert, setShowAccessDeniedAlert] = useState(false)

  const [roomCode, setRoomCode] = useState("")
  const [selectedAvatar, setSelectedAvatar] = useState("")
  const [userChangedAvatar, setUserChangedAvatar] = useState(false)
  const [isJoining, setIsJoining] = useState(false)
  const [roomError, setRoomError] = useState("")
  const [playerId, setPlayerId] = useState<string>("")
  const [sessionId, setSessionId] = useState<string>("")
  const [hasClickedJoin, setHasClickedJoin] = useState(false)
  const [isFromUrl, setIsFromUrl] = useState(isFromUrlDirect)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [showAutoJoinScreen, setShowAutoJoinScreen] = useState(isFromUrlDirect)
  const [autoJoinAttempted, setAutoJoinAttempted] = useState(false)
  const [roomCodeError, setRoomCodeError] = useState("")
  const [showScanner, setShowScanner] = useState(false)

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
  }, [searchParams, toast, t])

  useEffect(() => {
    if (!isInitialLoading && !isAuthenticated) {
      const roomFromUrl = searchParams.get("room")
      if (typeof window !== 'undefined') {
        if (roomFromUrl) {
          sessionStorage.setItem('pendingRedirect', `/join?room=${roomFromUrl.toUpperCase()}`)
        } else {
          sessionStorage.setItem('pendingRedirect', '/join')
        }
      }
      router.push('/login')
    }
  }, [isInitialLoading, isAuthenticated, router, searchParams])

  useEffect(() => {
    const roomFromUrl = searchParams.get("room")
    if (roomFromUrl) {
      setRoomCode(roomFromUrl.toUpperCase())
      setIsFromUrl(true)
    } else if (typeof pathname === 'string') {
      const parts = pathname.split('/').filter(Boolean)
      if (parts[0] === 'join' && parts[1] && /^[A-Z0-9]{6}$/i.test(parts[1])) {
        setRoomCode(parts[1].toUpperCase())
        setIsFromUrl(true)
      }
    }

    const initializeSession = async () => {
      try {
        const existingSessionId = sessionManager.getSessionIdFromStorage()
        if (existingSessionId) {
          try {
            const sessionData = await sessionManager.getSessionData(existingSessionId)
            if (sessionData && sessionData.user_type === 'player') {
              setPlayerId(sessionData.user_data.id)
              setSessionId(existingSessionId)
              if (!selectedAvatar && sessionData.user_data.avatar) {
                setSelectedAvatar(sessionData.user_data.avatar)
              }
              return
            }
          } catch (error) {
            console.warn('[Join] Error getting session data:', error)
          }
        }

        const newPlayerId = Math.random().toString(36).substr(2, 9)
        setPlayerId(newPlayerId)
      } catch (error) {
        console.error("Error initializing session:", error)
        const newPlayerId = Math.random().toString(36).substr(2, 9)
        setPlayerId(newPlayerId)
      } finally {
        setSessionChecked(true)
      }
    }

    initializeSession()
  }, [searchParams, pathname, router])

  useEffect(() => {
    if (!isInitialLoading && isAuthenticated && userProfile) {
      if (userProfile.avatar_url && !userChangedAvatar) {
        setSelectedAvatar(userProfile.avatar_url)
      }
    }
  }, [isInitialLoading, isAuthenticated, userProfile, userChangedAvatar])

  const extractRoomCodeFromUrl = (url: string): string => {
    if (!url) return ""
    const match = url.match(/\b\d{6}\b/)
    if (match) {
      return match[0]
    }
    return ""
  }

  const handlePaste = (e: React.ClipboardEvent) => {
    const pastedText = e.clipboardData.getData('text')
    const extractedCode = extractRoomCodeFromUrl(pastedText)
    if (extractedCode) {
      setRoomCode(extractedCode)
      e.preventDefault()
    }
  }

  const handleQRScan = (data: string) => {
    const extractedCode = extractRoomCodeFromUrl(data)
    if (extractedCode) {
      setRoomCode(extractedCode)
      setShowScanner(false)
      setRoomCodeError("")

      // Auto-join with this room code!
      const avatar = selectedAvatar || userProfile?.avatar_url || getRandomAvatar()
      if (!selectedAvatar) {
        setSelectedAvatar(avatar)
      }

      console.log("[QRScan] Auto-joining room:", extractedCode, "with avatar:", avatar)
      handleJoinRoom(extractedCode, avatar)
    }
  }

  const handleJoinRoom = useCallback(async (codeToJoin?: string, avatarToUse?: string) => {
    setRoomCodeError("")
    setRoomError("")

    const activeCode = (codeToJoin || roomCode).trim().toUpperCase()

    if (!isAuthenticated) {
      if (typeof window !== 'undefined') {
        if (activeCode) {
          sessionStorage.setItem('pendingRedirect', `/join?room=${activeCode}`)
        } else {
          sessionStorage.setItem('pendingRedirect', '/join')
        }
      }
      router.push('/login')
      return
    }

    const activeAvatar = avatarToUse || selectedAvatar || getRandomAvatar()

    if (!activeCode) {
      setRoomCodeError(t('join.roomCodeEmpty'))
      return
    }

    if (!displayName.trim()) {
      setRoomError(t('join.nameError'))
      return
    }

    if (hasClickedJoin) return

    setHasClickedJoin(true)
    setIsJoining(true)

    try {
      // Parallelize: fetch room data and profile ID simultaneously
      const [room, profileId] = await Promise.all([
        roomManager.getRoom(activeCode),
        (isAuthenticated && userProfile?.email)
          ? roomManager.getProfileIdByEmail(userProfile.email)
          : Promise.resolve(null)
      ])

      if (!room) {
        setRoomError(t('join.roomNotFound'))
        setShowAutoJoinScreen(false)
        return
      }

      if (room.gameStarted) {
        setRoomError(t('join.gameStarted'))
        setShowAutoJoinScreen(false)
        return
      }

      // Cek proteksi kompetisi — jika allowedUserIds ada, selalu enforce whitelist
      if (room.allowedUserIds && Array.isArray(room.allowedUserIds) && room.allowedUserIds.length > 0) {
        const userId = userProfile?.id;
        if (!userId || !room.allowedUserIds.includes(userId)) {

          const translation = t('join.notRegistered');
          setRoomError(translation && translation !== 'join.notRegistered' ? translation : "Access Denied: You are not registered in this competition. Only registered participants can join.");
          setShowAccessDeniedAlert(true);
          setShowAutoJoinScreen(false)
          return;
        }
      }

      const existingPlayer = room.players.find((p: any) =>
        p.nickname === displayName.trim() && p.avatar === activeAvatar
      )

      if (existingPlayer) {
        setPlayerId(existingPlayer.id)
        try {
          const existingSessionId = sessionManager.getSessionIdFromStorage()
          if (existingSessionId) {
            await sessionManager.getOrCreateSession(
              'player',
              {
                id: existingPlayer.id,
                nickname: displayName.trim(),
                avatar: activeAvatar,
                roomCode: activeCode,
              },
              activeCode
            )
          }
        } catch (error) {
          console.warn("[Join] Error updating session with correct player ID:", error)
        }
      }

      let success: boolean
      if (existingPlayer) {
        success = await roomManager.rejoinRoom(activeCode, {
          id: existingPlayer.id,
          nickname: displayName.trim(),
          avatar: activeAvatar,
        }, profileId || undefined)
      } else {
        success = await roomManager.joinRoom(activeCode, {
          nickname: displayName.trim(),
          avatar: activeAvatar,
        }, profileId || undefined)
      }

      if (success) {
        const updatedRoom = await roomManager.getRoom(activeCode)
        const actualPlayer = updatedRoom?.players.find((p: any) =>
          p.nickname === displayName.trim() && p.avatar === activeAvatar
        )
        const finalPlayerId = actualPlayer?.id || existingPlayer?.id || playerId

        try {
          const { sessionId } = await sessionManager.getOrCreateSession(
            'player',
            {
              id: finalPlayerId,
              nickname: displayName.trim(),
              avatar: activeAvatar,
              roomCode: activeCode,
            },
            activeCode
          )
          setSessionId(sessionId)

          if (typeof window !== 'undefined') {
            localStorage.setItem(
              "currentPlayer",
              JSON.stringify({
                id: finalPlayerId,
                nickname: displayName.trim(),
                avatar: activeAvatar,
                roomCode: activeCode,
              }),
            )
          }
        } catch (error) {
          console.warn("[Join] Error creating session:", error)
          if (typeof window !== 'undefined') {
            localStorage.setItem(
              "currentPlayer",
              JSON.stringify({
                id: finalPlayerId,
                nickname: displayName.trim(),
                avatar: activeAvatar,
                roomCode: activeCode,
              }),
            )
          }
          setSessionId(`fallback_${finalPlayerId}_${Date.now()}`)
        }

        router.push(`/player/${activeCode}/waiting`)
      } else {
        setRoomError(t('join.failedToJoin'))
        setShowAutoJoinScreen(false)
      }
    } catch (error) {
      console.error("[Join] Unexpected error during join:", error)
      setRoomError(t('join.failedToJoin'))
      setShowAutoJoinScreen(false)
    } finally {
      setIsJoining(false)
      setHasClickedJoin(false)
    }
  }, [roomCode, selectedAvatar, isJoining, hasClickedJoin, isAuthenticated, userProfile, displayName, playerId, router, toast, t])

  // Auto-join effect
  useEffect(() => {
    if (isFromUrl && !autoJoinAttempted && !isInitialLoading && sessionChecked && isAuthenticated && displayName) {
      const code = roomCode || searchParams.get("room") || ""
      const cleanedCode = code.toUpperCase().trim()

      if (cleanedCode.length === 6) {
      const avatar = selectedAvatar || userProfile?.avatar_url || getRandomAvatar()
        if (!selectedAvatar) {
          setSelectedAvatar(avatar)
        }

        console.log("[AutoJoin] Triggering auto-join with code:", cleanedCode, "and avatar:", avatar)
        setAutoJoinAttempted(true)
        handleJoinRoom(cleanedCode, avatar)
      } else {
        const timer = setTimeout(() => {
          setShowAutoJoinScreen(false)
        }, 500)
        return () => clearTimeout(timer)
      }
    }
  }, [
    isFromUrl,
    autoJoinAttempted,
    roomCode,
    selectedAvatar,
    displayName,
    isInitialLoading,
    sessionChecked,
    isAuthenticated,
    userProfile,
    searchParams,
    handleJoinRoom
  ])

  if (isInitialLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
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

  if (showAutoJoinScreen && isFromUrl && isAuthenticated) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 text-center">
          <div className="relative inline-block mb-6">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                {isJoining ? (
                  <Play className="h-8 w-8 text-black animate-spin" />
                ) : (
                  <div className="h-8 w-8 text-black animate-bounce">🔍</div>
                )}
              </div>
              <h3 className="text-lg font-bold text-white mb-2 pixel-font">
                {isJoining ? t('join.joining') : t('join.checkingRoom')}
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

                <div className="bg-white border-2 border-black rounded p-3 sm:p-4">
                  <div className="flex items-center gap-3">
                    {/* Avatar dengan crop center 1:1 */}
                    <div className="w-12 h-12 shrink-0">
                      {selectedAvatar ? (
                        <div className="relative w-full h-full rounded-full border-2 border-black overflow-hidden">
                          <Image
                            src={selectedAvatar}
                            alt="Selected Avatar"
                            fill
                            className="object-cover"
                            sizes="48px"
                          />
                        </div>
                      ) : userProfile?.avatar_url ? (
                        <div className="relative w-full h-full rounded-full border-2 border-black overflow-hidden">
                          <Image
                            src={userProfile.avatar_url}
                            alt="Google Avatar"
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
                          if (value.length <= 6) {
                            setRoomCode(value)
                          }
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

                  <div className="pt-3 sm:pt-4">
                    <Button
                      className="w-full bg-green-500 hover:bg-green-600 border-2 border-black rounded-none shadow-lg font-bold text-black text-base sm:text-lg py-3 sm:py-3 transform hover:scale-105 transition-all duration-200 min-h-11"
                      onClick={() => handleJoinRoom()}
                      disabled={isJoining || hasClickedJoin || !roomCode.trim()}
                    >
                      {isJoining ? t('join.joining') : hasClickedJoin ? t('join.processing') : t('join.joinRoom')}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showAccessDeniedAlert && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/85 backdrop-blur-xs animate-fade-in">
          <div className="relative w-full max-w-sm bg-neutral-900 border-4 border-black text-center p-6 shadow-[8px_8px_0px_#000]">
            {/* Top red line decorative pixel */}
            <div className="h-1 bg-red-600 w-full mb-4 shadow-[0_0_8px_#dc2626]" />

            <h2 className="text-xl font-bold text-red-500 pixel-font mb-4 uppercase tracking-wider" style={{ textShadow: '2px 2px 0px #000' }}>
              {t('join.accessDenied') || 'ACCESS DENIED'}
            </h2>

            <p className="text-white pixel-font-sm text-xs leading-relaxed mb-6" style={{ textShadow: '1px 1px 0px #000' }}>
              {t('join.notRegistered') || 'You are not registered in this competition. Only registered participants can join.'}
            </p>

            <button
              onClick={() => {
                setShowAccessDeniedAlert(false);
                router.replace('/');
              }}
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
          style={{
            left: pixel.x,
            top: pixel.y,
            animationDelay: pixel.delay,
            animationDuration: pixel.duration,
          }}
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