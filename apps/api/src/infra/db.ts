import { PrismaPg } from '@prisma/adapter-pg';
import { type Prisma, PrismaClient } from '../generated/prisma/client';

export function createDb(databaseUrl: string) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
}

export type Db = ReturnType<typeof createDb>;

// Cliente que recibe la función de db.$transaction()
export type DbTransaction = Prisma.TransactionClient;

// La base de datos responde y las migraciones terminaron bien.
// En producción se aplican todas antes de arrancar la API, así que basta con ver que ninguna falló.
export async function isDatabaseReady(db: Db): Promise<boolean> {
  try {
    const rows = await db.$queryRaw<{ ready: boolean }[]>`
      select count(*) > 0 and count(*) = count(finished_at) as ready
      from _prisma_migrations where rolled_back_at is null
    `;
    return rows[0]?.ready === true;
  } catch {
    return false;
  }
}
