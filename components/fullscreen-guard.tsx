"use client"

import { useFullscreenManager } from "@/hooks/use-fullscreen"
import { Maximize } from "lucide-react"
import { useTranslation } from "react-i18next"
import { useEffect, useState } from "react"

/**
 * Fullscreen guard that forces fullscreen mode on mobile devices.
 * Shows a blocking overlay when fullscreen is not active on mobile,
 * preventing any game interaction until the user enters fullscreen.
 * Supports RTL (Arabic) and is fully responsive.
 */
export function FullscreenGuard() {
  const { isFullscreen, isMobile, requestFullscreen, showPrompt } = useFullscreenManager()
  const { t, i18n } = useTranslation()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted || !showPrompt) return null

  const isRtl = i18n.language === "ar"

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className="fixed inset-0 z-[99999] flex items-center justify-center"
      style={{
        background: "linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
      }}
    >
      {/* Pixel grid background */}
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>
      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      <div className="relative z-10 text-center w-full max-w-sm px-6">
        <div className="relative inline-block w-full">
          {/* Shadow layer */}
          <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
          {/* Card */}
          <div className="relative bg-gradient-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6 sm:p-8">
            {/* Icon */}
            <div className="w-16 h-16 sm:w-20 sm:h-20 mx-auto bg-white border-2 border-black rounded-lg flex items-center justify-center mb-4 sm:mb-6">
              <Maximize className="w-8 h-8 sm:w-10 sm:h-10 text-blue-500" />
            </div>

            <h3 className="text-lg sm:text-xl font-bold text-white mb-2 pixel-font">
              {t("lobby.fullscreenTitle", "LAYAR PENUH")}
            </h3>
            <p className="text-white/80 pixel-font-sm text-xs sm:text-sm mb-6 sm:mb-8">
              {t("lobby.fullscreenDesc", "Ketuk untuk masuk mode layar penuh")}
            </p>

            {/* Enter Fullscreen Button */}
            <button
              onClick={async () => {
                await requestFullscreen()
              }}
              className="w-full relative mb-3"
            >
              <div className="absolute inset-0 bg-gradient-to-br from-green-600 to-cyan-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <div className="relative bg-gradient-to-br from-green-500 to-cyan-500 border-4 border-black rounded-lg py-3 sm:py-4 px-6 text-white font-bold pixel-font text-sm sm:text-base hover:scale-105 active:scale-95 transition-transform shadow-[4px_4px_0px_rgba(0,0,0,1)]">
                <span className="flex items-center justify-center gap-2">
                  <Maximize className="w-4 h-4 sm:w-5 sm:h-5" />
                  {t("lobby.tapFullscreen", "TAP UNTUK LAYAR PENUH")}
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
