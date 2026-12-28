import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    globalSetup: 'test/helpers/global-setup.ts',
    // Todos los archivos comparten la misma base de datos, así que van de uno en uno
    fileParallelism: false,
  },
});
