"use client"

import { Play, Server } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { GameForSmartLogo } from "@/components/branding/logos"
import { PixelBackgroundElements } from "@/components/layout/pixel-background-elements"
import { FallingPixelCards } from "@/components/layout/falling-pixel-cards"

export default function HomePage() {
  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      {/* Header Left Logo */}
      <div className="absolute top-4 left-4 sm:top-6 sm:left-6 md:top-8 md:left-8 z-50">
        <GameForSmartLogo />
      </div>

      {/* Pixel Grid Background */}
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>

      {/* Retro Scanlines */}
      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      {/* Animated Background Elements */}
      <div className="absolute inset-0 overflow-hidden">
        <PixelBackgroundElements />
        <FallingPixelCards />
      </div>

      <div className="relative z-10 container mx-auto px-4 py-4 sm:py-8 min-h-screen flex flex-col justify-center">
        {/* Main Title */}
        <div className="text-center mb-8 sm:mb-16">
          <div className="mb-4 sm:mb-6">
            <div className="inline-block">
              <Image
                src="/images/memoryquizv4.webp"
                alt="MEMORY QUIZ"
                width={500}
                height={200}
                className="h-auto w-auto object-contain animate-smooth-bounce"
                style={{
                  filter: 'contrast(1.2) brightness(1.1) drop-shadow(0 0 8px rgba(255,255,255,0.5)) drop-shadow(0 4px 12px rgba(0,0,0,0.6))',
                  width: 'min(85vw, 500px)',
                  maxWidth: '500px',
                  imageRendering: 'crisp-edges',
                }}
                draggable={false}
                priority
              />
            </div>
          </div>

          <div className="flex justify-center mb-6 sm:mb-12">
            <div className="inline-flex bg-black/30 border-2 border-white/40 rounded-xl px-6 sm:px-10 py-3 sm:py-5 pixel-description backdrop-blur-sm">
              <p
                className="text-sm sm:text-lg md:text-xl lg:text-2xl text-white font-bold whitespace-nowrap tracking-tight pixel-font"
                style={{
                  textShadow: '0 0 10px rgba(255,255,255,0.5), 0 2px 4px rgba(0,0,0,0.8)'
                }}
              >
                UJI INGATANMU!
              </p>
            </div>
          </div>
        </div>

        {/* Buttons: BUAT (Host) & GABUNG (Join) */}
        <div className="flex flex-row gap-4 sm:gap-8 max-w-6xl mx-auto pixel-buttons-container px-4">
          <Link href="/select-quiz" className="flex-1 min-w-0">
            <div className="relative pixel-button-container">
              <div className="absolute inset-0 bg-gradient-to-br from-green-600 to-emerald-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <button className="relative w-full h-14 sm:h-20 lg:h-24 bg-gradient-to-br from-green-500 to-emerald-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-black text-base sm:text-2xl lg:text-3xl pixel-button-host transform hover:scale-105 transition-all duration-300 px-3 sm:px-6">
                <div className="flex items-center justify-center gap-2 sm:gap-4">
                  <div className="hidden sm:flex w-6 h-6 sm:w-8 sm:h-8 bg-black rounded border-2 border-white items-center justify-center">
                    <Server className="w-3 h-3 sm:w-5 sm:h-5 text-white" />
                  </div>
                  <span className="text-xs sm:text-lg lg:text-xl font-bold pixel-font">BUAT</span>
                </div>
              </button>
            </div>
          </Link>

          <Link href="/join" className="flex-1 min-w-0">
            <div className="relative pixel-button-container">
              <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
              <button className="relative w-full h-14 sm:h-20 lg:h-24 bg-gradient-to-br from-blue-500 to-purple-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-white text-base sm:text-2xl lg:text-3xl pixel-button-join transform hover:scale-105 transition-all duration-300 px-3 sm:px-6">
                <div className="flex items-center justify-center gap-2 sm:gap-4">
                  <div className="hidden sm:flex w-6 h-6 sm:w-8 sm:h-8 bg-white rounded border-2 border-black items-center justify-center">
                    <Play className="w-3 h-3 sm:w-5 sm:h-5 text-black" />
                  </div>
                  <span className="text-xs sm:text-lg lg:text-xl font-bold pixel-font">GABUNG</span>
                </div>
              </button>
            </div>
          </Link>
        </div>
      </div>
    </div>
  )
}
