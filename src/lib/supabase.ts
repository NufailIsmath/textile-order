import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
// Supabase's newer 'publishable' key (sb_publishable_…) or the legacy 'anon' key — both are safe to ship in the website.
// Never put the secret / service_role key here.
const key = ((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined)?.trim()

/** True when the app is configured to use a shared Supabase database (multi-user mode). */
if (key?.startsWith('sb_secret_')) throw new Error('A Supabase SECRET key was configured. Use the publishable key instead and rotate the secret key.')

export const cloudEnabled = Boolean(url && key)

export const supabase: SupabaseClient | null = cloudEnabled
  ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'textile-ledger-auth' } })
  : null

/** Host of the configured Supabase project (for display only). */
export const supabaseHost = (() => {
  try {
    return url ? new URL(url).host : ''
  } catch {
    return ''
  }
})()
