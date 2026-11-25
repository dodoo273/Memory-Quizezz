"use client"

import { useState } from "react"
import { createPortal } from "react-dom"
import { Home, RotateCw, BarChart3 } from "lucide-react"

export interface FloatingActionButtonsProps {
  onHome?: () => void
  onRestart?: () => void
  restartDisabled?: boolean
  onStats?: () => void
  onOpenStats?: () => void
  statsDisabled?: boolean
  isOpeningStats?: boolean
  showHomeTooltip?: boolean
  showRestartTooltip?: boolean
  showStatTooltip?: boolean
  onHomeTooltip?: (show: boolean) => void
  onRestartTooltip?: (show: boolean) => void
  onStatTooltip?: (show: boolean) => void
}

const btnStyle = (bg: string) => ({
  background: bg,
  border: "2px solid black",
  borderRadius: "0px",
  boxShadow: "3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)",
  imageRendering: "pixelated" as const,
})

function ActionTooltip({ text, side = "left" }: { text: string; side?: "left" | "right" }) {
  const isLeft = side === "left"
  return (
    <div className={`absolute ${isLeft ? "left-full ml-2 sm:ml-3" : "right-full mr-2 sm:mr-3"} top-1/2 -translate-y-1/2 whitespace-nowrap`}>
      <div className="relative bg-black text-white text-[10px] sm:text-xs font-bold px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border-2 border-black shadow-lg">
        {text}
        <div className={`absolute ${isLeft ? "-left-2 border-r-[8px] border-r-black" : "-right-2 border-l-[8px] border-l-black"} top-1/2 -translate-y-1/2 w-0 h-0 border-t-[6px] border-t-transparent border-b-[6px] border-b-transparent`} />
      </div>
    </div>
  )
}

export function FloatingActionButtons({
  onHome,
  onRestart,
  restartDisabled = false,
  onStats,
  onOpenStats,
  statsDisabled = false,
  isOpeningStats = false,
  showHomeTooltip: extHome,
  showRestartTooltip: extRestart,
  showStatTooltip: extStats,
  onHomeTooltip,
  onRestartTooltip,
  onStatTooltip,
}: FloatingActionButtonsProps) {
  const [inHome, setInHome] = useState(false)
  const [inRestart, setInRestart] = useState(false)
  const [inStats, setInStats] = useState(false)

  if (typeof window === "undefined") return null

  const handleStats = onStats || onOpenStats
  const tipHome = extHome !== undefined ? extHome : inHome
  const tipRestart = extRestart !== undefined ? extRestart : inRestart
  const tipStats = extStats !== undefined ? extStats : inStats

  const setTip = (key: "home" | "restart" | "stats", val: boolean) => {
    if (key === "home") onHomeTooltip ? onHomeTooltip(val) : setInHome(val)
    if (key === "restart") onRestartTooltip ? onRestartTooltip(val) : setInRestart(val)
    if (key === "stats") onStatTooltip ? onStatTooltip(val) : setInStats(val)
  }

  return (
    <>
      {createPortal(
        <div className="hidden lg:flex fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-[99999] flex-col gap-3 sm:gap-4">
          {onHome && (
            <div className="relative group">
              <button
                onClick={onHome}
                onMouseEnter={() => setTip("home", true)}
                onMouseLeave={() => setTip("home", false)}
                className="flex h-8 w-8 sm:h-11 sm:w-11 md:h-12 md:w-12 items-center justify-center transition-all hover:scale-110 active:translate-x-0.5 active:translate-y-0.5"
                style={btnStyle("#8b5cf6")}
                aria-label="Home"
              >
                <Home className="h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5 text-white transition-transform group-hover:rotate-12" />
              </button>
              {tipHome && <ActionTooltip text="Beranda" side="left" />}
            </div>
          )}

          {onRestart && (
            <div className="relative group">
              <button
                onClick={onRestart}
                onMouseEnter={() => setTip("restart", true)}
                onMouseLeave={() => setTip("restart", false)}
                disabled={restartDisabled}
                className="flex h-8 w-8 sm:h-11 sm:w-11 md:h-12 md:w-12 items-center justify-center transition-all hover:scale-110 active:translate-x-0.5 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
                style={btnStyle("#06b6d4")}
                aria-label="Restart"
              >
                <RotateCw className="h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5 text-white transition-transform group-hover:rotate-180" />
              </button>
              {tipRestart && <ActionTooltip text="Mulai Ulang" side="left" />}
            </div>
          )}
        </div>,
        document.body
      )}

      {handleStats && createPortal(
        <div className="hidden lg:block fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-[99999]">
          <div className="relative group">
            <button
              onClick={handleStats}
              onMouseEnter={() => setTip("stats", true)}
              onMouseLeave={() => setTip("stats", false)}
              disabled={statsDisabled || isOpeningStats}
              className="flex h-8 w-8 sm:h-11 sm:w-11 md:h-12 md:w-12 items-center justify-center transition-all hover:scale-110 active:translate-x-0.5 active:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50"
              style={btnStyle("#ec4899")}
              aria-label="Statistics"
            >
              {isOpeningStats ? (
                <div className="w-3.5 h-3.5 sm:w-4 sm:h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <BarChart3 className="h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5 text-white" />
              )}
            </button>
            {tipStats && <ActionTooltip text="Statistik" side="right" />}
          </div>
        </div>,
        document.body
      )}

      {createPortal(
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[99999] flex lg:hidden items-center gap-3 bg-slate-950/80 border-2 border-black p-2.5 px-4 shadow-[4px_4px_0px_rgba(0,0,0,1)] backdrop-blur-md">
          {onHome && (
            <button onClick={onHome} className="w-10 h-10 flex items-center justify-center active:translate-x-0.5 active:translate-y-0.5 transition-all" style={btnStyle("#8b5cf6")} aria-label="Home">
              <Home className="h-4 w-4 text-white" />
            </button>
          )}
          {onRestart && (
            <button onClick={onRestart} disabled={restartDisabled} className="w-10 h-10 flex items-center justify-center active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50 transition-all" style={btnStyle("#06b6d4")} aria-label="Restart">
              <RotateCw className="h-4 w-4 text-white" />
            </button>
          )}
          {handleStats && (
            <button onClick={handleStats} disabled={statsDisabled || isOpeningStats} className="w-10 h-10 flex items-center justify-center active:translate-x-0.5 active:translate-y-0.5 disabled:opacity-50 transition-all" style={btnStyle("#ec4899")} aria-label="Statistics">
              {isOpeningStats ? <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <BarChart3 className="h-4 w-4 text-white" />}
            </button>
          )}
        </div>,
        document.body
      )}
    </>
  )
}
