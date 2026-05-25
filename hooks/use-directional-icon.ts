'use client'

import { useTranslation } from 'react-i18next'
import {
    ArrowLeft as ArrowLeftIcon,
    ArrowRight as ArrowRightIcon,
    ChevronLeft as ChevronLeftIcon,
    ChevronRight as ChevronRightIcon,
    type LucideIcon
} from 'lucide-react'

type DirectionalIconType = 'arrow' | 'chevron'

/**
 * Hook untuk mendapatkan icon yang tepat berdasarkan arah (LTR/RTL)
 * Otomatis menukar icon panah saat bahasa Arab aktif
 * 
 * @param iconType - Tipe icon: 'arrow' atau 'chevron'
 * @param defaultDirection - Arah default: 'left' atau 'right'
 * @returns Icon component yang sesuai dengan arah
 */
export function useDirectionalIcon(
    iconType: DirectionalIconType,
    defaultDirection: 'left' | 'right'
): LucideIcon {
    const { i18n } = useTranslation()
    const isArabic = i18n.language === 'ar'

    if (iconType === 'arrow') {
        // Untuk arrow: jika Arabic, balik arahnya
        if (isArabic) {
            return defaultDirection === 'left' ? ArrowRightIcon : ArrowLeftIcon
        }
        return defaultDirection === 'left' ? ArrowLeftIcon : ArrowRightIcon
    }

    if (iconType === 'chevron') {
        // Untuk chevron: jika Arabic, balik arahnya
        if (isArabic) {
            return defaultDirection === 'left' ? ChevronRightIcon : ChevronLeftIcon
        }
        return defaultDirection === 'left' ? ChevronLeftIcon : ChevronRightIcon
    }

    // Fallback
    return ArrowLeftIcon
}

/**
 * Helper untuk conditional spacing classes
 * Mengganti left-* → start-* atau right-* → end-* berdasarkan RTL
 */
export function useDirectionalSpacing(ltrClass: string, rtlClass?: string) {
    const { i18n } = useTranslation()
    return i18n.language === 'ar' ? (rtlClass || ltrClass) : ltrClass
}

/**
 * Helper untuk mengganti margin classes
 * Contoh: 'mr-1' → 'ms-1' (margin-start)
 */
export function useDirectionalMargin(ltrClass: string, rtlClass?: string) {
    const { i18n } = useTranslation()
    return i18n.language === 'ar' ? (rtlClass || ltrClass) : ltrClass
}
