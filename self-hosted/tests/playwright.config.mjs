// Testes de ponta a ponta do «MyShelf».
//
// Dois servidores, arrancados pelo próprio Playwright:
//   - 4173: só os ficheiros do frontend (python) → a app entra em modo de demonstração;
//   - 8095: um PocketBase 0.22 descartável, com as migrações e os hooks do repositório,
//           a servir o mesmo frontend → testes que precisam do servidor a sério.
//
// Três aparelhos: computador (Chromium), telemóvel Android (Chromium) e iPhone (WebKit,
// o motor do Safari). Nada sai para a internet: as APIs externas são simuladas.
import { defineConfig, devices } from '@playwright/test';

// CHROME_PATH (opcional): usar um Chrome já instalado em vez do Chromium do Playwright.
const chrome = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const python = process.platform === 'win32' ? 'python' : 'python3';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,                       // o PocketBase de teste é partilhado
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './servidor/preparar.mjs',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'pt-PT',
    timezoneId: 'Europe/Lisbon',
    // Com o service worker ativo, o WebKit deixa de passar os pedidos pelas simulações
    // (iam à internet a sério). O service worker tem testes à parte no validate.js.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 }, launchOptions: chrome } },
    { name: 'chromium-telemovel', use: { ...devices['Pixel 7'], launchOptions: chrome } },
    { name: 'webkit-iphone', use: { ...devices['iPhone 13'] } },
  ],
  webServer: [
    {
      command: `${python} -m http.server 4173 --bind 127.0.0.1 --directory ../frontend`,
      url: 'http://127.0.0.1:4173/index.html',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node servidor/arrancar.mjs',
      url: 'http://127.0.0.1:8095/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
