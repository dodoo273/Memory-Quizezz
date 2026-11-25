export function isFullscreenActive(): boolean {
  if (typeof document === "undefined") return false
  return !!(
    document.fullscreenElement ||
    (document as any).webkitFullscreenElement ||
    (document as any).mozFullScreenElement ||
    (document as any).msFullscreenElement
  )
}

export function exitFullscreen(): Promise<void> {
  if (!isFullscreenActive()) return Promise.resolve()
  try {
    if (document.exitFullscreen) {
      return document.exitFullscreen()
    } else if ((document as any).webkitExitFullscreen) {
      (document as any).webkitExitFullscreen()
    } else if ((document as any).mozCancelFullScreen) {
      (document as any).mozCancelFullScreen()
    } else if ((document as any).msExitFullscreen) {
      (document as any).msExitFullscreen()
    }
  } catch (err) {
    console.warn("[Fullscreen] Failed to exit fullscreen:", err)
  }
  return Promise.resolve()
}