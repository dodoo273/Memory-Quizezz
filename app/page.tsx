"use client"

import { Users, Play, Lightbulb, HelpCircle, Server, Menu, LogIn, Languages, X, Maximize2, Minimize2, Download } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { useEffect, useRef, useState, } from "react"
import { usePathname, useRouter } from "next/navigation"
import { UserProfileComponent } from "@/components/home/user-profile"
import { LogoutConfirmationDialog } from "@/components/home/logout-confirmation-dialog"
import { useTranslation } from "react-i18next"
import { LanguageSelector } from "@/components/home/language-selector"
import { usePwaInstall } from "@/hooks/use-pwa-install"
import { useAuth } from "@/contexts/AuthContext"
import { supabase } from "@/lib/supabase"
import { GameForSmartLogo } from "@/components/branding/gameforsmart-logo"
import { MemoryQuizLogo } from "@/components/branding/memoryquiz-logo"
import { useDirectionalIcon } from "@/hooks/use-directional-icon"
import { FullscreenButton } from "@/components/guards/fullscreen-button"
import { PwaInstallBanner } from "@/components/home/pwa-install-banner"
import getDisplayName from '@/lib/display-name'
import { GameNotification } from "@/components/feedback/game-notification"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@/components/ui/carousel"

export default function HomePage() {
  useEffect(() => {
    // Cek apakah URL saat ini mengandung access_token
    if (window.location.hash.includes('access_token')) {
      // Bersihkan URL bar secara instan tanpa reload halaman!
      window.history.replaceState(
        null, 
        document.title, 
        window.location.pathname + window.location.search
      );
    }
  }, []);
  
  const router = useRouter()
  const dragCardRef = useRef<HTMLDivElement | null>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const { user, profile, loading } = useAuth()
  const { t, i18n } = useTranslation()
  const pathname = usePathname()
  const { canInstall, hasInstallEvent, showPrompt, triggerInstall, dismissPrompt } = usePwaInstall()
  const ChevronLeftIcon = useDirectionalIcon('chevron', 'left')
  const ChevronRightIcon = useDirectionalIcon('chevron', 'right')

  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false)
  const [showKickedNotification, setShowKickedNotification] = useState(false)
  const [showHostEndedNotification, setShowHostEndedNotification] = useState(false)

  const displayName = getDisplayName(profile ?? { username: user?.email?.split('@')[0] || '', email: user?.email || '' })

  const [howToPlayOpen, setHowToPlayOpen] = useState(false)
  const [current, setCurrent] = useState(1)
  const [count, setCount] = useState(4)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const [api, setApi] = useState<CarouselApi>()


  // Update carousel slide count
  useEffect(() => {
    if (!api) return
    setCount(api.scrollSnapList().length)
    setCurrent(api.selectedScrollSnap() + 1)
    api.on("select", () => {
      setCurrent(api.selectedScrollSnap() + 1)
    })
  }, [api])

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!loading && !user) {
      router.push('/login')
    }
  }, [loading, user, router])

  // 🔔 Show notifications from query params (e.g., kicked, host-left)
  useEffect(() => {
    if (!searchParams) return

    const message = searchParams.get('message')
    const kicked = searchParams.get('kicked')
    const hostEnded = searchParams.get('host-ended')

    if (kicked === '1') {
      setShowKickedNotification(true)
      window.history.replaceState({}, '', '/')
    } else if (message === 'kicked') {
      setShowKickedNotification(true)
      window.history.replaceState({}, '', '/')
    } else if (hostEnded === '1') {
      setShowHostEndedNotification(true)
      window.history.replaceState({}, '', '/')
    } else if (message === 'host-left') {
      setShowHostEndedNotification(true)
      window.history.replaceState({}, '', '/')
    }
  }, [searchParams, t])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (!target.closest('.menu-container')) {
        setIsMenuOpen(false)
      }
    }

    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isMenuOpen])

  // Fullscreen detection
  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      )
      setIsFullscreen(active)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
    document.addEventListener('mozfullscreenchange', handleFullscreenChange)
    document.addEventListener('MSFullscreenChange', handleFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange)
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange)
    }
  }, [])

  const toggleFullscreen = async () => {
    try {
      const doc = document.documentElement as any
      const active = !!(
        document.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      )
      if (!active) {
        if (doc.requestFullscreen) await doc.requestFullscreen()
        else if (doc.webkitRequestFullscreen) doc.webkitRequestFullscreen()
        else if (doc.mozRequestFullScreen) doc.mozRequestFullScreen()
        else if (doc.msRequestFullscreen) doc.msRequestFullscreen()
      } else {
        if (document.exitFullscreen) await document.exitFullscreen()
        else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen()
        else if ((document as any).mozCancelFullScreen) (document as any).mozCancelFullScreen()
        else if ((document as any).msExitFullscreen) (document as any).msExitFullscreen()
      }
    } catch (err) {
      console.error('Fullscreen toggle error:', err)
    }
  }



  // Show loading screen while checking auth
  if (loading) {
    return (
      <div className="min-h-screen relative overflow-hidden flex flex-col items-center justify-center" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
        <div className="absolute inset-0 opacity-20">
          <div className="pixel-grid"></div>
        </div>
        <div className="relative z-10 flex flex-col items-center gap-4">
          <div className="w-16 h-16 border-4 border-white border-t-transparent rounded-full animate-spin"></div>
          <p className="text-white text-xl font-bold tracking-widest animate-pulse">{t('common.loading')}</p>
        </div>
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <PixelBackgroundElements />
        </div>
      </div>
    )
  }

  const handleLogoutClick = () => {
    setIsMenuOpen(false)
    setShowLogoutConfirmation(true)
  }

  const performLogout = async () => {
    const savedLang = localStorage.getItem('i18nextLng')
    await supabase.auth.signOut()
    localStorage.clear()
    if (savedLang) {
      localStorage.setItem('i18nextLng', savedLang)
    }
    setShowLogoutConfirmation(false)
    window.location.replace('/login')
  }

  const cancelLogout = () => {
    setShowLogoutConfirmation(false)
  }

  // If not authenticated (and redirecting), don't render content
  if (!user) {
    return null
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <GameNotification isOpen={showKickedNotification} type="kicked" duration={5000} />
      <GameNotification isOpen={showHostEndedNotification} type="host-ended" duration={5000} />

      <div className="absolute top-4 left-4 sm:top-6 sm:left-6 md:top-8 md:left-8 z-50">
        <GameForSmartLogo />
      </div>

      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 md:top-8 md:right-8 z-50 flex items-start gap-2 sm:gap-3">

        <div className="menu-container relative">
          <div className="relative flex flex-row items-center gap-2">
            {/* Hamburger Menu Button */}
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="order-last cursor-pointer w-12 h-12 bg-purple-900/90 backdrop-blur-md border-2 border-purple-500/60 rounded-xl flex items-center justify-center hover:bg-purple-800/95 transition-all duration-300 shadow-xl"
            >
              {isMenuOpen ? (
                <X className="w-6 h-6 text-white" />
              ) : (
                <Menu className="w-6 h-6 text-white" />
              )}
            </button>
          </div>

          {/* Dropdown Menu */}
          {isMenuOpen && (
            <div className="cursor-pointer absolute top-14 right-0 bg-purple-900/95 backdrop-blur-md border-2 border-purple-500/60 rounded-2xl shadow-2xl min-w-48 overflow-hidden">
              <div className="py-2">
                {/* User Profile Header — shown inside dropdown */}
                {user && profile && (
                  <div className="flex items-center gap-3 px-4 py-3 border-b border-purple-500/40">
                    {/* Avatar */}
                    {profile.avatar_url ? (
                      <div className="w-9 h-9 rounded-full overflow-hidden border-2 border-purple-400 flex-shrink-0">
                        <img
                          src={profile.avatar_url}
                          alt={displayName}
                          className="w-full h-full object-cover"
                          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                        />
                      </div>
                    ) : (
                      <div className="w-9 h-9 bg-gradient-to-br from-purple-400 to-purple-600 rounded-full border-2 border-purple-200 flex items-center justify-center flex-shrink-0">
                        <span className="text-white font-bold text-xs pixel-font">
                          {(profile.nickname || profile.fullname || profile.email || '?').charAt(0).toUpperCase()}
                        </span>
                      </div>
                    )}
                    {/* Name - truncated */}
                    <div className="flex flex-col min-w-0">
                      <span className="text-white font-bold text-[10px] pixel-font leading-tight truncate max-w-[130px]">
                        {displayName}
                      </span>
                    </div>
                  </div>
                )}

                {/* Language Selection */}
                <LanguageSelector onClose={() => setIsMenuOpen(false)} />

                {/* Divider */}
                <div className="border-t border-purple-500/40 my-1"></div>

                {/* Install App */}
                {canInstall && (
                  <>
                    <button
                      onClick={() => {
                        triggerInstall()
                        setIsMenuOpen(false)
                      }}
                      className="w-full px-4 py-3 text-left hover:bg-purple-800/60 transition-colors duration-200 flex items-center gap-3"
                    >
                      <Download className="w-4 h-4 text-white" />
                      <span className="text-white font-bold text-[10px] pixel-font">{t('pwa.installApp')}</span>
                    </button>
                    <div className="border-t border-purple-500/40 my-1"></div>

                  </>
                )}


                {/* How to Play */}
                <button
                  onClick={() => {
                    setHowToPlayOpen(true)
                    setIsMenuOpen(false)
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-purple-800/60 transition-colors duration-200 flex items-center gap-3"
                >
                  <HelpCircle className="w-4 h-4 text-white" />
                  <span className="text-white font-bold text-[10px] pixel-font">{t('common.howToPlay')}</span>
                </button>

                {/* Divider */}
                <div className="border-t border-purple-500/40 my-1"></div>

                {/* Fullscreen Toggle */}
                <button
                  onClick={() => {
                    toggleFullscreen()
                    setIsMenuOpen(false)
                  }}
                  className="w-full px-4 py-3 text-left hover:bg-purple-800/60 transition-colors duration-200 flex items-center gap-3"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4 text-white" />
                  ) : (
                    <Maximize2 className="w-4 h-4 text-white" />
                  )}
                  <span className="text-white font-bold text-[10px] pixel-font">
                    {isFullscreen ? t('menu.exitFullscreen') : t('menu.fullscreen')}
                  </span>
                </button>

                {/* Divider */}
                <div className="border-t border-purple-500/40 my-1"></div>

                {user ? (
                  <button
                    onClick={handleLogoutClick}
                    className="w-full px-4 py-3 text-left hover:bg-purple-800/60 transition-colors duration-200 flex items-center gap-3"
                  >
                    <LogIn className="w-4 h-4 text-white" />
                    <span className="text-white font-bold text-[10px] pixel-font">{t('menu.logout')}</span>
                  </button>
                ) : (
                  <Link href="/login" className="w-full px-4 py-3 text-left hover:bg-purple-800/60 transition-colors duration-200 flex items-center gap-3">
                    <LogIn className="w-4 h-4 text-white" />
                    <span className="text-white font-bold text-[10px] pixel-font">{t('menu.login')}</span>
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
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
        <div className="absolute top-20 left-10 w-32 h-32 opacity-20 animate-float">
          <div className="w-full h-full rounded-full bg-linear-to-r from-blue-400 to-purple-400 blur-xl"></div>
        </div>
        <div className="absolute top-40 right-20 w-24 h-24 opacity-30 animate-float-delayed">
          <div className="w-full h-full rounded-full bg-linear-to-r from-cyan-400 to-blue-400 blur-lg"></div>
        </div>
        <div className="absolute bottom-32 left-1/4 w-40 h-40 opacity-25 animate-float-slow">
          <div className="w-full h-full rounded-full bg-linear-to-r from-purple-400 to-pink-400 blur-2xl"></div>
        </div>
        <div className="absolute bottom-20 right-1/3 w-28 h-28 opacity-35 animate-float-delayed-slow">
          <div className="w-full h-full rounded-full bg-linear-to-r from-green-400 to-cyan-400 blur-xl"></div>
        </div>

        {/* Neural Network Lines */}
        <svg className="absolute inset-0 w-full h-full opacity-20" viewBox="0 0 1000 1000">
          <defs>
            <linearGradient id="neuralGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3b82f6" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
          <g className="animate-pulse">
            <line x1="100" y1="200" x2="300" y2="150" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="300" y1="150" x2="500" y2="300" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="500" y1="300" x2="700" y2="250" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="200" y1="400" x2="400" y2="350" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="400" y1="350" x2="600" y2="500" stroke="url(#neuralGradient)" strokeWidth="2" />
            <line x1="600" y1="500" x2="800" y2="450" stroke="url(#neuralGradient)" strokeWidth="2" />
            <circle cx="100" cy="200" r="4" fill="#3b82f6" className="animate-ping" />
            <circle cx="300" cy="150" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '0.5s' }} />
            <circle cx="500" cy="300" r="4" fill="#06b6d4" className="animate-ping" style={{ animationDelay: '1s' }} />
            <circle cx="700" cy="250" r="4" fill="#3b82f6" className="animate-ping" style={{ animationDelay: '1.5s' }} />
            <circle cx="200" cy="400" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '2s' }} />
            <circle cx="400" cy="350" r="4" fill="#06b6d4" className="animate-ping" style={{ animationDelay: '2.5s' }} />
            <circle cx="600" cy="500" r="4" fill="#3b82f6" className="animate-ping" style={{ animationDelay: '3s' }} />
            <circle cx="800" cy="450" r="4" fill="#8b5cf6" className="animate-ping" style={{ animationDelay: '3.5s' }} />
          </g>
        </svg>

        {/* Falling + Draggable Pixel Cards */}
        <FallingPixelCards />
      </div>

      <div className="relative z-10 container mx-auto px-4 py-4 sm:py-8 min-h-screen flex flex-col justify-center">
        {/* Main Content */}
        <div className="text-center mb-8 sm:mb-16">
          {/* Pixel Title */}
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
                quality={100}
              />
            </div>
          </div>

          {/* Pixel Description */}
          <div className="flex justify-center mb-6 sm:mb-12">
            <div className="inline-flex bg-black/30 border-2 border-white/40 rounded-xl px-6 sm:px-10 py-3 sm:py-5 pixel-description backdrop-blur-sm">
              <p
                className="text-sm sm:text-lg md:text-xl lg:text-2xl text-white font-bold whitespace-nowrap tracking-tight pixel-font"
                style={{
                  textShadow: '0 0 10px rgba(255,255,255,0.5), 0 2px 4px rgba(0,0,0,0.8)'
                }}
              >
                {t('home.description')}
              </p>
            </div>
          </div>
        </div>

        {/* Pixel Action Buttons */}
        <div className="flex flex-row gap-4 sm:gap-8 max-w-6xl mx-auto pixel-buttons-container px-4">
          <Link href="/select-quiz" className="flex-1 min-w-0">
            <div className="relative pixel-button-container">
              <div className="absolute inset-0 bg-linear-to-br from-green-600 to-emerald-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <button className="relative w-full h-14 sm:h-20 lg:h-24 bg-linear-to-br from-green-500 to-emerald-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-black text-base sm:text-2xl lg:text-3xl pixel-button-host transform hover:scale-105 transition-all duration-300 px-3 sm:px-6">
                <div className="flex items-center justify-center gap-2 sm:gap-4">
                  <div className="hidden sm:flex w-6 h-6 sm:w-8 sm:h-8 bg-black rounded border-2 border-white items-center justify-center">
                    <Server className="w-3 h-3 sm:w-5 sm:h-5 text-white" />
                  </div>
                  <span className="text-xs sm:text-lg lg:text-xl font-bold pixel-font">{t('home.host')}</span>
                </div>
              </button>
            </div>
          </Link>

          <Link href="/join" className="flex-1 min-w-0">
            <div className="relative pixel-button-container">
              <div className="absolute inset-0 bg-linear-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <button className="relative w-full h-14 sm:h-20 lg:h-24 bg-linear-to-br from-blue-500 to-purple-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-white text-base sm:text-2xl lg:text-3xl pixel-button-join transform hover:scale-105 transition-all duration-300 px-3 sm:px-6">
                <div className="flex items-center justify-center gap-2 sm:gap-4">
                  <div className="hidden sm:flex w-6 h-6 sm:w-8 sm:h-8 bg-white rounded border-2 border-black items-center justify-center">
                    <Play className="w-3 h-3 sm:w-5 sm:h-5 text-black" />
                  </div>
                  <span className="text-xs sm:text-lg lg:text-xl font-bold pixel-font">{t('home.join')}</span>
                </div>
              </button>
            </div>
          </Link>
        </div>
      </div>

      {/* Logout Confirmation Dialog */}
      <LogoutConfirmationDialog
        isOpen={showLogoutConfirmation}
        onConfirm={performLogout}
        onCancel={cancelLogout}
        userName={displayName}
      />

      <PwaInstallBanner
        visible={showPrompt && pathname === "/"}
        installPrompt={t("pwa.installPrompt")}
        installLabel={t("pwa.install")}
        laterLabel={t("pwa.later")}
        hasInstallEvent={hasInstallEvent}
        onInstall={triggerInstall}
        onDismiss={dismissPrompt}
      />

      {/* How to Play Dialog */}
      <Dialog open={howToPlayOpen} onOpenChange={setHowToPlayOpen}>
        <DialogContent className="max-w-2xl bg-gradient-to-br from-blue-500 to-purple-500 border-4 border-black shadow-2xl p-0 overflow-hidden [&>button:last-child]:hidden">
          <div className="h-2 bg-gradient-to-r from-yellow-400 to-orange-500"></div>

          <div className="p-4 sm:p-6">
            <DialogHeader className="text-center mb-4">
              <div className="inline-block bg-white border-2 border-black rounded px-4 py-2 mx-auto">
                <DialogTitle className="text-black font-bold text-xl pixel-font">
                  {t('howToPlay.title')}
                </DialogTitle>
              </div>
              <DialogDescription className="text-white/80 text-xs pixel-font-sm mt-2">
                {t('howToPlay.subtitle')}
              </DialogDescription>
            </DialogHeader>

            {/* Current Slide Content */}
            <div className="bg-black/20 border border-white/30 rounded-lg p-4 sm:p-5 min-h-[420px] sm:min-h-[400px] flex flex-col">
              {/* Slide 1 - Game Overview */}
              {current === 1 && (
                <>
                  <div className="text-center mb-4">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto bg-yellow-500 border-2 border-black rounded-full flex items-center justify-center mb-2">
                      <Play className="h-6 w-6 sm:h-8 sm:w-8 text-black" />
                    </div>
                    <h3 className="text-white text-base sm:text-lg font-bold pixel-font">{t('howToPlay.slide1.title')}</h3>
                  </div>
                  <div className="space-y-3 text-white text-xs sm:text-sm pixel-font-sm flex-1">
                    <p>{t('howToPlay.slide1.desc')}</p>
                    <div className="bg-white/10 border border-white/20 rounded p-3">
                      <p className="font-bold flex items-center gap-2">
                        <Play className="h-3 w-3" />
                        {t('howToPlay.slide1.flowTitle')}
                      </p>
                      <ol className="list-decimal list-inside mt-2 space-y-1 text-[10px] sm:text-xs">
                        <li>{t('howToPlay.slide1.step1')}</li>
                        <li>{t('howToPlay.slide1.step2')}</li>
                        <li>{t('howToPlay.slide1.step3')}</li>
                        <li>{t('howToPlay.slide1.step4')}</li>
                        <li>{t('howToPlay.slide1.step5')}</li>
                        <li>{t('howToPlay.slide1.step6')}</li>
                      </ol>
                    </div>
                  </div>
                </>
              )}

              {/* Slide 2 - Quiz Mode */}
              {current === 2 && (
                <>
                  <div className="text-center mb-4">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto bg-green-500 border-2 border-black rounded-full flex items-center justify-center mb-2">
                      <HelpCircle className="h-6 w-6 sm:h-8 sm:w-8 text-black" />
                    </div>
                    <h3 className="text-white text-base sm:text-lg font-bold pixel-font">{t('howToPlay.slide2.title')}</h3>
                  </div>
                  <div className="space-y-3 text-white text-xs sm:text-sm pixel-font-sm flex-1">
                    <p>{t('howToPlay.slide2.desc')}</p>
                    <div className="bg-white/10 border border-white/20 rounded p-3">
                      <p className="font-bold flex items-center gap-2">
                        <HelpCircle className="h-3 w-3" />
                        {t('howToPlay.slide2.rulesTitle')}
                      </p>
                      <ul className="list-disc list-inside mt-2 space-y-1 text-[10px] sm:text-xs">
                        <li>{t('howToPlay.slide2.rule1')}</li>
                        <li>{t('howToPlay.slide2.rule2')}</li>
                        <li>{t('howToPlay.slide2.rule3')}</li>
                        <li>{t('howToPlay.slide2.rule4')}</li>
                        <li>{t('howToPlay.slide2.rule5')}</li>
                      </ul>
                    </div>
                  </div>
                </>
              )}

              {/* Slide 3 - Memory Card Game */}
              {current === 3 && (
                <>
                  <div className="text-center mb-4">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto bg-purple-500 border-2 border-black rounded-full flex items-center justify-center mb-2">
                      <div className="flex gap-1">
                        <div className="w-4 h-5 sm:w-5 sm:h-6 bg-white border border-black rounded-sm"></div>
                        <div className="w-4 h-5 sm:w-5 sm:h-6 bg-white border border-black rounded-sm"></div>
                      </div>
                    </div>
                    <h3 className="text-white text-base sm:text-lg font-bold pixel-font">{t('howToPlay.slide3.title')}</h3>
                  </div>
                  <div className="space-y-3 text-white text-xs sm:text-sm pixel-font-sm flex-1">
                    <p>{t('howToPlay.slide3.desc')}</p>
                    <div className="bg-white/10 border border-white/20 rounded p-3">
                      <p className="font-bold flex items-center gap-2">
                        <div className="flex gap-0.5">
                          <div className="w-3 h-4 bg-white border border-black rounded-sm"></div>
                          <div className="w-3 h-4 bg-white border border-black rounded-sm"></div>
                        </div>
                        {t('howToPlay.slide3.rulesTitle')}
                      </p>
                      <ul className="list-disc list-inside mt-2 space-y-1 text-[10px] sm:text-xs">
                        <li>{t('howToPlay.slide3.rule1')}</li>
                        <li>{t('howToPlay.slide3.rule2')}</li>
                        <li>{t('howToPlay.slide3.rule3')}</li>
                        <li className="text-yellow-300">{t('howToPlay.slide3.rule4')}</li>
                        <li>{t('howToPlay.slide3.rule5')}</li>
                      </ul>
                    </div>
                  </div>
                </>
              )}

              {/* Slide 4 - Tips */}
              {current === 4 && (
                <>
                  <div className="text-center mb-4">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 mx-auto bg-cyan-500 border-2 border-black rounded-full flex items-center justify-center mb-2">
                      <Lightbulb className="h-6 w-6 sm:h-8 sm:w-8 text-black" />
                    </div>
                    <h3 className="text-white text-base sm:text-lg font-bold pixel-font">{t('howToPlay.slide4.title')}</h3>
                  </div>
                  <div className="space-y-3 text-white text-xs sm:text-sm pixel-font-sm flex-1">
                    <div className="bg-white/10 border border-white/20 rounded p-3">
                      <p className="font-bold flex items-center gap-2">
                        <Lightbulb className="h-3 w-3 text-yellow-400" />
                        {t('howToPlay.slide4.tipsTitle')}
                      </p>
                      <ul className="list-disc list-inside mt-2 space-y-1 text-[10px] sm:text-xs">
                        <li>{t('howToPlay.slide4.tip1')}</li>
                        <li>{t('howToPlay.slide4.tip2')}</li>
                        <li>{t('howToPlay.slide4.tip3')}</li>
                        <li>{t('howToPlay.slide4.tip4')}</li>
                      </ul>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Navigation Buttons */}
            <div className="flex items-center justify-between mt-4 gap-3">
              <Button
                onClick={() => {
                  if (current > 1) {
                    setCurrent(current - 1)
                    api?.scrollTo(current - 2)
                  }
                }}
                disabled={current === 1}
                className="border-2 border-black rounded-lg bg-white px-2.5 py-1.5 text-[10px] font-bold text-black hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 pixel-font-sm sm:px-4 sm:py-2 sm:text-xs"
              >
                <ChevronLeftIcon className={cn("h-3 w-3 sm:mr-1 sm:h-4 sm:w-4", i18n.language === 'ar' ? 'ml-0.5 sm:ml-1' : 'mr-0.5')} />
                {t('common.back')}
              </Button>

              <div className="text-white text-xs pixel-font-sm bg-black/30 px-3 py-1 rounded-full">
                {current} / {count}
              </div>

              <Button
                onClick={() => {
                  if (current < count) {
                    setCurrent(current + 1)
                    api?.scrollTo(current)
                  }
                }}
                disabled={current === count}
                className="bg-white hover:bg-gray-100 border-2 border-black rounded-lg text-black font-bold pixel-font-sm px-4 py-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t('common.next')}
                <ChevronRightIcon className={cn("h-4 w-4", i18n.language === 'ar' ? 'mr-1' : 'ml-1')} />
              </Button>
            </div>

            {/* Close Button */}
            <div className="mt-5">
              <Button
                onClick={() => setHowToPlayOpen(false)}
                className="w-full bg-gray-600 hover:bg-gray-700 border-2 border-black rounded-lg text-white font-bold pixel-font-sm py-2"
              >
                {t('common.close')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <FullscreenButton position="bottom-right" offsetX={16} offsetY={16} zIndex={20} />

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

function FallingPixelCards() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [isMobile, setIsMobile] = useState(false)

  const stream: Array<{ id: string; image: string; color: string; x: string; delay: string; dur: string; rot: string; w?: string; h?: string; }> = [
    { id: '1', image: '/memogame/cat.webp', color: 'bg-red-500', x: '5%', delay: '0s', dur: '12s', rot: '-6deg' },
    { id: '2', image: '/memogame/cow.webp', color: 'bg-blue-500', x: '12%', delay: '2.8s', dur: '11.5s', rot: '8deg' },
    { id: '3', image: '/memogame/koala.webp', color: 'bg-green-500', x: '20%', delay: '1.1s', dur: '13s', rot: '2deg' },
    { id: '4', image: '/memogame/crab.webp', color: 'bg-yellow-500', x: '28%', delay: '3.6s', dur: '12.2s', rot: '-10deg' },
    { id: '5', image: '/memogame/parrot.webp', color: 'bg-purple-500', x: '36%', delay: '0.7s', dur: '14s', rot: '0deg' },
    { id: '6', image: '/memogame/whale.webp', color: 'bg-pink-500', x: '44%', delay: '2.1s', dur: '11.8s', rot: '6deg' },
    { id: '7', image: '/memogame/jellyfish.webp', color: 'bg-cyan-500', x: '52%', delay: '4.1s', dur: '12.6s', rot: '-4deg' },
    { id: '8', image: '/memogame/sea-turtle.webp', color: 'bg-orange-500', x: '60%', delay: '1.5s', dur: '13.4s', rot: '3deg' },
    { id: '9', image: '/memogame/cat.webp', color: 'bg-lime-500', x: '68%', delay: '3.2s', dur: '12.1s', rot: '-8deg' },
    { id: '10', image: '/memogame/cow.webp', color: 'bg-indigo-500', x: '76%', delay: '0.3s', dur: '10.9s', rot: '5deg' },
    { id: '11', image: '/memogame/koala.webp', color: 'bg-emerald-500', x: '84%', delay: '2.4s', dur: '12.7s', rot: '1deg' },
    { id: '12', image: '/memogame/crab.webp', color: 'bg-violet-500', x: '92%', delay: '4.6s', dur: '11.3s', rot: '-5deg' },
  ]

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768)
    }

    checkMobile()
    window.addEventListener('resize', checkMobile)

    return () => {
      window.removeEventListener('resize', checkMobile)
    }
  }, [])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const els = Array.from(container.querySelectorAll('.playing-card')) as HTMLDivElement[]

    els.forEach((el, i) => {
      el.style.top = '-20vh'

      let startX = 0, startY = 0, origX = 0, origY = 0
      const onPointerDown = (e: PointerEvent) => {
        el.setPointerCapture(e.pointerId)
        startX = e.clientX
        startY = e.clientY
        const rect = el.getBoundingClientRect()
        origX = rect.left - (container.getBoundingClientRect().left)
        origY = rect.top - (container.getBoundingClientRect().top)
        el.style.transition = 'none'
          ; (el as HTMLElement).style.zIndex = '20'
        el.classList.remove('falling')
        el.style.animation = 'none'
      }
      const onPointerMove = (e: PointerEvent) => {
        if (!(el as any).hasPointerCapture?.(e.pointerId)) return
        const dx = e.clientX - startX
        const dy = e.clientY - startY
        el.style.left = origX + dx + 'px'
        el.style.top = origY + dy + 'px'
      }
      const onPointerUp = (e: PointerEvent) => {
        try { el.releasePointerCapture(e.pointerId) } catch { }
        el.style.transition = ''
          ; (el as HTMLElement).style.zIndex = '10'
      }
      el.addEventListener('pointerdown', onPointerDown)
      el.addEventListener('pointermove', onPointerMove)
      el.addEventListener('pointerup', onPointerUp)
    })

    return () => {
      const els = Array.from(container.querySelectorAll('.playing-card')) as HTMLDivElement[]
      els.forEach((el) => {
        el.replaceWith(el.cloneNode(true))
      })
    }
  }, [isMobile])

  const visibleStream = isMobile ? stream.filter((_, i) => i % 2 === 0) : stream

  return (
    <div ref={containerRef} className="absolute inset-0 z-0">
      {visibleStream.map((c) => (
        <div
          key={c.id}
          className="pixel-card falling"
          style={{ ['--x' as any]: c.x, ['--delay' as any]: c.delay, ['--dur' as any]: c.dur, ['--rot' as any]: c.rot, ['--w' as any]: c.w ?? '88px', ['--h' as any]: c.h ?? '124px' }}
        >
          <div className={`w-full h-full ${c.color} border-4 border-black rounded-lg shadow-lg flex items-center justify-center p-2`}>
            <Image
              src={c.image}
              alt="Memory card"
              width={60}
              height={60}
              className="object-contain"
            />
          </div>
        </div>
      ))}
    </div>
  )
}