import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer } from '@testcontainers/postgresql';

// Arranca un Postgres vacío para todos los tests de integración y le aplica las migraciones
export default async function setup() {
  const container = await new PostgreSqlContainer('postgres:19-alpine').start();

  // Los tests y el comando de Prisma heredan esta variable
  process.env.DATABASE_URL = container.getConnectionUri();
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
  });

  return async () => {
    await container.stop();
  };
}
