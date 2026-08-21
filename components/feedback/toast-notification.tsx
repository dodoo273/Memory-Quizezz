"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { X, CheckCircle, UsersIcon, AlertTriangle } from "lucide-react"
import { useTranslation } from "react-i18next"

interface ToastNotificationProps {
    isOpen: boolean
    onClose: () => void
    type: "friend" | "group" | "error"
    name: string
    count?: number
    duration?: number
}

export function ToastNotification({
    isOpen,
    onClose,
    type,
    name,
    count,
    duration = 3000
}: ToastNotificationProps) {
    const { t } = useTranslation()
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
                setTimeout(onClose, 300)
            }, duration)
            return () => clearTimeout(timer)
        }
    }, [isOpen, duration, onClose])

    if (!isVisible || !mounted) return null

    const getIcon = () => {
        if (type === "friend") {
            return <CheckCircle className="h-5 w-5 text-white" />
        }
        if (type === "group") {
            return <UsersIcon className="h-5 w-5 text-white" />
        }
        return <AlertTriangle className="h-5 w-5 text-white" />
    }

    const getBgColor = () => {
        if (type === "error") {
            return "from-yellow-500 to-orange-500"
        }
        return "from-green-600 to-emerald-600"
    }

    const getMessage = () => {
        if (type === "friend") {
            return t('toast.inviteFriend', { name: name || 'Friend' })
        }
        if (type === "group" && count !== undefined && count > 0) {
            return t('toast.inviteGroup', { name: name || 'Group', count })
        }
        if (type === "error") {
            return t('toast.noMembersToInvite', { name: name || 'Group' })
        }
        return t('toast.inviteGroup', { name: name || 'Group' })
    }

    const toastElement = (
        <div
            className={`
                fixed top-6 left-1/2 -translate-x-1/2 
                z-99999 pointer-events-auto
                transition-all duration-300 ease-out
                ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-10'}
            `}
        >
            <div className={`
                flex items-center gap-3 
                bg-linear-to-r ${getBgColor()}
                border-2 border-black rounded-lg 
                shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]
                px-4 py-3 sm:px-5 sm:py-3.5
                min-w-70 max-w-[90vw] sm:max-w-md
            `}>
                <div className="shrink-0">
                    {getIcon()}
                </div>
                <div className="flex-1">
                    <p className="text-white font-bold text-xs sm:text-sm pixel-font leading-tight">
                        {getMessage()}
                    </p>
                </div>
                <button
                    onClick={() => {
                        setIsVisible(false)
                        setTimeout(onClose, 300)
                    }}
                    className="shrink-0 text-white/70 hover:text-white transition-colors"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>
        </div>
    )

    return createPortal(toastElement, document.body)
}