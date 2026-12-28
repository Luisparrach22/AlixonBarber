import { DateTime } from 'luxon';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  consumeToken,
  issueToken,
  resolveToken,
} from '../../src/domain/booking-token/booking-token-service';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

const now = DateTime.fromISO('2027-01-04T12:00:00Z');
const tokenPepper = 'p'.repeat(32);

let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
});
afterAll(() => db.$disconnect());

// Permite simular que ha pasado el tiempo
function depsAt(time: DateTime) {
  return { db, tokenPepper, clock: { now: () => time } };
}

function issue(time = now) {
  return db.$transaction((tx) => issueToken(tx, depsAt(time), catalog.customerId));
}

test('el token tiene 43 caracteres y en la BD solo se guarda su hash', async () => {
  const token = await issue();

  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const row = await db.bookingToken.findFirstOrThrow();
  expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  expect(row.expiresAt.toISOString()).toBe('2027-01-05T12:00:00.000Z');
});

test('un token vigente devuelve su cliente', async () => {
  const token = await issue();

  expect(await resolveToken(depsAt(now), token)).toMatchObject({
    status: 'ACTIVE',
    customer: { id: catalog.customerId, name: 'Ana' },
  });
});

test('un token desconocido es TOKEN_INVALID', async () => {
  await expect(resolveToken(depsAt(now), 'no-existe')).rejects.toMatchObject({
    code: 'TOKEN_INVALID',
  });
});

test('un token caduca a las 24 horas', async () => {
  const token = await issue();

  const before = depsAt(now.plus({ hours: 23, minutes: 59 }));
  expect(await resolveToken(before, token)).toMatchObject({ status: 'ACTIVE' });
  await expect(resolveToken(depsAt(now.plus({ hours: 24 })), token)).rejects.toMatchObject({
    code: 'TOKEN_EXPIRED',
  });
});

test('un token nuevo revoca el anterior', async () => {
  const first = await issue();
  const second = await issue();

  await expect(resolveToken(depsAt(now), first)).rejects.toMatchObject({ code: 'TOKEN_REVOKED' });
  expect(await resolveToken(depsAt(now), second)).toMatchObject({ status: 'ACTIVE' });
});

test('el sexto enlace en una hora es LINK_RATE_LIMITED y no revoca el último', async () => {
  let token = '';
  for (let i = 0; i < 5; i++) token = await issue();

  await expect(issue()).rejects.toMatchObject({ code: 'LINK_RATE_LIMITED' });
  expect(await resolveToken(depsAt(now), token)).toMatchObject({ status: 'ACTIVE' });

  // Pasada una hora se puede pedir otro
  expect(await issue(now.plus({ hours: 1 }))).toHaveLength(43);
});

test('un token usado devuelve su cita y no se puede volver a usar', async () => {
  const token = await issue();
  const { id: tokenId } = await db.bookingToken.findFirstOrThrow();
  const appointment = await createAppointment({
    ...catalog,
    startsAt: '2027-01-04T15:00:00Z',
    endsAt: '2027-01-04T16:00:00Z',
  });
  const consume = () =>
    db.$transaction((tx) => consumeToken(tx, { now: () => now }, tokenId, appointment.id));

  await consume();

  expect(await resolveToken(depsAt(now), token)).toEqual({
    status: 'USED',
    appointmentId: appointment.id,
  });
  await expect(consume()).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });
});
