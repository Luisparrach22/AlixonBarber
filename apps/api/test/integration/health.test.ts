import { afterAll, expect, test } from 'vitest';
import { buildApp } from '../../src/app';

const app = buildApp({ LOG_LEVEL: 'silent' });
afterAll(() => app.close());

test('GET /health responde 200 con un X-Request-Id generado', async () => {
  const response = await app.inject('/health');

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ status: 'ok' });
  expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
});

test('respeta el X-Request-Id del cliente', async () => {
  const response = await app.inject({ url: '/health', headers: { 'x-request-id': 'mi-id-1' } });

  expect(response.headers['x-request-id']).toBe('mi-id-1');
});

test('sustituye un X-Request-Id con formato no válido', async () => {
  const response = await app.inject({ url: '/health', headers: { 'x-request-id': 'a b<c>' } });

  expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
});
