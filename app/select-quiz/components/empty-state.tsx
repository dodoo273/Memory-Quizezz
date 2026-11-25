"use client"

import { Ghost, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

interface EmptyStateProps {
  onResetFilters: () => void
}

export function EmptyState({ onResetFilters }: EmptyStateProps) {
  return (
    <div className="py-16 sm:py-20 md:py-24 px-4 text-center">
      <div className="flex flex-col items-center">
        <div className="relative mb-12 sm:mb-14">
          <div className="absolute inset-0 bg-cyan-400/10 blur-3xl rounded-full scale-150 animate-pulse"></div>
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="absolute -translate-x-20 -translate-y-8 -rotate-12 w-16 h-24 border-2 border-dashed border-cyan-500/20 rounded-lg bg-cyan-500/5 animate-float shadow-inner"></div>
            <div className="absolute translate-x-16 -translate-y-16 rotate-12 w-14 h-20 border-2 border-dashed border-blue-500/20 rounded-lg bg-blue-500/5 animate-float-delayed shadow-inner"></div>
            <div className="absolute -translate-x-16 translate-y-12 rotate-[-45deg] w-12 h-18 border-2 border-dashed border-indigo-500/20 rounded-lg bg-indigo-500/5 animate-float shadow-inner"></div>
            <div className="absolute translate-x-20 translate-y-10 rotate-[15deg] w-16 h-24 border-2 border-dashed border-cyan-500/20 rounded-lg bg-cyan-500/5 animate-float-delayed shadow-inner"></div>
          </div>
          <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center">
            <div className="absolute inset-2 border-2 border-dashed border-cyan-500/30 rounded-full animate-spin-slow"></div>
            <div className="absolute inset-8 border-2 border-dashed border-blue-500/20 rounded-full animate-spin-reverse-slow"></div>
            <div className="relative bg-black/60 backdrop-blur-xl rounded-full w-24 h-24 sm:w-28 sm:h-28 border-4 border-black flex items-center justify-center shadow-[0_0_50px_rgba(34,211,238,0.3)] animate-float-slow outline outline-2 outline-cyan-500/40">
              <Ghost className="h-12 w-12 sm:h-14 sm:w-14 text-cyan-400 drop-shadow-[0_0_12px_rgba(34,211,238,0.9)]" />
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-4 h-4 bg-cyan-400 rotate-45 animate-bounce opacity-50"></div>
              <div className="absolute top-1/4 -right-1.5 w-2 h-2 bg-blue-400 animate-float-delayed opacity-70"></div>
              <div className="absolute bottom-1/4 -left-1.5 w-3 h-3 bg-indigo-400 animate-float opacity-60"></div>
            </div>
            <div className="absolute top-2 -right-1 w-8 h-8 sm:w-10 sm:h-10 bg-red-600 border-4 border-black text-white rounded-lg flex items-center justify-center font-black text-base sm:text-lg shadow-[6px_6px_0px_rgba(0,0,0,1)] animate-pulse rotate-12">
              ?
            </div>
          </div>
        </div>
        <div className="px-4">
          <h3 className="text-lg sm:text-xl md:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-400 mb-6 sm:mb-8 tracking-normal uppercase pixel-font">
            KUIS TIDAK DITEMUKAN!
          </h3>
        </div>
        <Button
          onClick={onResetFilters}
          className="group/btn h-10 sm:h-12 px-6 sm:px-10 bg-cyan-500 hover:bg-cyan-400 text-black font-black border-4 border-black rounded-none shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] transition-all active:translate-x-1 active:translate-y-1 active:shadow-none"
        >
          <span className="flex items-center gap-2 pixel-font text-[8px] sm:text-[10px]">
            RESET FILTER
            <RefreshCw className="h-3 w-3 sm:h-4 sm:w-4 group-hover/btn:rotate-180 transition-transform duration-500" />
          </span>
        </Button>
      </div>
    </div>
  )
}
