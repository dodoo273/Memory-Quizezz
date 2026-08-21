"use client"

import { useState, useEffect, useRef } from "react"
import ReCAPTCHA from "react-google-recaptcha"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ArrowLeft, LogIn, Eye, EyeOff, Mail, Lock, Brain, AlertCircle } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/contexts/AuthContext"
import Image from "next/image"
import { PageCornerLogos } from "@/components/layout/page-corner-logos"
import { MemoryQuizLogo } from "@/components/branding/memoryquiz-logo"
import { useTranslation } from "react-i18next"

export default function LoginPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const { user } = useAuth()
  const isAuthenticated = !!user
  const [formData, setFormData] = useState({
    email: "",
    password: ""
  })
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [errors, setErrors] = useState<{ [key: string]: string }>({})
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null)
  const recaptchaRef = useRef<ReCAPTCHA | null>(null)

  // Handle error parameters from URL
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search)
    const error = urlParams.get('error')

    if (error === 'auth_failed') {
      setErrors({ general: t('login.authFailed') || "Authentication failed. Please try again." })
    }
  }, [t])

  // Redirect on successful authentication (e.g. email/password login)
  useEffect(() => {
    if (isAuthenticated) {
      if (typeof window !== 'undefined') {
        const pendingRedirect = sessionStorage.getItem('pendingRedirect')
        if (pendingRedirect) {
          sessionStorage.removeItem('pendingRedirect')
          window.location.href = pendingRedirect
          return
        }
      }
      router.push('/')
    }
  }, [isAuthenticated, router])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ""
      }))
    }
  }

  const validateForm = () => {
    const newErrors: { [key: string]: string } = {}

    if (!formData.email) {
      newErrors.email = t('login.emailRequired') || "Email or Username is required"
    }

    if (!formData.password) {
      newErrors.password = t('login.passwordRequired') || "Password is required"
    } else if (formData.password.length < 6) {
      newErrors.password = t('login.passwordMinLength') || "Password must be at least 6 characters"
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!validateForm()) {
      return
    }

    if (!recaptchaToken) {
      setErrors({ general: t('login.recaptchaRequired') })
      return
    }

    const verifyRes = await fetch("/api/verify-recaptcha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: recaptchaToken }),
    })

    const verifyData = await verifyRes.json()

    if (!verifyData.success) {
      setErrors({ general: t('login.recaptchaFailed') })
      recaptchaRef.current?.reset()
      setRecaptchaToken(null)
      return
    }

    setIsLoading(true)

    try {
      let emailToUse = formData.email

      // Check if input is likely a username (not an email)
      const isEmail = /\S+@\S+\.\S+/.test(formData.email)

      if (!isEmail) {
        // Look up email by username in profiles table
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('email')
          .eq('username', formData.email)
          .single()

        if (profileError || !profile) {
          console.error("Username lookup error:", profileError)
          setErrors({ general: t('login.usernameNotFound') || "Username not found!" })
          setIsLoading(false)
          return
        }
        emailToUse = profile.email
      } else {
        // Look up profile by email first to verify if the account exists
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('email')
          .eq('email', formData.email)
          .single()

        if (profileError || !profile) {
          console.error("Email lookup error:", profileError)
          setErrors({ general: t('login.usernameNotFound') || "Username not found!" })
          setIsLoading(false)
          return
        }
        emailToUse = profile.email
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailToUse,
        password: formData.password,
        options: { captchaToken: recaptchaToken },
      })

      if (error) {
        console.error("Login error:", error)
        setErrors({ general: t('login.incorrectPassword') || "Incorrect password!" })
      } else if (data.user) {
        // Successfully logged in, redirect will happen via useEffect
      }
    } catch (error) {
      console.error("Login error:", error)
      setErrors({ general: t('login.incorrectPassword') || "Incorrect password!" })
    } finally {
      setIsLoading(false)
      recaptchaRef.current?.reset()
      setRecaptchaToken(null)
    }
  }

  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true)

    try {
      // 1. Deteksi Environment Origin saat ini
      const currentOrigin = window.location.origin

      // 2. Cek parameter redirect dan room dari URL atau sessionStorage (Logika Asli Anda)
      const urlParams = new URLSearchParams(window.location.search)
      let redirectPath = urlParams.get('redirect')
      let roomCode = urlParams.get('room')

      if (typeof window !== 'undefined') {
        const pending = sessionStorage.getItem('pendingRedirect')
        if (pending) {
          try {
            const redirectUrlObj = new URL(pending, window.location.origin)
            redirectPath = redirectUrlObj.pathname
            roomCode = redirectUrlObj.searchParams.get('room')
          } catch (e) {
            if (pending.startsWith('/join')) {
              redirectPath = '/join'
              const match = pending.match(/[?&]room=([^&]+)/)
              if (match) {
                roomCode = match[1]
              }
            }
          }
        }
      }

      // 3. Bangun path tujuan internal di dalam subdomain ini
      let internalRedirectPath = '/'
      if (redirectPath) {
        internalRedirectPath = redirectPath
        // Jika ada room code, lampirkan kembali ke path-nya
        if (roomCode && !internalRedirectPath.includes('room=')) {
          const joiner = internalRedirectPath.includes('?') ? '&' : '?'
          internalRedirectPath = `${internalRedirectPath}${joiner}room=${roomCode}`
        }
      } else if (roomCode) {
        // Fallback jika hanya ada room code tanpa redirect path khusus
        internalRedirectPath = `/join?room=${roomCode}`
      }

      // 4. Gabungkan origin subdomain saat ini dengan path internalnya
      // Contoh: "https://spacequiz.gameforsmart.com/join?room=XYZ123"
      const finalDestination = `${currentOrigin}${internalRedirectPath}`

      // 5. Titipkan ke domain utama lewat query param 'origin'
      const shareableCallbackUrl = `https://gameforsmart.com/auth/callback?origin=${encodeURIComponent(finalDestination)}`

      // 6. Lempar ke Google lewat pintu utama resmi yang diizinkan Kong & GoTrue
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: shareableCallbackUrl, // Menggunakan URL dinamis pembawa catatan origin
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      })

      if (error) throw error
    } catch (err: any) {
      console.error('Google login failed:', err)
      // Sesuaikan dengan state error Anda jika ada, misal: setError(err.message)
      setIsGoogleLoading(false)
    }
  }

  return (
    <div className="min-h-screen relative overflow-hidden" style={{ background: 'linear-gradient(45deg, #1a1a2e, #16213e, #0f3460, #533483)' }}>
      {/* Pixel Grid Background */}
      <div className="absolute inset-0 opacity-20">
        <div className="pixel-grid"></div>
      </div>

      {/* Retro Scanlines */}
      <div className="absolute inset-0 opacity-10">
        <div className="scanlines"></div>
      </div>

      {/* Floating Pixel Elements */}
      <div className="absolute inset-0 overflow-hidden">
        <PixelBackgroundElements />
      </div>

      <div className="relative z-10 container mx-auto px-4 py-4 sm:py-8 min-h-screen flex flex-col justify-center">
        {/* Header */}
        <PageCornerLogos zIndex="z-50" />

        {/* Login Form */}
        <div className="max-w-md mx-auto w-full">
          <div className="relative pixel-button-container">
            <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
            <div className="relative bg-gradient-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6 sm:p-8">
              <div className="flex justify-center mb-6">
                <span className="text-white text-2xl font-bold drop-shadow-[2px_2px_0px_rgba(0,0,0,0.5)]">
                  {t('menu.login')}
                </span>
              </div>

              {errors.general && (
                <div className="mb-5 bg-linear-to-r from-[#e1234a] to-[#b01633] border-2 border-black px-6 py-3 rounded-2xl flex items-center justify-center text-center shadow-[3px_3px_0px_rgba(0,0,0,1)] transition-all duration-300">
                  <p className="text-white text-[11px] sm:text-xs font-bold leading-relaxed tracking-widest pixel-font uppercase">
                    {errors.general}
                  </p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Google Login Button */}
                <div className="pb-4">
                  <div className="relative pixel-button-container">
                    <div className="absolute inset-0 bg-gradient-to-br from-red-600 to-orange-600 rounded-2xl transform rotate-1 pixel-button-shadow"></div>
                    <Button
                      type="button"
                      onClick={handleGoogleLogin}
                      disabled={isGoogleLoading}
                      aria-label="Sign in with Google"
                      className="group relative w-full h-12 sm:h-14 rounded-2xl bg-gradient-to-r from-[#ff512f] via-[#ff7043] to-[#dd2476] text-white border-2 sm:border-4 border-black shadow-[0_10px_30px_-5px_rgba(255,112,67,0.65)] hover:shadow-[0_18px_40px_-8px_rgba(221,36,118,0.75)] transition-all duration-300 pixel-button-host focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none disabled:filter disabled:grayscale-[30%] disabled:brightness-75 disabled:pointer-events-none overflow-hidden"
                    >
                      <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(255,255,255,0.25),rgba(255,255,255,0)_45%)]" />
                      <div className="relative flex items-center justify-center gap-3 sm:gap-4">
                        <span className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/95 text-black shadow-inner ring-1 ring-black/10 group-hover:scale-105 transition-transform">
                          <svg className="w-4 h-4 sm:w-5 sm:h-5" viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="#EA4335" d="M12 11.9v3.84h5.39c-.24 1.23-1.62 3.6-5.39 3.6-3.25 0-5.9-2.7-5.9-6.04S8.75 7.26 12 7.26c1.85 0 3.09.79 3.79 1.47l2.58-2.49C17.06 4.8 14.76 3.9 12 3.9 6.96 3.9 2.9 7.96 2.9 13s4.06 9.1 9.1 9.1c5.25 0 8.7-3.68 8.7-8.86 0-.6-.06-1-.13-1.44H12z" />
                            <path fill="#4285F4" d="M3.53 8.97l3.16 2.32C7.41 9.1 9.49 7.26 12 7.26c1.85 0 3.09.79 3.79 1.47l2.58-2.49C17.06 4.8 14.76 3.9 12 3.9 8.48 3.9 5.42 5.89 3.53 8.97z" />
                            <path fill="#FBBC05" d="M12 22.1c2.94 0 5.42-.97 7.23-2.65l-3.43-2.67c-.93.63-2.13 1.07-3.8 1.07-3.03 0-5.59-2.04-6.51-4.81l-3.19 2.46C4.26 19.44 7.83 22.1 12 22.1z" />
                            <path fill="#34A853" d="M5.69 13.04c-.21-.63-.32-1.3-.32-2 0-.7.11-1.37.32-2L2.5 6.58C1.79 8 1.4 9.57 1.4 11.26s.39 3.26 1.1 4.68l3.19-2.9z" />
                          </svg>
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold tracking-tight drop-shadow-[0_1px_0_rgba(0,0,0,0.35)] pixel-font">
                          {t('login.signInWithGoogle')}
                        </span>
                      </div>
                    </Button>
                  </div>
                </div>

                {/* Divider */}
                <div className="flex items-center gap-4 pb-4">
                  <div className="flex-1 h-px bg-white/30"></div>
                  <span className="text-white/70 font-bold text-[10px] pixel-font">{t('login.or')}</span>
                  <div className="flex-1 h-px bg-white/30"></div>
                </div>

                {/* Email Field */}
                <div className="space-y-2">
                  <div className="relative">
                    <div className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 sm:w-6 sm:h-6 bg-green-500 border border-black rounded flex items-center justify-center">
                      <Mail className="h-3 w-3 sm:h-4 sm:w-4 text-white" />
                    </div>
                    <Input
                      type="text"
                      name="email"
                      placeholder={t('login.emailPlaceholder')}
                      value={formData.email}
                      onChange={handleInputChange}
                      className={`pl-10 sm:pl-12 h-10 sm:h-12 bg-white border-2 border-black rounded-none shadow-lg font-mono text-sm sm:text-base text-black placeholder:text-gray-400 placeholder:text-[8px] sm:placeholder:text-[10px] placeholder:pixel-font focus:border-blue-600 ${errors.email ? 'border-red-500' : ''
                        }`}
                    />
                  </div>
                  {errors.email && (
                    <p className="text-yellow-300 text-xs font-bold pixel-font drop-shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.85)]">{errors.email}</p>
                  )}
                </div>

                {/* Password Field */}
                <div className="space-y-2">
                  <div className="relative">
                    <div className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 sm:w-6 sm:h-6 bg-red-500 border border-black rounded flex items-center justify-center">
                      <Lock className="h-3 w-3 sm:h-4 sm:w-4 text-white" />
                    </div>
                    <Input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder={t('login.passwordPlaceholder')}
                      value={formData.password}
                      onChange={handleInputChange}
                      className={`pl-10 sm:pl-12 pr-10 sm:pr-12 h-10 sm:h-12 bg-white border-2 border-black rounded-none shadow-lg font-mono text-sm sm:text-base text-black placeholder:text-gray-400 placeholder:text-[8px] sm:placeholder:text-[10px] placeholder:pixel-font focus:border-blue-600 ${errors.password ? 'border-red-500' : ''
                        }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="
                        absolute 
                        right-2 sm:right-3 
                        top-1/2 
                        -translate-y-1/2
                        w-6 h-6 
                        sm:w-7 sm:h-7 
                        md:w-8 md:h-8
                        flex 
                        items-center 
                        justify-center 
                        transition-all 
                        duration-200
                        active:scale-95
                    "
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-3 w-3 sm:h-3.5 sm:w-3.5 md:h-4 md:w-4 text-black" />
                      ) : (
                        <Eye className="h-3 w-3 sm:h-3.5 sm:w-3.5 md:h-4 md:w-4 text-black" />
                      )}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-yellow-300 text-xs font-bold pixel-font drop-shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.85)]">{errors.password}</p>
                  )}
                </div>

                {/* reCAPTCHA */}
                <div className="flex justify-center pt-2">
                  <ReCAPTCHA
                    ref={recaptchaRef}
                    sitekey={process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || ""}
                    onChange={(token) => setRecaptchaToken(token)}
                    theme="dark"
                  />
                </div>

                {/* Login Button */}
                <div className="pt-4">
                  <div className="relative pixel-button-container">
                    <div className="absolute inset-0 bg-gradient-to-br from-green-600 to-emerald-600 rounded-lg transform rotate-1 pixel-button-shadow"></div>
                    <Button
                      type="submit"
                      disabled={isLoading}
                      className="relative w-full h-12 sm:h-14 bg-gradient-to-br from-green-500 to-emerald-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-white text-lg sm:text-xl pixel-button-host transform hover:scale-105 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none disabled:filter disabled:grayscale-[30%] disabled:brightness-75 disabled:pointer-events-none"
                    >
                      <div className="flex items-center justify-center gap-2 sm:gap-4">
                        <span className="text-sm sm:text-base font-bold pixel-font">{t('menu.login')}</span>
                      </div>
                    </Button>
                  </div>

                  {/* Register Link */}
                  <div className="text-center pt-4">
                    <p className="text-white text-[10px] pixel-font">
                      {t('login.noAccount')}{" "}
                      <a
                        href="https://app.gameforsmart.com/register"
                        className="text-cyan-400 hover:text-cyan-300 font-bold hover:underline transition-colors"
                      >
                        {t('login.register')}
                      </a>
                    </p>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function PixelBackgroundElements() {
  const pixels = [
    { id: 1, color: 'bg-red-500', size: 'w-2 h-2', delay: '0s', duration: '3s', x: '10%', y: '20%' },
    { id: 2, color: 'bg-blue-500', size: 'w-3 h-3', delay: '1s', duration: '4s', x: '80%', y: '30%' },
    { id: 3, color: 'bg-green-500', size: 'w-2 h-2', delay: '2s', duration: '3.5s', x: '20%', y: '70%' },
    { id: 4, color: 'bg-yellow-500', size: 'w-4 h-4', delay: '0.5s', duration: '5s', x: '70%', y: '10%' },
    { id: 5, color: 'bg-purple-500', size: 'w-2 h-2', delay: '1.5s', duration: '4.5s', x: '50%', y: '80%' },
    { id: 6, color: 'bg-pink-500', size: 'w-3 h-3', delay: '2.5s', duration: '3s', x: '30%', y: '50%' },
    { id: 7, color: 'bg-cyan-500', size: 'w-2 h-2', delay: '0.8s', duration: '4s', x: '90%', y: '60%' },
    { id: 8, color: 'bg-orange-500', size: 'w-3 h-3', delay: '1.8s', duration: '3.8s', x: '15%', y: '40%' },
    { id: 9, color: 'bg-lime-500', size: 'w-2 h-2', delay: '2.2s', duration: '4.2s', x: '60%', y: '25%' },
    { id: 10, color: 'bg-indigo-500', size: 'w-4 h-4', delay: '0.3s', duration: '5.5s', x: '85%', y: '75%' },
  ]

  return (
    <>
      {pixels.map((pixel) => (
        <div
          key={pixel.id}
          className={`absolute ${pixel.color} ${pixel.size} pixel-float`}
          style={{
            left: pixel.x,
            top: pixel.y,
            animationDelay: pixel.delay,
            animationDuration: pixel.duration,
          }}
        />
      ))}

      {/* Floating Pixel Blocks */}
      <div className="absolute top-20 left-10 w-16 h-16 bg-gradient-to-br from-blue-400 to-purple-400 opacity-30 pixel-block-float">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute top-40 right-20 w-12 h-12 bg-gradient-to-br from-green-400 to-cyan-400 opacity-40 pixel-block-float-delayed">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute bottom-32 left-1/4 w-20 h-20 bg-gradient-to-br from-red-400 to-pink-400 opacity-35 pixel-block-float-slow">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
      <div className="absolute bottom-20 right-1/3 w-14 h-14 bg-gradient-to-br from-yellow-400 to-orange-400 opacity-45 pixel-block-float-delayed-slow">
        <div className="w-full h-full border-2 border-white/50"></div>
      </div>
    </>
  )
}