'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'

interface PlayerNameProps {
  name: string
  className?: string
  uppercase?: boolean
}

export function PlayerName({ name, className = '', uppercase = true }: PlayerNameProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [isTruncated, setIsTruncated] = useState(false)

  useEffect(() => {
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
  }, [name])

  const display = uppercase ? name.toUpperCase() : name

  if (isTruncated) {
    return (
      <Tooltip>
        <TooltipTrigger>
          <div ref={ref} className={`truncate min-w-0 ${className}`}>
            {display}
          </div>
        </TooltipTrigger>
        <TooltipContent sideOffset={4}>
          <div className="text-sm">{name}</div>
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
