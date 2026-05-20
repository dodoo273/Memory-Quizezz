"use client"

import { MemoryQuizLogo } from "@/components/memoryquiz-logo"

interface MobilePageHeaderProps {
    noLink?: boolean
}

/**
 * Mobile header that displays MemoryQuizLogo centered at the top
 * Only visible on mobile screens (hidden on md and above)
 * Used on all pages except homepage
 */
export function MobilePageHeader({ noLink = false }: MobilePageHeaderProps) {
    return (
        <div className="flex md:hidden w-full  justify-center pt-4 pb-4">
            <MemoryQuizLogo noLink={noLink} className="h-10 w-10" />
        </div>
    )
}
