'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'

interface PlayerNameProps {
  name: string
  /** Fullname yang dipakai untuk tooltip (opsional). Jika tidak ada, tooltip pakai `name`. */
  fullname?: string
  className?: string
  uppercase?: boolean
}

export function PlayerName({
  name,
  fullname,
  className = '',
  uppercase = true
}: PlayerNameProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [isTruncated, setIsTruncated] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [isMobileMode, setIsMobileMode] = useState(false)
  const timerRef = useRef<number | null>(null)
  const isMobile = useRef(false)

  // Deteksi mobile
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth < 768
      isMobile.current = mobile
      setIsMobileMode(mobile)
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  // Cek apakah nama perlu di-truncate (untuk dynamic truncation)
  useEffect(() => {
    const el = ref.current
    if (!el) return

    const check = () => {
      // scrollWidth is the total width including overflow
      // clientWidth is the visible width
      const truncated = el.scrollWidth > el.clientWidth + 1 // +1 for safety margin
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
  }, [name, className])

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

  // Handler untuk klik di luar tooltip (Hanya untuk mode terkontrol di mobile)
  useEffect(() => {
    if (!isOpen || !isMobileMode) return

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      // If click/tap is on the trigger element, ignore
      if (ref.current && ref.current.contains(target)) {
        return
      }

      // On mobile, ignore taps inside the tooltip content (portal),
      // so tapping the tooltip itself doesn't immediately close it.
      const contentEls = document.querySelectorAll('[data-slot="tooltip-content"]')
      for (const el of contentEls) {
        if (el.contains(target)) return
      }

      closeTooltip()
    }

    document.addEventListener('click', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)

    return () => {
      document.removeEventListener('click', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [isOpen, isMobileMode])

  const display = uppercase ? name.toUpperCase() : name

  const shouldShowTooltip = isTruncated

  if (!shouldShowTooltip) {
    return (
      <div ref={ref} dir="auto" className={`truncate min-w-0 ${className}`}>
        {display}
      </div>
    )
  }

  const tooltipProps = isMobileMode
    ? { open: isOpen, onOpenChange: (open: boolean) => { if (!open) closeTooltip() } }
    : {}

  return (
    <Tooltip {...tooltipProps}>
      <TooltipTrigger asChild>
        <div
          ref={ref}
          tabIndex={0}
          dir="auto"
          className={`truncate min-w-0 outline-none cursor-help ${className}`}
          onClick={isMobileMode ? handleTap : undefined}
        >
          {display}
        </div>
      </TooltipTrigger>
      <TooltipContent
        sideOffset={4}
        dir="auto"
        className="bg-black border-2 border-white text-white text-[10px] sm:text-xs font-bold px-3 py-1.5 rounded-none shadow-[4px_4px_0px_rgba(0,0,0,1)] pixel-font z-[9999]"
      >
        <div className="text-sm font-bold text-white break-words max-w-[250px] text-center" dir="auto">
          {uppercase ? (fullname || name).toUpperCase() : (fullname || name)}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}

export default PlayerName