import { defineConfig, devices } from '@playwright/test';
import { API_URL, apiEnv, WEB_URL } from './e2e/api';

export default defineConfig({
  testDir: './e2e',
  // Todas las pruebas comparten la base de datos: de una en una no compiten por la misma hora
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: WEB_URL,
    // Otra zona a propósito: las horas deben salir en la del negocio
    timezoneId: 'Europe/Madrid',
    // Sin animaciones, para que axe no mida los colores a mitad de una transición
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'iphone', testIgnore: 'lighthouse.spec.ts', use: { ...devices['iPhone 15 Pro'] } },
    { name: 'pixel', testIgnore: 'lighthouse.spec.ts', use: { ...devices['Pixel 7'] } },
    // El panel también se usa en el ordenador
    { name: 'desktop', testMatch: 'admin.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'lighthouse', testMatch: 'lighthouse.spec.ts' },
  ],
  webServer: [
    {
      command: 'pnpm --filter @barber/api e2e:server',
      url: `${API_URL}/ready`,
      env: apiEnv,
      // La primera vez descarga la imagen de Postgres
      timeout: 120_000,
    },
    {
      command: 'pnpm build && pnpm preview',
      url: WEB_URL,
      env: {
        VITE_API_URL: '/api/v1',
        VITE_WHATSAPP_NUMBER: '573000000000',
        VITE_PRIVACY_URL: 'https://example.test/privacidad',
      },
    },
  ],
});
