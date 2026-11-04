// From the official Supabase Next.js example (examples/auth/nextjs/lib/supabase/proxy.ts).
// Changes: no redirect to /login, and banned users are signed out (below).
// No redirect to /login: Wapas has no sign-up wall; pages that need a user
// check supabase.auth.getClaims() themselves (phase 03).
import { createServerClient } from '@supabase/ssr'
import type { Database } from '@/lib/database.types'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  // With Fluid compute, don't put this client in a global environment
  // variable. Always create a new one on each request.
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value)
          )
        },
      },
    }
  )

  // Do not run code between createServerClient and
  // supabase.auth.getClaims(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  // IMPORTANT: If you remove getClaims() and you use server-side rendering
  // with the Supabase client, your users may be randomly logged out.
  const { data } = await supabase.auth.getClaims()

  // Wapas change: a banned user is signed out on their next request (rule A4).
  // status lives in profiles (not user_metadata, which users can edit). One
  // small indexed read per signed-in request; anon requests skip it.
  const userId = data?.claims?.sub
  if (userId) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('status')
      .eq('id', userId)
      .maybeSingle()
    if (profile?.status === 'banned') {
      await supabase.auth.signOut()
      // Already heading to /banned: sign out there too, without redirecting.
      if (request.nextUrl.pathname === '/banned') return supabaseResponse
      const url = request.nextUrl.clone()
      url.pathname = '/banned'
      url.search = ''
      const banned = NextResponse.redirect(url)
      // Carry the cleared session cookies (step 2 below).
      supabaseResponse.cookies.getAll().forEach((cookie) => banned.cookies.set(cookie))
      return banned
    }
  }

  // IMPORTANT: You *must* return the supabaseResponse object as it is. If you're
  // creating a new response object with NextResponse.next() make sure to:
  // 1. Pass the request in it, like so:
  //    const myNewResponse = NextResponse.next({ request })
  // 2. Copy over the cookies, like so:
  //    myNewResponse.cookies.setAll(supabaseResponse.cookies.getAll())
  // 3. Copy over the cache headers (cache-control, expires, pragma).
  // 4. Change the myNewResponse object to fit your needs, but avoid changing
  //    the cookies!
  // 5. Finally:
  //    return myNewResponse
  // If this is not done, you may be causing the browser and server to go out
  // of sync and terminate the user's session prematurely!

  return supabaseResponse
}
