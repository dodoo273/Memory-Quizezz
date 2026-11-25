"use client"

import { useState, useEffect, useCallback, useRef, Suspense } from "react"
import { useParams, useRouter } from "next/navigation"
import { Users } from "lucide-react"
import { roomManager } from "@/lib/room-manager"
import { useRoom } from "@/hooks/use-room"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import { PixelBackgroundElements } from "@/components/layout/pixel-background-elements"
import { FullscreenButton } from "@/components/guards/fullscreen-button"
import { PageTitle } from '@/components/layout/page-title'
import { RoomShareCard } from "./components/room-share-card"
import { PlayerListCard } from "./components/player-list-card"
import { LobbyDialogs } from "./components/lobby-dialogs"
import { LoadingScreen, RoomNotFoundScreen, LobbyCountdown } from "./components/lobby-screens"

const noop = () => {}
const unusedInviteProps = {
  inviteFriendsOpen: false, setInviteFriendsOpen: noop, loadingFriends: false,
  friendsList: [], friendSearchTerm: "", setFriendSearchTerm: noop, invitedFriends: [], onInviteFriend: noop,
  inviteGroupsOpen: false, setInviteGroupsOpen: noop, loadingGroups: false,
  userGroups: [], groupSearchTerm: "", setGroupSearchTerm: noop, invitedGroups: [], onInviteGroup: noop,
  inviteToast: { open: false, type: "friend" as const, name: "" }, onHideToast: noop,
}

