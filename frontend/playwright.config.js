import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: 0,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
  projects: [
    // NFR-08: Desktop (Chrome, Firefox, Edge/Chromium, Safari/WebKit)
    {
      name: 'Desktop Chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'Desktop Firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'Desktop WebKit (Safari)',
      use: { ...devices['Desktop Safari'] },
    },
    // NFR-06 & NFR-08: Mobile (Android Chrome, iOS Safari)
    {
      name: 'Mobile Chrome (Android)',
      use: { ...devices['Pixel 7'] },
    },
    {
      name: 'Mobile Safari (iOS)',
      use: { ...devices['iPhone 14'] },
    },
  ],
});