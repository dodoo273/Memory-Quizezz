"use client"

import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import '../lib/i18n'

export function I18nInitializer({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation()

  // Sinkronisasi bahasa dari cookie i18next (shared dengan app.gameforsmart.com)
  useEffect(() => {
    const isProd = typeof window !== 'undefined' &&
      window.location.hostname.endsWith('gameforsmart.com')

    // Di production: hapus cookie host-only lama agar tidak konflik
    // dengan cookie wildcard domain .gameforsmart.com
    if (isProd) {
      document.cookie = 'i18next=; path=/; max-age=0'
    }

    // Baca cookie i18next (dari app.gameforsmart.com via domain .gameforsmart.com)
    const cookies = document.cookie.split(';')
    const i18nextCookie = cookies.find(c => c.trim().startsWith('i18next='))
    const cookieLang = i18nextCookie?.split('=')[1]?.trim()

    // Jika cookie ada dan berbeda dari bahasa saat ini, terapkan
    if (cookieLang && cookieLang !== i18n.language &&
        ['en', 'id', 'zh', 'ar'].includes(cookieLang)) {
      i18n.changeLanguage(cookieLang)
    }
  }, [i18n])

  // Saat user ganti bahasa di Memory-Game, tulis cookie i18next
  // agar app.gameforsmart.com & project lain juga ikut sinkron
  useEffect(() => {
    const isProd = typeof window !== 'undefined' &&
      window.location.hostname.endsWith('gameforsmart.com')
    const maxAge = 60 * 60 * 24 * 365 // 1 tahun

    if (isProd) {
      document.cookie = 'i18next=; path=/; max-age=0' // hapus host-only
      document.cookie = `i18next=${i18n.language}; path=/; max-age=${maxAge}; SameSite=Lax; Secure; domain=.gameforsmart.com`
    } else {
      document.cookie = `i18next=${i18n.language}; path=/; max-age=${maxAge}; SameSite=Lax`
    }
  }, [i18n.language])

  // Cross-browser sync: apply language dari profile DB
  // Hanya diblokir jika user pernah ganti bahasa manual di memory quiz
  useEffect(() => {
    const supportedLangs = ['en', 'id', 'zh', 'ar']

    const handleProfileLang = (e: Event) => {
      const lang = (e as CustomEvent<{ lang: string }>).detail?.lang
      if (!lang || !supportedLangs.includes(lang)) return

      // Guard: user sudah pilih bahasa manual → hormati pilihannya
      const manualOverride = localStorage.getItem('mq_language_override')
      if (manualOverride && supportedLangs.includes(manualOverride)) return

      // Tidak ada override → profile.language lebih otoritatif dari navigator bootstrap
      if (i18n.language === lang) return // Sudah benar, tidak perlu ganti

      console.log('[MemoryQuiz] Cross-browser sync dari profile.language:', lang)
      i18n.changeLanguage(lang)

      // Update cookie agar sinkron
      const isProd = typeof window !== 'undefined' &&
        window.location.hostname.endsWith('gameforsmart.com')
      const maxAge = 60 * 60 * 24 * 365
      if (isProd) {
        document.cookie = 'i18next=; path=/; max-age=0'
        document.cookie = `i18next=${lang}; path=/; max-age=${maxAge}; SameSite=Lax; Secure; domain=.gameforsmart.com`
      } else {
        document.cookie = `i18next=${lang}; path=/; max-age=${maxAge}; SameSite=Lax`
      }
    }

    window.addEventListener('profile_lang_ready', handleProfileLang)
    return () => window.removeEventListener('profile_lang_ready', handleProfileLang)
  }, [i18n])

  return <>{children}</>
}
