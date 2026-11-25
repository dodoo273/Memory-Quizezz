"use client"

import { Trophy } from "lucide-react"

const bg = { background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }

export function ResultErrorScreen({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="min-h-screen relative overflow-hidden" style={bg}>
      <div className="relative z-10 flex items-center justify-center min-h-screen px-4">
        <div className="bg-linear-to-br from-red-500/20 to-orange-500/20 border-2 border-white/30 rounded-lg p-8 text-center max-w-md">
          <div className="w-16 h-16 bg-red-400 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-white text-2xl">⚠️</span>
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Terjadi Kesalahan</h2>
          <p className="text-red-200 mb-4">{error}</p>
          <button
            onClick={onRetry}
            className="bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 border-2 border-white/30 rounded-lg px-6 py-3 text-white font-bold transition-all duration-300"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    </div>
  )
}

export function ResultLoadingScreen() {
  return (
    <div className="min-h-screen relative overflow-hidden" style={bg}>
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>
      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>
      <div className="relative z-10 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-12 h-12 bg-linear-to-r from-blue-400 to-purple-400 rounded-lg border-2 border-white shadow-xl flex items-center justify-center pixel-brain mb-4 mx-auto animate-pulse">
            <Trophy className="w-6 h-6 text-white" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Memuat Hasil...</h2>
          <p className="text-sm text-blue-200">Menghitung skor</p>
        </div>
      </div>
    </div>
  )
}

export function ResultNotFoundScreen() {
  return (
    <div className="min-h-screen relative overflow-hidden" style={bg}>
      <div className="relative z-10 flex items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-xl font-bold text-white mb-2">Hasil tidak ditemukan</h2>
          <p className="text-sm text-red-200">Mengarahkan ke halaman utama...</p>
        </div>
      </div>
    </div>
  )
}
