"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import { createPortal } from "react-dom"

interface PwaInstallBannerProps {
  visible: boolean
  installPrompt: string
  installLabel: string
  laterLabel: string
  hasInstallEvent: boolean
  onInstall: () => void
  onDismiss: () => void
}

/** Portal ke body + z-index tinggi agar selalu di depan tombol fullscreen (juga portal). */
export function PwaInstallBanner({
  visible,
  installPrompt,
  installLabel,
  laterLabel,
  hasInstallEvent,
  onInstall,
  onDismiss
}: PwaInstallBannerProps) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted || !visible) return null

  return createPortal(
    <div
      role="region"
      aria-label={installPrompt}
      className="fixed bottom-3 left-3 sm:bottom-4 sm:left-4 z-[500] w-[calc(100vw-1.5rem)] max-w-[20rem] sm:max-w-sm sm:w-[min(24rem,calc(100vw-2rem-5.5rem))] rounded-2xl border border-purple-300/35 bg-gradient-to-br from-purple-950/95 via-purple-900/95 to-indigo-950/95 p-3 sm:p-4 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-md"
      style={{ zIndex: 500 }}
    >
      <div className="flex items-start gap-2 sm:gap-3">
        <div className="relative h-8 w-8 sm:h-10 sm:w-10 shrink-0 overflow-hidden rounded-lg sm:rounded-xl border border-white/20 shadow-sm">
          <Image
            src="/apple-touch-icon.png"
            alt="MemoryQuiz"
            width={40}
            height={40}
            className="h-full w-full object-cover"
            draggable={false}
          />
        </div>
        <p className="pt-0.5 text-[11px] sm:text-sm md:text-base font-bold leading-tight text-white min-w-0 break-words">{installPrompt}</p>
      </div>
      <div className="mt-2.5 sm:mt-3 flex flex-wrap sm:flex-nowrap gap-2">
        <button
          type="button"
          onClick={onInstall}
          disabled={!hasInstallEvent}
          className="flex-1 min-w-[80px] rounded-lg sm:rounded-xl bg-gradient-to-r from-emerald-400 to-green-500 px-2 sm:px-3 py-2 sm:py-2.5 text-[10px] sm:text-sm font-semibold text-black shadow-[inset_0_-2px_0_rgba(0,0,0,0.15)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 overflow-hidden text-ellipsis whitespace-nowrap"
        >
          {installLabel}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="flex-1 min-w-[80px] rounded-lg sm:rounded-xl border border-purple-200/40 bg-purple-800/40 px-2 sm:px-3 py-2 sm:py-2.5 text-[10px] sm:text-sm font-semibold text-white/95 transition hover:bg-purple-800/70 overflow-hidden text-ellipsis whitespace-nowrap"
        >
          {laterLabel}
        </button>
      </div>
    </div>,
    document.body
  )
}
