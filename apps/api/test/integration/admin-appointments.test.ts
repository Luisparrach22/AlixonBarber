import { randomUUID } from 'node:crypto';
import { DateTime } from 'luxon';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { adminHeaders, createAdmin, createTestApp, now } from '../helpers/app';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

// Domingo 3 de enero de 2027. El barbero trabaja los lunes de 9:00 a 19:00 (Bogotá, UTC-5).
const base = '/api/v1/admin';
let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;
let headers: Awaited<ReturnType<typeof adminHeaders>>;
let adminId: string;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
  adminId = (await createAdmin()).id;
  headers = await adminHeaders(adminId);
});
afterAll(() => db.$disconnect());

function appointmentAt(startsAt: string, change: object = {}) {
  const endsAt = new Date(Date.parse(startsAt) + 3_600_000).toISOString();
  return createAppointment({ ...catalog, startsAt, endsAt, ...change });
}

async function get(url: string) {
  const app = await createTestApp();
  return app.inject({ url: base + url, headers });
}

async function create(change: object = {}, idempotencyKey: string = randomUUID(), time = now) {
  const app = await createTestApp({}, { clock: { now: () => time } });
  return app.inject({
    method: 'POST',
    url: `${base}/appointments`,
    headers: { ...(await adminHeaders(adminId, time)), 'idempotency-key': idempotencyKey },
    payload: {
      barberId: catalog.barberId,
      serviceId: catalog.serviceId,
      start: '2027-01-04T15:00:00.000Z',
      customerWaId: '573105550000',
      customerName: 'Carlos',
      ...change,
    },
  });
}

async function changeStatus(id: string, payload: object) {
  const app = await createTestApp();
  return app.inject({
    method: 'PATCH',
    url: `${base}/appointments/${id}/status`,
    headers,
    payload,
  });
}

test('la agenda de un día usa la hora local e incluye todos los estados', async () => {
  // Las 23:30 y las 00:00 del 4 de enero en Bogotá
  await appointmentAt('2027-01-05T04:30:00Z', { status: 'CANCELLED' });
  await appointmentAt('2027-01-04T05:00:00Z');
  await appointmentAt('2027-01-05T05:30:00Z');

  const body = (await get('/appointments?date=2027-01-04')).json();

  expect(body.nextCursor).toBeNull();
  expect(body.items.map((item: { start: string }) => item.start)).toEqual([
    '2027-01-04T05:00:00.000Z',
    '2027-01-05T04:30:00.000Z',
  ]);
  expect(body.items[0]).toEqual({
    id: expect.any(String),
    status: 'CONFIRMED',
    source: 'WHATSAPP_WEB',
    start: '2027-01-04T05:00:00.000Z',
    end: '2027-01-04T06:00:00.000Z',
    barber: { id: catalog.barberId, name: 'Mateo' },
    service: { id: catalog.serviceId, name: 'Corte', durationMinutes: 60, priceCop: 45000 },
    customer: { name: 'Ana', waId: '573001234567' },
    cancelReason: null,
    createdAt: expect.any(String),
  });
});

test('la agenda se puede filtrar por barbero', async () => {
  const other = await db.barber.create({ data: { name: 'Bruno' } });
  await appointmentAt('2027-01-04T15:00:00Z');
  await appointmentAt('2027-01-04T15:00:00Z', { barberId: other.id });

  const body = (await get(`/appointments?date=2027-01-04&barberId=${other.id}`)).json();

  expect(body.items).toHaveLength(1);
  expect(body.items[0].barber.name).toBe('Bruno');
});

