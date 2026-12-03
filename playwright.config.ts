import { defineConfig, devices } from '@playwright/test';

const port = 4300;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${port}/`,
    trace: 'off',
  },
  projects: [{ name: 'mobile', use: { ...devices['Pixel 7'] } }],
  webServer: {
    command: `npm start -- --port ${port}`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000,
    env: {
      // Until the database exists in CI, any URL lets the app start.
      SUPABASE_URL: process.env['SUPABASE_URL'] ?? 'http://127.0.0.1:54321',
      SUPABASE_ANON_KEY: process.env['SUPABASE_ANON_KEY'] ?? 'e2e-placeholder-key',
    },
  },
});
