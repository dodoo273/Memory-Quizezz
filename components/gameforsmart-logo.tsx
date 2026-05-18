"use client"

import Link from "next/link"
import Image from "next/image"

interface GameForSmartLogoProps {
    className?: string
    imageClassName?: string
}

export function GameForSmartLogo({ className = "", imageClassName = "" }: GameForSmartLogoProps) {
    return (
        <Link
            href="https://gameforsmart.com/"
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-block ${className}`}
        >
            <Image
                src="/images/gameforsmartlogo.webp"
                alt="GameForSmart Logo"
                width={240}
                height={72}
                className={`
                    w-auto 
                    h-8 
                    sm:h-12 
                    md:h-14 
                    lg:h-16 
                    cursor-pointer 
                    hover:opacity-80 
                    transition-opacity 
                    ${imageClassName}
                `}
                priority
                draggable={false}
            />
        </Link>
    )
}