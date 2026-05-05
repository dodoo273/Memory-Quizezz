"use client"

import Link from "next/link"
import Image from "next/image"

interface GameForSmartLogoProps {
    className?: string
    imageClassName?: string
}

export function GameForSmartLogo({ className = "", imageClassName = "" }: GameForSmartLogoProps) {
    return (
        <Link href="https://gameforsmart.com/" className={`block ${className}`}>
            <Image
                src="/images/gameforsmartlogo.webp"
                alt="GameForSmart Logo"
                width={240}
                height={72}
                className={`h-12 sm:h-16 md:h-20 w-auto cursor-pointer hover:opacity-80 transition-opacity ${imageClassName}`}
                priority
                draggable={false}
            />
        </Link>
    )
}


