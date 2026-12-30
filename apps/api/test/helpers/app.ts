import type { Writable } from 'node:stream';
import { DateTime } from 'luxon';
import { buildApp } from '../../src/app';
import { issueToken } from '../../src/domain/booking-token/booking-token-service';
import type { AppEnv } from '../../src/http/deps';
import type { Db } from '../../src/infra/db';
import { db } from './db';

// Domingo 3 de enero de 2027 a las 10:00 en Bogotá
export const now = DateTime.fromISO('2027-01-03T15:00:00Z');
const clock = { now: () => now };
const tokenPepper = 'p'.repeat(32);

interface TestAppOptions {
  db?: Db;
  logStream?: Writable;
}

export function createTestApp(change: Partial<AppEnv> = {}, options: TestAppOptions = {}) {
  const env: AppEnv = {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    PUBLIC_WEB_URL: 'http://localhost:5173',
    TOKEN_PEPPER: tokenPepper,
    WHATSAPP_APP_SECRET: 'app-secret',
    WHATSAPP_VERIFY_TOKEN: 'verify-token',
    ...change,
  };
  return buildApp(env, { db: options.db ?? db, clock }, options.logStream);
}

export function issueTestToken(customerId: string, issuedAt = now) {
  return db.$transaction((tx) =>
    issueToken(tx, { clock: { now: () => issuedAt }, tokenPepper }, customerId),
  );
}
