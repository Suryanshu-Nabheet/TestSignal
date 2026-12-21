import { defineConfig } from '@playwright/test';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://127.0.0.1:4173', browserName: 'chromium', launchOptions: executablePath ? { executablePath, args: ['--no-sandbox'] } : undefined },
  webServer: { command: 'rm -f /tmp/testsignal-e2e.db /tmp/testsignal-e2e.db-wal /tmp/testsignal-e2e.db-shm; PORT=4173 DATABASE_PATH=/tmp/testsignal-e2e.db npx tsx src/server.ts', url: 'http://127.0.0.1:4173/health', reuseExistingServer: false, timeout: 30000 },
});
