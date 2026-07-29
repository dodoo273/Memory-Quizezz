"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { UserX } from "lucide-react"
import { useTranslation } from "react-i18next"

interface KickedNotificationProps {
  isOpen: boolean
  duration?: number
}

export function KickedNotification({
  isOpen,
  duration = 5000
}: KickedNotificationProps) {
  const { t } = useTranslation()
  const [isVisible, setIsVisible] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [shouldRender, setShouldRender] = useState(false)

  useEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [])

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true)
      // small tick to let the element mount before transitioning in
      const showTimer = setTimeout(() => setIsVisible(true), 10)
      const hideTimer = setTimeout(() => setIsVisible(false), duration)
      // remove from DOM after fade-out animation (300ms)
      const unmountTimer = setTimeout(() => setShouldRender(false), duration + 300)
      return () => {
        clearTimeout(showTimer)
        clearTimeout(hideTimer)
        clearTimeout(unmountTimer)
      }
    }
  }, [isOpen, duration])

  if (!shouldRender || !mounted) return null

  const toastElement = (
    <div
      className={`
        fixed top-6 left-1/2 -translate-x-1/2 
        z-[99999] pointer-events-auto
        transition-all duration-300 ease-out
        ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-10'}
      `}
    >
      <div className="
        flex items-center gap-3 
        bg-gradient-to-r from-red-600 to-red-700
        border-2 border-black rounded-lg 
        shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]
        px-4 py-3 sm:px-5 sm:py-3.5
        min-w-[280px] max-w-[90vw] sm:max-w-md
      ">
        <div className="shrink-0">
          <UserX className="h-5 w-5 text-white" />
        </div>
        <div className="flex-1">
          <p className="text-white font-bold text-xs sm:text-sm pixel-font leading-tight">
            {t('waitingRoom.kickedMessage')}
          </p>
        </div>
      </div>
    </div>
  )

  return createPortal(toastElement, document.body)
}
