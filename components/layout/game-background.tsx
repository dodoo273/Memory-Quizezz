import type { ReactNode } from "react"
import { PixelBackgroundElements } from "@/components/layout/pixel-background-elements"

interface GameBackgroundProps {
  children: ReactNode
  /**
   * Apply blur to the whole background layer (e.g. when a modal is open).
   */
  blurred?: boolean
}

/**
 * Shared page backdrop: dark gradient, pixel-grid, scanlines and floating
 * pixel decoration, with the page content layered on top on `z-10`.
 */
export function GameBackground({ children, blurred = false }: GameBackgroundProps) {
  const blur = blurred ? "blur-md" : ""
  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className={`absolute inset-0 opacity-20 ${blur}`}>
        <div className="pixel-grid"></div>
      </div>
      <div className={`absolute inset-0 opacity-10 ${blur}`}>
        <div className="scanlines"></div>
      </div>
      <div className={`absolute inset-0 overflow-hidden ${blur}`}>
        <PixelBackgroundElements />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  )
}
