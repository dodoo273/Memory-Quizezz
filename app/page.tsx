"use client"

import { LogIn, LogOut, Play, Server, ChevronDown } from "lucide-react"
import { useState, useRef, useEffect } from "react"
import Link from "next/link"
import Image from "next/image"
import { useAuth } from "@/contexts/AuthContext"
import getDisplayName from "@/lib/display-name"
import { GameForSmartLogo } from "@/components/branding/logos"
import { RobustGoogleAvatar } from "@/components/player/robust-google-avatar"
import { PixelBackgroundElements } from "@/components/layout/pixel-background-elements"
import { FallingPixelCards } from "@/components/layout/falling-pixel-cards"

/** Dropdown profile menu shown when logged in */
function ProfileMenu({ displayName, avatarUrl, email, onLogout }: {
  displayName: string
  avatarUrl?: string | null
  email?: string | null
  onLogout: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  return (
    <div ref={ref} className="relative">
      {/* Trigger button */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 bg-black/50 backdrop-blur-md border-2 border-white/30 hover:border-white/60 rounded-2xl px-3 py-1.5 shadow-xl transition-all duration-200 group"
      >
        <RobustGoogleAvatar
          avatarUrl={avatarUrl || ""}
          alt={displayName}
          width={32}
          height={32}
          className="w-8 h-8 shrink-0 ring-2 ring-cyan-400/60 group-hover:ring-cyan-300"
        />
        <div className="hidden sm:flex flex-col items-start leading-tight max-w-[120px]">
          <span className="text-white font-bold text-[10px] pixel-font truncate w-full">{displayName}</span>
          {email && (
            <span className="text-white/50 text-[8px] font-mono truncate w-full">{email}</span>
          )}
        </div>
        <ChevronDown className={`w-3 h-3 text-white/70 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 top-full mt-2 w-56 bg-black/80 backdrop-blur-xl border-2 border-white/20 rounded-2xl shadow-2xl overflow-hidden z-50">
          {/* Profile info panel */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10">
            <RobustGoogleAvatar
              avatarUrl={avatarUrl || ""}
              alt={displayName}
              width={40}
              height={40}
              className="w-10 h-10 shrink-0 ring-2 ring-cyan-400/60"
            />
            <div className="flex-1 min-w-0">
              <p className="text-white font-bold text-xs pixel-font truncate">{displayName}</p>
              {email && <p className="text-white/50 text-[9px] font-mono truncate">{email}</p>}
            </div>
          </div>

          {/* Logout */}
          <button
            onClick={() => { setOpen(false); onLogout() }}
            className="w-full flex items-center gap-3 px-4 py-3 text-red-400 hover:bg-red-500/20 hover:text-red-300 transition-colors duration-150 group"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="text-xs font-bold pixel-font">KELUAR</span>
          </button>
        </div>
      )}
    </div>
  )
}

export default function HomePage() {
  const { user, profile, loading, logout } = useAuth()
  const displayName = getDisplayName(
    profile ?? (user ? { email: user.email, username: user.email?.split("@")[0] } : undefined)
  )
  const buatHref = user ? "/select-quiz" : "/login?redirect=%2Fselect-quiz"
  const gabungHref = user ? "/join" : "/login?redirect=%2Fjoin"

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      {/* Header Left Logo */}
      <div className="absolute top-4 left-4 sm:top-6 sm:left-6 md:top-8 md:left-8 z-50">
        <GameForSmartLogo />
      </div>

      {/* Header Right Auth */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 md:top-8 md:right-8 z-50">
        {!loading && (
          user ? (
            <ProfileMenu
              displayName={displayName}
              avatarUrl={profile?.avatar_url}
              email={user.email}
              onLogout={() => void logout()}
            />
          ) : (
            <Link
              href="/login"
              className="flex items-center gap-2 bg-gradient-to-br from-cyan-400 to-blue-500 hover:scale-105 text-black border-2 border-black rounded-xl px-4 py-2 shadow-xl text-xs font-bold pixel-font transition-transform"
            >
              <LogIn className="w-4 h-4" />
              <span>LOGIN</span>
            </Link>
          )
        )}
      </div>

      {/* Pixel Grid Background */}
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>

      {/* Retro Scanlines */}
      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      {/* Animated Background Elements */}
      <div className="absolute inset-0 overflow-hidden">
        <PixelBackgroundElements />
        <FallingPixelCards />
      </div>

      <div className="relative z-10 container mx-auto px-4 py-4 sm:py-8 min-h-screen flex flex-col justify-center">
        {/* Main Title */}
        <div className="text-center mb-8 sm:mb-16">
          <div className="mb-4 sm:mb-6">
            <div className="inline-block">
              <Image
                src="/images/memoryquizv4.webp"
                alt="MEMORY QUIZ"
                width={500}
                height={200}
                className="h-auto w-auto object-contain animate-smooth-bounce"
                style={{
                  filter: 'contrast(1.2) brightness(1.1) drop-shadow(0 0 8px rgba(255,255,255,0.5)) drop-shadow(0 4px 12px rgba(0,0,0,0.6))',
                  width: 'min(85vw, 500px)',
                  maxWidth: '500px',
                  imageRendering: 'crisp-edges',
                }}
                draggable={false}
                priority
              />
            </div>
          </div>

          <div className="flex justify-center mb-6 sm:mb-12">
            <div className="inline-flex bg-black/30 border-2 border-white/40 rounded-xl px-6 sm:px-10 py-3 sm:py-5 pixel-description backdrop-blur-sm">
              <p
                className="text-sm sm:text-lg md:text-xl lg:text-2xl text-white font-bold whitespace-nowrap tracking-tight pixel-font"
                style={{ textShadow: '0 0 10px rgba(255,255,255,0.5), 0 2px 4px rgba(0,0,0,0.8)' }}
              >
                UJI INGATANMU!
              </p>
            </div>
          </div>
        </div>

        {/* Buttons */}
        <div className="flex flex-row gap-4 sm:gap-8 max-w-6xl mx-auto pixel-buttons-container px-4">
          <Link href={buatHref} className="flex-1 min-w-0">
            <div className="relative pixel-button-container">
              <div className="absolute inset-0 bg-gradient-to-br from-green-600 to-emerald-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <button className="relative w-full h-14 sm:h-20 lg:h-24 bg-gradient-to-br from-green-500 to-emerald-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-black text-base sm:text-2xl lg:text-3xl pixel-button-host transform hover:scale-105 transition-all duration-300 px-3 sm:px-6">
                <div className="flex items-center justify-center gap-2 sm:gap-4">
                  <div className="hidden sm:flex w-6 h-6 sm:w-8 sm:h-8 bg-black rounded border-2 border-white items-center justify-center">
                    <Server className="w-3 h-3 sm:w-5 sm:h-5 text-white" />
                  </div>
                  <span className="text-xs sm:text-lg lg:text-xl font-bold pixel-font">BUAT</span>
                </div>
              </button>
            </div>
          </Link>

          <Link href={gabungHref} className="flex-1 min-w-0">
            <div className="relative pixel-button-container">
              <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <button className="relative w-full h-14 sm:h-20 lg:h-24 bg-gradient-to-br from-blue-500 to-purple-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-white text-base sm:text-2xl lg:text-3xl pixel-button-join transform hover:scale-105 transition-all duration-300 px-3 sm:px-6">
                <div className="flex items-center justify-center gap-2 sm:gap-4">
                  <div className="hidden sm:flex w-6 h-6 sm:w-8 sm:h-8 bg-white rounded border-2 border-black items-center justify-center">
                    <Play className="w-3 h-3 sm:w-5 sm:h-5 text-black" />
                  </div>
                  <span className="text-xs sm:text-lg lg:text-xl font-bold pixel-font">GABUNG</span>
                </div>
              </button>
            </div>
          </Link>
        </div>
      </div>
    </div>
  )
}
