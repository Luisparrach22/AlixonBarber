import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // El archivo .env está en la raíz del monorepo
  envDir: '../..',
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: './src/test/setup.ts',
    env: {
      // Otra zona a propósito: las horas deben salir en la del negocio
      TZ: 'Europe/Madrid',
      VITE_API_URL: 'http://localhost/api/v1',
      VITE_WHATSAPP_NUMBER: '573000000000',
      VITE_PRIVACY_URL: '',
    },
    coverage: {
      include: ['src/**'],
      exclude: ['src/main.tsx', 'src/test/**', 'src/**/*.test.*'],
      thresholds: { lines: 70, branches: 70 },
    },
  },
});
