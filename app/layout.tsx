import type { Metadata } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import './globals.css'
import { PageTransition } from '@/components/layout/page-transition'
import { AuthProvider } from '@/contexts/AuthContext'
import { AuthGuard } from '@/components/auth/auth-guard'

export const viewport = {
  themeColor: '#1a1a2e',
}

export const metadata: Metadata = {
  title: 'Memory Quiz',
  description: 'TEST YOUR MEMORY!',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="id">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
      </head>
      <body className={`font-sans ${GeistSans.variable} ${GeistMono.variable} antialiased`}>
        <AuthProvider>
          <AuthGuard>
            <PageTransition>
              {children}
            </PageTransition>
          </AuthGuard>
        </AuthProvider>
      </body>
    </html>
  )
}
