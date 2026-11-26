"use client"

import { useState, useEffect, Suspense, useCallback } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import getDisplayName from "@/lib/display-name"
import { roomManager } from "@/lib/room-manager"
import { QRScanner } from "@/components/join/qr-scanner"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import { GameBackground } from "@/components/layout/game-background"
import { JoinCard } from "./components/join-card"

function generatePlayerId(): string {
  return "01m" + Math.random().toString(36).substring(2, 15)
}

function JoinPageContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { user, profile } = useAuth()
  const roomCodeParam = searchParams.get("room") || ""

  const [roomCode, setRoomCode] = useState(roomCodeParam.toUpperCase())
  const [selectedAvatar, setSelectedAvatar] = useState("/memogame/cat.webp")
  const [hasPickedAvatar, setHasPickedAvatar] = useState(false)
  const [displayName, setDisplayName] = useState("Player")
  const [isJoining, setIsJoining] = useState(false)
  const [roomError, setRoomError] = useState("")
  const [roomCodeError, setRoomCodeError] = useState("")
  const [showScanner, setShowScanner] = useState(false)
  const [playerId, setPlayerId] = useState("")

  useEffect(() => {
    let id = generatePlayerId()
    let name = getDisplayName(
      profile ?? (user ? { email: user.email, username: user.email?.split("@")[0] } : undefined)
    )
    let avatar = profile?.avatar_url || "/memogame/cat.webp"

    try {
      const stored = localStorage.getItem("currentPlayer")
      if (stored) {
        const p = JSON.parse(stored)
        if (p.id) id = p.id
        if (!user && p.nickname) name = p.nickname
        if (!profile?.avatar_url && p.avatar) avatar = p.avatar
      }
    } catch {}

    setPlayerId(id)
    setDisplayName(name)
    if (!hasPickedAvatar) {
      setSelectedAvatar(avatar)
    }
  }, [user, profile, hasPickedAvatar])

  const handleJoinRoom = useCallback(async (codeToJoin?: string, avatarToUse?: string) => {
    const activeCode = (codeToJoin || roomCode).trim().toUpperCase()
    if (!activeCode || activeCode.length !== 6) {
      setRoomCodeError("Kode ruang harus 6 digit")
      return
    }

    setIsJoining(true)
    setRoomError("")
    setRoomCodeError("")

    try {
      const activeAvatar = avatarToUse || selectedAvatar || profile?.avatar_url || "/memogame/cat.webp"
      const activePlayerId = playerId || generatePlayerId()
      const activeUserId = profile?.id || user?.id

      const success = await roomManager.joinRoom(
        activeCode,
        { id: activePlayerId, nickname: displayName, avatar: activeAvatar } as any,
        activeUserId
      )

      if (success) {
        const playerData = {
          id: activePlayerId,
          user_id: activeUserId,
          nickname: displayName,
          avatar: activeAvatar,
          roomCode: activeCode,
          joinedAt: new Date().toISOString(),
        }
        localStorage.setItem("currentPlayer", JSON.stringify(playerData))
        router.push(`/player/${activeCode}/waiting`)
      } else {
        setRoomError("Ruangan tidak ditemukan atau game sudah selesai")
        setIsJoining(false)
      }
    } catch (err) {
      console.error("[Join] Error joining room:", err)
      setRoomError("Gagal bergabung ke ruangan")
      setIsJoining(false)
    }
  }, [roomCode, selectedAvatar, displayName, playerId, profile, user, router])

  const handleQRScan = (data: string) => {
    const match = data.match(/\b\d{6}\b/)
    if (match) {
      setRoomCode(match[0])
      setShowScanner(false)
      handleJoinRoom(match[0])
    }
  }

  return (
    <GameBackground>
      <PageCornerLogos />
      <div className={`relative z-10 container mx-auto px-4 py-2 sm:py-4 ${pageCornerLogoContentPadding}`}>
        <div className="max-w-md mx-auto mt-6 sm:-mt-10">
          <JoinCard
            roomCode={roomCode}
            roomCodeError={roomCodeError}
            roomError={roomError}
            selectedAvatar={selectedAvatar}
            profileAvatarUrl={profile?.avatar_url}
            displayName={displayName}
            isJoining={isJoining}
            onRoomCodeChange={setRoomCode}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text")
              const match = text.match(/\b\d{6}\b/)
              if (match) {
                setRoomCode(match[0])
                e.preventDefault()
              }
            }}
            onScan={() => setShowScanner(true)}
            onAvatarSelect={(avatar) => { setHasPickedAvatar(true); setSelectedAvatar(avatar) }}
            onJoin={() => handleJoinRoom()}
          />
        </div>
      </div>

      {showScanner && (
        <QRScanner
          onScan={handleQRScan}
          onClose={() => setShowScanner(false)}
        />
      )}
    </GameBackground>
  )
}

export default function JoinPage() {
  return (
    <Suspense fallback={
      <GameBackground>
        <PageCornerLogos />
      </GameBackground>
    }>
      <JoinPageContent />
    </Suspense>
  )
}
