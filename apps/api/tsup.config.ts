import { defineConfig } from 'tsup';

export default defineConfig({
  // El script también se compila para poder usarlo en producción
  entry: { main: 'src/main.ts', 'anonymize-customer': 'scripts/anonymize-customer.ts' },
  format: 'esm',
  target: 'node26',
  clean: true,
  // El paquete compartido es código TypeScript, así que se incluye en el resultado
  noExternal: ['@barber/shared'],
});
