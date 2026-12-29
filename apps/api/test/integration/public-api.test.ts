import { randomUUID } from 'node:crypto';
import {
  availabilityResponseSchema,
  availableDaysResponseSchema,
  barbersResponseSchema,
  createBookingResponseSchema,
  errorResponseSchema,
  servicesResponseSchema,
  sessionResponseSchema,
} from '@barber/shared';
import type { InjectOptions } from 'fastify';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { createTestApp, issueTestToken, now } from '../helpers/app';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

const app = await createTestApp();
const mondayAt10 = '2027-01-04T15:00:00.000Z';
const mondayAt11 = '2027-01-04T16:00:00.000Z';

let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;
let token: string;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
  token = await issueTestToken(catalog.customerId);
});
afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

// Cada petición sale de una IP distinta para que el límite por IP no afecte a los tests
let ipCounter = 0;
function request(options: InjectOptions) {
  ipCounter++;
  return app.inject({
    remoteAddress: `10.0.${Math.floor(ipCounter / 250)}.${ipCounter % 250}`,
    ...options,
  });
}

function get(path: string, query: Record<string, string> = {}, bookingToken = token) {
  return request({
    url: `/api/v1/public${path}`,
    query,
    headers: { 'x-booking-token': bookingToken },
  });
}

function book(body: object = {}, headers: Record<string, string> = {}) {
  return request({
    method: 'POST',
    url: '/api/v1/public/bookings',
    headers: { 'x-booking-token': token, 'idempotency-key': randomUUID(), ...headers },
    payload: {
      barberId: catalog.barberId,
      serviceId: catalog.serviceId,
      start: mondayAt10,
      customerName: 'Andrés',
      ...body,
    },
  });
}

function expectError(response: Awaited<ReturnType<typeof request>>, status: number, code: string) {
  expect(response.json()).toMatchObject({ error: { code } });
  expect(response.statusCode).toBe(status);
  // strict: el error tampoco puede llevar campos de más
  errorResponseSchema.strict().parse(response.json());
}

function daysQuery(change: Record<string, string> = {}) {
  const { barberId, serviceId } = catalog;
  return { barberId, serviceId, from: '2027-01-03', to: '2027-01-05', ...change };
}

function slotsQuery(change: Record<string, string> = {}) {
  const { barberId, serviceId } = catalog;
  return { barberId, serviceId, date: '2027-01-04', ...change };
}

test('GET /session devuelve el contexto de un token activo', async () => {
  const response = await get('/session');

  expect(response.statusCode).toBe(200);
  expect(sessionResponseSchema.parse(response.json())).toStrictEqual(response.json());
  expect(response.json()).toEqual({
    status: 'ACTIVE',
    customer: { name: 'Ana' },
    expiresAt: '2027-01-04T15:00:00.000Z',
    business: {
      name: 'Barber Mafia',
      address: 'Calle 70 #5-21',
      timezone: 'America/Bogota',
      whatsappNumber: '573000000000',
      horizonDays: 14,
    },
  });
});

test('GET /session devuelve la cita si el token ya se usó', async () => {
  const { booking } = (await book()).json();

  const response = await get('/session');

  expect(response.statusCode).toBe(200);
  expect(sessionResponseSchema.parse(response.json())).toStrictEqual(response.json());
  expect(response.json()).toMatchObject({ status: 'USED', booking });
});

test('los endpoints con token rechazan uno desconocido, mal formado, caducado o revocado', async () => {
  const expired = await issueTestToken(catalog.customerId, now.minus({ hours: 25 }));
  const other = await db.customer.create({ data: { waId: '573109999999' } });
  const revoked = await issueTestToken(other.id);
  await issueTestToken(other.id);

  const cases = [
    { bookingToken: 'A'.repeat(43), status: 404, code: 'TOKEN_INVALID' },
    { bookingToken: 'corto', status: 404, code: 'TOKEN_INVALID' },
    { bookingToken: expired, status: 410, code: 'TOKEN_EXPIRED' },
    { bookingToken: revoked, status: 410, code: 'TOKEN_REVOKED' },
  ];
  for (const { bookingToken, status, code } of cases) {
    expectError(await get('/session', {}, bookingToken), status, code);
    expectError(await get('/availability/days', daysQuery(), bookingToken), status, code);
    expectError(await get('/availability', slotsQuery(), bookingToken), status, code);
    expectError(await book({}, { 'x-booking-token': bookingToken }), status, code);
  }
});

