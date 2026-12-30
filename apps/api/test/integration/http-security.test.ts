import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { createTestApp, issueTestToken } from '../helpers/app';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
});
afterAll(() => db.$disconnect());

function bookingRequest(token: string, remoteAddress: string) {
  return {
    method: 'POST' as const,
    url: '/api/v1/public/bookings',
    remoteAddress,
    headers: { 'x-booking-token': token, 'idempotency-key': randomUUID() },
    payload: {
      barberId: catalog.barberId,
      serviceId: catalog.serviceId,
      start: '2027-01-04T15:05:00Z',
      customerName: 'Andrés',
    },
  };
}

test('las lecturas se limitan a 120 por minuto e IP', async () => {
  const app = await createTestApp();
  const url = '/api/v1/public/services';

  for (let i = 0; i < 120; i++) {
    expect((await app.inject(url)).statusCode).toBe(200);
  }
  const blocked = await app.inject(url);

  expect(blocked.statusCode).toBe(429);
  expect(blocked.json().error.code).toBe('RATE_LIMITED');
  // La web debe poder leer también este error
  expect(blocked.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  expect((await app.inject({ url, remoteAddress: '10.0.0.2' })).statusCode).toBe(200);
});

test('las reservas se limitan a 5 por minuto y token, aunque cambie la IP', async () => {
  const app = await createTestApp();
  const token = await issueTestToken(catalog.customerId);

  for (let i = 1; i <= 5; i++) {
    expect((await app.inject(bookingRequest(token, `10.0.0.${i}`))).statusCode).toBe(422);
  }

  expect((await app.inject(bookingRequest(token, '10.0.0.6'))).statusCode).toBe(429);
});

test('las reservas se limitan a 10 por minuto e IP, aunque cambie el token', async () => {
  const app = await createTestApp();
  const fakeToken = (i: number) => String(i).padStart(43, 'A');

  for (let i = 1; i <= 10; i++) {
    expect((await app.inject(bookingRequest(fakeToken(i), '10.0.0.1'))).statusCode).toBe(404);
  }

  expect((await app.inject(bookingRequest(fakeToken(11), '10.0.0.1'))).statusCode).toBe(429);
});

test('CORS solo permite la web de reservas y las cabeceras previstas', async () => {
  const app = await createTestApp({ PUBLIC_WEB_URL: 'https://reservas.example.com/' });

  const response = await app.inject({
    method: 'OPTIONS',
    url: '/api/v1/public/bookings',
    headers: { origin: 'https://otra.example.com', 'access-control-request-method': 'POST' },
  });

  expect(response.statusCode).toBe(204);
  expect(response.headers['access-control-allow-origin']).toBe('https://reservas.example.com');
  expect(response.headers['access-control-allow-headers']).toContain('X-Booking-Token');
  expect((await app.inject('/health')).headers).not.toHaveProperty('access-control-allow-origin');
});

test('las respuestas llevan las cabeceras de seguridad', async () => {
  const { headers } = await (await createTestApp()).inject('/health');

  expect(headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
  expect(headers['x-content-type-options']).toBe('nosniff');
});

test('el servidor corta las conexiones y peticiones de más de 30 segundos', async () => {
  const app = await createTestApp();

  expect(app.server.timeout).toBe(30_000);
  expect(app.server.requestTimeout).toBe(30_000);
});

test('un cuerpo de más de 100 KB se rechaza', async () => {
  const app = await createTestApp();
  const token = await issueTestToken(catalog.customerId);

  const response = await app.inject({
    ...bookingRequest(token, '10.0.0.1'),
    payload: { customerName: 'A'.repeat(101 * 1024) },
  });

  expect(response.statusCode).toBe(422);
  expect(response.json().error.details.issues[0].path).toBe('');
});

test('la documentación solo existe en desarrollo', async () => {
  expect((await (await createTestApp()).inject('/docs/json')).statusCode).toBe(404);
  const production = await createTestApp({ NODE_ENV: 'production' });
  expect((await production.inject('/docs/json')).statusCode).toBe(404);

  const development = await createTestApp({ NODE_ENV: 'development' });
  const response = await development.inject('/docs/json');
  expect(response.statusCode).toBe(200);
  expect(Object.keys(response.json().paths)).toEqual(
    expect.arrayContaining([
      '/api/v1/public/session',
      '/api/v1/public/barbers',
      '/api/v1/public/services',
      '/api/v1/public/availability/days',
      '/api/v1/public/availability',
      '/api/v1/public/bookings',
    ]),
  );
});

// Si cambia el contrato, se actualiza con: pnpm --filter @barber/api test:integration -u
test('docs/openapi.json coincide con las rutas de la API', async () => {
  const app = await createTestApp({ NODE_ENV: 'development' });
  const openapi = (await app.inject('/docs/json')).json();

  await expect(`${JSON.stringify(openapi, null, 2)}\n`).toMatchFileSnapshot(
    '../../../../docs/openapi.json',
  );
});

test('ni el token ni el teléfono aparecen en los logs, tampoco con errores', async () => {
  let output = '';
  const logStream = new Writable({
    write(chunk, _encoding, done) {
      output += String(chunk);
      done();
    },
  });
  const app = await createTestApp({ LOG_LEVEL: 'trace' }, { logStream });
  const token = await issueTestToken(catalog.customerId);
  // Un error real de Postgres: el detalle de un CHECK incluye la fila entera, con el teléfono
  app.get('/test/db-error', () => db.customer.create({ data: { waId: '573001234567x' } }));

  await app.inject({ url: '/api/v1/public/session', headers: { 'x-booking-token': token } });
  await app.inject(bookingRequest(token, '10.0.0.1'));
  await createAppointment({
    ...catalog,
    startsAt: '2027-01-04T15:00:00Z',
    endsAt: '2027-01-04T16:00:00Z',
  });
  await app.inject(bookingRequest(token, '10.0.0.1'));
  const failed = await app.inject('/test/db-error');

  expect(failed.statusCode).toBe(500);
  expect(output).toContain('/api/v1/public/session');
  expect(output).toContain('Error inesperado');
  expect(output).not.toContain(token);
  expect(output).not.toContain('573001234567');
});
