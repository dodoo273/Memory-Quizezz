"use client"

import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/contexts/AuthContext'
import '../lib/i18n'

// Helper aman untuk localStorage (Menghindari crash di Incognito / Private Mode)
const getSafeStorage = (key: string): string | null => {
  try {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(key)
    }
  } catch (e) {
    console.warn('[Storage] Failed to read from localStorage:', e)
  }
  return null
}

const removeSafeStorage = (key: string): void => {
  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(key)
    }
  } catch (e) {
    console.warn('[Storage] Failed to remove from localStorage:', e)
  }
}

export function I18nInitializer({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation()
  const { profile, loading } = useAuth()

  // Sinkronisasi bahasa dari cookie i18next (shared dengan app.gameforsmart.com)
  useEffect(() => {
    const isProd = typeof window !== 'undefined' &&
      window.location.hostname.endsWith('gameforsmart.com')

    // Di production: hapus cookie host-only lama agar tidak konflik
    // dengan cookie wildcard domain .gameforsmart.com
    if (isProd) {
      document.cookie = 'i18next=; path=/; max-age=0'
    }

    // Prioritaskan manual override terlebih dahulu jika ada
    const manualOverride = getSafeStorage('mq_language_override')
    const supportedLangs = ['en', 'id', 'zh', 'ar']
    
    if (manualOverride && supportedLangs.includes(manualOverride)) {
      if (i18n.language !== manualOverride) {
        console.log('[MemoryQuiz] Prioritizing manual override on mount:', manualOverride)
        i18n.changeLanguage(manualOverride)
      }
      return
    }

    // Jika tidak ada manual override, baca cookie i18next (dari app.gameforsmart.com via domain .gameforsmart.com)
    const cookies = document.cookie.split(';')
    const i18nextCookie = cookies.find(c => c.trim().startsWith('i18next='))
    const cookieLang = i18nextCookie?.split('=')[1]?.trim()

    // Jika cookie ada dan berbeda dari bahasa saat ini, terapkan
    if (cookieLang && cookieLang !== i18n.language &&
        supportedLangs.includes(cookieLang)) {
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

  // Cross-browser sync: apply bahasa dari database profile ke i18n
  // Kebal terhadap race condition (arsitektur robust seperti NitroQuiz)
  useEffect(() => {
    if (loading || !profile) return

    const dbLang = profile.language?.split('-')[0]?.toLowerCase()
    const supportedLangs = ['en', 'id', 'zh', 'ar']
    const validLang = dbLang && supportedLangs.includes(dbLang) ? dbLang : null

    if (!validLang) return

    const manualOverride = getSafeStorage('mq_language_override')

    // OPTIMISASI HIGH #1 (Anti Blokir Permanen):
    // Jika data profile di memori sudah "mengejar" pilihan manual user,
    // hapus override key agar sync lintas browser/device aktif kembali di masa depan!
    if (manualOverride && validLang === manualOverride) {
      removeSafeStorage('mq_language_override')
      return
    }

    // Guard: jika ada override manual yang berbeda (berarti data profile masih stale) → block sync
    if (manualOverride && supportedLangs.includes(manualOverride)) return

    // Tidak ada override → sync otomatis berjalan normal
    if (i18n.language === validLang) return // Sudah benar, tidak perlu ganti

    console.log('[MemoryQuiz] Cross-browser sync dari profile.language:', validLang)
    i18n.changeLanguage(validLang)

    // Update cookie agar sinkron
    const isProd = typeof window !== 'undefined' &&
      window.location.hostname.endsWith('gameforsmart.com')
    const maxAge = 60 * 60 * 24 * 365
    if (isProd) {
      document.cookie = 'i18next=; path=/; max-age=0'
      document.cookie = `i18next=${validLang}; path=/; max-age=${maxAge}; SameSite=Lax; Secure; domain=.gameforsmart.com`
    } else {
      document.cookie = `i18next=${validLang}; path=/; max-age=${maxAge}; SameSite=Lax`
    }
  }, [profile, loading, i18n])

  // Cross-tab sync: deteksi ganti bahasa manual di tab lain (browser yang sama) secara realtime
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'mq_language_override') {
        const newLang = e.newValue
        const supportedLangs = ['en', 'id', 'zh', 'ar']
        if (newLang && supportedLangs.includes(newLang) && i18n.language !== newLang) {
          console.log('[MemoryQuiz] Cross-tab realtime sync dari localStorage:', newLang)
          i18n.changeLanguage(newLang)
        }
      }
    }

    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [i18n])

  return <>{children}</>
}


