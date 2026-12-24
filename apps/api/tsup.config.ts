import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/main.ts'],
  format: 'esm',
  target: 'node26',
  clean: true,
  // El paquete compartido es código TypeScript, así que se incluye en el resultado
  noExternal: ['@barber/shared'],
});