function LobbyPageContent() {
  const params = useParams()
  const router = useRouter()
  const roomCode = (params.roomCode as string)?.toUpperCase() || ""

  const { room, setRoom, loading } = useRoom(roomCode)
  const [copiedCode, setCopiedCode] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [showQRModal, setShowQRModal] = useState(false)
  const [currentPage, setCurrentPage] = useState(0)
  const [showLeaveDialog, setShowLeaveDialog] = useState(false)
  const [isLeavingLobby, setIsLeavingLobby] = useState(false)
  const [showKickDialog, setShowKickDialog] = useState(false)
  const [playerToKick, setPlayerToKick] = useState<any>(null)
  const [isCountingDown, setIsCountingDown] = useState(false)
  const countdownHandledRef = useRef(false)

  const joinUrl = typeof window !== "undefined" ? `${window.location.origin}/join?room=${roomCode}` : `/join?room=${roomCode}`

  useEffect(() => {
    if (room && ((room.status as string) === "playing" || room.status === "quiz" || room.status === "memory")) {
      router.push(`/host/${roomCode}/monitor`)
    }
  }, [room?.status, roomCode, router])

  const copyText = (text: string, setFlag: (v: boolean) => void) => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setFlag(true)
    setTimeout(() => setFlag(false), 2000)
  }

  const handleCountdownComplete = useCallback(async () => {
    if (!roomCode || countdownHandledRef.current) return
    countdownHandledRef.current = true
    try {
      await roomManager.startGame(roomCode, room?.hostId || "")
    } catch (err) {
      console.error("Error starting game:", err)
    }
    router.replace(`/host/${roomCode}/monitor`)
  }, [roomCode, room?.hostId, router])

  const handleStartGame = async () => {
    if (!roomCode || isCountingDown) return
    setIsCountingDown(true)
    countdownHandledRef.current = false
    try {
      const ok = await roomManager.startCountdown(roomCode, room?.hostId || "", 10)
      if (!ok) {
        setIsCountingDown(false)
        return
      }
      const updated = await roomManager.getRoom(roomCode)
      if (updated) setRoom(updated)
      else if (room) {
        setRoom({ ...room, status: "countdown", countdownStartTime: new Date().toISOString(), countdownDuration: 10 })
      }
    } catch (err) {
      console.error("Error starting countdown:", err)
      setIsCountingDown(false)
    }
  }

  const handleKickPlayer = (player: any) => {
    setPlayerToKick(player)
    setShowKickDialog(true)
  }

  const confirmKickPlayer = async () => {
    if (!playerToKick || !roomCode) return
    try {
      await roomManager.kickPlayer(roomCode, playerToKick.id, room?.hostId || "")
      setShowKickDialog(false)
      setPlayerToKick(null)
    } catch (err) {
      console.error("Error kicking player:", err)
    }
  }

  const confirmLeave = async () => {
    setIsLeavingLobby(true)
    try {
      if (room?.hostId) await roomManager.deleteRoom(roomCode, room.hostId)
      localStorage.removeItem("currentHost")
      router.push("/")
    } catch (err) {
      console.error("Error leaving room:", err)
      router.push("/")
    }
  }

  const dummyT = (key: string) => (key === "lobby.questions" ? "Soal" : key)

  if (loading) return <LoadingScreen t={dummyT} />
  if (!room && !loading) return <RoomNotFoundScreen t={dummyT} onBackToSelect={() => router.push("/select-quiz")} />

  if (room && (room.status === "countdown" || isCountingDown)) {
    const countdownRoom = room.countdownStartTime
      ? room
      : { ...room, status: "countdown" as const, countdownStartTime: new Date().toISOString(), countdownDuration: 10 }
    return <LobbyCountdown room={countdownRoom} hostId={room.hostId || null} onCountdownComplete={handleCountdownComplete} />
  }

  const players = room?.players || []
  const playersPerPage = 12
  const totalPages = Math.ceil(players.length / playersPerPage) || 1
  const currentPlayers = players.slice(currentPage * playersPerPage, (currentPage + 1) * playersPerPage)
  const blurClass = showQRModal ? "blur-md" : ""

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className={`absolute inset-0 opacity-20 ${blurClass}`}><div className="pixel-grid" /></div>
      <div className={`absolute inset-0 opacity-10 ${blurClass}`}><div className="scanlines" /></div>
      <div className={`absolute inset-0 overflow-hidden ${blurClass}`}><PixelBackgroundElements /></div>
      <div className={blurClass}><PageCornerLogos memoryQuizNoLink /></div>

      <div className={`relative z-10 mx-auto max-w-7xl px-4 sm:px-6 py-4 sm:py-6 ${pageCornerLogoContentPadding} ${blurClass}`}>
        <div className="mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8 items-start">
          <RoomShareCard
            t={dummyT} roomCode={roomCode} currentRoom={room} gameStarted={isCountingDown}
            copiedCode={copiedCode} copiedLink={copiedLink} joinUrl={joinUrl}
            onCopyRoomCode={() => copyText(roomCode, setCopiedCode)}
            onCopyShareLink={() => copyText(joinUrl, setCopiedLink)}
            onShowQr={() => setShowQRModal(true)} onStartGame={handleStartGame}
          />
          <PlayerListCard
            t={dummyT} currentRoom={room} currentPlayers={currentPlayers}
            hostId={room?.hostId || ""} roomCode={roomCode} quizId={room?.quizId ?? null}
            gameStarted={isCountingDown} playerCountChanged={false} playerLeft={false}
            totalPages={totalPages} currentPage={currentPage}
            onInviteGroups={noop} onInviteFriends={noop}
            onExit={() => setShowLeaveDialog(true)} onStartGame={handleStartGame}
            onKickPlayer={handleKickPlayer}
            onNextPage={() => setCurrentPage(p => Math.min(p + 1, totalPages - 1))}
            onPrevPage={() => setCurrentPage(p => Math.max(p - 1, 0))}
          />
        </div>
      </div>

      <LobbyDialogs
        t={dummyT} {...unusedInviteProps}
        showLeaveDialog={showLeaveDialog} setShowLeaveDialog={setShowLeaveDialog}
        isLeavingLobby={isLeavingLobby} onCancelLeave={() => setShowLeaveDialog(false)} onConfirmLeave={confirmLeave}
        showKickDialog={showKickDialog} setShowKickDialog={setShowKickDialog}
        playerToKick={playerToKick} onConfirmKick={confirmKickPlayer}
        showQRModal={showQRModal} setShowQRModal={setShowQRModal} joinUrl={joinUrl}
      />

      {!showQRModal && <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} className="hidden lg:block" />}
    </div>
  )
}

export default function LobbyPage() {
  return (
    <>
      <PageTitle title="Lobby Host" />
      <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
          <div className="text-center">
            <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
              <Users className="h-8 w-8 text-black animate-spin" />
            </div>
            <h3 className="text-lg font-bold text-white pixel-font">Memuat...</h3>
          </div>
        </div>
      }>
        <LobbyPageContent />
      </Suspense>
    </>
  )
}
