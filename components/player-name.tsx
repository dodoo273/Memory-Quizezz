'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'

interface PlayerNameProps {
  name: string
  /** Fullname yang dipakai untuk tooltip (opsional). Jika tidak ada, tooltip pakai `name`. */
  fullname?: string
  className?: string
  uppercase?: boolean
  maxLength?: number
  /** Jika true, current player → maxLength = 15. Jika false, player lain → maxLength = 45 */
  isCurrentPlayer?: boolean
}

export function PlayerName({
  name,
  fullname,
  className = '',
  uppercase = true,
  maxLength,
  isCurrentPlayer = false
}: PlayerNameProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [isTruncated, setIsTruncated] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const timerRef = useRef<number | null>(null)
  const isMobile = useRef(false)

  // Deteksi mobile
  useEffect(() => {
    const checkMobile = () => {
      isMobile.current = window.innerWidth < 768
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  // Tentukan maxLength berdasarkan isCurrentPlayer
  const effectiveMaxLength = isCurrentPlayer ? 15 : (maxLength || 45)
  const isStaticallyTruncated = effectiveMaxLength && name.length > effectiveMaxLength

  // Cek apakah nama perlu di-truncate (untuk dynamic truncation tanpa maxLength)
  useEffect(() => {
    if (effectiveMaxLength) return

    const el = ref.current
    if (!el) return

    const check = () => {
      const truncated = el.scrollWidth > el.clientWidth + 1
      setIsTruncated(truncated)
    }

    check()

    let ro: ResizeObserver | null = null
    try {
      ro = new ResizeObserver(check)
      ro.observe(el)
      if (el.parentElement) ro.observe(el.parentElement)
    } catch (e) {
      window.addEventListener('resize', check)
    }

    return () => {
      if (ro) ro.disconnect()
      window.removeEventListener('resize', check)
    }
  }, [name, effectiveMaxLength])

  // Cleanup timer
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  // Fungsi untuk menutup tooltip
  const closeTooltip = () => {
    setIsOpen(false)
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  // Handler untuk mobile (tap) - SATU TAP LANGSUNG MUNCUL
  const handleTap = (e: React.TouchEvent | React.MouseEvent) => {
    // Only handle taps on mobile devices
    if (!isMobile.current) return

    e.stopPropagation()

    if (isOpen) {
      // Jika sudah terbuka, tutup
      closeTooltip()
      return
    }

    // Buka tooltip dan set timer 2.5 detik untuk auto close
    setIsOpen(true)
    if (timerRef.current) {
      clearTimeout(timerRef.current)
    }
    timerRef.current = window.setTimeout(() => {
      closeTooltip()
    }, 2500)
  }

  // Handler untuk desktop (hover)
  const handleMouseEnter = () => {
    if (!isMobile.current) {
      setIsOpen(true)
    }
  }

  const handleMouseLeave = () => {
    if (!isMobile.current) {
      closeTooltip()
    }
  }

  // Handler untuk klik di luar tooltip
  useEffect(() => {
    if (!isOpen) return

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      // If click/tap is on the trigger element, ignore
      if (ref.current && ref.current.contains(target)) {
        return
      }

      // On mobile, ignore taps inside the tooltip content (portal),
      // so tapping the tooltip itself doesn't immediately close it.
      if (isMobile.current) {
        const contentEls = document.querySelectorAll('[data-slot="tooltip-content"]')
        for (const el of contentEls) {
          if (el.contains(target)) return
        }
      }

      closeTooltip()
    }

    document.addEventListener('click', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)

    return () => {
      document.removeEventListener('click', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [isOpen])

  const displayString = isStaticallyTruncated ? name.slice(0, effectiveMaxLength) + '...' : name
  const display = uppercase ? displayString.toUpperCase() : displayString

  const shouldShowTooltip = isStaticallyTruncated || isTruncated

  if (!shouldShowTooltip) {
    return (
      <div ref={ref} className={`truncate min-w-0 ${className}`}>
        {display}
      </div>
    )
  }

  return (
    <Tooltip open={isOpen} onOpenChange={(open) => {
      if (!open) closeTooltip()
    }}>
      <TooltipTrigger asChild>
        <div
          ref={ref}
          tabIndex={0}
          className={`truncate min-w-0 outline-none cursor-help ${className}`}
          onClick={handleTap}
          // onClick handles mobile tap (single tap opens tooltip)
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          {display}
        </div>
      </TooltipTrigger>
      <TooltipContent
        sideOffset={4}
        className="bg-black border-2 border-white text-white text-[10px] sm:text-xs font-bold px-3 py-1.5 rounded-none shadow-[4px_4px_0px_rgba(0,0,0,1)] pixel-font z-[9999]"
      >
        <div className="text-sm font-bold text-white break-words max-w-[250px] text-center">
          {uppercase ? (fullname || name).toUpperCase() : (fullname || name)}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}

export default PlayerName