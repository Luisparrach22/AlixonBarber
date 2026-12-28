import { defineConfig } from 'vitest/config';

// Tests unitarios y de integración juntos, para medir la cobertura del dominio
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: 'test/helpers/global-setup.ts',
    fileParallelism: false,
    coverage: {
      enabled: true,
      include: ['src/domain/**/*.ts'],
      thresholds: { lines: 90, branches: 90 },
    },
  },
});
