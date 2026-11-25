"use client"

import { useState, useEffect, Suspense } from "react"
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
import { LoadingScreen, RoomNotFoundScreen } from "./components/lobby-screens"

function LobbyPageContent() {
  const params = useParams()
  const router = useRouter()
  const roomCode = (params.roomCode as string)?.toUpperCase() || ""

  const { room, loading } = useRoom(roomCode)
  const [copiedCode, setCopiedCode] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [showQRModal, setShowQRModal] = useState(false)
  const [currentPage, setCurrentPage] = useState(0)
  const [showLeaveDialog, setShowLeaveDialog] = useState(false)
  const [isLeavingLobby, setIsLeavingLobby] = useState(false)
  const [showKickDialog, setShowKickDialog] = useState(false)
  const [playerToKick, setPlayerToKick] = useState<any>(null)

  const joinUrl = typeof window !== "undefined"
    ? `${window.location.origin}/join?room=${roomCode}`
    : `/join?room=${roomCode}`

  // Redirect if game has started
  useEffect(() => {
    if (room && (room.status === "countdown" || (room.status as string) === "playing" || room.status === "quiz" || room.status === "memory")) {
      router.push(`/host/${roomCode}/monitor`)
    }
  }, [room?.status, roomCode, router])

  const copyRoomCode = () => {
    if (!roomCode) return
    navigator.clipboard.writeText(roomCode)
    setCopiedCode(true)
    setTimeout(() => setCopiedCode(false), 2000)
  }

  const copyShareLink = () => {
    navigator.clipboard.writeText(joinUrl)
    setCopiedLink(true)
    setTimeout(() => setCopiedLink(false), 2000)
  }

  const handleStartGame = async () => {
    if (!roomCode) return
    try {
      await roomManager.startGame(roomCode, room?.hostId || "")
      router.push(`/host/${roomCode}/monitor`)
    } catch (err) {
      console.error("Error starting game:", err)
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
      if (room?.hostId) {
        await roomManager.deleteRoom(roomCode, room.hostId)
      }
      localStorage.removeItem("currentHost")
      router.push("/")
    } catch (err) {
      console.error("Error leaving room:", err)
      router.push("/")
    }
  }

  const dummyT = (key: string) => {
    if (key === 'lobby.questions') return 'Soal'
    return key
  }

  if (loading) {
    return <LoadingScreen t={dummyT} />
  }

  if (!room && !loading) {
    return <RoomNotFoundScreen t={dummyT} onBackToSelect={() => router.push("/select-quiz")} />
  }

  const players = room?.players || []
  const playersPerPage = 12
  const totalPages = Math.ceil(players.length / playersPerPage) || 1
  const currentPlayers = players.slice(currentPage * playersPerPage, (currentPage + 1) * playersPerPage)

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className={`absolute inset-0 opacity-20 ${showQRModal ? 'blur-md' : ''}`}>
        <div className="pixel-grid"></div>
      </div>

      <div className={`absolute inset-0 opacity-10 ${showQRModal ? 'blur-md' : ''}`}>
        <div className="scanlines"></div>
      </div>

      <div className={`absolute inset-0 overflow-hidden ${showQRModal ? 'blur-md' : ''}`}>
        <PixelBackgroundElements />
      </div>

      <div className={showQRModal ? 'blur-md' : ''}>
        <PageCornerLogos memoryQuizNoLink />
      </div>

      <div className={`relative z-10 mx-auto max-w-7xl px-4 sm:px-6 py-4 sm:py-6 ${pageCornerLogoContentPadding} ${showQRModal ? 'blur-md' : ''}`}>
        <div className="mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8 items-start">
          <RoomShareCard
            t={dummyT}
            roomCode={roomCode}
            currentRoom={room}
            gameStarted={false}
            copiedCode={copiedCode}
            copiedLink={copiedLink}
            joinUrl={joinUrl}
            onCopyRoomCode={copyRoomCode}
            onCopyShareLink={copyShareLink}
            onShowQr={() => setShowQRModal(true)}
            onStartGame={handleStartGame}
          />

          <PlayerListCard
            t={dummyT}
            currentRoom={room}
            currentPlayers={currentPlayers}
            hostId={room?.hostId || ""}
            roomCode={roomCode}
            quizId={room?.quizId ?? null}
            gameStarted={false}
            playerCountChanged={false}
            playerLeft={false}
            totalPages={totalPages}
            currentPage={currentPage}
            onInviteGroups={() => { }}
            onInviteFriends={() => { }}
            onExit={() => setShowLeaveDialog(true)}
            onStartGame={handleStartGame}
            onKickPlayer={handleKickPlayer}
            onNextPage={() => setCurrentPage(p => Math.min(p + 1, totalPages - 1))}
            onPrevPage={() => setCurrentPage(p => Math.max(p - 1, 0))}
          />
        </div>
      </div>

      <LobbyDialogs
        t={dummyT}
        inviteFriendsOpen={false}
        setInviteFriendsOpen={() => { }}
        loadingFriends={false}
        friendsList={[]}
        friendSearchTerm=""
        setFriendSearchTerm={() => { }}
        invitedFriends={[]}
        onInviteFriend={() => { }}
        inviteGroupsOpen={false}
        setInviteGroupsOpen={() => { }}
        loadingGroups={false}
        userGroups={[]}
        groupSearchTerm=""
        setGroupSearchTerm={() => { }}
        invitedGroups={[]}
        onInviteGroup={() => { }}
        showLeaveDialog={showLeaveDialog}
        setShowLeaveDialog={setShowLeaveDialog}
        isLeavingLobby={isLeavingLobby}
        onCancelLeave={() => setShowLeaveDialog(false)}
        onConfirmLeave={confirmLeave}
        showKickDialog={showKickDialog}
        setShowKickDialog={setShowKickDialog}
        playerToKick={playerToKick}
        onConfirmKick={confirmKickPlayer}
        inviteToast={{ open: false, type: "friend", name: "" }}
        onHideToast={() => { }}
        showQRModal={showQRModal}
        setShowQRModal={setShowQRModal}
        joinUrl={joinUrl}
      />

      {!showQRModal && (
        <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} className="hidden lg:block" />
      )}
    </div>
  )
}

export default function LobbyPage() {
  return (
    <>
      <PageTitle title="Lobby Host" />
      <Suspense fallback={
        <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
          <div className="relative z-10 text-center">
            <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
              <Users className="h-8 w-8 text-black animate-spin" />
            </div>
            <h3 className="text-lg font-bold text-white mb-2 pixel-font">Memuat...</h3>
          </div>
        </div>
      }>
        <LobbyPageContent />
      </Suspense>
    </>
  )
}
