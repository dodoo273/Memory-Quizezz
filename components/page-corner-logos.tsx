"use client"

import { GameForSmartLogo } from "@/components/gameforsmart-logo"
import { MemoryQuizLogo } from "@/components/memoryquiz-logo"
import { cn } from "@/lib/utils"

type PageCornerLogosProps = {
  memoryQuizNoLink?: boolean
  zIndex?: string
  position?: "absolute" | "fixed"
}

/** Padding atas konten agar tidak tertutup logo pojok */
export const pageCornerLogoContentPadding = "pt-16 sm:pt-20 md:pt-24 lg:pt-28"

const topPos = "top-4 sm:top-6 md:top-8"
const leftPos = "left-4 sm:left-6 md:left-8"
const rightPos = "right-4 sm:right-6 md:right-8"
const centerTopPos = "left-1/2 -translate-x-1/2"

/**
 * Mobile-only requirement:
 * - show ONLY MemoryQuiz logo centered at top
 * - hide GameForSmart to avoid double-logo
 * Desktop/tablet: keep existing behavior (MemoryQuiz left-top, GameForSmart right-top).
 */
export function PageCornerLogos({
  memoryQuizNoLink = false,
  zIndex = "z-20",
  position = "absolute",
}: PageCornerLogosProps) {
  return (
    <>
      {/* Desktop/tablet MemoryQuiz (left-top) */}
      <div className={cn(position, topPos, leftPos, zIndex, "hidden sm:block")}>
        <MemoryQuizLogo noLink={memoryQuizNoLink} />
      </div>

      {/* Mobile MemoryQuiz (center-top) */}
      <div className={cn(position, topPos, centerTopPos, zIndex, "sm:hidden")}>
        <MemoryQuizLogo noLink={memoryQuizNoLink} />
      </div>

      {/* Desktop/tablet GameForSmart (right-top). Hidden on mobile. */}
      <div className={cn(position, topPos, rightPos, zIndex, "hidden sm:block")}>
        <GameForSmartLogo />
      </div>
    </>
  )
}

