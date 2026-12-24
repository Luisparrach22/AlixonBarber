import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15 Pro'] } },
    { name: 'pixel', use: { ...devices['Pixel 7'] } },
  ],
});
