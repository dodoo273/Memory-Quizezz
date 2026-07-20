"use client"

import { useState, useEffect, useCallback } from "react"

const isMobileDevice = (): boolean => {
  if (typeof window === 'undefined') return false
  return window.innerWidth < 768 || (navigator.maxTouchPoints > 0 && window.innerWidth < 1024)
}

const isFullscreenActive = (): boolean => !!(
  document.fullscreenElement ||
  (document as any).webkitFullscreenElement ||
  (document as any).mozFullScreenElement ||
  (document as any).msFullscreenElement
)

const requestFullscreenApi = async (): Promise<boolean> => {
  try {
    const doc = document.documentElement as any
    if (doc.requestFullscreen) {
      await doc.requestFullscreen()
    } else if (doc.webkitRequestFullscreen) {
      doc.webkitRequestFullscreen()
    } else if (doc.mozRequestFullScreen) {
      doc.mozRequestFullScreen()
    } else if (doc.msRequestFullscreen) {
      doc.msRequestFullscreen()
    } else {
      return false
    }
    return true
  } catch {
    return false
  }
}

/**
 * Auto-enters fullscreen on mobile devices when the component mounts.
 * Shows a floating prompt if automatic fullscreen fails (needs user gesture).
 * No-ops on desktop.
 */
export function useAutoFullscreen(roomCode?: string) {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showPrompt, setShowPrompt] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  // Track fullscreen state
  useEffect(() => {
    const check = () => setIsFullscreen(isFullscreenActive())

    document.addEventListener('fullscreenchange', check)
    document.addEventListener('webkitfullscreenchange', check)
    document.addEventListener('mozfullscreenchange', check)
    document.addEventListener('MSFullscreenChange', check)
    check()

    return () => {
      document.removeEventListener('fullscreenchange', check)
      document.removeEventListener('webkitfullscreenchange', check)
      document.removeEventListener('mozfullscreenchange', check)
      document.removeEventListener('MSFullscreenChange', check)
    }
  }, [])

  // Detect mobile and attempt auto-fullscreen
  useEffect(() => {
    if (typeof window === 'undefined') return

    const mobile = isMobileDevice()
    setIsMobile(mobile)

    if (!mobile) return
    if (isFullscreenActive()) {
      setIsFullscreen(true)
      return
    }

    // Attempt automatic fullscreen (may work if gesture context is still active)
    requestFullscreenApi().then((success) => {
      if (!success) {
        // Auto failed — show prompt for manual tap
        setShowPrompt(true)
      } else {
        setIsFullscreen(true)
      }
    })
  }, [roomCode])

  const handleFullscreenTap = useCallback(async () => {
    const success = await requestFullscreenApi()
    if (success) {
      setIsFullscreen(true)
      setShowPrompt(false)
    }
  }, [])

  const handleSkip = useCallback(() => {
    setShowPrompt(false)
  }, [])

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreenActive()) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen()
        else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen()
        else if ((document as any).mozCancelFullScreen) (document as any).mozCancelFullScreen()
        else if ((document as any).msExitFullscreen) (document as any).msExitFullscreen()
      } catch {}
    } else {
      await requestFullscreenApi()
    }
  }, [])

  return {
    isFullscreen,
    isMobile,
    showPrompt,
    handleFullscreenTap,
    handleSkip,
    toggleFullscreen,
  }
}
