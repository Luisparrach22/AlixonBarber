import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // El archivo .env está en la raíz del monorepo
  envDir: '../..',
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
  },
});
