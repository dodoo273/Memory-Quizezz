"use client"

import Link from "next/link"
import Image from "next/image"

interface MemoryQuizLogoProps {
    className?: string
    imageClassName?: string
    href?: string
}

export function MemoryQuizLogo({ className = "", imageClassName = "", href = "/" }: MemoryQuizLogoProps) {
    return (
        <Link href={href} className={`inline-block ${className}`}>
            <Image
                src="/images/memoryquizv4.webp"
                alt="Memory Quiz Logo"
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