import { defineConfig } from '@playwright/test';
export default defineConfig({testDir:'./e2e',use:{baseURL:'http://127.0.0.1:4173',browserName:'chromium'},webServer:{command:'NODE_ENV=test PORT=4173 DATABASE_PATH=/tmp/testsignal-e2e.db npx tsx src/server.ts',url:'http://127.0.0.1:4173/health',reuseExistingServer:false,timeout:30000}});
