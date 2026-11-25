import { Trophy } from "lucide-react"
import { GameBackground } from "@/components/layout/game-background"

interface MonitorLoadingScreenProps {
  title: string
  subtitle?: string
}

export function MonitorLoadingScreen({ title, subtitle }: MonitorLoadingScreenProps) {
  return (
    <div className="relative z-10 flex items-center justify-center min-h-screen">
      <div className="text-center">
        <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
          <Trophy className="w-6 h-6 text-white" />
        </div>
        <h2 className="text-xl font-bold text-white mb-2">{title}</h2>
        {subtitle && <p className="text-sm text-blue-200">{subtitle}</p>}
      </div>
    </div>
  )
}
