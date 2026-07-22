"use client"

import { useTranslation } from "react-i18next"

interface FullscreenPromptProps {
  onFullscreen: () => void
  onSkip?: () => void
}

export function FullscreenPrompt({ onFullscreen }: FullscreenPromptProps) {
  const { t } = useTranslation()

  return (
    <div
      onClick={onFullscreen}
      className="fixed inset-0 z-[99999] flex flex-col items-center justify-center text-center p-6 select-none cursor-pointer"
      style={{ background: "linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)" }}
    >
      {/* Pixel grid overlay */}
      <div className="absolute inset-0 opacity-20 pointer-events-none">
        <div className="pixel-grid" />
      </div>
      {/* Scanlines */}
      <div className="absolute inset-0 opacity-10 pointer-events-none">
        <div className="scanlines" />
      </div>

      {/* Ambient glow blobs */}
      <div className="absolute top-1/4 left-1/4 w-64 h-64 rounded-full bg-blue-500/20 blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-48 h-48 rounded-full bg-purple-500/20 blur-3xl pointer-events-none" />

      <div className="relative z-10 flex flex-col items-center justify-center max-w-xs mx-auto">
        {/* Icon container */}
        <div className="relative flex items-center justify-center mb-8">
          {/* Pixel bracket glow */}
          <div className="absolute w-32 h-32 rounded-full blur-2xl pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(96,165,250,0.35) 0%, rgba(167,139,250,0.2) 100%)" }} />

          {/* Pulsing ring */}
          <div className="absolute w-24 h-24 rounded-full border-2 border-blue-400/40 animate-ping pointer-events-none" />

          <svg
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-20 h-20 relative z-10"
            style={{ filter: "drop-shadow(0 0 18px rgba(96,165,250,0.9))" }}
          >
            {/* Top-Left Bracket */}
            <path
              d="M 16 26 V 20 C 16 17.7909 17.7909 16 20 16 H 26"
              stroke="url(#bracketGrad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Top-Right Bracket */}
            <path
              d="M 38 16 H 44 C 46.2091 16 48 17.7909 48 20 V 26"
              stroke="url(#bracketGrad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Bottom-Left Bracket */}
            <path
              d="M 16 38 V 44 C 16 46.2091 17.7909 48 20 48 H 26"
              stroke="url(#bracketGrad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Bottom-Right Bracket */}
            <path
              d="M 38 48 H 44 C 46.2091 48 48 46.2091 48 44 V 38"
              stroke="url(#bracketGrad)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <defs>
              <linearGradient id="bracketGrad" x1="16" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#60a5fa" />
                <stop offset="100%" stopColor="#a78bfa" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Title */}
        <h2
          className="text-xl sm:text-2xl font-bold mb-3 pixel-font tracking-wide"
          style={{ color: "#e0f2fe", textShadow: "0 0 12px rgba(96,165,250,0.6)" }}
        >
          {t('lobby.tapForFullscreen', 'Ketuk untuk Layar Penuh')}
        </h2>

        {/* Subtitle */}
        <p className="text-xs sm:text-sm pixel-font text-blue-300/80">
          {t('lobby.tapAnywhere', 'Ketuk di mana saja')}
        </p>

        {/* Pixel-style tap hint badge */}
        <div className="mt-6 px-4 py-2 rounded-lg border border-blue-400/30 bg-blue-500/10 backdrop-blur-sm">
          <span className="text-[10px] sm:text-xs text-blue-300 pixel-font tracking-widest uppercase">
            ▶ TAP ◀
          </span>
        </div>
      </div>
    </div>
  )
}