test('la búsqueda por rango va por páginas sin repetir ni saltar citas', async () => {
  // Dos barberos a la misma hora: el orden se decide por el id
  const other = await db.barber.create({ data: { name: 'Bruno' } });
  for (const hour of ['15', '17', '19']) {
    await appointmentAt(`2027-01-04T${hour}:00:00Z`);
    await appointmentAt(`2027-01-04T${hour}:00:00Z`, { barberId: other.id });
  }
  await appointmentAt('2027-01-05T15:00:00Z', { status: 'CANCELLED' });

  const url = '/appointments?from=2027-01-01&to=2027-01-31&status=CONFIRMED&limit=3';
  const first = (await get(url)).json();
  // Que la última cita de la página cambie de estado no debe descolocar la siguiente
  await db.appointment.update({ where: { id: first.items[2].id }, data: { status: 'CANCELLED' } });
  const second = (await get(`${url}&cursor=${first.nextCursor}`)).json();

  const ids = [...first.items, ...second.items].map((item) => item.id);
  expect(new Set(ids).size).toBe(6);
  expect(second.nextCursor).toBeNull();
});

test('la agenda pide un día o un rango, pero no ambos ni ninguno', async () => {
  for (const query of ['', '?date=2027-01-04&from=2027-01-01', '?from=2027-01-01', '?cursor=x']) {
    expect((await get(`/appointments${query}`)).statusCode).toBe(422);
  }
});

test('el detalle cuenta las citas anteriores del cliente', async () => {
  await appointmentAt('2026-12-07T15:00:00Z', { status: 'COMPLETED' });
  await appointmentAt('2026-12-14T15:00:00Z', { status: 'CANCELLED' });
  const { id } = await appointmentAt('2027-01-04T15:00:00Z');
  await appointmentAt('2027-01-04T17:00:00Z');

  const response = await get(`/appointments/${id}`);

  expect(response.json()).toMatchObject({ id, customer: { previousAppointmentsCount: 2 } });
  expect((await get(`/appointments/${randomUUID()}`)).statusCode).toBe(404);
});

test('el dueño puede apuntar una cita a un cliente nuevo', async () => {
  const response = await create();

  expect(response.statusCode).toBe(201);
  const appointment = response.json();
  expect(appointment).toMatchObject({
    status: 'CONFIRMED',
    source: 'ADMIN',
    customer: { name: 'Carlos', waId: '573105550000', previousAppointmentsCount: 0 },
  });
  // Nunca ha escrito por WhatsApp, así que no se le puede enviar la confirmación
  expect(await db.outboxMessage.count()).toBe(0);
  expect(await db.auditLog.findMany()).toMatchObject([
    {
      action: 'appointment.created',
      actorType: 'ADMIN',
      actorId: adminId,
      entityId: appointment.id,
    },
  ]);
});

test('la confirmación solo se envía si el cliente escribió en las últimas 24 horas', async () => {
  const customerWaId = '573001234567';
  const wroteAt = (hours: number) =>
    db.customer.update({
      where: { waId: customerWaId },
      data: { lastInboundAt: now.minus({ hours }).toJSDate() },
    });

  await wroteAt(24);
  expect((await create({ customerWaId })).statusCode).toBe(201);
  expect(await db.outboxMessage.count()).toBe(0);

  await wroteAt(23);
  const response = await create({ customerWaId, start: '2027-01-04T17:00:00.000Z' });
  expect(await db.outboxMessage.findMany()).toMatchObject([
    { toWaId: customerWaId, dedupeKey: `confirmation:${response.json().id}` },
  ]);
});

test('el dueño se salta la antelación mínima y el límite de citas, pero no el pasado', async () => {
  // Lunes 4 a las 9:50. La antelación mínima es de 60 minutos.
  const time = DateTime.fromISO('2027-01-04T14:50:00Z');
  const customerWaId = '573001234567';
  await appointmentAt('2027-01-04T17:00:00Z');
  await appointmentAt('2027-01-04T18:00:00Z');

  expect((await create({ customerWaId }, randomUUID(), time)).statusCode).toBe(201);

  const past = await create({ start: '2027-01-04T14:45:00.000Z' }, randomUUID(), time);
  expect(past.json().error.code).toBe('SLOT_NOT_OFFERED');
});

test('una cita del dueño no puede pisar otra', async () => {
  await appointmentAt('2027-01-04T15:00:00Z');

  const response = await create();

  expect(response.statusCode).toBe(409);
  expect(response.json().error.code).toBe('SLOT_TAKEN');
  // Tampoco queda creado el cliente
  expect(await db.customer.count()).toBe(1);
});

