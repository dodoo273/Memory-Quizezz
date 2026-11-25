import type { ReactNode } from "react"
import { Target } from "lucide-react"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import { PixelBackgroundElements } from "@/components/layout/pixel-background-elements"

interface MemoryGameShellProps {
  children: ReactNode
}

export function MemoryGameShell({ children }: MemoryGameShellProps) {
  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
      <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>

      <div className="absolute inset-0 overflow-hidden">
        <PixelBackgroundElements />
        <div className="absolute top-20 left-10 w-32 h-32 opacity-20 animate-float">
          <div className="w-full h-full rounded-full bg-linear-to-r from-blue-400 to-purple-400 blur-xl"></div>
        </div>
        <div className="absolute top-40 right-20 w-24 h-24 opacity-30 animate-float-delayed">
          <div className="w-full h-full rounded-full bg-linear-to-r from-cyan-400 to-blue-400 blur-lg"></div>
        </div>
        <div className="absolute bottom-32 left-1/4 w-40 h-40 opacity-25 animate-float-slow">
          <div className="w-full h-full rounded-full bg-linear-to-r from-purple-400 to-pink-400 blur-2xl"></div>
        </div>
        <div className="absolute bottom-20 right-1/3 w-28 h-28 opacity-35 animate-float-delayed-slow">
          <div className="w-full h-full rounded-full bg-linear-to-r from-green-400 to-cyan-400 blur-xl"></div>
        </div>
      </div>

      <PageCornerLogos memoryQuizNoLink position="fixed" />

      <div className={`relative z-10 container mx-auto px-4 py-8 ${pageCornerLogoContentPadding}`}>
        {children}
      </div>
    </div>
  )
}

export function MemoryStatusScreen({ iconClass, title }: { iconClass: string; title: string }) {
  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      <div className="absolute inset-0 opacity-20"><div className="pixel-grid"></div></div>
      <div className="absolute inset-0 opacity-10"><div className="scanlines"></div></div>
      <div className="relative z-10 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className={`w-12 h-12 ${iconClass} rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse`}>
            <Target className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{title}</h2>
        </div>
      </div>
    </div>
  )
}
