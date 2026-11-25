"use client"

import Image from "next/image"

const CARDS = [
  { src: "/memogame/cat.webp", alt: "Cat", left: "10%", delay: "0s", duration: "12s" },
  { src: "/memogame/cow.webp", alt: "Cow", left: "25%", delay: "3s", duration: "14s" },
  { src: "/memogame/fox.webp", alt: "Fox", left: "45%", delay: "1.5s", duration: "11s" },
  { src: "/memogame/koala.webp", alt: "Koala", left: "65%", delay: "4s", duration: "13s" },
  { src: "/memogame/penguin.webp", alt: "Penguin", left: "80%", delay: "2s", duration: "15s" },
  { src: "/memogame/whale.webp", alt: "Whale", left: "92%", delay: "5s", duration: "12.5s" },
]

export function FallingPixelCards() {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {CARDS.map((card, idx) => (
        <div
          key={idx}
          className="absolute -top-20 opacity-25 animate-falling"
          style={{
            left: card.left,
            animationDelay: card.delay,
            animationDuration: card.duration,
          }}
        >
          <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-lg border-2 border-white/40 bg-black/40 p-2 shadow-lg backdrop-blur-xs">
            <Image
              src={card.src}
              alt={card.alt}
              width={64}
              height={64}
              className="w-full h-full object-contain"
              draggable={false}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