test('repetir la clave de idempotencia devuelve la misma cita', async () => {
  const key = randomUUID();

  const [first, second] = await Promise.all([create({}, key), create({}, key)]);

  expect([first.statusCode, second.statusCode]).toEqual([201, 201]);
  expect(second.json()).toEqual(first.json());
  expect(await db.appointment.count()).toBe(1);
});

test('la disponibilidad del dueño incluye las horas sin antelación mínima', async () => {
  const time = DateTime.fromISO('2027-01-04T14:50:00Z');
  const app = await createTestApp({}, { clock: { now: () => time } });
  const { barberId, serviceId } = catalog;

  const response = await app.inject({
    url: `${base}/availability`,
    query: { barberId, serviceId, date: '2027-01-04' },
    headers: await adminHeaders(adminId, time),
  });

  expect(response.json().slots[0]).toEqual({ start: '2027-01-04T15:00:00.000Z', available: true });
  expect(response.headers['cache-control']).toBe('no-store');
});

test('completar, cancelar y marcar como no presentada', async () => {
  const past = await appointmentAt('2027-01-02T15:00:00Z');
  const missed = await appointmentAt('2027-01-02T17:00:00Z');
  const future = await appointmentAt('2027-01-04T15:00:00Z');

  expect((await changeStatus(past.id, { status: 'COMPLETED' })).json().status).toBe('COMPLETED');
  expect((await changeStatus(missed.id, { status: 'NO_SHOW' })).json().status).toBe('NO_SHOW');
  const cancelled = await changeStatus(future.id, { status: 'CANCELLED', cancelReason: 'Viaje' });
  expect(cancelled.json()).toMatchObject({ status: 'CANCELLED', cancelReason: 'Viaje' });

  const actions = (await db.auditLog.findMany()).map((row) => row.action).sort();
  expect(actions).toEqual([
    'appointment.cancelled',
    'appointment.completed',
    'appointment.no_show',
  ]);
  // Cancelar no envía ningún WhatsApp
  expect(await db.outboxMessage.count()).toBe(0);
});

test('al cancelar se descarta la confirmación que aún no se ha enviado', async () => {
  await db.customer.updateMany({ data: { lastInboundAt: now.toJSDate() } });
  const customerWaId = '573001234567';
  const cancelled = (await create({ customerWaId })).json();
  const other = (await create({ customerWaId, start: '2027-01-04T17:00:00.000Z' })).json();

  await changeStatus(cancelled.id, { status: 'CANCELLED' });

  const messages = await db.outboxMessage.findMany({ orderBy: { status: 'asc' } });
  expect(messages).toMatchObject([
    {
      dedupeKey: `confirmation:${cancelled.id}`,
      status: 'FAILED',
      payload: null,
      lastError: 'APPOINTMENT_CANCELLED',
    },
    { dedupeKey: `confirmation:${other.id}`, status: 'PENDING' },
  ]);
});

test('un cambio de estado no permitido no guarda nada', async () => {
  const future = await appointmentAt('2027-01-04T15:00:00Z');

  const early = await changeStatus(future.id, { status: 'COMPLETED' });
  expect(early.statusCode).toBe(409);
  expect(early.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  expect((await changeStatus(future.id, { status: 'CONFIRMED' })).statusCode).toBe(422);
  expect((await changeStatus(randomUUID(), { status: 'CANCELLED' })).statusCode).toBe(404);
  expect(await db.auditLog.count()).toBe(0);
});

test('de dos cambios de estado a la vez solo entra uno', async () => {
  const past = await appointmentAt('2027-01-02T15:00:00Z');

  const responses = await Promise.all([
    changeStatus(past.id, { status: 'COMPLETED' }),
    changeStatus(past.id, { status: 'NO_SHOW' }),
  ]);

  expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 409]);
  expect(await db.auditLog.count()).toBe(1);
});
