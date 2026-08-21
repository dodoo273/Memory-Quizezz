'use client'

import React, { useEffect, useRef, useState } from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { cn } from '@/lib/utils'

interface PlayerNameProps {
  name: string
  /** Fullname untuk tooltip (opsional). Jika tidak ada, pakai `name`. */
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
  const [isMobile, setIsMobile] = useState(false)
  const timerRef = useRef<number | null>(null)

  // Deteksi mobile
  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // Cek truncation — ref selalu stabil karena trigger selalu di-render
  useEffect(() => {
    const el = ref.current
    if (!el) return

    const check = () => {
      setIsTruncated(el.scrollWidth > el.clientWidth + 1)
    }

    check()

    let ro: ResizeObserver | null = null
    try {
      ro = new ResizeObserver(check)
      ro.observe(el)
      if (el.parentElement) ro.observe(el.parentElement)
    } catch {
      window.addEventListener('resize', check)
    }

    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', check)
    }
  }, [name, className])

  // Cleanup timer
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const closeTooltip = () => {
    setIsOpen(false)
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  // Mobile: tap untuk buka, auto-close 2.5 detik
  const handleTap = (e: React.MouseEvent) => {
    if (!isTruncated) return
    e.stopPropagation()
    if (isOpen) {
      closeTooltip()
      return
    }
    setIsOpen(true)
    timerRef.current = window.setTimeout(closeTooltip, 2500)
  }

  // Tutup saat tap di luar (mobile only)
  useEffect(() => {
    if (!isOpen || !isMobile) return

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (ref.current?.contains(target)) return
      // Jangan tutup jika user tap di dalam tooltip content
      const portals = document.querySelectorAll('[data-radix-popper-content-wrapper]')
      for (const p of portals) {
        if (p.contains(target)) return
      }
      closeTooltip()
    }

    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
    }
  }, [isOpen, isMobile])

  const display = uppercase ? name.toUpperCase() : name

  // Desktop: uncontrolled (Radix handle hover native)
  // Mobile: controlled via isOpen state
  const openProps = isMobile ? { open: isTruncated ? isOpen : false } : {}

  return (
    <TooltipPrimitive.Provider delayDuration={0}>
      <TooltipPrimitive.Root {...openProps}>
        <TooltipPrimitive.Trigger asChild>
          {/* Selalu render elemen yang sama agar ref stabil */}
          <div
            ref={ref}
            dir="auto"
            tabIndex={isTruncated ? 0 : undefined}
            className={cn(
              'truncate min-w-0',
              isTruncated ? 'cursor-help outline-none' : '',
              className
            )}
            onClick={isMobile ? handleTap : undefined}
          >
            {display}
          </div>
        </TooltipPrimitive.Trigger>

        {/* Hanya render portal jika nama benar-benar terpotong */}
        {isTruncated && (
          <TooltipPrimitive.Portal>
            <TooltipPrimitive.Content
              sideOffset={4}
              dir="auto"
              className="bg-black border-2 border-white text-white text-xs font-bold px-3 py-1.5 rounded-none shadow-[4px_4px_0px_rgba(0,0,0,1)] pixel-font z-[9999] max-w-[250px] break-words text-center animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
            >
              <div dir="auto">
                {uppercase ? (fullname || name).toUpperCase() : (fullname || name)}
              </div>
              <TooltipPrimitive.Arrow className="fill-black" />
            </TooltipPrimitive.Content>
          </TooltipPrimitive.Portal>
        )}
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

export default PlayerName