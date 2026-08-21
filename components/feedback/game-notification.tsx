"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { UserX, DoorOpen } from "lucide-react"
import { useTranslation } from "react-i18next"

interface GameNotificationProps {
  isOpen: boolean
  type: "kicked" | "host-ended"
  duration?: number
}

export function GameNotification({
  isOpen,
  type,
  duration = 5000
}: GameNotificationProps) {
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
      const showTimer = setTimeout(() => setIsVisible(true), 10)
      const hideTimer = setTimeout(() => setIsVisible(false), duration)
      const unmountTimer = setTimeout(() => setShouldRender(false), duration + 300)
      return () => {
        clearTimeout(showTimer)
        clearTimeout(hideTimer)
        clearTimeout(unmountTimer)
      }
    }
  }, [isOpen, duration])

  if (!shouldRender || !mounted) return null

  const isKicked = type === "kicked"

  const toastElement = (
    <div
      className={`
        fixed top-6 left-1/2 -translate-x-1/2
        z-[99999] pointer-events-auto
        transition-all duration-300 ease-out
        ${isVisible ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-10"}
      `}
    >
      <div className={`
        flex items-center gap-3
        ${isKicked
          ? "bg-gradient-to-r from-red-600 to-red-700"
          : "bg-gradient-to-r from-orange-500 to-amber-600"
        }
        border-2 border-black rounded-lg
        shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]
        px-4 py-3 sm:px-5 sm:py-3.5
        min-w-[280px] max-w-[90vw] sm:max-w-md
      `}>
        <div className="shrink-0">
          {isKicked
            ? <UserX className="h-5 w-5 text-white" />
            : <DoorOpen className="h-5 w-5 text-white" />
          }
        </div>
        <div className="flex-1">
          <p className="text-white font-bold text-xs sm:text-sm pixel-font leading-tight">
            {isKicked
              ? t("waitingRoom.kickedMessage")
              : t("waitingRoom.hostEndedMessage")
            }
          </p>
        </div>
      </div>
    </div>
  )

  return createPortal(toastElement, document.body)
}
