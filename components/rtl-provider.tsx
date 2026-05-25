'use client'

import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

export function RTLProvider({ children }: { children: React.ReactNode }) {
    const { i18n } = useTranslation()

    useEffect(() => {
        const isArabic = i18n.language === 'ar'

        // Set document direction and language
        document.documentElement.dir = isArabic ? 'rtl' : 'ltr'
        document.documentElement.lang = i18n.language

        // Add RTL class for Tailwind CSS media queries
        if (isArabic) {
            document.documentElement.classList.add('rtl')
        } else {
            document.documentElement.classList.remove('rtl')
        }
    }, [i18n.language])

    return <>{children}</>
}
