import 'server-only'
import { createClient } from '@supabase/supabase-js'

// Server-only client with the secret key. It bypasses RLS, so use it only for
// work the rules give to server code (e.g. writing activity_log). Never import
// it from a client component.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  )
}
