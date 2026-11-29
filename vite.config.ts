/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Supabase settings can come from several common variable names (hosting dashboards and the
 * Vercel ↔ Supabase integration use different ones). Only the project URL and the PUBLIC key
 * are ever read — secret / service_role keys are deliberately never looked at.
 */
const URL_NAMES = ['VITE_SUPABASE_URL', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'PUBLIC_SUPABASE_URL']
const KEY_NAMES = [
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_ANON_KEY',
  'SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY',
  'SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'PUBLIC_SUPABASE_ANON_KEY',
]

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env }
  // a name that is present (even empty) wins, so tests can switch cloud mode off explicitly
  const pick = (names: string[]) => {
    for (const n of names) if (env[n] !== undefined) return env[n] ?? ''
    return ''
  }
  const url = pick(URL_NAMES).trim()
  const key = pick(KEY_NAMES).trim()
  if (key.startsWith('sb_secret_') || /service_role/.test(key)) throw new Error('Refusing to build: a Supabase SECRET key was provided as the public key. Use the publishable key.')
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(key),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(''),
    },
    test: { include: ['src/**/*.test.ts'] },
  }
})
