import { randomUUID } from 'node:crypto';
import { DateTime } from 'luxon';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { type CreateBookingInput, createBooking } from '../../src/domain/booking/create-booking';
import { issueToken, resolveToken } from '../../src/domain/booking-token/booking-token-service';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

// Domingo 3 de enero de 2027. El barbero trabaja los lunes de 9:00 a 19:00 (Bogotá, UTC-5).
const now = DateTime.fromISO('2027-01-03T15:00:00Z');
const deps = { db, tokenPepper: 'p'.repeat(32), clock: { now: () => now } };
const mondayAt10 = '2027-01-04T15:00:00.000Z';
const mondayAt11 = '2027-01-04T16:00:00.000Z';

let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
});
afterAll(() => db.$disconnect());

function issue(customerId = catalog.customerId) {
  return db.$transaction((tx) => issueToken(tx, deps, customerId));
}

function inputWith(token: string, change: Partial<CreateBookingInput> = {}): CreateBookingInput {
  return {
    token,
    barberId: catalog.barberId,
    serviceId: catalog.serviceId,
    start: mondayAt10,
    customerName: 'Andrés',
    idempotencyKey: randomUUID(),
    ...change,
  };
}

// Códigos de error de las promesas que fallaron
function errorCodes(results: PromiseSettledResult<unknown>[]) {
  return results.filter((result) => result.status === 'rejected').map((r) => r.reason.code);
}

test('una reserva guarda la cita, usa el token y encola la confirmación', async () => {
  await db.businessSettings.updateMany({ data: { bufferMinutes: 10 } });
  const token = await issue();

  const booking = await createBooking(deps, inputWith(token));

  expect(booking).toEqual({
    id: expect.any(String),
    status: 'CONFIRMED',
    start: mondayAt10,
    end: mondayAt11,
    barber: { id: catalog.barberId, name: 'Mateo', photoUrl: null },
    service: { name: 'Corte', durationMinutes: 60, priceCop: 45000 },
    customerName: 'Andrés',
  });

  const appointment = await db.appointment.findUniqueOrThrow({ where: { id: booking.id } });
  expect(appointment.blockedUntil.toISOString()).toBe('2027-01-04T16:10:00.000Z');
  expect(appointment.source).toBe('WHATSAPP_WEB');

  expect(await resolveToken(deps, token)).toEqual({ status: 'USED', appointmentId: booking.id });
  expect((await db.customer.findFirstOrThrow()).name).toBe('Andrés');
  expect(await db.outboxMessage.findMany()).toMatchObject([
    {
      kind: 'BOOKING_CONFIRMATION',
      status: 'PENDING',
      toWaId: '573001234567',
      dedupeKey: `confirmation:${booking.id}`,
      payload: { body: expect.stringContaining('lunes 4 de enero a las 10:00 a. m.') },
    },
  ]);
  expect(await db.auditLog.findMany()).toMatchObject([
    { action: 'appointment.created', actorType: 'CUSTOMER', entityId: booking.id },
  ]);
});

// Se repite porque el orden en que llegan las reservas cambia en cada ejecución
test('de 20 reservas a la vez para la misma hora solo entra una', { repeats: 29 }, async () => {
  const inputs: CreateBookingInput[] = [];
  for (let i = 0; i < 20; i++) {
    const customer = await db.customer.create({ data: { waId: `5731000000${10 + i}` } });
    inputs.push(inputWith(await issue(customer.id)));
  }

  const results = await Promise.allSettled(inputs.map((input) => createBooking(deps, input)));

  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(errorCodes(results)).toEqual(Array(19).fill('SLOT_TAKEN'));
  expect(await db.appointment.count()).toBe(1);
  expect(await db.outboxMessage.count()).toBe(1);
  expect(await db.bookingToken.count({ where: { usedAt: { not: null } } })).toBe(1);
});

