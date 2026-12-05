import { defineConfig, devices } from "@playwright/test";

// E2E runs against a production build in demo mode (no Supabase, no secrets).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  retries: 0,
  workers: 2,
  use: { baseURL: process.env.E2E_BASE ?? "http://localhost:3100", locale: "he-IL", timezoneId: "Asia/Jerusalem", trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, launchOptions: { executablePath: process.env.PW_CHROMIUM ?? undefined } } },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions: { executablePath: process.env.PW_CHROMIUM ?? undefined } } },
  ],
  webServer: process.env.E2E_BASE ? undefined : { command: "npm run start -- -p 3100", url: "http://localhost:3100/api/health", reuseExistingServer: true, timeout: 120_000 },
});
