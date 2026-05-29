"use client"

import { useState, useEffect, useRef, Suspense } from "react"
import { useParams, useRouter } from "next/navigation"
import { useHostGuard } from "@/lib/host-guard"
import HostGuard from "@/components/HostGuard"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Users, Copy, QrCode, Share, Play, Maximize2, Minimize2, AlertTriangle, X, Check, UserPlus, Search } from "lucide-react"
import { useDirectionalIcon } from "@/hooks/use-directional-icon"
import { QRCodeSVG } from "qrcode.react"
import Link from "next/link"
import { roomManager, type Room } from "@/lib/room-manager"
import { sessionManager } from "@/lib/supabase-session-manager"
import { useToast } from "@/hooks/use-toast"
import { useRoom } from "@/hooks/use-room"
import { CountdownTimer } from "@/components/countdown-timer"
import { RobustGoogleAvatar } from "@/components/robust-google-avatar"
import { useTranslation } from "react-i18next"
import { BackButton } from "@/components/back-button"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/page-corner-logos"
import { supabase } from "@/lib/supabase"
import { UsersIcon, Crown, Shield, User, Send, CheckCircle, Lock } from "lucide-react"
import { FullscreenButton } from "@/components/FullscreenButton"
import { ToastNotification } from "@/components/toast-notification"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { PageTitle } from '@/components/PageTitle'

