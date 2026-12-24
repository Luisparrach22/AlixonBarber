import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { loadEnv } from '../../src/config/env';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL: 'postgresql://barber:barber@localhost:5432/barber',
  PUBLIC_WEB_URL: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'a'.repeat(64),
  JWT_REFRESH_SECRET: 'b'.repeat(64),
  TOKEN_PEPPER: 'c'.repeat(32),
  WHATSAPP_PHONE_NUMBER_ID: 'fake',
  WHATSAPP_ACCESS_TOKEN: 'fake',
  WHATSAPP_APP_SECRET: 'fake',
  WHATSAPP_VERIFY_TOKEN: 'fake',
  WHATSAPP_GRAPH_VERSION: 'fake',
  WHATSAPP_DRIVER: 'fake',
  LOG_LEVEL: 'info',
};

test('acepta un entorno completo y convierte el puerto a número', () => {
  expect(loadEnv(validEnv).PORT).toBe(3000);
});

test('las variables opcionales pueden estar vacías', () => {
  expect(loadEnv({ ...validEnv, SENTRY_DSN: '' }).SENTRY_DSN).toBeUndefined();
});

test('nombra cada variable obligatoria que falta', () => {
  for (const name of Object.keys(validEnv)) {
    expect(() => loadEnv({ ...validEnv, [name]: '' })).toThrow(`- ${name}: falta`);
  }
});

test('un valor incorrecto se indica sin mostrarlo', () => {
  const load = () => loadEnv({ ...validEnv, TOKEN_PEPPER: 'secreto-corto' });

  expect(load).toThrow('- TOKEN_PEPPER: valor no válido');
  expect(load).not.toThrow('secreto-corto');
});

test('la API no arranca si falta DATABASE_URL y dice cuál falta', () => {
  const apiFolder = fileURLToPath(new URL('../..', import.meta.url));
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: apiFolder,
    env: { ...validEnv, DATABASE_URL: '' },
    encoding: 'utf8',
    timeout: 15_000,
  });

  expect(result.status).toBe(1);
  expect(result.stderr).toContain('- DATABASE_URL: falta');
}, 20_000);
