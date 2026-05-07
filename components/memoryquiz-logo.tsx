"use client"

import Link from "next/link"
import Image from "next/image"

interface MemoryQuizLogoProps {
    className?: string
    imageClassName?: string
    href?: string  // optional, bisa ke home atau back
}

export function MemoryQuizLogo({ className = "", imageClassName = "", href = "/" }: MemoryQuizLogoProps) {
    return (
        <Link href={href} className={`block ${className}`}>
            <Image
                src="/images/memoryquizv4.webp"
                alt="Memory Quiz Logo"
                width={240}
                height={72}
                className={`h-12 sm:h-16 md:h-20 w-auto cursor-pointer hover:opacity-80 transition-opacity ${imageClassName}`}
                priority
                draggable={false}
            />
        </Link>
    )
}