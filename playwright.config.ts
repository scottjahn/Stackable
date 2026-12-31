import { defineConfig } from '@playwright/test';

/** The finished build where GitHub Pages has it, and a server at another address. Run `npm run build` and `npm run build:server` first. */
const PAGES = 4183;
export const SERVER = 4184;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 45_000,
  expect: { timeout: process.env.CI ? 15_000 : 6000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: `http://localhost:${PAGES}/Stackable/`, channel: process.env.BROWSER_CHANNEL ?? 'chrome', actionTimeout: 8000, launchOptions: { args: ['--mute-audio'] } },
  projects: [
    { name: 'phone', use: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 720 } } },
  ],
  webServer: [
    { command: `npm run preview -- --port ${PAGES} --strictPort`, port: PAGES, reuseExistingServer: false },
    { command: 'npm run serve', port: SERVER, env: { PORT: String(SERVER) }, reuseExistingServer: false },
  ],
});
