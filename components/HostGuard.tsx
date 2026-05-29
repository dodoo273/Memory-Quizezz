"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"

interface HostGuardProps {
  roomCode?: string | null
}

export default function HostGuard({ roomCode }: HostGuardProps) {
  const router = useRouter()
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!roomCode) return

    const check = async () => {
      try {
        // Fetch session (main DB)
        const { data: sessionData, error } = await supabase
          .from('game_sessions')
          .select('host_id')
          .eq('game_pin', roomCode)
          .maybeSingle()

        if (error) {
          console.error('[HostGuard] session fetch error', error)
          router.replace('/')
          return
        }

        if (!sessionData) {
          router.replace('/')
          return
        }

        // Try to detect authenticated profile id
        let profileId: string | null = null
        try {
          const { data: { user } } = await supabase.auth.getUser()
          if (user) {
            const { data: profile } = await supabase
              .from('profiles')
              .select('id')
              .eq('auth_user_id', user.id)
              .maybeSingle()
            profileId = profile?.id || null
          }
        } catch (e) {
          // ignore
        }

        // If current client is the host (by profile), allow
        if (profileId && sessionData.host_id && profileId === sessionData.host_id) {
          setChecking(false)
          return
        }

        // Fast-path: allow host if current browser storage holds a matching host session
        try {
          const currentHostRaw = localStorage.getItem('currentHost')
          if (currentHostRaw) {
            const currentHost = JSON.parse(currentHostRaw)
            const storedHostId = currentHost?.hostId || currentHost?.id || null
            const storedRoomCode = currentHost?.roomCode || null
            if (storedHostId && sessionData.host_id && storedHostId === sessionData.host_id) {
              if (!storedRoomCode || storedRoomCode === roomCode) {
                setChecking(false)
                return
              }
            }
          }
        } catch (e) {
          // ignore parse/storage errors
        }

        try {
          const currentHostId = sessionStorage.getItem('currentHostId')
          if (currentHostId && sessionData.host_id && currentHostId === sessionData.host_id) {
            setChecking(false)
            return
          }
        } catch (e) {
          // ignore
        }

        // Fast-path: check localStorage for known participant identity
        try {
          const currentPlayer = localStorage.getItem('currentPlayer')
          if (currentPlayer) {
            router.replace(`/player/${roomCode}/waiting`)
            return
          }
        } catch (e) {
          // ignore
        }

        // Not host and not known participant -> redirect to home
        router.replace('/')
      } catch (err) {
        console.error('[HostGuard] unexpected error', err)
        router.replace('/')
      } finally {
        setChecking(false)
      }
    }

    check()
  }, [roomCode, router])

  if (checking) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="w-12 h-12 border-4 border-gray-300 border-t-blue-500 rounded-full animate-spin"></div>
      </div>
    )
  }

  return null
}