test('sin la cabecera del token responde TOKEN_INVALID, aunque venga en la URL', async () => {
  const response = await request({ url: `/api/v1/public/session?token=${token}` });

  expectError(response, 404, 'TOKEN_INVALID');
});

test('GET /barbers lista solo los activos y en orden, sin token', async () => {
  await db.barber.createMany({
    data: [
      { name: 'Valeria', displayOrder: 1 },
      { name: 'Bruno', displayOrder: 1 },
      { name: 'Santi', isActive: false },
    ],
  });

  const response = await request({ url: '/api/v1/public/barbers' });

  expect(response.statusCode).toBe(200);
  expect(response.headers['cache-control']).toBe('public, max-age=60');
  const body = response.json();
  expect(barbersResponseSchema.parse(body)).toStrictEqual(body);
  expect(body.items.map((barber: { name: string }) => barber.name)).toEqual([
    'Mateo',
    'Bruno',
    'Valeria',
  ]);
});

test('GET /services lista solo los activos, sin campos internos', async () => {
  await db.service.create({
    data: { name: 'Barba', durationMinutes: 45, priceCop: 35000, isActive: false },
  });

  const response = await request({ url: '/api/v1/public/services' });

  expect(response.statusCode).toBe(200);
  expect(servicesResponseSchema.parse(response.json())).toStrictEqual({
    items: [
      {
        id: catalog.serviceId,
        name: 'Corte',
        description: '',
        durationMinutes: 60,
        priceCop: 45000,
        displayOrder: 0,
      },
    ],
  });
  expect(response.json().items[0]).not.toHaveProperty('isActive');
});

test('GET /availability/days indica qué días tienen horas', async () => {
  const response = await get('/availability/days', daysQuery());

  expect(response.statusCode).toBe(200);
  expect(availableDaysResponseSchema.parse(response.json())).toStrictEqual({
    items: [
      { date: '2027-01-03', hasAvailability: false },
      { date: '2027-01-04', hasAvailability: true },
      { date: '2027-01-05', hasAvailability: false },
    ],
  });
});

test('GET /availability/days limita el rango a horizonDays', async () => {
  expect((await get('/availability/days', daysQuery({ to: '2027-01-17' }))).statusCode).toBe(200);

  const tooLong = await get('/availability/days', daysQuery({ to: '2027-01-18' }));
  expectError(tooLong, 422, 'VALIDATION_ERROR');
  expect(tooLong.json().error.details.issues[0].path).toBe('to');
  expectError(
    await get('/availability/days', daysQuery({ to: '2027-01-02' })),
    422,
    'VALIDATION_ERROR',
  );
});

test('GET /availability devuelve las horas libres y ocupadas', async () => {
  await createAppointment({ ...catalog, startsAt: mondayAt10, endsAt: mondayAt11 });

  const response = await get('/availability', slotsQuery());

  expect(response.statusCode).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  const body = availabilityResponseSchema.parse(response.json());
  expect(body).toStrictEqual(response.json());
  expect(body.date).toBe('2027-01-04');
  expect(body.slots).toContainEqual({ start: mondayAt10, available: false });
  expect(body.slots).toContainEqual({ start: mondayAt11, available: true });
});

test('la disponibilidad valida los parámetros y el catálogo', async () => {
  const invalid = await get('/availability', slotsQuery({ date: '2027-02-30', barberId: 'x' }));
  expectError(invalid, 422, 'VALIDATION_ERROR');
  expect(
    invalid
      .json()
      .error.details.issues.map((issue: { path: string }) => issue.path)
      .sort(),
  ).toEqual(['barberId', 'date']);

  for (const [path, query] of [
    ['/availability', slotsQuery()],
    ['/availability/days', daysQuery()],
  ] as const) {
    expectError(await get(path, { ...query, barberId: randomUUID() }), 422, 'BARBER_NOT_AVAILABLE');
    expectError(
      await get(path, { ...query, serviceId: randomUUID() }),
      422,
      'SERVICE_NOT_AVAILABLE',
    );
  }
});

test('las fechas extremas no provocan un error 500', async () => {
  for (const year of ['0000', '1999']) {
    const date = `${year}-01-01`;
    expectError(await get('/availability', slotsQuery({ date })), 422, 'VALIDATION_ERROR');
    expectError(await book({ start: `${date}T15:00:00Z` }), 422, 'VALIDATION_ERROR');
  }

  const farAway = await get('/availability', slotsQuery({ date: '2999-12-31' }));
  expect(farAway.json().slots).toEqual([]);
  expectError(await book({ start: '2999-12-31T15:00:00Z' }), 422, 'SLOT_NOT_OFFERED');
});

