"use client"

import Link from "next/link"
import Image from "next/image"

export interface GameForSmartLogoProps {
  className?: string
  imageClassName?: string
}

export function GameForSmartLogo({ className = "", imageClassName = "" }: GameForSmartLogoProps) {
  return (
    <Image
      src="/images/gameforsmartlogo.webp"
      alt="GameForSmart Logo"
      width={240}
      height={72}
      className={`w-auto h-8 sm:h-12 md:h-14 lg:h-16 cursor-pointer ${imageClassName}`}
      priority
      draggable={false}
    />
  )
}

export interface MemoryQuizLogoProps {
  className?: string
  imageClassName?: string
  href?: string
  noLink?: boolean
}

export function MemoryQuizLogo({
  className = "",
  imageClassName = "",
  href = "/",
  noLink = false,
}: MemoryQuizLogoProps) {
  const image = (
    <Image
      src="/images/memoryquizv4.webp"
      alt="Memory Quiz Logo"
      width={240}
      height={72}
      className={`w-auto h-8 sm:h-12 md:h-14 lg:h-16 ${
        noLink ? "cursor-default" : "cursor-pointer hover:opacity-80"
      } transition-opacity ${imageClassName}`}
      priority
      draggable={false}
    />
  )

  if (noLink) {
    return <div className={`inline-block ${className}`}>{image}</div>
  }

  return (
    <Link href={href} className={`inline-block ${className}`}>
      {image}
    </Link>
  )
}

