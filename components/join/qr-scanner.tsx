"use client"

import { useState, useEffect, useRef } from "react"
import { Html5Qrcode } from "html5-qrcode"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"

interface QRScannerProps {
  onScan: (data: string) => void
  onClose: () => void
}

/** Phone / tablet — prefer kamera belakang */
function isMobileDevice(): boolean {
  if (typeof navigator === "undefined") return false
  const ua = navigator.userAgent
  const coarsePointer = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)")?.matches
  const touch = typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 1
  const small = typeof window !== "undefined" && window.innerWidth < 900
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return true
  if (coarsePointer && touch && small) return true
  return false
}



/** Biarkan browser commit layout agar #qr-reader punya ukuran sebelum start scanner */
function waitForLayout(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve())
    })
  })
}

export function QRScanner({ onScan, onClose }: QRScannerProps) {
  const [error, setError] = useState<string>("")
  /** null = loading, true = camera running, false = error */
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)
  const scannerRef = useRef<Html5Qrcode | null>(null)
  const isStoppingRef = useRef<boolean>(false)
  const onScanRef = useRef(onScan)
  const qrCodeRegionId = "qr-reader"

  useEffect(() => {
    onScanRef.current = onScan
  }, [onScan])

  const cleanupScanner = async () => {
    if (isStoppingRef.current) return

    if (scannerRef.current) {
      isStoppingRef.current = true
      try {
        const scanner = scannerRef.current
        try {
          await scanner.stop()
          scanner.clear()
        } catch (stopErr: unknown) {
          try {
            scanner.clear()
          } catch {
            // ignore
          }
          const msg = stopErr instanceof Error ? stopErr.message : String(stopErr)
          if (!msg.includes("not scanning") && !msg.includes("already stopped")) {
            console.warn("Error stopping scanner:", stopErr)
          }
        }
      } catch (err) {
        console.warn("Error during scanner cleanup:", err)
      } finally {
        scannerRef.current = null
        isStoppingRef.current = false
      }
    }
  }

  useEffect(() => {
    let cancelled = false

    const initScanner = async () => {
      setHasPermission(null)
      setError("")

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          if (!cancelled) {
            setHasPermission(false)
            setError("Camera not supported on this browser.")
          }
          return
        }

        await cleanupScanner()
        if (cancelled) return

        await waitForLayout()
        if (cancelled) return

        const html5QrCode = new Html5Qrcode(qrCodeRegionId, {
          verbose: false,
          formatsToSupport: undefined
        })
        scannerRef.current = html5QrCode

        if (cancelled) {
          await cleanupScanner()
          return
        }

        const mobile = isMobileDevice()
        const primaryConfig = mobile ? { facingMode: "environment" } : { facingMode: "user" }
        const secondaryConfig = mobile ? { facingMode: "user" } : { facingMode: "environment" }

        const startScanner = async (config: any) => {
          return html5QrCode.start(
            config,
            {
              fps: 15,
              qrbox: (viewfinderWidth, viewfinderHeight) => {
                const minEdge = Math.min(viewfinderWidth, viewfinderHeight)
                const size = Math.floor(Math.min(280, minEdge * 0.75))
                return { width: size, height: size }
              },
              aspectRatio: 1
            },
            (decodedText) => {
              if (!isStoppingRef.current) {
                onScanRef.current(decodedText)
              }
            },
            () => {
              /* scan frame — abaikan */
            }
          )
        }

        try {
          await startScanner(primaryConfig)
        } catch (firstErr) {
          console.warn("[QR Scanner] Primary configuration failed, trying secondary configuration:", firstErr)
          if (cancelled) {
            await cleanupScanner()
            return
          }
          try {
            await startScanner(secondaryConfig)
          } catch (secondErr) {
            console.warn("[QR Scanner] Secondary configuration failed, trying devices query:", secondErr)
            if (cancelled) {
              await cleanupScanner()
              return
            }
            // Get available cameras list and try the first back camera, otherwise first camera
            const devices = await Html5Qrcode.getCameras().catch(() => [])
            if (devices && devices.length > 0) {
              const backCamera = devices.find(d => /back|rear|environment/i.test(d.label))
              const targetCameraId = backCamera ? backCamera.id : devices[0].id
              await startScanner(targetCameraId)
            } else {
              throw new Error("NO_CAMERA")
            }
          }
        }

        if (cancelled) {
          await cleanupScanner()
          return
        }

        setHasPermission(true)
        setError("")
      } catch (err: unknown) {
        console.error("Camera / QR scanner error:", err)
        await cleanupScanner()
        if (cancelled) return
        setHasPermission(false)
        if (err instanceof Error && err.message === "NO_CAMERA") {
          setError("No camera found or none could be opened. Try USB webcam or check browser permissions.")
        } else if (err instanceof DOMException) {
          if (err.name === "NotAllowedError") {
            setError("Camera access denied. Allow camera for this site (address bar icon) and try again.")
          } else if (err.name === "NotFoundError") {
            setError("No camera found on this device.")
          } else if (err.name === "NotReadableError") {
            setError("Camera is busy or cannot be opened. Close other apps using the camera.")
          } else {
            setError(err.message || "Could not start camera.")
          }
        } else {
          setError(err instanceof Error ? err.message : "Failed to start QR scanner.")
        }
      }
    }

    void initScanner()

    return () => {
      cancelled = true
      void cleanupScanner()
    }
  }, [])

  const handleClose = async () => {
    await cleanupScanner()
    setTimeout(() => {
      onClose()
    }, 100)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in"
      style={{
        background: "linear-gradient(135deg, rgba(17, 24, 39, 0.98), rgba(31, 41, 55, 0.98), rgba(55, 65, 81, 0.98))",
        backdropFilter: "blur(16px)"
      }}
    >
      <div className="relative w-full max-w-lg animate-fade-in-up">
        <Button
          onClick={handleClose}
          variant="ghost"
          size="icon"
          className="absolute -top-14 right-0 z-10 bg-gradient-to-br from-white to-gray-100 hover:from-white hover:to-white border-2 border-gray-200 rounded-full shadow-2xl text-gray-700 hover:text-gray-900 hover:scale-110 hover:rotate-90 transition-all duration-300 h-11 w-11"
        >
          <X className="h-5 w-5" strokeWidth={2.5} />
        </Button>

        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-gray-900/90 via-gray-800/90 to-gray-900/90 backdrop-blur-xl border-2 border-white/20 shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
          <div className="absolute inset-0 overflow-hidden">
            <div
              className="absolute -top-1/2 -left-1/2 w-full h-full bg-gradient-to-br from-blue-500/10 via-transparent to-purple-500/10 animate-spin"
              style={{ animationDuration: "20s" }}
            />
          </div>

          <div className="relative px-6 py-5 bg-gradient-to-r from-blue-600/30 via-purple-600/30 to-pink-600/30 backdrop-blur-md border-b border-white/10">
            <div className="flex items-center justify-center gap-3">
              <div className="relative">
                <div className="absolute inset-0 bg-blue-400 rounded-full blur-md opacity-50 animate-pulse" />
                <div className="relative w-2.5 h-2.5 rounded-full bg-blue-400" />
              </div>
              <h3 className="text-lg font-bold text-white tracking-wide">Scan QR Code</h3>
              <div className="relative">
                <div
                  className="absolute inset-0 bg-purple-400 rounded-full blur-md opacity-50 animate-pulse"
                  style={{ animationDelay: "0.5s" }}
                />
                <div className="relative w-2.5 h-2.5 rounded-full bg-purple-400" />
              </div>
            </div>
            <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
          </div>

          <div className="relative w-full bg-gradient-to-b from-black via-gray-950 to-black">
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-blue-500/5 via-transparent to-purple-500/5" />

            {/*
              Kotak 1:1: ukuran viewfinder = lebar kartu; video di-crop cover jika stream tetap landscape.
              Penting: region scanner punya ukuran nyata sebelum start (bukan display:none).
            */}
            <div
              id={qrCodeRegionId}
              className="relative z-10 aspect-square w-full overflow-hidden [&_canvas]:!h-full [&_canvas]:!w-full [&_canvas]:!object-cover [&_video]:!h-full [&_video]:!w-full [&_video]:!object-cover"
            />

            {hasPermission === null && (
              <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
                <div className="text-center space-y-5 pointer-events-auto bg-black/50 rounded-2xl px-6 py-8 mx-4">
                  <div className="relative inline-block">
                    <div className="absolute inset-0 rounded-full border-4 border-blue-400/30 animate-ping" />
                    <div className="absolute inset-0 rounded-full border-4 border-purple-400/30 animate-ping" style={{ animationDelay: "0.3s" }} />
                    <div className="relative w-20 h-20 rounded-full border-[5px] border-transparent border-t-blue-500 border-r-purple-500 animate-spin shadow-lg shadow-blue-500/50" />
                  </div>
                  <div className="space-y-2">
                    <p className="font-semibold text-white text-base">Starting camera</p>
                    <p className="text-xs text-gray-400">
                      {isMobileDevice() ? "Using back camera when available" : "Using built-in / front camera when available"}
                    </p>
                    <p className="text-xs text-gray-500">Allow access if the browser asks</p>
                  </div>
                </div>
              </div>
            )}

            {hasPermission === false && (
              <div className="absolute inset-0 flex items-center justify-center p-8 z-20 bg-black/70">
                <div className="text-center space-y-6 max-w-sm">
                  <div className="relative inline-block">
                    <div className="absolute inset-0 bg-red-500/30 rounded-full blur-3xl animate-pulse" />
                    <div className="relative w-24 h-24 bg-gradient-to-br from-red-500 via-red-600 to-red-700 rounded-full flex items-center justify-center shadow-2xl border-4 border-red-400/30">
                      <X className="h-12 w-12 text-white drop-shadow-lg" strokeWidth={3} />
                    </div>
                  </div>
                  <div className="space-y-3">
                    <p className="font-bold text-white text-xl">Camera issue</p>
                    <p className="text-sm text-gray-300 leading-relaxed px-4">{error}</p>
                  </div>
                  <div className="flex gap-3 justify-center flex-wrap">
                    <Button
                      onClick={() => window.location.reload()}
                      className="bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 text-white border-2 border-white/30 rounded-full font-bold px-6 py-2"
                    >
                      Try Again
                    </Button>
                    <Button
                      onClick={handleClose}
                      className="bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white border-2 border-red-400/50 rounded-full font-bold px-6 py-2"
                    >
                      Close
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="relative h-1.5 bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 overflow-hidden">
            <div
              className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-shimmer"
              style={{ animationDuration: "2s" }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
