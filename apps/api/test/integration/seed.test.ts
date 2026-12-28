import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { cleanDb, db } from '../helpers/db';

beforeEach(cleanDb);
afterAll(() => db.$disconnect());

const apiFolder = fileURLToPath(new URL('../..', import.meta.url));

function runSeed(password: string) {
  return spawnSync(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
    cwd: apiFolder,
    env: { ...process.env, SEED_ADMIN_EMAIL: 'Admin@Example.com', SEED_ADMIN_PASSWORD: password },
    encoding: 'utf8',
  });
}

test('el seed se puede repetir sin duplicados y sin pisar cambios', async () => {
  expect(runSeed('una-clave-de-prueba').status).toBe(0);
  await db.service.updateMany({ where: { name: 'Corte' }, data: { priceCop: 50000 } });
  expect(runSeed('otra-clave-distinta').status).toBe(0);

  expect(await db.businessSettings.count()).toBe(1);
  expect(await db.barber.count()).toBe(5);
  expect(await db.service.count()).toBe(5);
  // 5 barberos de lunes a sábado
  expect(await db.workingHours.count()).toBe(30);

  const corte = await db.service.findUniqueOrThrow({ where: { name: 'Corte' } });
  expect(corte.priceCop).toBe(50000);

  const admins = await db.adminUser.findMany();
  expect(admins).toHaveLength(1);
  expect(admins[0]?.email).toBe('admin@example.com');
  expect(await argon2.verify(admins[0]?.passwordHash ?? '', 'una-clave-de-prueba')).toBe(true);
}, 30_000);

test('el seed rechaza una contraseña corta sin mostrarla ni guardar nada', async () => {
  const result = runSeed('corta');

  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('SEED_ADMIN_PASSWORD debe tener 12 caracteres o más');
  expect(result.stderr).not.toContain('corta');
  expect(await db.barber.count()).toBe(0);
}, 30_000);
