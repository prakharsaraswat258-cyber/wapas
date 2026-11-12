// From the official Supabase Next.js example (examples/auth/nextjs/proxy.ts).
import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'

// Wapas: pages with fixed text that never read the session. A plain GET of one
// skips the session refresh and the ban check (two network trips). Anything
// else, including a server action posted from these pages, still goes through
// updateSession, so the ban rule (A4) holds wherever a session is used.
const CONTENT_PAGES = new Set(['/about', '/how-it-works', '/privacy', '/terms', '/safety'])

export async function proxy(request: NextRequest) {
  if (
    (request.method === 'GET' || request.method === 'HEAD') &&
    CONTENT_PAGES.has(request.nextUrl.pathname) &&
    !request.headers.has('next-action')
  ) {
    return NextResponse.next()
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * Feel free to modify this pattern to include more paths.
     * Wapas: also the service worker, the manifest and the cron tick, which
     * need no session.
     */
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|api/cron/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
