"use client"

import Link from "next/link"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { useDirectionalIcon, useDirectionalMargin } from "@/hooks/use-directional-icon"
import { cn } from "@/lib/utils"

type BackButtonTone = "default" | "danger"

interface BackButtonProps {
  href?: string
  onClick?: () => void
  label?: string
  tone?: BackButtonTone
  className?: string
  variant?: "icon" | "labeled"
  fullWidth?: boolean
  ariaLabel?: string
}

const toneStyles: Record<BackButtonTone, { shadow: string; button: string }> = {
  default: {
    shadow: "from-gray-600 to-gray-700",
    button: "from-gray-500 to-gray-600 text-white hover:from-gray-400 hover:to-gray-500"
  },
  danger: {
    shadow: "from-red-600 to-red-700",
    button: "from-red-500 to-red-600 text-white hover:from-red-400 hover:to-red-500"
  }
}

const iconOnlySize =
  "h-7 w-7 min-h-7 min-w-7 p-0 sm:h-8 sm:w-8 sm:min-h-8 sm:min-w-8 md:h-9 md:w-9 md:min-h-9 md:min-w-9"
const labeledSize = "h-8 min-h-8 px-2 py-1 sm:h-9 sm:min-h-9 sm:px-2.5 sm:py-1.5"
const iconSize = "h-2.5 w-2.5 sm:h-3 sm:w-3 md:h-3.5 md:w-3.5 shrink-0"

export function BackButton({
  href,
  onClick,
  label,
  tone = "default",
  className,
  variant = "icon",
  fullWidth = false,
  ariaLabel = "Go back"
}: BackButtonProps) {
  const { i18n } = useTranslation()
  const ArrowIcon = useDirectionalIcon('arrow', 'left')
  const styles = toneStyles[tone]
  const isLabeled = variant === "labeled" || !!label
  const marginClass = useDirectionalMargin("mr-1 sm:mr-1.5", "ml-1 sm:ml-1.5")

  const buttonClassName = cn(
    "relative flex items-center justify-center border-2 border-black rounded-lg transition-all duration-200 bg-gradient-to-br",
    styles.button,
    isLabeled ? (fullWidth ? "min-h-[44px] py-2.5 px-5" : labeledSize) : iconOnlySize,
    isLabeled && "font-bold",
    fullWidth && "w-full h-full min-h-[44px]"
  )

  const inner = (
    <>
      <ArrowIcon className={cn(iconSize, isLabeled && marginClass)} aria-hidden />
      {label ? (
        <span className="pixel-font text-[9px] leading-none sm:text-[10px]">{label}</span>
      ) : null}
    </>
  )

  return (
    <div className={cn("relative pixel-button-container shrink-0", fullWidth && "w-full min-h-[44px] flex", className)}>
      <div
        className={cn(
          "absolute inset-0 rounded-lg bg-gradient-to-br transform rotate-1 pixel-button-shadow",
          styles.shadow
        )}
      />
      {href ? (
        <Button
          asChild
          variant="outline"
          className={buttonClassName}
          aria-label={isLabeled ? undefined : ariaLabel}
        >
          <Link href={href}>{inner}</Link>
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={onClick}
          className={buttonClassName}
          aria-label={isLabeled ? undefined : ariaLabel}
        >
          {inner}
        </Button>
      )}
    </div>
  )
}
