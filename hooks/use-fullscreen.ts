"use client"

import { useState, useEffect, useCallback, useRef } from "react"

/**
 * Hook to manage fullscreen state on mobile devices.
 * 
 * Modes:
 * - "prompt": Shows overlay when fullscreen is lost (default behavior)
 * - "enforced": Automatically re-enters fullscreen when lost (no overlay)
 * 
 * Tracks fullscreen changes and provides functions to enter/exit fullscreen.
 */
export function useFullscreenManager(mode: "prompt" | "enforced" = "prompt") {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const enforcedModeActive = useRef(false)

  useEffect(() => {
    if (typeof window === "undefined") return

    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768 || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent))
    }

    checkMobile()
    window.addEventListener("resize", checkMobile)
    return () => window.removeEventListener("resize", checkMobile)
  }, [])

  const requestFullscreen = useCallback(async () => {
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
      }
      return true
    } catch (err) {
      console.warn("[FullscreenManager] Failed to enter fullscreen:", err)
      return false
    }
  }, [])

  const exitFullscreen = useCallback(async () => {
    try {
      if (document.exitFullscreen) {
        await document.exitFullscreen()
      } else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen()
      } else if ((document as any).mozCancelFullScreen) {
        (document as any).mozCancelFullScreen()
      } else if ((document as any).msExitFullscreen) {
        (document as any).msExitFullscreen()
      }
      return true
    } catch (err) {
      console.warn("[FullscreenManager] Failed to exit fullscreen:", err)
      return false
    }
  }, [])

  useEffect(() => {
    if (typeof document === "undefined") return

    const handleFullscreenChange = () => {
      const active = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      )
      setIsFullscreen(active)

      // Auto re-enter fullscreen in enforced mode (mobile only)
      if (mode === "enforced" && !active && isMobile && enforcedModeActive.current) {
        console.log("[FullscreenManager] Enforced mode: re-entering fullscreen automatically")
        // Small delay to avoid rapid re-entry loops
        setTimeout(() => {
          requestFullscreen()
        }, 100)
      }
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange)
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange)
    document.addEventListener("mozfullscreenchange", handleFullscreenChange)
    document.addEventListener("MSFullscreenChange", handleFullscreenChange)

    // Initial check
    handleFullscreenChange()

    // Activate enforced mode if mode is enforced and mobile
    if (mode === "enforced" && isMobile) {
      enforcedModeActive.current = true
    }

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange)
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange)
      document.removeEventListener("mozfullscreenchange", handleFullscreenChange)
      document.removeEventListener("MSFullscreenChange", handleFullscreenChange)
      enforcedModeActive.current = false
    }
  }, [mode, isMobile, requestFullscreen])

  return {
    isFullscreen,
    isMobile,
    requestFullscreen,
    exitFullscreen,
  }
}
