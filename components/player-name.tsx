'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'

interface PlayerNameProps {
  name: string
  className?: string
  uppercase?: boolean
  maxLength?: number
}

export function PlayerName({ name, className = '', uppercase = true, maxLength }: PlayerNameProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [isTruncated, setIsTruncated] = useState(false)

  const isStaticallyTruncated = maxLength !== undefined && name.length > maxLength

  useEffect(() => {
    if (maxLength !== undefined) return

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
  }, [name, maxLength])

  const displayString = isStaticallyTruncated ? name.slice(0, maxLength) + '...' : name
  const display = uppercase ? displayString.toUpperCase() : displayString

  const shouldShowTooltip = isStaticallyTruncated || isTruncated

  const [isOpen, setIsOpen] = useState(false)
  const isTouch = useRef(false)

  useEffect(() => {
    let timer: NodeJS.Timeout
    // Only auto-close if it was opened via touch
    if (isOpen && isTouch.current) {
      timer = setTimeout(() => {
        setIsOpen(false)
        isTouch.current = false
      }, 2500)
    }
    return () => clearTimeout(timer)
  }, [isOpen])

  if (shouldShowTooltip) {
    return (
      <Tooltip 
        open={isOpen} 
        onOpenChange={(open) => {
          if (isTouch.current && !open) return; // Prevent Radix from closing it via mouseleave on touch
          setIsOpen(open);
        }}
      >
        <TooltipTrigger asChild>
          <div 
            ref={ref} 
            tabIndex={0} 
            className={`truncate min-w-0 outline-none cursor-help ${className}`}
            onTouchStart={() => {
              isTouch.current = true;
            }}
            onClick={(e) => {
              if (isTouch.current) {
                setIsOpen(true);
              }
              e.stopPropagation();
            }}
          >
            {display}
          </div>
        </TooltipTrigger>
        <TooltipContent 
          sideOffset={4}
          onPointerDownOutside={() => {
            setIsOpen(false);
            isTouch.current = false;
          }}
        >
          <div className="text-sm font-bold text-white break-words">{uppercase ? name.toUpperCase() : name}</div>
        </TooltipContent>
      </Tooltip>
    )
  }

  return (
    <div ref={ref} className={`truncate min-w-0 ${className}`}>
      {display}
    </div>
  )
}

export default PlayerName