function LobbyPageContent() {
  const params = useParams()
  const router = useRouter()
  useHostGuard(params.roomCode as string)
  // Strict server-verified guard - will redirect non-hosts/unknowns
  // Rendered as early child so it can perform redirects.
  const hostGuardEl = <HostGuard roomCode={params.roomCode as string} />
  // Also perform a strict check via effect to ensure redirect triggers even
  // if HostGuard component mounting is delayed.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const room = Array.isArray(params.roomCode) ? params.roomCode[0] : params.roomCode
    if (!room) return

    const check = async () => {
      try {
        const { data: sessionData, error } = await supabase
          .from('game_sessions')
          .select('host_id')
          .eq('game_pin', room)
          .maybeSingle()

        if (error || !sessionData) {
          router.replace('/')
          return
        }

        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('id')
            .eq('auth_user_id', user.id)
            .maybeSingle()
          if (profile && profile.id === sessionData.host_id) return
        }

        let hostValidated = false
        try {
          const currentHostRaw = localStorage.getItem('currentHost')
          if (currentHostRaw) {
            const currentHost = JSON.parse(currentHostRaw)
            const storedHostId = currentHost?.hostId || currentHost?.id || null
            const storedRoomCode = currentHost?.roomCode || null
            if (storedHostId && sessionData.host_id && storedHostId === sessionData.host_id) {
              if (!storedRoomCode || storedRoomCode === room) {
                hostValidated = true
              }
            }
          }
        } catch (e) {
          // ignore parse/storage errors
        }

        if (!hostValidated) {
          try {
            const currentHostId = sessionStorage.getItem('currentHostId')
            if (currentHostId && sessionData.host_id && currentHostId === sessionData.host_id) {
              hostValidated = true
            }
          } catch (e) {
            // ignore
          }
        }

        if (hostValidated) {
          return
        }

        const currentPlayer = localStorage.getItem('currentPlayer')
        if (currentPlayer) {
          router.replace(`/player/${room}/waiting`)
          return
        }

        router.replace('/')
      } catch (e) {
        console.error('[Lobby Guard] error', e)
      }
    }

    check()
  }, [params.roomCode, router])
  const { t } = useTranslation()
  const ChevronLeftIcon = useDirectionalIcon('chevron', 'left')
  const ChevronRightIcon = useDirectionalIcon('chevron', 'right')
  const [roomCode, setRoomCode] = useState<string | null>(null)
  const [hostId, setHostId] = useState<string | null>(null)
  const [quizId, setQuizId] = useState<string | null>(null)
  const [gameStarted, setGameStarted] = useState(false)
  const [isRedirecting, setIsRedirecting] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [showQRModal, setShowQRModal] = useState(false)
  const [qrSize, setQrSize] = useState(800)

  // fullscreen QR (tap pada QR di modal)
  const qrFullscreenElRef = useRef<HTMLDivElement | null>(null)
  const [isQrFullscreen, setIsQrFullscreen] = useState(false)
  const [qrFullscreenFailed, setQrFullscreenFailed] = useState(false)

  const requestFullscreenForQr = async () => {
    if (typeof document === "undefined") return
    const el = qrFullscreenElRef.current
    if (!el) return

    const doc = document as any
    try {
      const currentlyFullscreen = !!(
        document.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      )
      if (currentlyFullscreen) return

      const anyEl = el as any
      if (el.requestFullscreen) {
        await el.requestFullscreen()
      } else if (anyEl.webkitRequestFullscreen) {
        anyEl.webkitRequestFullscreen()
      } else if (anyEl.mozRequestFullScreen) {
        anyEl.mozRequestFullScreen()
      } else if (anyEl.msRequestFullscreen) {
        anyEl.msRequestFullscreen()
      }
    } catch (e) {
      // ignore (browser may block fullscreen on non-user gesture)
      console.warn("QR fullscreen request failed", e)
      setQrFullscreenFailed(true)
      setTimeout(() => setQrFullscreenFailed(false), 2000)
    }
  }

  useEffect(() => {
    const onFullscreenChange = () => {
      const doc = document as any
      const active = !!(
        document.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      )
      setIsQrFullscreen(active)
    }

    document.addEventListener("fullscreenchange", onFullscreenChange)
    document.addEventListener("webkitfullscreenchange", onFullscreenChange)
    document.addEventListener("mozfullscreenchange", onFullscreenChange)
    document.addEventListener("MSFullscreenChange", onFullscreenChange)

    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange)
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange)
      document.removeEventListener("mozfullscreenchange", onFullscreenChange)
      document.removeEventListener("MSFullscreenChange", onFullscreenChange)
    }
  }, [])

  // Invite Groups states
  const [inviteGroupsOpen, setInviteGroupsOpen] = useState(false)
  const [userGroups, setUserGroups] = useState<any[]>([])
  const [loadingGroups, setLoadingGroups] = useState(false)
  const [invitedGroups, setInvitedGroups] = useState<string[]>([])
  const [currentUserProfile, setCurrentUserProfile] = useState<any>(null)

  // Invite Friends states
  const [inviteFriendsOpen, setInviteFriendsOpen] = useState(false)
  const [friendsList, setFriendsList] = useState<any[]>([])
  const [loadingFriends, setLoadingFriends] = useState(false)
  const [invitedFriends, setInvitedFriends] = useState<string[]>([])

  // Search terms
  const [friendSearchTerm, setFriendSearchTerm] = useState("")
  const [groupSearchTerm, setGroupSearchTerm] = useState("")

  // Potong Nama Group Jika Terlalu Panjang
  const truncateText = (text: string, maxLength: number = 20) => {
    if (!text) return ''
    if (text.length <= maxLength) return text
    return text.substring(0, maxLength) + '...'
  }

  const [currentPage, setCurrentPage] = useState(0)
  const [showLeaveDialog, setShowLeaveDialog] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null)
  const [playerCountChanged, setPlayerCountChanged] = useState(false)
  const [playerLeft, setPlayerLeft] = useState(false)
  const [showKickDialog, setShowKickDialog] = useState(false)
  const [playerToKick, setPlayerToKick] = useState<any>(null)
  const lastUpdateTimeRef = useRef<number>(0)
  const { toast } = useToast()
  const { room, setRoom, loading } = useRoom(roomCode || "")


  const currentRoom = room

  const [inviteToast, setInviteToast] = useState<{
    open: boolean
    type: "friend" | "group" | "error"
    name: string
    count?: number
  }>({
    open: false,
    type: "friend",
    name: "",
    count: 0
  })

  const showInviteToast = (type: "friend" | "group" | "error", name: string, count?: number) => {
    setInviteToast({ open: true, type, name, count })
  }

  const hideInviteToast = () => {
    setInviteToast({ open: false, type: "friend", name: "", count: 0 })
  }

  // Fetch current user profile
  const fetchCurrentUserProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return null

      const { data: profile, error } = await supabase
        .from('profiles')
        .select('id, username, nickname, fullname, avatar_url')
        .eq('auth_user_id', user.id)
        .single()

      if (error) {
        console.error('Error fetching profile:', error)
        return null
      }

      return profile
    } catch (error) {
      console.error('Error fetching profile:', error)
      return null
    }
  }

  // Fetch friends from database (table: friendships)
  const fetchFriends = async () => {
    try {
      setLoadingFriends(true)

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('auth_user_id', user.id)
        .single()

      if (!profile) return

      const { data: friendshipsAsRequester, error: error1 } = await supabase
        .from('friendships')
        .select(`
          friend:addressee_id (
            id,
            username,
            nickname,
            fullname,
            avatar_url
          )
        `)
        .eq('requester_id', profile.id)
        .eq('status', 'accepted')

      if (error1 && error1.code !== 'PGRST116') throw error1

      const { data: friendshipsAsAddressee, error: error2 } = await supabase
        .from('friendships')
        .select(`
          friend:requester_id (
            id,
            username,
            nickname,
            fullname,
            avatar_url
          )
        `)
        .eq('addressee_id', profile.id)
        .eq('status', 'accepted')

      if (error2 && error2.code !== 'PGRST116') throw error2

      const friendsFromRequester = friendshipsAsRequester?.map((f: any) => f.friend).filter(Boolean) || []
      const friendsFromAddressee = friendshipsAsAddressee?.map((f: any) => f.friend).filter(Boolean) || []

      const allFriends = [...friendsFromRequester, ...friendsFromAddressee]
      const uniqueFriends = allFriends.filter((friend, index, self) =>
        index === self.findIndex((f: any) => f.id === friend.id)
      )

      setFriendsList(uniqueFriends)
      console.log('Friends found:', uniqueFriends.length)

    } catch (error) {
      console.error('Error fetching friends:', error)
      toast({
        title: t('common.error'),
        description: t('friends.fetchError'),
        variant: "destructive",
      })
    } finally {
      setLoadingFriends(false)
    }
  }

  // Invite friend to room - FIXED (pakai game_pin)
  const inviteFriend = async (friend: any) => {
    if (invitedFriends.includes(friend.id)) return

    try {
      const profile = await fetchCurrentUserProfile()
      if (!profile || !roomCode) {
        toast({ title: 'Error', description: 'Missing required data', variant: "destructive" })
        return
      }

      const friendName = friend.nickname || friend.username || friend.fullname || 'Friend'
      const inviterName = profile.nickname || profile.username || profile.fullname || 'Host'

      // ✅ STEP 1: Cari atau buat game_session untuk room ini (pakai game_pin)
      let gameSessionId = null

      // Cari session yang sudah ada berdasarkan game_pin
      const { data: existingSession } = await supabase
        .from('game_sessions')
        .select('id')
        .eq('game_pin', roomCode)
        .maybeSingle()

      if (existingSession?.id) {
        gameSessionId = existingSession.id
      } else {
        // Buat session baru dengan game_pin
        const { data: newSession, error: sessionError } = await supabase
          .from('game_sessions')
          .insert({
            game_pin: roomCode,
            status: 'waiting',
            created_at: new Date().toISOString()
          })
          .select('id')
          .single()

        if (sessionError || !newSession?.id) {
          console.error('[DEBUG] Failed to create game_session:', sessionError)
          toast({ title: 'Error', description: 'Failed to prepare game session', variant: "destructive" })
          return
        }

        gameSessionId = newSession.id
      }

      // ✅ STEP 2: Kirim notifikasi dengan game_session_id sebagai entity_id
      const { error } = await supabase
        .from('notifications')
        .insert({
          user_id: friend.id,
          actor_id: profile.id,
          type: 'sessionFriend',
          entity_type: 'session',
          entity_id: gameSessionId,
          content: {
            message: `${inviterName} invited you to join MemoryQuiz game!`,
            game_pin: roomCode,
            gameSessionId: gameSessionId,
            inviterName: inviterName,
            gameType: 'MemoryQuiz',
            joinUrl: `${window.location.origin}/join/${roomCode}`
          },
          created_at: new Date().toISOString()
        })

      if (error) {
        console.error('[DEBUG] Supabase error:', error)
        toast({ title: 'Error', description: error.message, variant: "destructive" })
        return
      }

      setInvitedFriends(prev => [...prev, friend.id])

      showInviteToast("friend", friendName)

    } catch (error) {
      console.error('[DEBUG] Catch error:', error)
      toast({ title: 'Error', description: 'Failed to invite friend', variant: "destructive" })
    }
  }

  // Fetch groups where user is member (with role) - REVISED support dua format
  const fetchUserGroups = async () => {
    try {
      setLoadingGroups(true)
      const profile = await fetchCurrentUserProfile()
      if (!profile) return

      setCurrentUserProfile(profile)

      const { data: groups, error } = await supabase
        .from('groups')
        .select('*')
        .is('deleted_at', null)

      if (error) throw error

      const userGroupsWithRole = groups.filter(group => {
        const members = group.members || []
        // Support dua format: user_id (lama) atau id (baru)
        return members.some((m: any) =>
          m.user_id === profile.id || m.id === profile.id
        )
      }).map(group => {
        const members = group.members || []
        // Support dua format untuk mencari user member
        const userMember = members.find((m: any) =>
          m.user_id === profile.id || m.id === profile.id
        )
        const userRole = userMember?.role || 'member'
        const membersCount = members.length

        return {
          ...group,
          userRole: userRole,
          members_count: membersCount,
          members: members  // keep original members for invite logic
        }
      })

      setUserGroups(userGroupsWithRole)
      console.log('[DEBUG] Groups loaded:', userGroupsWithRole.length)

    } catch (error) {
      console.error('Error fetching groups:', error)
      toast({
        title: t('common.error'),
        description: t('groups.fetchError'),
        variant: "destructive",
      })
    } finally {
      setLoadingGroups(false)
    }
  }

  // Invite group to room - REVISED (pakai game_pin, support dua format members)
  const inviteGroup = async (group: any) => {
    console.log('[DEBUG] inviteGroup called for:', group.id, group.name)

    if (invitedGroups.includes(group.id)) {
      console.log('[DEBUG] Already invited')
      return
    }

    try {
      const profile = await fetchCurrentUserProfile()
      console.log('[DEBUG] Profile:', profile?.id)

      if (!profile || !roomCode) {
        toast({ title: 'Error', description: 'Missing required data', variant: "destructive" })
        return
      }

      const members = group.members || []

      // Filter other members (exclude pengundang) - support dua format
      const otherMembers = members.filter((m: any) => {
        const memberId = m.user_id || m.id
        return memberId !== profile.id
      })

      // ✅ CEK: Jika hanya 1 member (hanya owner sendiri), tampilkan notifikasi error
      if (otherMembers.length === 0) {
        showInviteToast("error", group.name)
        return
      }

      // Cari nama pengundang dari member - support dua format
      const inviterMember = members.find((m: any) => {
        const memberId = m.user_id || m.id
        return memberId === profile.id
      })

      // Ambil nama dari berbagai kemungkinan field
      const inviterName = inviterMember?.name ||
        inviterMember?.fullname ||
        inviterMember?.username ||
        profile?.nickname ||
        profile?.username ||
        'Host'

      // STEP 1: Cari atau buat game_session untuk room ini (pakai game_pin)
      let gameSessionId = null

      const { data: existingSession } = await supabase
        .from('game_sessions')
        .select('id')
        .eq('game_pin', roomCode)
        .maybeSingle()

      if (existingSession?.id) {
        gameSessionId = existingSession.id
      } else {
        const { data: newSession, error: sessionError } = await supabase
          .from('game_sessions')
          .insert({
            game_pin: roomCode,
            status: 'waiting',
            created_at: new Date().toISOString()
          })
          .select('id')
          .single()

        if (sessionError || !newSession?.id) {
          console.error('[DEBUG] Failed to create game_session:', sessionError)
          toast({ title: 'Error', description: 'Failed to prepare game session', variant: "destructive" })
          return
        }

        gameSessionId = newSession.id
      }

      // STEP 2: Buat notifikasi untuk setiap member (kecuali pengundang)
      const notifications = otherMembers.map((member: any) => {
        const memberId = member.user_id || member.id
        return {
          user_id: memberId,
          actor_id: profile.id,
          type: 'sessionGroup',
          entity_type: 'session',
          entity_id: gameSessionId,
          content: {
            message: `${inviterName} invited ${group.name} to join MemoryQuiz game!`,
            game_pin: roomCode,
            groupName: group.name,
            inviterName: inviterName,
            gameType: 'MemoryQuiz',
            joinUrl: `${window.location.origin}/join/${roomCode}`
          },
          from_group_id: group.id,
          created_at: new Date().toISOString()
        }
      })

      console.log('[DEBUG] Inserting', notifications.length, 'notifications')

      const { data, error } = await supabase
        .from('notifications')
        .insert(notifications)
        .select()

      if (error) {
        console.error('[DEBUG] Supabase error:', error)
        toast({ title: 'Error', description: error.message, variant: "destructive" })
        return
      }

      console.log('[DEBUG] Success:', data?.length, 'notifications created')
      setInvitedGroups(prev => [...prev, group.id])

      showInviteToast("group", group.name, notifications.length)

    } catch (error) {
      console.error('[DEBUG] Catch error:', error)
      toast({
        title: 'Error',
        description: 'Failed to invite group',
        variant: "destructive",
      })
    }
  }

  const playersPerPage = 20
  const totalPages = currentRoom?.players ? Math.ceil(currentRoom.players.length / playersPerPage) : 0
  const startIndex = currentPage * playersPerPage
  const currentPlayers = currentRoom?.players?.slice(startIndex, startIndex + playersPerPage) || []

  const goToNextPage = () => {
    if (currentPage < totalPages - 1) {
      setCurrentPage(currentPage + 1)
    }
  }

  const goToPreviousPage = () => {
    if (currentPage > 0) {
      setCurrentPage(currentPage - 1)
    }
  }

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isRedirecting) {
        return
      }
      e.preventDefault()
      e.returnValue = t('lobby.leaveWarningDesc')
      return t('lobby.leaveWarningDesc')
    }

    const handlePopState = (e: PopStateEvent) => {
      e.preventDefault()
      setShowLeaveDialog(true)
      setPendingNavigation("browser-back")
    }

    window.addEventListener("beforeunload", handleBeforeUnload)
    window.addEventListener("popstate", handlePopState)

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload)
      window.removeEventListener("popstate", handlePopState)
    }
  }, [isRedirecting])

  const handleNavigationAttempt = (url: string) => {
    setPendingNavigation(url)
    setShowLeaveDialog(true)
  }

  const confirmLeave = async () => {
    if (roomCode && hostId) {
      try {
        if (typeof window !== 'undefined') {
          const hostLeftChannel = new BroadcastChannel(`host-left-${roomCode}`)
          hostLeftChannel.postMessage({
            type: 'host-left',
            roomCode: roomCode
          })
          hostLeftChannel.close()
        }

        await roomManager.deleteRoom(roomCode, hostId)
        console.log(`[Host Lobby] Room ${roomCode} deleted successfully`)
      } catch (error) {
        console.error('[Host Lobby] Error deleting room:', error)
      }
    }

    try {
      await sessionManager.clearSession()
    } catch (error) {
      console.error('[Host Lobby] Error clearing session:', error)
    }

    if (typeof window !== 'undefined') {
      localStorage.removeItem("currentHost")
    }

    setShowLeaveDialog(false)
    setPendingNavigation(null)

    if (pendingNavigation === "browser-back") {
      router.push("/select-quiz")
    } else if (pendingNavigation) {
      router.push(pendingNavigation)
    } else {
      router.push("/select-quiz")
    }
  }

  const cancelLeave = () => {
    setShowLeaveDialog(false)
    setPendingNavigation(null)
  }

  const handleKickPlayer = (player: any) => {
    setPlayerToKick(player)
    setShowKickDialog(true)
  }

  const confirmKickPlayer = async () => {
    if (!playerToKick || !roomCode || !hostId) {
      toast({
        title: t('lobby.error'),
        description: t('lobby.missingData'),
        duration: 3000,
      })
      return
    }

    try {
      const success = await roomManager.kickPlayer(roomCode, playerToKick.id, hostId)

      if (success) {
        toast({
          title: t('lobby.playerKicked'),
          description: `👢 ${playerToKick.nickname} ${t('lobby.playerKickedDesc')}`,
          duration: 3000,
        })

        if (typeof window !== 'undefined') {
          const broadcastChannel = new BroadcastChannel(`kick-${roomCode}`)
          broadcastChannel.postMessage({
            type: 'player-kicked',
            playerId: playerToKick.id,
            nickname: playerToKick.nickname,
            roomCode: roomCode
          })
          broadcastChannel.close()
        }
      } else {
        toast({
          title: t('lobby.failedToKick'),
          description: t('lobby.failedToKickDesc'),
          duration: 3000,
        })
      }
    } catch (error) {
      toast({
        title: t('lobby.error'),
        description: t('lobby.errorKickingPlayer'),
        duration: 3000,
      })
    }

    setShowKickDialog(false)
    setPlayerToKick(null)
  }

  const cancelKickPlayer = () => {
    setShowKickDialog(false)
    setPlayerToKick(null)
  }

  const handleCountdownComplete = async () => {
    if (!roomCode || !hostId) return

    setIsRedirecting(true)

    try {
      const beforeUnloadHandler = () => { }
      window.removeEventListener('beforeunload', beforeUnloadHandler)

      const success = await roomManager.startGame(roomCode, hostId)
      if (success) {
        window.location.replace(`/host/${roomCode}/monitor`)
      } else {
        window.location.replace(`/host/${roomCode}/monitor`)
      }
    } catch (error) {
      window.location.replace(`/host/${roomCode}/monitor`)
    }
  }

  useEffect(() => {
    if (!roomCode) return
  }, [roomCode])

  useEffect(() => {
    const paramCode = typeof params?.roomCode === "string" ? params.roomCode : Array.isArray(params?.roomCode) ? params.roomCode[0] : null

    const initializeHostSession = async () => {
      try {
        const sessionId = sessionManager.getSessionIdFromStorage()
        if (sessionId) {
          const sessionData = await sessionManager.getSessionData(sessionId).catch(() => null)
          if (sessionData && sessionData.user_type === 'host' && sessionData.user_data?.roomCode === paramCode) {
            try {
              const { hostId: storedHostId, roomCode: storedRoomCode, quizId: storedQuizId } = sessionData.user_data
              setHostId(storedHostId)
              setQuizId(storedQuizId)
              setRoomCode(storedRoomCode)

              try {
                await roomManager.getRoom(storedRoomCode)
              } catch (error) { }
              return
            } catch (error) {
              console.error("Error setting host session logic", error)
            }
          }
        }

        if (typeof window !== 'undefined') {
          const hostData = localStorage.getItem("currentHost")
          if (hostData) {
            try {
              const { hostId: storedHostId, roomCode: storedRoomCode, quizId: storedQuizId } = JSON.parse(hostData)

              if (storedRoomCode === paramCode) {
                setHostId(storedHostId)
                setQuizId(storedQuizId)
                setRoomCode(storedRoomCode)
                return
              }
            } catch (error) {
              console.error("Error parsing host data", error)
            }
          }
        }

        console.warn(`[Lobby] Access denied for room ${paramCode} - No matching host credentials`)
        if (paramCode) {
          router.replace(`/join/${paramCode}`)
        } else {
          router.push("/select-quiz")
        }

      } catch (error) {
        console.error("Error in host initialization:", error)
        if (paramCode) {
          router.replace(`/join/${paramCode}`)
        } else {
          router.push("/select-quiz")
        }
      }
    }

    initializeHostSession()
  }, [params, router])

  useEffect(() => {
    if (currentRoom?.gameStarted || currentRoom?.status === "countdown" || currentRoom?.status === "quiz") {
      setGameStarted(true)
    }
  }, [currentRoom?.gameStarted, currentRoom?.status])

  const shareUrl = roomCode && typeof window !== 'undefined' ? `${window.location.origin}/join/${roomCode}` : ""
  const joinUrl = shareUrl

  useEffect(() => {
    if (showQRModal && typeof window !== 'undefined') {
      const updateQrSize = () => {
        const borderPadding = 80
        const modalWidth = window.innerWidth * 0.98
        const modalHeight = window.innerHeight * 0.98
        const availableWidth = modalWidth - borderPadding
        const availableHeight = modalHeight - borderPadding
        const size = Math.min(
          availableWidth * 0.9,
          availableHeight * 0.9,
          4000
        )
        setQrSize(Math.max(400, Math.floor(size)))
      }
      updateQrSize()
      const resizeTimer = setTimeout(updateQrSize, 100)
      window.addEventListener('resize', updateQrSize)
      return () => {
        window.removeEventListener('resize', updateQrSize)
        clearTimeout(resizeTimer)
      }
    }
  }, [showQRModal])

  const copyRoomCode = async () => {
    if (!roomCode) return;
    const textToCopy = roomCode;

    try {
      await navigator.clipboard.writeText(textToCopy);
      toast({
        title: t('lobby.roomCodeCopied') || "Room Code Copied!",
        description: "Share this code with your friends",
      });
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    } catch (err) {
      console.error("Failed to copy with navigator.clipboard: ", err);
      try {
        const textArea = document.createElement("textarea");
        textArea.value = textToCopy;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);

        toast({
          title: t('lobby.roomCodeCopied') || "Room Code Copied!",
          description: "Share this code with your friends",
        });
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1500);
      } catch (execErr) {
        console.error("Failed to copy with execCommand: ", execErr);
        toast({
          title: t('lobby.failedToCopy'),
          description: t('lobby.failedToCopyDesc'),
          variant: "destructive",
        });
      }
    }
  };

  const copyShareLink = async () => {
    if (!shareUrl) return;

    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({
        title: t('lobby.shareLinkCopied'),
        description: t('lobby.shareLinkDesc'),
      });
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1500);
    } catch (err) {
      console.error("Failed to copy with navigator.clipboard: ", err);
      try {
        const textArea = document.createElement("textarea");
        textArea.value = shareUrl;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);

        toast({
          title: t('lobby.shareLinkCopied'),
          description: "Send this link to your friends",
        });
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1500);
      } catch (execErr) {
        console.error("Failed to copy with execCommand: ", execErr);
        toast({
          title: t('lobby.failedToCopy'),
          description: t('lobby.failedToCopyDesc'),
          variant: "destructive",
        });
      }
    }
  };

  const startGame = async () => {
    if (gameStarted || !currentRoom || !roomCode || !hostId) {
      return
    }

    try {
      const countdownSuccess = await roomManager.startCountdown(roomCode, hostId, 10)

      if (countdownSuccess) {
        const countdownStartTime = new Date().toISOString()
        setGameStarted(true)

        const updatedRoom = {
          ...currentRoom,
          status: "countdown" as const,
          countdownStartTime: countdownStartTime,
          countdownDuration: 10
        }

        setRoom(updatedRoom)

        if (typeof window !== 'undefined') {
          try {
            const countdownChannel = new BroadcastChannel(`countdown-${roomCode}`)
            const roomChannel = new BroadcastChannel(`room-${roomCode}`)

            const message = {
              type: 'countdown-started',
              room: updatedRoom,
              countdownStartTime: countdownStartTime,
              countdownDuration: 10
            }

            countdownChannel.postMessage(message)
            roomChannel.postMessage(message)

            setTimeout(() => {
              countdownChannel.close()
              roomChannel.close()
            }, 100)
          } catch (e) {
            console.error('[Lobby] Broadcast failed:', e)
          }
        }

        setTimeout(() => { }, 100)
      } else {
        toast({
          title: t('lobby.failedToStartGame'),
          description: t('lobby.couldNotStartCountdown'),
          duration: 3000,
        })
      }
    } catch (error) {
      toast({
        title: t('lobby.error'),
        description: t('lobby.errorStartingGame'),
        duration: 3000,
      })
    }
  }

  if (currentRoom && (currentRoom.status === "countdown" || (currentRoom.countdownStartTime && !currentRoom.gameStarted))) {
    return (
      <CountdownTimer
        room={currentRoom}
        playerId={hostId || undefined}
        isHost={true}
        onCountdownComplete={handleCountdownComplete}
      />
    )
  }

  if (isRedirecting) {
    return (
      <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="relative z-10 text-center">
          <div className="relative inline-block mb-6">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-cyan-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-cyan-500 rounded-lg border-4 border-black shadow-2xl p-6">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                <div className="h-8 w-8 text-black animate-spin">⏳</div>
              </div>
              <h3 className="text-lg font-bold text-white mb-2 pixel-font">REDIRECTING...</h3>
              <p className="text-white/80 pixel-font-sm">GOING TO MONITOR PAGE</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loading && !currentRoom) {
    return (
      <div className="min-h-screen bg-linear-to-br from-slate-900 via-blue-900 to-indigo-900 flex items-center justify-center">
        <div className="text-center text-white">
          <div className="text-xl">{t('lobby.loadingRoom')}</div>
        </div>
      </div>
    )
  }

  if (!currentRoom && !loading && !roomCode) {
    return (
      <div className="min-h-screen bg-linear-to-br from-slate-900 via-blue-900 to-indigo-900 flex items-center justify-center">
        <div className="text-center text-white">
          <div className="text-xl">Initializing...</div>
        </div>
      </div>
    )
  }

  if (!currentRoom && !loading) {
    if (hostId && roomCode && quizId) {
      const recreatedRoom = roomManager.createRoomWithCode(roomCode, hostId, {
        questionCount: 10,
        totalTimeLimit: 30
      })

      if (recreatedRoom) {

      } else {
        return (
          <div className="min-h-screen bg-linear-to-br from-slate-900 via-blue-900 to-indigo-900 flex items-center justify-center">
            <div className="text-center text-white">
              <div className="text-xl">Creating room...</div>
            </div>
          </div>
        )
      }
    } else {
      return (
        <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
          <div className="absolute inset-0 opacity-20">
            <div className="pixel-grid"></div>
          </div>
          <div className="absolute inset-0 opacity-10">
            <div className="scanlines"></div>
          </div>
          <div className="absolute inset-0 overflow-hidden">
            <PixelBackgroundElements />
          </div>

          <div className="relative z-10 text-center">
            <div className="relative inline-block mb-6">
              <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <div className="relative bg-linear-to-br from-red-500 to-red-600 rounded-lg border-4 border-black shadow-2xl p-6">
                <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                  <span className="text-2xl">⚠️</span>
                </div>
                <h3 className="text-lg font-bold text-white mb-2 pixel-font">ROOM NOT FOUND</h3>
                <p className="text-white/80 mb-4 pixel-font-sm">THE ROOM MAY HAVE BEEN CLOSED OR THE HOST LEFT</p>
                <div className="relative pixel-button-container">
                  <div className="absolute inset-0 bg-linear-to-br from-orange-600 to-orange-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                  <Button
                    onClick={() => router.push("/select-quiz")}
                    className="relative bg-linear-to-br from-orange-500 to-orange-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-orange-400 hover:to-orange-500 transform hover:scale-105 transition-all duration-200 font-bold"
                  >
                    <span className="pixel-font-sm">CREATE NEW ROOM</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )
    }
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      {showQRModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-md z-40" />
      )}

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
          <div className="relative pixel-lobby-container">
            <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl pixel-lobby-card">
              <div className="p-4 sm:p-6 space-y-2">
                <div className="flex flex-row justify-center gap-2 sm:gap-4 mb-4">
                  <div className="bg-blue-100 border border-blue-300 rounded-full px-3 sm:px-4 py-2 flex items-center gap-2 shadow-sm">
                    <div className="w-4 h-4 sm:w-5 sm:h-5 bg-blue-500 rounded-full flex items-center justify-center">
                      <span className="text-white text-xs">⏱️</span>
                    </div>
                    <span className="text-blue-700 font-bold text-[10px] pixel-font">
                      {currentRoom?.settings.totalTimeLimit || 30}:00
                    </span>
                  </div>

                  <div className="bg-green-100 border border-green-300 rounded-full px-3 sm:px-4 py-2 flex items-center gap-2 shadow-sm">
                    <div className="w-4 h-4 sm:w-5 sm:h-5 bg-green-500 rounded-full flex items-center justify-center">
                      <span className="text-white text-xs">❓</span>
                    </div>
                    <span className="text-green-700 font-bold text-[10px] pixel-font">
                      {currentRoom?.settings.questionCount || 10} {t('lobby.questions')}
                    </span>
                  </div>
                </div>

                <div className="bg-white border-2 border-black rounded py-2 px-2 relative flex items-center justify-center min-h-[100px] sm:min-h-[120px] overflow-hidden">
                  <button
                    onClick={copyRoomCode}
                    className={`absolute right-1 sm:right-2 top-1/2 -translate-y-1/2 w-10 h-10 sm:w-12 sm:h-12 rounded border-2 border-black flex items-center justify-center transition-all active:scale-95 z-30 ${copiedCode ? "bg-green-500 text-white" : "bg-gray-200 hover:bg-gray-300"}`}
                  >
                    {copiedCode ? <span className="font-bold text-sm sm:text-base md:text-xl">✓</span> : <Copy className="h-4 w-4 sm:h-5 sm:w-5 md:h-6 md:w-6" />}
                  </button>
                  <div className="text-center w-full pr-12 sm:pr-14 pl-2">
                    <div className="pixel-font text-black font-bold !text-[30px] sm:!text-[50px] md:!text-[60px] lg:!text-[70px] xl:!text-[75px] leading-none whitespace-nowrap tracking-tighter">
                      {roomCode}
                    </div>
                  </div>
                </div>

                {joinUrl && (
                  <div className="bg-white border-2 border-black rounded p-2 sm:p-3 md:p-4">
                    <div className="relative inline-block w-full max-w-full">
                      <div className="bg-white text-black rounded-lg py-2 sm:py-3 px-3 sm:px-4 w-full flex flex-col justify-center items-center relative">
                        {/* TOMBOL FULLSCREEN QR - DIPERBAIKI UNTUK MOBILE */}
                        <button
                          onClick={() => setShowQRModal(true)}
                          className="absolute top-1 right-1 p-0.5 hover:bg-gray-100 rounded transition-colors z-10 border border-black w-5 h-5 sm:w-7 sm:h-7 flex items-center justify-center bg-white/80"
                        >
                          <Maximize2 className="w-3 h-3 sm:w-4 sm:h-4 text-gray-600" />
                        </button>

                        <div className="mb-3 py-0.5 w-full flex justify-center">
                          <QRCodeSVG
                            value={joinUrl}
                            size={typeof window !== 'undefined' ? Math.min(window.innerWidth * 0.3, 300) : 300}
                            className="mx-auto"
                            style={{ width: '100%', maxWidth: '300px', height: 'auto' }}
                          />
                        </div>

                        <div className="w-full">
                          <div className="flex items-center gap-2 bg-gray-100 rounded-lg p-2 sm:p-3 border-2 border-black rtl:flex-row-reverse">
                            <span className="text-[10px] pixel-font break-all flex-1 text-gray-900 leading-relaxed font-bold">{joinUrl}</span>
                            <button
                              onClick={copyShareLink}
                              className="p-2 hover:bg-gray-200 rounded transition-colors shrink-0 border border-black flex items-center justify-center"
                            >
                              {copiedLink ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4 text-gray-600" />}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <Dialog open={showQRModal} onOpenChange={setShowQRModal}>
                  <DialogContent className="max-w-fit w-auto h-auto z-50 bg-transparent border-none shadow-none p-0 overflow-hidden">
                    <DialogTitle className="sr-only">QR Code</DialogTitle>
                    <div
                      className="flex justify-center items-center p-2 sm:p-4"
                      onClick={() => setShowQRModal(false)}
                    >
                      {/* KONTAINER QR DI DALAM MODAL - DIPERBAIKI UNTUK MOBILE */}
                      <div
                        className="bg-white p-1 sm:p-5 rounded-xl max-w-[90vw] max-h-[90vh] flex items-center justify-center"
                        onClick={async (e) => {
                          if (qrFullscreenFailed) return
                          e.stopPropagation()
                          await requestFullscreenForQr()
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault()
                            void requestFullscreenForQr()
                          }
                        }}
                        ref={qrFullscreenElRef}
                      >
                        <QRCodeSVG
                          value={joinUrl}
                          size={typeof window !== 'undefined' ? Math.min(window.innerWidth * 0.75, window.innerHeight * 0.75, 300) : 300}
                        />
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
            </div>
          </div>

          <div className="relative pixel-lobby-container">
            <div className="absolute inset-0 bg-linear-to-br from-green-600 to-cyan-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-linear-to-br from-green-500 to-cyan-500 rounded-lg border-2 sm:border-4 border-black shadow-2xl pixel-lobby-card">
              <div className="p-4 sm:p-6">
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between mb-4 gap-4">
                  {/* Kiri: Player Counter + Tombol Invite */}
                  <div className="flex flex-row items-center justify-center sm:justify-start gap-3 flex-nowrap shrink-0">
                    <div className={`inline-flex items-center justify-center h-10 bg-white border-2 border-black rounded-lg px-4 transition-all duration-500 ${playerCountChanged ? 'animate-pulse bg-green-100 border-green-400' : playerLeft ? 'animate-pulse bg-red-100 border-red-400' : ''}`}>
                      <span className="text-black font-bold text-xs pixel-font flex items-center gap-1.5">
                        {playerCountChanged ? '🎉' : playerLeft ? '👋' : ''}
                        <Users className="h-4 w-4 shrink-0" />
                        <span>{currentRoom?.players.length || 0}</span>
                      </span>
                    </div>

                    {currentRoom && !gameStarted && (
                      <>
                        <div className="relative pixel-button-container">
                          <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-cyan-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                          <button
                            onClick={() => {
                              fetchUserGroups()
                              setInviteGroupsOpen(true)
                            }}
                            className="relative bg-linear-to-br from-blue-500 to-cyan-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-blue-400 hover:to-cyan-500 transform hover:scale-105 transition-all duration-200 font-bold w-10 h-10 flex items-center justify-center"
                            title={t('groups.inviteGroups')}
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="28"
                              height="24"
                              viewBox="0 0 28 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="lucide lucide-users-plus h-5 w-5"
                            >
                              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                              <path d="M16 3.128a4 4 0 0 1 0 7.744" />
                              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                              <circle cx="9" cy="7" r="4" />
                              <line x1="24" y1="8" x2="24" y2="14" />
                              <line x1="21" y1="11" x2="27" y2="11" />
                            </svg>
                          </button>
                        </div>

                        <div className="relative pixel-button-container">
                          <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-blue-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                          <button
                            onClick={() => {
                              fetchFriends()
                              setInviteFriendsOpen(true)
                            }}
                            className="relative bg-linear-to-br from-blue-500 to-blue-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-blue-400 hover:to-blue-500 transform hover:scale-105 transition-all duration-200 font-bold w-10 h-10 flex items-center justify-center"
                            title={t('friends.inviteFriends')}
                          >
                            <UserPlus className="h-4 w-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Kanan: Tombol START GAME & EXIT ROOM */}
                  <div className="flex flex-row items-center gap-2 sm:gap-3 w-full sm:w-auto justify-end">

                    {currentRoom && !gameStarted && (
                      <div className="relative pixel-button-container flex-1 sm:flex-initial w-full sm:w-auto">
                        <div className="absolute inset-0 bg-linear-to-br from-red-600 to-red-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                        <button
                          onClick={() => {
                            if (quizId) localStorage.setItem("selectedQuizId", quizId)
                            handleNavigationAttempt(quizId ? "/quiz-settings" : "/select-quiz")
                          }}
                          className="relative bg-linear-to-br from-red-500 to-red-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-red-400 hover:to-red-500 transform hover:scale-105 transition-all duration-200 font-bold px-3 sm:px-5 py-3 flex items-center justify-center gap-1.5 sm:gap-2.5 w-full text-center animate-pulse"
                          style={{ animationDuration: '3s' }}
                        >
                          <X className="h-4 w-4 shrink-0" />
                          <span className="pixel-font text-xs whitespace-nowrap">{t('lobby.exitRoom')}</span>
                        </button>
                      </div>
                    )}

                    {currentRoom && !gameStarted && (
                      <div className="relative pixel-button-container flex-1 sm:flex-initial w-full sm:w-auto">
                        <div className="absolute inset-0 bg-linear-to-br from-purple-600 to-purple-700 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                        <button
                          onClick={() => startGame()}
                          disabled={!roomCode || !hostId || !currentRoom || currentRoom.players.length === 0}
                          className="relative bg-linear-to-br from-purple-500 to-purple-600 border-2 border-black rounded-lg text-white hover:bg-linear-to-br hover:from-purple-400 hover:to-purple-500 transform hover:scale-105 transition-all duration-200 font-bold px-3 sm:px-5 py-3 flex items-center justify-center gap-1.5 sm:gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed w-full text-center"
                        >
                          <Play className="h-4 w-4 shrink-0" />
                          <span className="pixel-font text-xs whitespace-nowrap">{t('lobby.startGame')}</span>
                        </button>
                      </div>
                    )}

                    {gameStarted && (
                      <div className="bg-yellow-400 border-2 border-black rounded px-4 py-2.5 w-full sm:w-auto text-center">
                        <span className="text-black font-bold text-xs pixel-font">{t('lobby.gameStarted')}</span>
                      </div>
                    )}
                  </div>
                </div>

                {currentRoom && currentRoom.players.length === 0 ? (
                  <div className="text-center py-6 sm:py-8">
                    <div className="w-12 h-12 sm:w-16 sm:h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                      <Users className="h-6 w-6 sm:h-8 sm:w-8 text-black" />
                    </div>
                    <div className="bg-white border-2 border-black rounded px-3 sm:px-4 py-2 inline-block">
                      <p className="text-black font-bold text-[10px] sm:text-xs pixel-font mb-2">{t('lobby.noPlayersYet')}</p>
                      <p className="text-black text-[8px] sm:text-[9px] pixel-font opacity-70 leading-none">{t('lobby.shareRoomCode')}</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {currentPlayers.map((player: any) => (
                        <div key={player.id} className="bg-white border-2 border-black rounded p-2 relative group">
                          {hostId && (
                            <button
                              onClick={(e) => { e.stopPropagation(); setPlayerToKick(player); setShowKickDialog(true) }}
                              className="absolute -top-1 -right-1 flex items-center justify-center z-10 p-1 min-w-0 min-h-0 bg-transparent border-transparent sm:p-0 sm:w-5 sm:h-5 sm:bg-red-500 sm:border-solid sm:border sm:border-black sm:rounded-full sm:hover:bg-red-600 sm:opacity-0 sm:group-hover:opacity-100 transition-all duration-150"
                            >
                              <X className="h-4 w-4 text-black drop-shadow-md sm:drop-shadow-none sm:h-3 sm:w-3 sm:text-white" />
                            </button>
                          )}
                          <div className="flex flex-col items-center gap-1 w-full">
                            <RobustGoogleAvatar avatarUrl={player.avatar} alt={player.nickname} width={40} height={40} className="w-10 h-10 rounded-full flex-shrink-0" />
                            <div className="relative group/name w-full">
                              <div className="font-bold text-black pixel-font text-[8px] text-center truncate w-full px-1 cursor-help">
                                {player.nickname.toUpperCase()}
                              </div>
                              {player.nickname.length > 7 && (
                                <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 opacity-0 invisible group-hover/name:opacity-100 group-hover/name:visible transition-all duration-200 z-[100] pointer-events-none">
                                  <div className="relative bg-slate-950 text-white text-[10px] font-bold px-3 py-1.5 rounded-none border-2 border-white shadow-[6px_6px_0px_rgba(0,0,0,1)] whitespace-nowrap pixel-font animate-in zoom-in-90 duration-200">
                                    {player.nickname}
                                    <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-t-[8px] border-t-white"></div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {totalPages > 1 && (
                      <div className="flex items-center justify-between">
                        <Button onClick={goToPreviousPage} disabled={currentPage === 0} className="bg-gray-500 border-2 border-black rounded-lg text-white px-3 py-1 disabled:opacity-50">
                          <ChevronLeftIcon className="h-3 w-3" />
                        </Button>
                        <span className="text-white text-xs pixel-font">{currentPage + 1} / {totalPages}</span>
                        <Button onClick={goToNextPage} disabled={currentPage === totalPages - 1} className="bg-gray-500 border-2 border-black rounded-lg text-white px-3 py-1 disabled:opacity-50">
                          <ChevronRightIcon className="h-3 w-3" />
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Invite Friends Dialog */}
      <Dialog open={inviteFriendsOpen} onOpenChange={setInviteFriendsOpen}>
        <DialogContent className="max-w-md bg-transparent border-none p-0 z-50 [&>button:last-child]:hidden">
          <div className="relative bg-linear-to-br from-blue-500 to-cyan-600 rounded-lg border-4 border-black shadow-2xl p-6">
            <button
              onClick={() => setInviteFriendsOpen(false)}
              className="absolute top-3 right-3 text-white/70 hover:text-white transition-colors z-10"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="text-center mb-4">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-3">
                <UserPlus className="h-8 w-8 text-blue-600" />
              </div>
              <DialogTitle className="text-xl font-bold text-white mb-2 pixel-font">{t('friends.inviteFriends')}</DialogTitle>
              <p className="text-white/80 text-xs pixel-font-sm">{t('friends.inviteDesc')}</p>
            </div>

            <div className="mb-3">
              <div className="relative">
                <Input
                  type="text"
                  placeholder={t('common.search')}
                  value={friendSearchTerm}
                  onChange={(e) => setFriendSearchTerm(e.target.value)}
                  className="w-full bg-white/10 border border-white/30 rounded-lg px-3 py-2 text-white text-sm pixel-font-sm placeholder:text-white/40 focus:outline-none focus:border-white/60"
                />
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
              </div>
            </div>

            <div className="space-y-3 max-h-[400px] overflow-y-auto px-1">
              {loadingFriends ? (
                <div className="text-center py-8">
                  <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin mx-auto"></div>
                  <p className="text-white/70 text-xs mt-2">{t('friends.loading')}</p>
                </div>
              ) : friendsList.filter(f => {
                const name = f.nickname || f.username || f.fullname || 'Friend'
                return name.toLowerCase().includes(friendSearchTerm.toLowerCase())
              }).length === 0 ? (
                <div className="text-center py-8">
                  <UserPlus className="h-12 w-12 text-white/40 mx-auto mb-2" />
                  <p className="text-white/60 text-xs">{friendSearchTerm ? "No friends match your search" : t('friends.noFriends')}</p>
                </div>
              ) : (
                friendsList.filter(f => {
                  const name = f.nickname || f.username || f.fullname || 'Friend'
                  return name.toLowerCase().includes(friendSearchTerm.toLowerCase())
                }).map((friend) => {
                  const isInvited = invitedFriends.includes(friend.id)
                  const friendName = friend.nickname || friend.username || friend.fullname || 'Friend'
                  return (
                    <div key={friend.id} className="bg-white/10 border border-white/30 rounded-lg p-3 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-400 to-cyan-400 flex items-center justify-center overflow-hidden shrink-0">
                        {friend.avatar_url ? (
                          <RobustGoogleAvatar avatarUrl={friend.avatar_url} alt={friendName} width={40} height={40} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-white font-bold">{friendName.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-white font-bold text-sm pixel-font truncate">{friendName}</p>
                        <p className="text-white/60 text-[9px] truncate">{friend.username || 'Online'}</p>
                      </div>
                      <button
                        onClick={() => inviteFriend(friend)}
                        disabled={isInvited}
                        className={`px-3 py-1.5 rounded-lg border-2 border-black font-bold text-[10px] transition-all hover:scale-105 shrink-0 ${isInvited ? 'bg-green-600 opacity-70' : 'bg-green-500 hover:bg-green-600'} text-white`}
                      >
                        {isInvited ? (
                          <span className="flex items-center gap-1">
                            <CheckCircle className="h-3 w-3" /> {t('friends.invited')}
                          </span>
                        ) : t('friends.invite')}
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Invite Groups Dialog */}
      <Dialog open={inviteGroupsOpen} onOpenChange={setInviteGroupsOpen}>
        <DialogContent className="max-w-md bg-transparent border-none p-0 z-50 [&>button:last-child]:hidden">
          <div className="relative bg-linear-to-br from-blue-500 to-cyan-600 rounded-lg border-4 border-black shadow-2xl p-6">
            <button
              onClick={() => setInviteGroupsOpen(false)}
              className="absolute top-3 right-3 text-white/70 hover:text-white transition-colors z-10"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="text-center mb-4">
              <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-3">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="28"
                  height="24"
                  viewBox="0 0 28 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-8 w-8 text-blue-600"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <path d="M16 3.128a4 4 0 0 1 0 7.744" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <circle cx="9" cy="7" r="4" />
                  <line x1="24" y1="8" x2="24" y2="14" />
                  <line x1="21" y1="11" x2="27" y2="11" />
                </svg>
              </div>
              <DialogTitle className="text-xl font-bold text-white mb-2 pixel-font">{t('groups.inviteGroups')}</DialogTitle>
              <p className="text-white/80 text-xs pixel-font-sm">{t('groups.inviteDesc')}</p>
            </div>

            <div className="mb-3">
              <div className="relative">
                <Input
                  type="text"
                  placeholder={t('common.search')}
                  value={groupSearchTerm}
                  onChange={(e) => setGroupSearchTerm(e.target.value)}
                  className="w-full bg-white/10 border border-white/30 rounded-lg px-3 py-2 text-white text-sm pixel-font-sm placeholder:text-white/40 focus:outline-none focus:border-white/60"
                />
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
              </div>
            </div>

            <div className="space-y-3 max-h-[400px] overflow-y-auto px-1">
              {loadingGroups ? (
                <div className="text-center py-8">
                  <div className="w-8 h-8 border-2 border-white border-t-transparent rounded-full animate-spin mx-auto"></div>
                  <p className="text-white/70 text-xs mt-2">{t('groups.loading')}</p>
                </div>
              ) : userGroups.filter(g => g.name.toLowerCase().includes(groupSearchTerm.toLowerCase())).length === 0 ? (
                <div className="text-center py-8">
                  <UsersIcon className="h-12 w-12 text-white/40 mx-auto mb-2" />
                  <p className="text-white/60 text-xs">{groupSearchTerm ? "No groups match your search" : t('groups.noGroups')}</p>
                </div>
              ) : (
                userGroups.filter(g => g.name.toLowerCase().includes(groupSearchTerm.toLowerCase())).map((group) => {
                  const isInvited = invitedGroups.includes(group.id)
                  const canInvite = group.userRole === 'owner' || group.userRole === 'admin'

                  return (
                    <div key={group.id} className="bg-white/10 border border-white/30 rounded-lg p-3 flex items-center justify-between">
                      <div className="flex-1">
                        <p className="text-white font-bold text-sm pixel-font">{truncateText(group.name, 25)}</p>
                        <p className="text-white/60 text-[10px] flex items-center gap-1 mt-1">
                          <UsersIcon className="h-3 w-3" />
                          <span>{group.members_count} {t('groups.members')}</span>
                        </p>
                      </div>

                      {canInvite ? (
                        <button
                          onClick={() => inviteGroup(group)}
                          disabled={isInvited}
                          className={`px-3 py-1.5 rounded-lg border-2 border-black font-bold text-[10px] transition-all hover:scale-105 shrink-0 ${isInvited ? 'bg-green-600 opacity-70' : 'bg-green-500 hover:bg-green-600'} text-white`}
                        >
                          {isInvited ? (
                            <span className="flex items-center gap-1">
                              <CheckCircle className="h-3 w-3" /> {t('groups.invited')}
                            </span>
                          ) : t('groups.invite')}
                        </button>
                      ) : (
                        <TooltipProvider delayDuration={200}>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="px-3 py-1.5 rounded-lg border-2 border-gray-500 bg-gray-600/50 text-gray-400 font-bold text-[10px] cursor-not-allowed shrink-0 flex items-center gap-1">
                                <Lock className="h-3 w-3" />
                                <span>{t('groups.invite')}</span>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent
                              side="left"
                              className="bg-gray-900 border border-gray-600 text-white text-[10px] py-2 px-3"
                            >
                              {t('groups.memberCannotInvite')}
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            <div className="mt-4 p-2 bg-black/20 border border-white/20 rounded-lg">
              <p className="text-white/60 text-[8px] text-center pixel-font">{t('groups.inviteNote')}</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Leave Dialog */}
      <Dialog open={showLeaveDialog} onOpenChange={setShowLeaveDialog}>
        <DialogContent className="max-w-md bg-transparent border-none p-0 [&>button:last-child]:hidden">
          <div className="relative bg-linear-to-br from-blue-500 to-purple-600 rounded-lg border-4 border-black shadow-2xl p-6 text-center">
            <AlertTriangle className="h-12 w-12 text-yellow-400 mx-auto mb-4" />
            <DialogTitle className="text-xl font-bold text-white mb-2">{t('lobby.leaveWarning')}</DialogTitle>
            <p className="text-white/80 text-sm mb-6">{t('lobby.leaveWarningDesc')}</p>
            <div className="flex gap-4 justify-center">
              <button onClick={cancelLeave} className="bg-gray-500 hover:bg-gray-600 border-2 border-black rounded-lg text-white px-6 py-2 font-bold">{t("common.cancel")}</button>
              <button onClick={confirmLeave} className="bg-red-500 hover:bg-red-600 border-2 border-black rounded-lg text-white px-6 py-2 font-bold">{t("common.leave")}</button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Kick Dialog */}
      <Dialog open={showKickDialog} onOpenChange={setShowKickDialog}>
        <DialogContent className="max-w-md bg-transparent border-none p-0 [&>button:last-child]:hidden">
          <div className="relative bg-linear-to-br from-red-500 to-red-600 rounded-lg border-4 border-black shadow-2xl p-6 text-center">
            <AlertTriangle className="h-12 w-12 text-yellow-400 mx-auto mb-4" />
            <DialogTitle className="text-xl font-bold text-white mb-2">{t('lobby.kickPlayer')}</DialogTitle>
            <p className="text-white/80 text-sm mb-6">{t('lobby.confirmKick')} {playerToKick?.nickname?.toUpperCase()}?</p>
            <div className="flex gap-4 justify-center">
              <button onClick={() => setShowKickDialog(false)} className="bg-gray-500 hover:bg-gray-600 border-2 border-black rounded-lg text-white px-6 py-2 font-bold">{t('common.cancel')}</button>
              <button onClick={confirmKickPlayer} className="bg-red-700 hover:bg-red-800 border-2 border-black rounded-lg text-white px-6 py-2 font-bold">{t('common.kick')}</button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ToastNotification
        isOpen={inviteToast.open}
        onClose={hideInviteToast}
        type={inviteToast.type}
        name={inviteToast.name}
        count={inviteToast.count}
        duration={3000}
      />

      <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} />
    </div>
  )
}

function PixelBackgroundElements() {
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
        <div key={pixel.id} className={`absolute ${pixel.color} ${pixel.size} pixel-float`} style={{ left: pixel.x, top: pixel.y, animationDelay: pixel.delay, animationDuration: pixel.duration }} />
      ))}
      <div className="absolute top-20 left-10 w-16 h-16 bg-linear-to-br from-blue-400 to-purple-400 opacity-30 pixel-block-float"><div className="w-full h-full border-2 border-white/50"></div></div>
      <div className="absolute top-40 right-20 w-12 h-12 bg-linear-to-br from-green-400 to-cyan-400 opacity-40 pixel-block-float-delayed"><div className="w-full h-full border-2 border-white/50"></div></div>
      <div className="absolute bottom-32 left-1/4 w-20 h-20 bg-linear-to-br from-red-400 to-pink-400 opacity-35 pixel-block-float-slow"><div className="w-full h-full border-2 border-white/50"></div></div>
      <div className="absolute bottom-20 right-1/3 w-14 h-14 bg-linear-to-br from-yellow-400 to-orange-400 opacity-45 pixel-block-float-delayed-slow"><div className="w-full h-full border-2 border-white/50"></div></div>
    </>
  )
}

export default function LobbyPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle title={`Lobby Host | MemoryQuiz`} />
      <Suspense fallback={
        <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
          <div className="relative z-10 text-center">
            <div className="relative inline-block mb-6">
              <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <div className="relative bg-linear-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6">
                <div className="w-16 h-16 mx-auto bg-white border-2 border-black rounded flex items-center justify-center mb-4">
                  <Users className="h-8 w-8 text-black animate-spin" />
                </div>
                <h3 className="text-lg font-bold text-white mb-2 pixel-font">{t('common.loading')}</h3>
                <p className="text-[10px] text-white/80 pixel-font">{t('lobby.preparingLobby')}</p>
              </div>
            </div>
          </div>
        </div>
      }>
        <LobbyPageContent />
      </Suspense>
    </>
  )
}