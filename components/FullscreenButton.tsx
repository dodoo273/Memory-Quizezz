"use client"

import { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { Maximize2, Minimize2 } from "lucide-react"

interface FullscreenButtonProps {
    position?: "bottom-right" | "top-right" | "bottom-left" | "top-left"
    offsetX?: number
    offsetY?: number
    showTooltip?: boolean
    tooltipText?: {
        enter: string
        exit: string
    }
}

export function FullscreenButton({
    position = "bottom-right",
    offsetX = 24,
    offsetY = 24,
    showTooltip = true,
    tooltipText = { enter: "FULLSCREEN", exit: "EXIT FULLSCREEN" }
}: FullscreenButtonProps) {
    const [isFullscreen, setIsFullscreen] = useState(false)
    const [showTooltipState, setShowTooltipState] = useState(false)
    const [mounted, setMounted] = useState(false)

    useEffect(() => {
        setMounted(true)

        const handleFullscreenChange = () => {
            const isFullscreenActive = !!(
                document.fullscreenElement ||
                (document as any).webkitFullscreenElement ||
                (document as any).mozFullScreenElement ||
                (document as any).msFullscreenElement
            )
            setIsFullscreen(isFullscreenActive)
        }

        document.addEventListener('fullscreenchange', handleFullscreenChange)
        document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
        document.addEventListener('mozfullscreenchange', handleFullscreenChange)
        document.addEventListener('MSFullscreenChange', handleFullscreenChange)

        return () => {
            document.removeEventListener('fullscreenchange', handleFullscreenChange)
            document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
            document.removeEventListener('mozfullscreenchange', handleFullscreenChange)
            document.removeEventListener('MSFullscreenChange', handleFullscreenChange)
        }
    }, [])

    const toggleFullscreen = async () => {
        try {
            const doc = document.documentElement as any
            const isFullscreenActive = !!(
                document.fullscreenElement ||
                doc.webkitFullscreenElement ||
                doc.mozFullScreenElement ||
                doc.msFullscreenElement
            )

            if (!isFullscreenActive) {
                if (doc.requestFullscreen) {
                    await doc.requestFullscreen()
                } else if (doc.webkitRequestFullscreen) {
                    doc.webkitRequestFullscreen()
                } else if (doc.mozRequestFullScreen) {
                    doc.mozRequestFullScreen()
                } else if (doc.msRequestFullscreen) {
                    doc.msRequestFullscreen()
                }
            } else {
                if (document.exitFullscreen) {
                    await document.exitFullscreen()
                } else if ((document as any).webkitExitFullscreen) {
                    (document as any).webkitExitFullscreen()
                } else if ((document as any).mozCancelFullScreen) {
                    (document as any).mozCancelFullScreen()
                } else if ((document as any).msExitFullscreen) {
                    (document as any).msExitFullscreen()
                }
            }
        } catch (error) {
            console.error('Error toggling fullscreen:', error)
        }
    }

    const getPositionClass = () => {
        switch (position) {
            case "bottom-right": return { bottom: offsetY, right: offsetX }
            case "top-right": return { top: offsetY, right: offsetX }
            case "bottom-left": return { bottom: offsetY, left: offsetX }
            case "top-left": return { top: offsetY, left: offsetX }
            default: return { bottom: offsetY, right: offsetX }
        }
    }

    if (!mounted) return null

    return createPortal(
        <div
            className="fixed z-[99999]"
            style={getPositionClass()}
        >
            <div className="relative group">
                <button
                    onClick={toggleFullscreen}
                    onMouseEnter={() => setShowTooltipState(true)}
                    onMouseLeave={() => setShowTooltipState(false)}
                    className="w-12 h-12 md:w-14 md:h-14 flex items-center justify-center transition-all hover:scale-110 active:scale-95"
                    style={{
                        background: '#3b82f6',
                        border: '3px solid black',
                        borderRadius: '0px',
                        boxShadow: `3px 3px 0px black, inset -2px -2px 0px rgba(0,0,0,0.2)`,
                        imageRendering: 'pixelated',
                    }}
                    aria-label={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
                >
                    {isFullscreen ? (
                        <Minimize2 className="w-5 h-5 md:w-6 md:h-6 text-white" />
                    ) : (
                        <Maximize2 className="w-5 h-5 md:w-6 md:h-6 text-white" />
                    )}
                </button>

                {showTooltip && showTooltipState && (
                    <div className={`absolute bottom-full mb-2 left-1/2 -translate-x-1/2 whitespace-nowrap ${position.includes('left') ? 'left-auto right-0' : ''}`}>
                        <div className="relative bg-gradient-to-br from-purple-600 to-blue-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg border-2 border-black shadow-lg">
                            {isFullscreen ? tooltipText.exit : tooltipText.enter}
                            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-black"></div>
                        </div>
                    </div>
                )}
            </div>
        </div>,
        document.body
    )
}