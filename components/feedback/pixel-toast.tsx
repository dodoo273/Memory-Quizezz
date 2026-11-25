"use client"

import { useState, useEffect, ReactNode } from "react"
import { createPortal } from "react-dom"
import { X, UserX, DoorOpen, CheckCircle, UsersIcon, AlertTriangle } from "lucide-react"

export interface PixelToastProps {
  isOpen: boolean
  onClose?: () => void
  type?: "kicked" | "host-ended" | "friend" | "group" | "error" | "success"
  message?: string
  name?: string
  count?: number
  duration?: number
}

export function PixelToast({
  isOpen,
  onClose,
  type = "success",
  message,
  name,
  count,
  duration = 3000,
}: PixelToastProps) {
  const [isVisible, setIsVisible] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [])

  useEffect(() => {
    if (isOpen) {
      setIsVisible(true)
      const timer = setTimeout(() => {
        setIsVisible(false)
        onClose?.()
      }, duration)
      return () => clearTimeout(timer)
    }
  }, [isOpen, duration, onClose])

  if (!isVisible || !mounted) return null

  const getIcon = (): ReactNode => {
    switch (type) {
      case "kicked": return <UserX className="h-5 w-5 text-white" />
      case "host-ended": return <DoorOpen className="h-5 w-5 text-white" />
      case "friend": return <CheckCircle className="h-5 w-5 text-white" />
      case "group": return <UsersIcon className="h-5 w-5 text-white" />
      case "error": return <AlertTriangle className="h-5 w-5 text-white" />
      default: return <CheckCircle className="h-5 w-5 text-white" />
    }
  }

  const getBgColor = () => {
    switch (type) {
      case "kicked": return "from-red-600 to-red-700"
      case "host-ended": return "from-orange-500 to-amber-600"
      case "error": return "from-yellow-500 to-orange-500"
      default: return "from-green-600 to-emerald-600"
    }
  }

  const getDisplayMessage = () => {
    if (message) return message
    const targetName = name || "Teman"
    if (type === "kicked") return "Anda telah dikeluarkan dari permainan"
    if (type === "host-ended") return "Host telah mengakhiri sesi permainan"
    if (type === "friend") return `Undangan dikirim ke ${targetName} !!`
    if (type === "group" && count !== undefined && count > 0) return `${count} undangan dikirim ke ${targetName} !!`
    if (type === "error") return `Tidak dapat mengundang ${targetName} - hanya Anda sebagai owner`
    return `Operasi berhasil!`
  }

  const toastElement = (
    <div
      className={`fixed top-6 left-1/2 -translate-x-1/2 z-[99999] pointer-events-auto transition-all duration-300 ease-out ${
        isVisible ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-10"
      }`}
    >
      <div
        className={`flex items-center gap-3 bg-linear-to-r ${getBgColor()} border-2 border-black rounded-lg shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] px-4 py-3 sm:px-5 sm:py-3.5 min-w-[280px] max-w-[90vw] sm:max-w-md`}
      >
        <div className="shrink-0">{getIcon()}</div>
        <div className="flex-1">
          <p className="text-white font-bold text-xs sm:text-sm pixel-font leading-tight">
            {getDisplayMessage()}
          </p>
        </div>
        {onClose && (
          <button
            onClick={() => {
              setIsVisible(false)
              setTimeout(onClose, 300)
            }}
            className="shrink-0 text-white/70 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  )

  return createPortal(toastElement, document.body)
}

export function GameNotification(props: { isOpen: boolean; type: "kicked" | "host-ended"; duration?: number }) {
  return <PixelToast {...props} />
}

export function ToastNotification(props: {
  isOpen: boolean
  onClose: () => void
  type: "friend" | "group" | "error"
  name: string
  count?: number
  duration?: number
}) {
  return <PixelToast {...props} />
}

