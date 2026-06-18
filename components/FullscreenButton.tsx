"use client"

import { useState, useEffect, type CSSProperties } from "react"
import { createPortal } from "react-dom"
import { Maximize2, Minimize2 } from "lucide-react"

interface FullscreenButtonProps {
    position?: "bottom-right" | "top-right" | "bottom-left" | "top-left"
    offsetX?: number
    offsetY?: number
    /** z-index portal wrapper; keep below overlays like PWA banner when needed */
    zIndex?: number
    className?: string
    style?: CSSProperties
}

export function FullscreenButton({
    position = "bottom-right",
    offsetX = 16,
    offsetY = 16,
    zIndex = 20,
    className = "hidden lg:block",
    style
}: FullscreenButtonProps) {
    const [isFullscreen, setIsFullscreen] = useState(false)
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
            className={`fixed pointer-events-auto ${className ?? ''}`}
            style={{ ...getPositionClass(), zIndex, ...style }}
        >
            <button
                onClick={toggleFullscreen}
                className="
                    w-8 h-8 
                    sm:w-10 sm:h-10 
                    md:w-12 md:h-12 
                    lg:w-14 lg:h-14 
                    flex items-center justify-center 
                    transition-all hover:scale-110 active:scale-95
                    focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300
                "
                style={{
                    background: '#3b82f6',
                    border: '2px solid black',
                    borderRadius: '0px',
                    boxShadow: `2px 2px 0px black, 0 12px 30px rgba(0,0,0,0.35), inset -1px -1px 0px rgba(0,0,0,0.2)`,
                    // make it pop on top of translucent/blur backgrounds
                    backdropFilter: 'none',
                    WebkitBackdropFilter: 'none',
                    position: 'relative',
                }}
                aria-label={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
            >
                {isFullscreen ? (
                    <Minimize2 className="
                        w-3 h-3 
                        sm:w-4 sm:h-4 
                        md:w-5 md:h-5 
                        lg:w-6 lg:h-6 
                        text-white
                    " />
                ) : (
                    <Maximize2 className="
                        w-3 h-3 
                        sm:w-4 sm:h-4 
                        md:w-5 md:h-5 
                        lg:w-6 lg:h-6 
                        text-white
                    " />
                )}
            </button>
        </div>,
        document.body
    )
}