import { afterAll, expect, test } from 'vitest';
import { buildApp } from '../../src/app';
import { DomainError } from '../../src/domain/errors';

const app = buildApp({ LOG_LEVEL: 'silent' });

app.get('/test/unexpected', async () => {
  throw new Error('detalle interno');
});
app.get('/test/domain', async () => {
  throw new DomainError('SLOT_TAKEN', { field: 'start' });
});
app.post('/test/body', async () => ({ ok: true }));

afterAll(() => app.close());

test('un error inesperado devuelve el formato estándar sin traza ni detalles', async () => {
  const response = await app.inject('/test/unexpected');

  expect(response.statusCode).toBe(500);
  // toStrictEqual sobre todo el cuerpo: cualquier campo de más haría fallar el test
  expect(response.json()).toStrictEqual({
    error: { code: 'INTERNAL_ERROR', message: 'Algo salió mal. Inténtalo de nuevo.' },
    requestId: response.headers['x-request-id'],
  });
  expect(response.body).not.toContain('detalle interno');
});

test('un DomainError devuelve su código, estado y detalles', async () => {
  const response = await app.inject('/test/domain');

  expect(response.statusCode).toBe(409);
  expect(response.json()).toStrictEqual({
    error: {
      code: 'SLOT_TAKEN',
      message: 'Esa hora se acaba de ocupar.',
      details: { field: 'start' },
    },
    requestId: response.headers['x-request-id'],
  });
});

test('una ruta desconocida devuelve NOT_FOUND', async () => {
  const response = await app.inject('/no-existe');

  expect(response.statusCode).toBe(404);
  expect(response.json().error.code).toBe('NOT_FOUND');
  expect(response.json().requestId).toBe(response.headers['x-request-id']);
});

test('un JSON mal formado devuelve VALIDATION_ERROR', async () => {
  const response = await app.inject({
    method: 'POST',
    url: '/test/body',
    headers: { 'content-type': 'application/json' },
    payload: '{mal',
  });

  expect(response.statusCode).toBe(422);
  expect(response.json().error.code).toBe('VALIDATION_ERROR');
  expect(response.json().error.details.issues).toHaveLength(1);
});
