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

  return <>{children}</>
}
