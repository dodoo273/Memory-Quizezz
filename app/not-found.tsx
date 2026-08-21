"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useTranslation } from "react-i18next"
import { Home, ArrowLeft, SearchX, HelpCircle } from "lucide-react"
import { MemoryQuizLogo } from "@/components/branding/memoryquiz-logo"
import { GameForSmartLogo } from "@/components/branding/gameforsmart-logo"
import { Button } from "@/components/ui/button"

export default function NotFound() {
  const router = useRouter()
  const { t } = useTranslation()

  return (
    <div className="min-h-screen bg-[#1a1a2e] text-white flex flex-col items-center justify-between p-4 sm:p-6 overflow-hidden relative select-none">
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-amber-500/10 via-purple-600/5 to-transparent blur-3xl pointer-events-none" />

      {/* Decorative floating memory card backdrops */}
      <div className="absolute -top-12 -left-12 w-40 h-56 rounded-2xl bg-gradient-to-br from-amber-500/10 to-purple-600/10 border border-white/5 transform -rotate-12 blur-sm pointer-events-none hidden sm:block" />
      <div className="absolute -bottom-16 -right-12 w-48 h-64 rounded-2xl bg-gradient-to-br from-purple-500/10 to-indigo-600/10 border border-white/5 transform rotate-12 blur-sm pointer-events-none hidden sm:block" />
      <div className="absolute top-1/4 -right-16 w-36 h-48 rounded-2xl bg-gradient-to-br from-pink-500/10 to-amber-500/10 border border-white/5 transform -rotate-45 blur-sm pointer-events-none hidden md:block" />

      {/* Header section with Logos */}
      <header className="w-full max-w-5xl flex items-center justify-between pt-2 pb-6 z-10">
        <MemoryQuizLogo />
        <GameForSmartLogo className="h-6 sm:h-8 w-auto opacity-90" />
      </header>

      {/* Main Content Area */}
      <main className="w-full max-w-lg mx-auto flex flex-col items-center justify-center text-center my-auto z-10">
        
        {/* Memory Card Visual Feature (404 Cards) */}
        <div className="relative flex items-center justify-center my-6 gap-3 sm:gap-4">
          
          {/* Card 1: 404 Left Card */}
          <div className="w-28 sm:w-36 h-40 sm:h-48 rounded-2xl bg-gradient-to-b from-amber-500/20 via-purple-950/60 to-slate-900 border-2 border-amber-500/40 shadow-[0_0_30px_rgba(245,158,11,0.2)] flex flex-col items-center justify-between p-3 transform -rotate-6 transition-transform hover:rotate-0 duration-300">
            <div className="w-full flex justify-between items-center text-amber-400/60 text-xs font-mono">
              <span>404</span>
              <HelpCircle className="w-3.5 h-3.5" />
            </div>
            <div className="my-auto flex flex-col items-center">
              <span className="text-4xl sm:text-5xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 drop-shadow-md">
                404
              </span>
            </div>
            <div className="w-full flex justify-between items-center text-amber-400/60 text-xs font-mono transform rotate-180">
              <span>404</span>
              <HelpCircle className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Card 2: Question Mark Right Card */}
          <div className="w-28 sm:w-36 h-40 sm:h-48 rounded-2xl bg-gradient-to-b from-purple-500/20 via-slate-900 to-purple-950/60 border-2 border-purple-500/40 shadow-[0_0_30px_rgba(168,85,247,0.2)] flex flex-col items-center justify-between p-3 transform rotate-6 transition-transform hover:rotate-0 duration-300">
            <div className="w-full flex justify-between items-center text-purple-400/60 text-xs font-mono">
              <SearchX className="w-3.5 h-3.5" />
              <span>?</span>
            </div>
            <div className="my-auto flex flex-col items-center">
              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-purple-500/20 border border-purple-400/30 flex items-center justify-center shadow-inner">
                <SearchX className="w-7 h-7 sm:w-9 sm:h-9 text-purple-300 animate-pulse" />
              </div>
            </div>
            <div className="w-full flex justify-between items-center text-purple-400/60 text-xs font-mono transform rotate-180">
              <SearchX className="w-3.5 h-3.5" />
              <span>?</span>
            </div>
          </div>
        </div>

        {/* Badge */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold uppercase tracking-widest mb-3">
          <span>{t("notFound.badge", "ERROR 404")}</span>
        </div>

        {/* Title */}
        <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight mb-3">
          {t("notFound.title", "Kartu Tidak Ditemukan!")}
        </h1>

        {/* Description */}
        <p className="text-sm sm:text-base text-slate-300 max-w-md mb-8 leading-relaxed">
          {t(
            "notFound.description",
            "Ups! Kartu lokasi yang kamu cari sepertinya terbalik atau hilang dari dek permainan."
          )}
        </p>

        {/* Actions */}
        <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button
            asChild
            variant="outline"
            className="w-full sm:w-auto h-12 px-6 bg-slate-900/80 hover:bg-slate-800 text-slate-200 border-purple-500/30 hover:border-purple-400/60 font-semibold rounded-xl transition-all hover:scale-105 active:scale-95 flex items-center justify-center gap-2"
          >
            <Link href="/">
              <Home className="w-5 h-5 text-amber-400" />
              <span>{t("notFound.backHome", "Kembali ke Beranda")}</span>
            </Link>
          </Button>

          <Button
            onClick={() => router.back()}
            variant="ghost"
            className="w-full sm:w-auto h-12 px-5 text-slate-400 hover:text-white hover:bg-white/5 font-medium rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t("notFound.goBack", "Halaman Sebelumnya")}</span>
          </Button>
        </div>
      </main>

      {/* Footer copyright note */}
      <footer className="w-full py-4 text-center text-xs text-slate-500 z-10">
        MemoryQuiz &copy; {new Date().getFullYear()} — GameForSmart
      </footer>
    </div>
  )
}
