"use client"

import { useEffect, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { GameBackground } from "@/components/layout/game-background"

const PROTECTED_PREFIXES = ["/select-quiz", "/quiz-settings", "/join"]

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
}

export function sanitizeRedirectPath(target: string | null): string {
  if (!target || !target.startsWith("/") || target.startsWith("//")) return "/"
  return target
}

export function AuthGuard({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  const pathname = usePathname() || "/"
  const protectedRoute = isProtectedPath(pathname)

  useEffect(() => {
    if (loading) return

    if (!user && protectedRoute) {
      const search = typeof window !== "undefined" ? window.location.search : ""
      const target = sanitizeRedirectPath(`${pathname}${search}`)
      router.replace(`/login?redirect=${encodeURIComponent(target)}`)
      return
    }

    if (user && pathname === "/login") {
      const rawRedirect =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("redirect")
          : null
      router.replace(sanitizeRedirectPath(rawRedirect))
    }
  }, [loading, user, protectedRoute, pathname, router])

  const shouldBlock =
    (loading && (protectedRoute || pathname === "/login")) ||
    (!loading && !user && protectedRoute) ||
    (!loading && !!user && pathname === "/login")

  if (shouldBlock) {
    return (
      <GameBackground>
        <div className="min-h-screen flex flex-col items-center justify-center gap-4">
          <div className="w-12 h-12 border-4 border-white border-t-transparent rounded-full animate-spin" />
          <p className="text-white text-sm font-bold pixel-font">MEMUAT...</p>
        </div>
      </GameBackground>
    )
  }

  return <>{children}</>
}
