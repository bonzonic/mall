import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Built on first use, never at import time. `store.ts` imports `sync.ts` for
 * queueEdit, so anything that throws here would take the whole store down —
 * including in tests, which have no env vars and no business needing them.
 */
let client: SupabaseClient | null = null

const url = () => import.meta.env.VITE_SUPABASE_URL as string | undefined

/**
 * Supabase renamed these: the "publishable" key is what used to be the "anon"
 * key. Either name works here so the .env can match whichever the dashboard
 * showed you.
 *
 * NEVER put the SECRET key (formerly service_role) in a VITE_ variable. Vite
 * inlines every VITE_-prefixed value into the client bundle, and the secret key
 * bypasses RLS completely — it would hand every visitor full write access.
 */
const anonKey = () =>
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as
    | string
    | undefined

/** False in tests, and in a plain `npm run dev` before you've made a project. */
export const syncEnabled = () => Boolean(url() && anonKey())

export function getSupabase(): SupabaseClient {
  if (client) return client

  const u = url()
  const k = anonKey()
  if (!u || !k) {
    throw new Error(
      'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.local.example to .env.local.',
    )
  }

  /**
   * The anon key ships in the bundle. That is safe ONLY because row level
   * security is on for every table — with RLS off it is a public write key to
   * the database. See architecture/FAQ.md, "What is RLS".
   */
  client = createClient(u, k)
  return client
}

/**
 * Every writer needs an identity: room grants are rows keyed by user id, and
 * `unlock_room` refuses a null `auth.uid()`. Anonymous sign-in gives us one
 * without making anybody register.
 *
 * The trade: the identity lives in browser storage, so clearing it loses the
 * user's room grants and they re-enter the password.
 */
export async function ensureSession() {
  const supabase = getSupabase()

  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session

  const { data: signedIn, error } = await supabase.auth.signInAnonymously()
  if (error) throw error
  return signedIn.session
}
