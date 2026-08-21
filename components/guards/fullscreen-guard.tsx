"use client"

import { useFullscreenManager } from "@/hooks/use-fullscreen"
import { useEffect, useState, useRef, useCallback } from "react"

/**
 * Silent fullscreen enforcer for mobile devices during active quiz/game.
 *
 * Two-layer defense:
 * 1. Auto re-enter via fullscreenchange event (useFullscreenManager "enforced" mode)
 * 2. Invisible tap intercept: when NOT in fullscreen, the very first tap on any part
 *    of the screen triggers requestFullscreen(). The tap is then immediately forwarded
 *    to the real element beneath (via elementFromPoint + simulated pointer event),
 *    so the user's intended action (e.g. tapping an answer button) still goes through.
 *
 * When fullscreen IS active: pointer-events-none → zero interference with game UI.
 */
export function FullscreenGuard() {
  const { isFullscreen, isMobile, requestFullscreen } = useFullscreenManager("enforced")
  const [mounted, setMounted] = useState(false)
  // Ref to track whether we're in a "pass-through" moment so we don't recurse
  const isForwarding = useRef(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isFullscreen || isForwarding.current) return

      // 1. Trigger fullscreen
      requestFullscreen()

      // 2. Forward the tap to the real element beneath this transparent overlay
      const x = e.clientX
      const y = e.clientY

      // Temporarily disable this layer so elementFromPoint finds what's under it
      const overlay = e.currentTarget as HTMLDivElement
      overlay.style.pointerEvents = "none"
      isForwarding.current = true

      try {
        const target = document.elementFromPoint(x, y)
        if (target && target !== overlay) {
          // Dispatch a synthetic pointerdown → pointerup → click chain
          const makeEvent = (type: string) =>
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: y,
              pointerId: e.pointerId,
              pointerType: e.pointerType,
            })
          target.dispatchEvent(makeEvent("pointerdown"))
          target.dispatchEvent(makeEvent("pointerup"))
          ;(target as HTMLElement).click?.()
        }
      } finally {
        // Restore pointer-events after a microtask so the forwarded events
        // finish processing before we re-enable interception
        requestAnimationFrame(() => {
          overlay.style.pointerEvents = isFullscreen ? "none" : "all"
          isForwarding.current = false
        })
      }
    },
    [isFullscreen, requestFullscreen]
  )

  // No-op on desktop or SSR
  if (!mounted || !isMobile) return null

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        // Active interceptor when not in fullscreen, invisible pass-through when fullscreen
        pointerEvents: isFullscreen ? "none" : "all",
        background: "transparent",
      }}
      onPointerDown={handlePointerDown}
    />
  )
}

