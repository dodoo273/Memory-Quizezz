"use client"

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import type { Session, User } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase"

export interface AuthProfile {
  id: string
  username: string
  email: string
  nickname?: string | null
  fullname?: string | null
  avatar_url?: string | null
  auth_user_id: string
}

interface AuthContextType {
  user: User | null
  profile: AuthProfile | null
  loading: boolean
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<AuthProfile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true

    const syncSession = async (session: Session | null) => {
      const authUser = session?.user ?? null
      if (!mounted) return
      setUser(authUser)

      if (authUser) {
        try {
          const { data } = await supabase
            .from("profiles")
            .select("id, username, email, nickname, fullname, avatar_url, auth_user_id")
            .eq("auth_user_id", authUser.id)
            .maybeSingle()
          if (mounted) setProfile((data as AuthProfile | null) ?? null)
        } catch {
          if (mounted) setProfile(null)
        }
      } else {
        setProfile(null)
      }

      if (mounted) setLoading(false)
    }

    supabase.auth
      .getSession()
      .then(({ data }) => syncSession(data.session))
      .catch(() => {
        if (mounted) setLoading(false)
      })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncSession(session)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  const logout = async () => {
    try {
      await supabase.auth.signOut({ scope: "local" })
    } finally {
      if (typeof window !== "undefined") {
        localStorage.removeItem("currentPlayer")
        localStorage.removeItem("currentHost")
      }
      setUser(null)
      setProfile(null)
      setLoading(false)
    }
  }

  return (
    <AuthContext.Provider value={{ user, profile, loading, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider")
  return ctx
}