test('con el token ya usado no se consulta disponibilidad', async () => {
  await book();

  expectError(await get('/availability', slotsQuery()), 410, 'TOKEN_EXPIRED');
  expectError(await get('/availability/days', daysQuery()), 410, 'TOKEN_EXPIRED');
});

test('POST /bookings crea la cita', async () => {
  const response = await book({ customerName: '  Andrés  ' });

  expect(response.statusCode).toBe(201);
  expect(createBookingResponseSchema.parse(response.json())).toStrictEqual(response.json());
  expect(response.json().booking).toEqual({
    id: expect.any(String),
    status: 'CONFIRMED',
    start: mondayAt10,
    end: mondayAt11,
    barber: { id: catalog.barberId, name: 'Mateo', photoUrl: null },
    service: { name: 'Corte', durationMinutes: 60, priceCop: 45000 },
    customerName: 'Andrés',
  });
});

test('POST /bookings rechaza datos no válidos', async () => {
  const bodies = [
    { barberId: 'x' },
    { start: '2027-01-04T10:00:00-05:00' },
    { customerName: ' A ' },
    { customerName: 'A'.repeat(61) },
    { customerName: 'Ana\nLuis' },
    { customerName: 'Ana\u0000' },
    { priceCop: 1 },
  ];
  for (const [index, body] of bodies.entries()) {
    // La forma se valida antes de buscar el token; se cambia para no llegar al límite por token
    const headers = { 'x-booking-token': String(index).padStart(43, 'A') };
    expectError(await book(body, headers), 422, 'VALIDATION_ERROR');
  }
  expectError(await book({}, { 'idempotency-key': 'no-es-un-uuid' }), 422, 'VALIDATION_ERROR');
  expect(await db.appointment.count()).toBe(0);
});

test('POST /bookings devuelve cada error de negocio', async () => {
  expectError(await book({ start: '2027-01-04T15:05:00Z' }), 422, 'SLOT_NOT_OFFERED');
  expectError(await book({ barberId: randomUUID() }), 422, 'BARBER_NOT_AVAILABLE');

  // Otro token para no llegar al límite de 5 intentos por minuto
  token = await issueTestToken(catalog.customerId);
  expectError(await book({ serviceId: randomUUID() }), 422, 'SERVICE_NOT_AVAILABLE');

  await createAppointment({ ...catalog, startsAt: mondayAt10, endsAt: mondayAt11 });
  expectError(await book(), 409, 'SLOT_TAKEN');

  await createAppointment({ ...catalog, startsAt: mondayAt11, endsAt: '2027-01-04T17:00:00Z' });
  expectError(await book({ start: '2027-01-04T17:00:00Z' }), 409, 'BOOKING_LIMIT_REACHED');
});

test('la misma Idempotency-Key devuelve la misma respuesta; otra clave, TOKEN_EXPIRED', async () => {
  const headers = { 'idempotency-key': randomUUID() };

  const first = await book({}, headers);
  const second = await book({}, headers);

  expect(first.statusCode).toBe(201);
  expect(second.statusCode).toBe(201);
  expect(second.json()).toEqual(first.json());
  expect(await db.appointment.count()).toBe(1);

  expectError(await book({ start: mondayAt11 }), 410, 'TOKEN_EXPIRED');
});

test('20 peticiones a la vez para la misma hora: un 201 y 19 SLOT_TAKEN', async () => {
  const tokens: string[] = [];
  for (let i = 0; i < 20; i++) {
    const customer = await db.customer.create({ data: { waId: `5731000000${10 + i}` } });
    tokens.push(await issueTestToken(customer.id));
  }

  const responses = await Promise.all(
    tokens.map((bookingToken) => book({}, { 'x-booking-token': bookingToken })),
  );

  expect(responses.filter((response) => response.statusCode === 201)).toHaveLength(1);
  for (const response of responses.filter((response) => response.statusCode !== 201)) {
    expectError(response, 409, 'SLOT_TAKEN');
  }
  expect(await db.appointment.count()).toBe(1);
});

test('el teléfono del cliente nunca aparece en las respuestas públicas', async () => {
  const responses = [
    await get('/session'),
    await get('/barbers'),
    await get('/services'),
    await get('/availability/days', daysQuery()),
    await get('/availability', slotsQuery()),
    await book(),
    await get('/session'),
  ];

  for (const response of responses) {
    expect(response.statusCode).toBeLessThan(300);
    expect(response.body).not.toContain('573001234567');
    expect(response.body).not.toContain('waId');
  }
});
