"use client"

import { useState, useEffect, useCallback } from "react"

/**
 * Hook to manage fullscreen state on mobile devices.
 * Tracks fullscreen changes and provides functions to enter/exit fullscreen.
 * On mobile, if fullscreen is lost, shows a floating prompt to re-enter.
 */
export function useFullscreenManager() {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    if (typeof window === "undefined") return

    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768 || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent))
    }

    checkMobile()
    window.addEventListener("resize", checkMobile)
    return () => window.removeEventListener("resize", checkMobile)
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
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange)
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange)
    document.addEventListener("mozfullscreenchange", handleFullscreenChange)
    document.addEventListener("MSFullscreenChange", handleFullscreenChange)

    // Initial check
    handleFullscreenChange()

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange)
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange)
      document.removeEventListener("mozfullscreenchange", handleFullscreenChange)
      document.removeEventListener("MSFullscreenChange", handleFullscreenChange)
    }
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

  return {
    isFullscreen,
    isMobile,
    requestFullscreen,
    exitFullscreen,
    showPrompt: isMobile && !isFullscreen,
  }
}
