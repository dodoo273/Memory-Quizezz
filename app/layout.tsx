import type { Metadata } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'
import { AuthGuard } from '../components/auth-guard'
import { I18nInitializer } from '../components/i18n-initializer'
import { RTLProvider } from '../components/rtl-provider'
import { PageTransition } from '../components/page-transition'
import { AuthProvider } from '@/contexts/AuthContext'
import { ServerTimeProvider } from '@/components/server-time-provider'

export const viewport = {
  themeColor: '#1a1a2e',
}

export const metadata: Metadata = {
  title: {
    template: '%s | MemoryQuiz',
    default: 'MemoryQuiz',
  },
  description: 'TEST YOUR MEMORY!',
  generator: 'v0.app',
  manifest: '/site.webmanifest',
  metadataBase: new URL('https://memorygame-quiz.vercel.app'),
  openGraph: {
    title: {
      template: '%s | MemoryQuiz',
      default: 'Memory Quiz',
    },
    description: 'TEST YOUR MEMORY!',
    url: 'https://memorygame-quiz.vercel.app',
    siteName: 'Memory Quiz',
    images: [
      {
        url: '/images/memoryquizv4.webp',
        width: 1200,
        height: 630,
        alt: 'Memory Quiz',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: {
      template: '%s | MemoryQuiz',
      default: 'Memory Quiz',
    },
    description: 'TEST YOUR MEMORY!',
    images: ['/images/memoryquizv4.webp'],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Memory Quiz',
  },
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
      { url: '/web-app-manifest-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/web-app-manifest-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <meta name="theme-color" content="#1a1a2e" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Memory Quiz" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="format-detection" content="telephone=no" />
        <link rel="manifest" href="/site.webmanifest" />
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.__ENV = {
                NEXT_PUBLIC_SUPABASE_PLAYERS_URL: ${JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_URL)},
                NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY: ${JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_PLAYERS_ANON_KEY)},
                NEXT_PUBLIC_SUPABASE_URL: ${JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_URL)},
                NEXT_PUBLIC_SUPABASE_ANON_KEY: ${JSON.stringify(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)}
              };
            `,
          }}
        />
      </head>
      <body className={`font-sans ${GeistSans.variable} ${GeistMono.variable} antialiased`}>
        <AuthProvider>
          <I18nInitializer>
            <RTLProvider>
              <ServerTimeProvider>
                <AuthGuard>
                  <PageTransition>
                    {children}
                  </PageTransition>
                </AuthGuard>
                <Analytics />
              </ServerTimeProvider>
            </RTLProvider>
          </I18nInitializer>
        </AuthProvider>
      </body>
    </html>
  )
}
