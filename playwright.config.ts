import { defineConfig, devices } from '@playwright/test'

const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  webServer: [
    {
      // local mode: data in the browser
      command: 'npm run build && npx vite preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: true,
      timeout: 120_000,
      // process env beats .env.local, so a developer's real Supabase keys never leak into the local-mode test build
      env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '', VITE_SUPABASE_ANON_KEY: '' },
    },
    {
      // cloud mode: built with Supabase keys pointing at a fake host the tests intercept
      command: 'npx vite build --outDir dist-cloud && npx vite preview --outDir dist-cloud --port 4174 --strictPort',
      url: 'http://localhost:4174',
      reuseExistingServer: true,
      timeout: 120_000,
      env: { VITE_SUPABASE_URL: 'http://fake-supabase.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'test-anon-key', VITE_SUPABASE_ANON_KEY: '' },
    },
  ],
  projects: [
    { name: 'local', testIgnore: /(cloud|mobile)\.spec\.ts/, use: { ...desktop, baseURL: 'http://localhost:4173' } },
    { name: 'mobile', testMatch: /mobile\.spec\.ts/, use: { baseURL: 'http://localhost:4173' } },
    { name: 'cloud', testMatch: /cloud\.spec\.ts/, use: { ...desktop, baseURL: 'http://localhost:4174' } },
  ],
})
