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

/** MemoryQuiz kiri atas, GameForSmart kanan atas */
export function PageCornerLogos({
  memoryQuizNoLink = false,
  zIndex = "z-20",
  position = "absolute",
}: PageCornerLogosProps) {
  return (
    <>
      <div className={cn(position, topPos, leftPos, zIndex)}>
        <MemoryQuizLogo noLink={memoryQuizNoLink} />
      </div>
      <div className={cn(position, topPos, rightPos, zIndex)}>
        <GameForSmartLogo />
      </div>
    </>
  )
}
