import { safeNextPath } from '@/lib/auth/next-path'
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { METHOD_HEADER, PATH_HEADER } from '@/lib/activity'

// Routes that never need a session and must not be redirected/401'd: the public site's inner pages
// and its invite-request API, the sign-up page and its API, the public invite page, legal pages, the invite-redemption API, the
// Stripe webhook (which authenticates by signature), the invoicing connection (which
// authenticates by key, see lib/invoicing-connection-server.ts), and client data package links (which
// authenticate by their token, see lib/client-packages-server.ts).
const SITE_PAGES = [
  '/features', '/pricing', '/faq', '/trust', '/signup', '/robots.txt', '/sitemap.xml',
  // Guides, the blog and its RSS feed, the free calculators and comparison pages
  '/guides', '/blog', '/tools', '/compare',
]

function isOpenRoute(pathname: string): boolean {
  const is = (base: string) => pathname === base || pathname.startsWith(base + '/')
  // Only the sign-up form's own call: /api/signup/account needs the session
  return SITE_PAGES.some(is) || is('/api/invite-requests') || pathname === '/api/signup'
    // Client data packages: the link page, its download and its view log, opened by the firm's client
    || is('/package') || is('/api/package')
    || is('/invite') || is('/legal') || is('/api/invitations/redeem') || is('/api/stripe/webhook') || is('/api/connect')
}

export async function middleware(request: NextRequest) {
  // Tell route handlers which call they're serving, for the activity log (see lib/activity.ts).
  // Always overwritten, so a browser can't supply its own.
  request.headers.set(METHOD_HEADER, request.method)
  request.headers.set(PATH_HEADER, request.nextUrl.pathname)

  // Skip the Supabase session round-trip entirely for open routes
  if (isOpenRoute(request.nextUrl.pathname)) return NextResponse.next({ request })

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  // Refresh session — do NOT remove this call; it keeps the session alive
  const { data: { user } } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname
  // Login page: redirect authenticated users into the app
  const isLoginRoute = pathname.startsWith('/login')
  // Public routes: no auth required, but authenticated users are NOT ejected
  // The home page is the public site for visitors and sends signed-in people into the app
  const isPublicRoute = pathname === '/'
    // The help center: public for visitors and search engines, inside the app for members
    || pathname === '/help' || pathname.startsWith('/help/')
    || pathname.startsWith('/forgot-password')
    || pathname.startsWith('/reset-password')
    || pathname.startsWith('/auth/confirm')
    || pathname.startsWith('/auth/callback')
  const isPublicAsset = pathname.startsWith('/_next')
    || pathname.startsWith('/favicon')
    || pathname === '/manifest.webmanifest'
    || pathname.startsWith('/icons/')
    || pathname === '/apple-icon'
    || pathname === '/icon'
    // The share image crawlers fetch for link previews (app/opengraph-image.tsx)
    || pathname.startsWith('/opengraph-image')

  if (!user && !isLoginRoute && !isPublicRoute && !isPublicAsset) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    // Keep the query (e.g. /admin/invitations?request=… from an email) so it survives signing in
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.search = ''
    loginUrl.searchParams.set('next', pathname + request.nextUrl.search)
    return NextResponse.redirect(loginUrl)
  }

  if (user && isLoginRoute) {
    const next = safeNextPath(request.nextUrl.searchParams.get('next'), '/')
    return NextResponse.redirect(new URL(next, request.nextUrl.origin))
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    // Run on everything except static assets and Next.js internals
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