test('la misma clave de idempotencia devuelve la misma cita, también a la vez', async () => {
  const input = inputWith(await issue());

  const [first, second] = await Promise.all([
    createBooking(deps, input),
    createBooking(deps, input),
  ]);
  const third = await createBooking(deps, input);

  expect(second).toEqual(first);
  expect(third).toEqual(first);
  expect(await db.appointment.count()).toBe(1);
});

test('un token no sirve para dos citas, ni siquiera a la vez', async () => {
  const token = await issue();

  const results = await Promise.allSettled([
    createBooking(deps, inputWith(token)),
    createBooking(deps, inputWith(token, { start: mondayAt11 })),
  ]);

  expect(errorCodes(results)).toEqual(['TOKEN_EXPIRED']);
  expect(await db.appointment.count()).toBe(1);
  await expect(createBooking(deps, inputWith(token))).rejects.toMatchObject({
    code: 'TOKEN_EXPIRED',
  });
});

test('si la hora ya está ocupada no se guarda nada y el token sigue vigente', async () => {
  const other = await db.customer.create({ data: { waId: '573109999999' } });
  await createAppointment({
    ...catalog,
    customerId: other.id,
    startsAt: mondayAt10,
    endsAt: mondayAt11,
  });
  const token = await issue();

  await expect(createBooking(deps, inputWith(token))).rejects.toMatchObject({ code: 'SLOT_TAKEN' });

  expect(await resolveToken(deps, token)).toMatchObject({ status: 'ACTIVE' });
  expect(await db.outboxMessage.count()).toBe(0);
  expect((await db.customer.findUniqueOrThrow({ where: { id: catalog.customerId } })).name).toBe(
    'Ana',
  );
});

test('rechaza las horas que la web no debería ofrecer', async () => {
  // Cierre del local el lunes 11 completo
  await db.timeOff.create({
    data: { startsAt: '2027-01-11T05:00:00Z', endsAt: '2027-01-12T05:00:00Z' },
  });
  const token = await issue();
  const starts = {
    desalineada: '2027-01-04T15:05:00Z',
    pasada: '2026-12-28T15:00:00Z',
    'fuera de horario': '2027-01-04T23:30:00Z',
    'día sin horario': '2027-01-05T15:00:00Z',
    'fuera del horizonte': '2027-01-18T15:00:00Z',
    'local cerrado': '2027-01-11T15:00:00Z',
  };

  for (const [reason, start] of Object.entries(starts)) {
    await expect(createBooking(deps, inputWith(token, { start })), reason).rejects.toMatchObject({
      code: 'SLOT_NOT_OFFERED',
    });
  }
  expect(await resolveToken(deps, token)).toMatchObject({ status: 'ACTIVE' });
});

test('un cliente con 2 citas futuras recibe BOOKING_LIMIT_REACHED', async () => {
  await createBooking(deps, inputWith(await issue()));
  await createBooking(deps, inputWith(await issue(), { start: mondayAt11 }));

  const third = inputWith(await issue(), { start: '2027-01-04T17:00:00Z' });
  await expect(createBooking(deps, third)).rejects.toMatchObject({ code: 'BOOKING_LIMIT_REACHED' });

  // Cancelar una deja sitio para otra
  await db.appointment.updateMany({
    where: { startsAt: mondayAt10 },
    data: { status: 'CANCELLED' },
  });
  expect(await createBooking(deps, third)).toMatchObject({ status: 'CONFIRMED' });
});

test('un barbero o servicio inexistente o inactivo no se puede reservar', async () => {
  const token = await issue();
  await expect(
    createBooking(deps, inputWith(token, { serviceId: randomUUID() })),
  ).rejects.toMatchObject({ code: 'SERVICE_NOT_AVAILABLE' });

  await db.barber.updateMany({ data: { isActive: false } });
  await expect(createBooking(deps, inputWith(token))).rejects.toMatchObject({
    code: 'BARBER_NOT_AVAILABLE',
  });
});
