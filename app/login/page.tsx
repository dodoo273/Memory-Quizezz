"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Eye, EyeOff, Lock, User } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { GameBackground } from "@/components/layout/game-background"
import { PageCornerLogos, pageCornerLogoContentPadding } from "@/components/layout/page-corner-logos"
import { sanitizeRedirectPath } from "@/components/auth/auth-guard"

/** Resolve username → email via profiles table, then sign in */
async function signInWithIdentifier(identifier: string, password: string) {
  const isEmail = identifier.includes("@")

  if (isEmail) {
    return supabase.auth.signInWithPassword({ email: identifier.trim(), password })
  }

  // Username → lookup email from profiles
  const { data: profile, error: lookupError } = await supabase
    .from("profiles")
    .select("email")
    .eq("username", identifier.trim())
    .maybeSingle()

  if (lookupError || !profile?.email) {
    return { data: { user: null, session: null }, error: { message: "Username tidak ditemukan." } }
  }

  return supabase.auth.signInWithPassword({ email: profile.email, password })
}

function LoginFormContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    const clean = identifier.trim()
    if (!clean) { setError("Email atau username wajib diisi"); return }
    if (!password) { setError("Password wajib diisi"); return }

    // Basic email validation only if it looks like an email
    if (clean.includes("@") && !/\S+@\S+\.\S+/.test(clean)) {
      setError("Format email tidak valid"); return
    }

    setIsLoading(true)
    try {
      const { data, error: authError } = await signInWithIdentifier(clean, password)

      if (authError || !data.user) {
        const msg = authError?.message || ""
        setError(
          /invalid login credentials/i.test(msg) ? "Email/username atau password salah!" :
          /username tidak ditemukan/i.test(msg) ? msg :
          msg || "Login gagal. Silakan coba lagi."
        )
        return
      }

      router.replace(sanitizeRedirectPath(searchParams.get("redirect")))
    } catch {
      setError("Terjadi kesalahan. Silakan coba lagi.")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <GameBackground>
      <PageCornerLogos zIndex="z-50" />
      <div className={`min-h-screen container mx-auto px-4 py-6 flex flex-col justify-center ${pageCornerLogoContentPadding}`}>
        <div className="max-w-md mx-auto w-full">
          <div className="relative pixel-button-container">
            <div className="absolute inset-0 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg transform rotate-1 pixel-button-shadow" />
            <div className="relative bg-gradient-to-br from-blue-500 to-purple-500 rounded-lg border-4 border-black shadow-2xl p-6 sm:p-8">

              <h1 className="text-center text-white text-xl sm:text-2xl font-bold mb-6 drop-shadow-[2px_2px_0px_rgba(0,0,0,0.5)] pixel-font">
                LOGIN
              </h1>

              {error && (
                <div className="mb-5 bg-gradient-to-r from-[#e1234a] to-[#b01633] border-2 border-black px-4 py-3 rounded-xl text-center shadow-[3px_3px_0px_rgba(0,0,0,1)]">
                  <p className="text-white text-[11px] sm:text-xs font-bold leading-relaxed pixel-font uppercase">
                    {error}
                  </p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Email or Username */}
                <div>
                  <label className="block text-white text-[10px] pixel-font font-bold mb-1.5 ml-0.5 uppercase tracking-widest opacity-80">
                    Email / Username
                  </label>
                  <div className="relative">
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 w-6 h-6 bg-green-500 border border-black rounded flex items-center justify-center">
                      <User className="h-3.5 w-3.5 text-white" />
                    </div>
                    <Input
                      type="text"
                      name="identifier"
                      autoComplete="username"
                      placeholder="Email atau username"
                      value={identifier}
                      onChange={(e) => { setIdentifier(e.target.value); if (error) setError("") }}
                      className="pl-12 h-11 sm:h-12 bg-white border-2 border-black rounded-none shadow-lg font-mono text-sm sm:text-base text-black placeholder:text-gray-400 focus:border-blue-600"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label className="block text-white text-[10px] pixel-font font-bold mb-1.5 ml-0.5 uppercase tracking-widest opacity-80">
                    Password
                  </label>
                  <div className="relative">
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 w-6 h-6 bg-red-500 border border-black rounded flex items-center justify-center">
                      <Lock className="h-3.5 w-3.5 text-white" />
                    </div>
                    <Input
                      type={showPassword ? "text" : "password"}
                      name="password"
                      autoComplete="current-password"
                      placeholder="Password"
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); if (error) setError("") }}
                      className="pl-12 pr-11 h-11 sm:h-12 bg-white border-2 border-black rounded-none shadow-lg font-mono text-sm sm:text-base text-black placeholder:text-gray-400 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-black"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Submit */}
                <div className="pt-2">
                  <div className="relative pixel-button-container">
                    <div className="absolute inset-0 bg-gradient-to-br from-green-600 to-emerald-600 rounded-lg transform rotate-1 pixel-button-shadow" />
                    <Button
                      type="submit"
                      disabled={isLoading}
                      className="relative w-full h-12 sm:h-14 bg-gradient-to-br from-green-500 to-emerald-500 border-2 sm:border-4 border-black rounded-lg shadow-2xl font-bold text-white pixel-button-host hover:scale-105 transition-all duration-300 disabled:opacity-50"
                    >
                      <span className="text-sm sm:text-base font-bold pixel-font">
                        {isLoading ? "MEMPROSES..." : "MASUK"}
                      </span>
                    </Button>
                  </div>
                </div>
              </form>

              {/* Divider */}
              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-white/30" />
                </div>
                <div className="relative flex justify-center">
                  <span className="bg-blue-500 px-3 text-white/70 text-[10px] pixel-font">BELUM PUNYA AKUN?</span>
                </div>
              </div>

              <a
                href="https://app.gameforsmart.com/register"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center w-full h-11 sm:h-12 bg-white/10 hover:bg-white/20 border-2 border-white/40 hover:border-white/70 rounded-lg text-white text-xs font-bold pixel-font tracking-widest transition-all duration-200"
              >
                DAFTAR SEKARANG →
              </a>

              <div className="text-center pt-4">
                <Link href="/" className="text-white/60 hover:text-white text-[10px] pixel-font underline underline-offset-2 transition-colors">
                  ← Kembali ke Beranda
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </GameBackground>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <GameBackground>
          <div className="min-h-screen flex items-center justify-center">
            <div className="w-12 h-12 border-4 border-white border-t-transparent rounded-full animate-spin" />
          </div>
        </GameBackground>
      }
    >
      <LoginFormContent />
    </Suspense>
  )
}
