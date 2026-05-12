"use client"

import { useEffect } from 'react'

interface PageTitleProps {
    title: string
}

export function PageTitle({ title }: PageTitleProps) {
    useEffect(() => {
        document.title = `${title} | MemoryQuiz`
    }, [title])

    return null
}