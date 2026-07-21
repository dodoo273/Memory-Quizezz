import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const REFRESH_THRESHOLD = 5 * 60
const LOCK_COOKIE = '__sb_refresh_lock'

export async function middleware(request: NextRequest) {
  const url = new URL(request.url)

  // ✅ Route rewrites & redirects — tidak perlu auth, langsung return
  if (url.pathname.startsWith('/join/')) {
    const parts = url.pathname.split('/').filter(Boolean)
    const code = parts[1]
    if (code) {
      return NextResponse.redirect(new URL(`/join?room=${code}`, request.url))
    }
  }

  if (url.pathname === '/lobby') {
    const code = url.searchParams.get('roomCode')
    if (code) {
      return NextResponse.redirect(new URL(`/host/${code}`, request.url))
    }
  }

  if (url.pathname === '/monitor') {
    const code = url.searchParams.get('roomCode')
    if (code) {
      return NextResponse.redirect(new URL(`/host/${code}/monitor`, request.url))
    }
  }

  if (url.pathname === '/leaderboard') {
    const code = url.searchParams.get('roomCode')
    if (code) {
      return NextResponse.redirect(new URL(`/host/leaderboard`, request.url)) // ✅ fix typo 'leaderboad'
    }
  }

  // ✅ Token refresh logic
  let response = NextResponse.next({ request })

  const lock = request.cookies.get(LOCK_COOKIE)?.value
  if (lock) return response

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { session } } = await supabase.auth.getSession()

  if (!session) return response

  const now = Math.floor(Date.now() / 1000)
  const expiresAt = session.expires_at ?? 0
  const shouldRefresh = expiresAt - now < REFRESH_THRESHOLD

  if (!shouldRefresh) return response

  const host = request.headers.get('host') ?? ''
  const isProd = host.endsWith('gameforsmart.com')

  response.cookies.set(LOCK_COOKIE, '1', {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    domain: isProd ? '.gameforsmart.com' : undefined,
    path: '/',
    maxAge: 10,
  })

  try {
    const { error } = await supabase.auth.refreshSession()
    if (!error) {
      response.cookies.delete(LOCK_COOKIE)
    }
  } catch (err) {
    console.error('[Middleware] Refresh error:', err)
  }

  return response
}

export const config = {
  matcher: [
    '/join/:path*',
    '/lobby',
    '/monitor',
    '/leaderboard',
    '/((?!_next/static|_next/image|favicon.ico|assets/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
}