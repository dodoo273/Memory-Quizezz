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
import { GameForSmartLogo } from "@/components/gameforsmart-logo"
import { MemoryQuizLogo } from "@/components/memoryquiz-logo"
import { useTranslation } from "react-i18next"

function JoinPageContent() {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const router = useRouter()

  // Calculate if coming from URL synchronously to avoid flash
  const roomCodeParam = searchParams.get("room")
  const pathParts = pathname?.split('/').filter(Boolean) || []
  const roomCodePath = (pathParts[0] === 'join' && pathParts[1] && /^[A-Z0-9]{6}$/i.test(pathParts[1])) ? pathParts[1] : null
  const isFromUrlDirect = !!(roomCodeParam || roomCodePath)

  const { toast } = useToast()
  const { user, profile: userProfile, loading: authLoading } = useAuth()
  const isAuthenticated = !!user

  // Nickname diambil dari Google profile, tidak bisa diubah user
  const displayName = userProfile?.username || userProfile?.nickname || userProfile?.email?.split('@')[0] || "Player"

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
  const { t } = useTranslation()

  // Show toast if player was redirected because host left
  useEffect(() => {
    const message = searchParams.get("message")
    if (message === 'host-left') {
      toast({
        title: "Session Ended",
        description: "The host has left the room. Please join another room.",
        duration: 5000,
      })
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href)
        url.searchParams.delete('message')
        window.history.replaceState({}, '', url.toString())
      }
    }
  }, [searchParams, toast])

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login?redirect=/join')
    }
  }, [authLoading, isAuthenticated, router])

  useEffect(() => {
    // Only set room code from URL, validation/auto-join handled separately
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

    // Initialize session and get existing player data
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

  // Set avatar from Google profile if available and user hasn't changed manually
  useEffect(() => {
    if (!authLoading && isAuthenticated && userProfile) {
      if (userProfile.avatar_url && !userChangedAvatar) {
        setSelectedAvatar(userProfile.avatar_url)
      }
    }
  }, [authLoading, isAuthenticated, userProfile, userChangedAvatar])

  // Function to extract room code from URL
  const extractRoomCodeFromUrl = (url: string): string => {
    try {
      const urlObj = new URL(url)
      const roomParam = urlObj.searchParams.get('room')
      if (roomParam) {
        return roomParam.toUpperCase()
      }
      const pathParts = urlObj.pathname.split('/')
      const lastPart = pathParts[pathParts.length - 1]
      if (lastPart && lastPart.length === 6 && /^[A-Z0-9]+$/.test(lastPart)) {
        return lastPart.toUpperCase()
      }
    } catch (error) {
      if (url.length === 6 && /^[A-Z0-9]+$/.test(url)) {
        return url.toUpperCase()
      }
    }
    return ""
  }

  // Handle paste event to extract room code from URL
  const handlePaste = (e: React.ClipboardEvent) => {
    const pastedText = e.clipboardData.getData('text')
    const extractedCode = extractRoomCodeFromUrl(pastedText)
    if (extractedCode) {
      setRoomCode(extractedCode)
      e.preventDefault()
    }
  }

  // Handle QR code scan
  const handleQRScan = (data: string) => {
    const extractedCode = extractRoomCodeFromUrl(data)
    if (extractedCode) {
      setRoomCode(extractedCode)
      setShowScanner(false)
      setRoomCodeError("")
    }
  }

  const handleJoinRoom = useCallback(async () => {
    // Clear previous validation errors
    setRoomCodeError("")
    setRoomError("")

    // Check if user is authenticated
    if (!isAuthenticated) {
      router.push('/login?redirect=/join')
      return
    }

    // Validate room code
    if (!roomCode.trim()) {
      setRoomCodeError("Room code belum diisi")
      return
    }

    // Validate display name (should always be available from Google)
    if (!displayName.trim()) {
      setRoomError("Unable to get your name from Google account. Please try logging out and back in.")
      return
    }

    if (hasClickedJoin) return

    setHasClickedJoin(true)
    setIsJoining(true)

    await new Promise((resolve) => setTimeout(resolve, 500))

    const room = await roomManager.getRoom(roomCode)

    if (!room) {
      setRoomError("Room not found. Please check the room code.")
      setIsJoining(false)
      setHasClickedJoin(false)
      setShowAutoJoinScreen(false)
      return
    }

    if (room.gameStarted) {
      setRoomError("This game has already started. Please join a new room.")
      setIsJoining(false)
      setHasClickedJoin(false)
      setShowAutoJoinScreen(false)
      return
    }

    // Check if player already exists in room by name (from Google)
    const existingPlayer = room.players.find((p: any) =>
      p.nickname === displayName.trim() && p.avatar === selectedAvatar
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
              avatar: selectedAvatar,
              roomCode,
            },
            roomCode
          )
        }
      } catch (error) {
        console.warn("[Join] Error updating session with correct player ID:", error)
      }
    }

    // Get profile ID from profiles table by email
    let profileId: string | null = null
    if (isAuthenticated && userProfile?.email) {
      console.log('[Join] Getting profile ID for email:', userProfile.email)
      profileId = await roomManager.getProfileIdByEmail(userProfile.email)
      console.log('[Join] Profile ID from profiles table:', profileId)
    }

    let success: boolean
    if (existingPlayer) {
      success = await roomManager.rejoinRoom(roomCode, {
        id: existingPlayer.id,
        nickname: displayName.trim(),
        avatar: selectedAvatar,
      }, profileId || undefined)
    } else {
      success = await roomManager.joinRoom(roomCode, {
        nickname: displayName.trim(),
        avatar: selectedAvatar,
      }, profileId || undefined)
    }

    if (success) {
      const updatedRoom = await roomManager.getRoom(roomCode)
      const actualPlayer = updatedRoom?.players.find((p: any) =>
        p.nickname === displayName.trim() && p.avatar === selectedAvatar
      )
      const finalPlayerId = actualPlayer?.id || existingPlayer?.id || playerId

      try {
        const { sessionId } = await sessionManager.getOrCreateSession(
          'player',
          {
            id: finalPlayerId,
            nickname: displayName.trim(),
            avatar: selectedAvatar,
            roomCode,
          },
          roomCode
        )
        setSessionId(sessionId)

        if (typeof window !== 'undefined') {
          localStorage.setItem(
            "currentPlayer",
            JSON.stringify({
              id: finalPlayerId,
              nickname: displayName.trim(),
              avatar: selectedAvatar,
              roomCode,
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
              avatar: selectedAvatar,
              roomCode,
            }),
          )
        }
        setSessionId(`fallback_${finalPlayerId}_${Date.now()}`)
      }

      await new Promise(resolve => setTimeout(resolve, 100))
      router.push(`/waiting-room/${roomCode}`)
    } else {
      setRoomError("Failed to join room. Please try again.")
      setHasClickedJoin(false)
      setShowAutoJoinScreen(false)
    }

    setIsJoining(false)
  }, [roomCode, selectedAvatar, isJoining, hasClickedJoin, isAuthenticated, userProfile, displayName, playerId, router, toast])

  // Auto-join effect for users coming from Link/QR
  useEffect(() => {
    if (isFromUrl && !autoJoinAttempted && !authLoading && sessionChecked && isAuthenticated && displayName) {
      if (roomCode && selectedAvatar && roomCode.length === 6) {
        console.log("[AutoJoin] Triggering auto-join...")
        setAutoJoinAttempted(true)
        handleJoinRoom()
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
    authLoading,
    sessionChecked,
    isAuthenticated,
    handleJoinRoom
  ])

  // Show loading while checking auth
  if (authLoading) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 text-center">
          <div className="relative inline-block mb-6">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                <Play className="h-8 w-8 text-black animate-spin" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2 pixel-font">LOADING...</h3>
              <p className="text-white/80 pixel-font-sm">CHECKING ACCOUNT</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Show auto-join screen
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
                {isJoining ? "JOINING ROOM..." : "CHECKING ROOM..."}
              </h3>
              <p className="text-white/80 pixel-font-sm">WELCOME, {displayName.toUpperCase()}</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      {/* Pixel Grid Background */}
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>

      {/* Floating Pixel Elements */}
      <div className="absolute inset-0 overflow-hidden">
        <FloatingPixelElements />
      </div>

      {/* Retro Scanlines */}
      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      <div className="relative z-10 container mx-auto px-4 py-2 sm:py-4">
        {/* Top-right GameForSmart Logo */}
        <div className="absolute top-2 right-2 sm:top-4 sm:right-4 z-20">
          <GameForSmartLogo />
        </div>

        {/* Header */}
        <div className="flex items-center gap-2 sm:gap-4">
          <Link href="/">
            <div className="relative pixel-button-container">
              <div className="absolute inset-0 bg-linear-to-br from-gray-600 to-gray-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <Button variant="outline" size="default" className="relative bg-linear-to-br from-gray-500 to-gray-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-gray-400 hover:to-gray-500 transform hover:scale-105 transition-all duration-200 h-10 w-10 min-h-11 min-w-11">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </div>
          </Link>
          <MemoryQuizLogo className="h-8 sm:h-12" />
        </div>

        <div className="max-w-md mx-auto mt-6 sm:-mt-10">
          <div className="relative pixel-card-container">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-card-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl pixel-card-main">
              <div className="p-4 sm:p-6 space-y-4 sm:space-y-6">
                {/* Pixel Header */}
                <div className="text-center space-y-2">
                  <div className="inline-block bg-white rounded px-3 sm:px-4 py-1 sm:py-2 border-2 border-black transform -rotate-1 shadow-lg">
                    <h2 className="text-lg sm:text-xl font-bold text-black pixel-font">JOIN ROOM</h2>
                  </div>
                </div>

                {/* User Info from Google */}
                <div className="bg-white border-2 border-black rounded p-3 sm:p-4">
                  <div className="flex items-center gap-3">
                    {/* TAMPILKAN AVATAR YANG DIPILIH, BUKAN DARI GOOGLE */}
                    {selectedAvatar ? (
                      <Image
                        src={selectedAvatar}
                        alt="Selected Avatar"
                        width={48}
                        height={48}
                        className="rounded-full border-2 border-black object-cover"
                      />
                    ) : userProfile?.avatar_url ? (
                      <Image
                        src={userProfile.avatar_url}
                        alt="Google Avatar"
                        width={48}
                        height={48}
                        className="rounded-full border-2 border-black "
                      />
                    ) : (
                      <div className="w-12 h-12 bg-linear-to-br from-blue-400 to-purple-400 rounded-full flex items-center justify-center border-2 border-white">
                        <span className="text-white text-xl font-bold pixel-font">
                          {displayName.charAt(0).toUpperCase()}
                        </span>
                      </div>
                    )}
                    <div className="flex-1">
                      <p className="text-black font-bold text-xs sm:text-sm">{t('join.playingAs')}</p>
                      <p className="text-black text-base sm:text-2xl font-bold mt-0.5">
                        {displayName}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Pixel Input Fields */}
                <div className="space-y-3 sm:space-y-4">
                  {/* Room Code Input */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="inline-block bg-white rounded px-2 py-1 border border-black">
                        <Label htmlFor="roomCode" className="text-black font-bold text-xs sm:text-sm">ROOM CODE</Label>
                      </div>
                      <Button
                        type="button"
                        onClick={() => setShowScanner(true)}
                        className="flex items-center gap-2 bg-white hover:bg-gray-100 border-2 border-black rounded px-3 py-1 text-black font-bold text-xs sm:text-sm transform hover:scale-105 transition-all duration-200 min-h-9"
                      >
                        <Camera className="h-4 w-4" />
                        <span>SCAN</span>
                      </Button>
                    </div>
                    <div className="relative">
                      <Input
                        id="roomCode"
                        type="text"
                        placeholder="Enter 6-digit room code"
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

                  {/* Avatar Section */}
                  <div className="space-y-2">
                    <div className="inline-block bg-white rounded px-2 py-1 border border-black">
                      <Label className="text-black font-bold text-xs sm:text-sm">CHOOSE AVATAR</Label>
                    </div>
                    <div className="bg-white border-2 border-black rounded p-2 sm:p-3">
                      <AvatarSelector
                        selectedAvatar={selectedAvatar}
                        onAvatarSelect={(a) => { setSelectedAvatar(a); setUserChangedAvatar(true) }}
                        externalAvatar={isAuthenticated && userProfile?.avatar_url ? userProfile.avatar_url : undefined}
                      />
                    </div>
                  </div>

                  {/* Join Button */}
                  <div className="pt-3 sm:pt-4">
                    <Button
                      className="w-full bg-green-500 hover:bg-green-600 border-2 border-black rounded-none shadow-lg font-bold text-black text-base sm:text-lg py-3 sm:py-3 transform hover:scale-105 transition-all duration-200 min-h-11"
                      onClick={handleJoinRoom}
                      disabled={isJoining || hasClickedJoin || !roomCode.trim()}
                    >
                      {isJoining ? "JOINING..." : hasClickedJoin ? "PROCESSING..." : "JOIN ROOM"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* QR Scanner Modal */}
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
              <h3 className="text-lg font-bold text-white mb-2 pixel-font">LOADING...</h3>
              <p className="text-white/80 pixel-font-sm">PREPARING JOIN PAGE</p>
            </div>
          </div>
        </div>
      </div>
    }>
      <JoinPageContent />
    </Suspense>
  )
}