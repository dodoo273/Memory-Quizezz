import { Target } from "lucide-react"

export function MemoryCompletedScreen() {
  return (
    <div className="max-w-md mx-auto text-center animate-fade-in-up min-h-[70vh] flex flex-col items-center justify-center">
      <div className="relative inline-block mb-6">
        <div className="absolute inset-0 bg-yellow-400 blur-xl opacity-50 animate-pulse"></div>
        <div className="w-24 h-24 bg-linear-to-br from-yellow-300 to-orange-500 rounded-2xl flex items-center justify-center border-4 border-white shadow-2xl relative z-10 mx-auto rotate-3">
          <Target className="w-12 h-12 text-white animate-bounce" />
        </div>
      </div>
      <h2 className="text-4xl font-black text-white mb-2 drop-shadow-[0_4px_0_rgba(0,0,0,0.5)] tracking-wider">
        TERBUKA!
      </h2>
      <div className="flex flex-col items-center gap-2">
        <div className="bg-blue-500/20 text-blue-100 px-4 py-2 rounded-lg border border-blue-400/30 backdrop-blur-sm">
          <p className="font-bold">Kembali ke kuis...</p>
        </div>
        <div className="flex gap-1 mt-4">
          <div className="w-3 h-3 bg-white animate-bounce" style={{ animationDelay: '0s' }}></div>
          <div className="w-3 h-3 bg-white animate-bounce" style={{ animationDelay: '0.1s' }}></div>
          <div className="w-3 h-3 bg-white animate-bounce" style={{ animationDelay: '0.2s' }}></div>
        </div>
      </div>
    </div>
  )
}
