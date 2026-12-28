import { DateTime } from 'luxon';
import { afterAll, beforeEach, expect, test } from 'vitest';
import {
  getAvailability,
  getAvailableDays,
} from '../../src/domain/availability/availability-service';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

// Domingo 3 de enero de 2027; el barbero solo trabaja los lunes de 9:00 a 19:00 (Bogotá)
const deps = { db, clock: { now: () => DateTime.fromISO('2027-01-03T15:00:00Z') } };
const monday = '2027-01-04';
const at10 = { startsAt: '2027-01-04T15:00:00Z', endsAt: '2027-01-04T16:00:00Z' };

let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
});
afterAll(() => db.$disconnect());

async function availableStarts() {
  const slots = await getAvailability(deps, { ...catalog, date: monday });
  return slots.filter((slot) => slot.available).map((slot) => slot.start.toISO());
}

test('una cita confirmada ocupa la hora y una cancelada no', async () => {
  const appointment = await createAppointment({ ...catalog, ...at10 });
  expect(await availableStarts()).not.toContain('2027-01-04T15:00:00.000Z');

  await db.appointment.update({ where: { id: appointment.id }, data: { status: 'CANCELLED' } });
  expect(await availableStarts()).toContain('2027-01-04T15:00:00.000Z');
});

test('las citas y ausencias de otro barbero no afectan', async () => {
  const other = await db.barber.create({ data: { name: 'Bruno' } });
  await createAppointment({ ...catalog, ...at10, barberId: other.id });
  await db.timeOff.create({ data: { ...at10, barberId: other.id } });

  expect(await availableStarts()).toContain('2027-01-04T15:00:00.000Z');
});

test('una ausencia del barbero y un cierre del local bloquean sus horas', async () => {
  // El barbero falta de 9:00 a 14:00 y el local cierra de 14:00 a 17:00
  await db.timeOff.createMany({
    data: [
      {
        barberId: catalog.barberId,
        startsAt: '2027-01-04T14:00:00Z',
        endsAt: '2027-01-04T19:00:00Z',
      },
      { barberId: null, startsAt: '2027-01-04T19:00:00Z', endsAt: '2027-01-04T22:00:00Z' },
    ],
  });

  expect((await availableStarts())[0]).toBe('2027-01-04T22:00:00.000Z');
});

test('la lista de días indica cuáles tienen horas libres', async () => {
  await db.timeOff.create({
    data: { startsAt: '2027-01-11T05:00:00Z', endsAt: '2027-01-12T05:00:00Z' },
  });

  const days = await getAvailableDays(deps, { ...catalog, from: '2027-01-03', to: '2027-01-11' });

  expect(days).toHaveLength(9);
  // El lunes 11 el local está cerrado
  expect(days.filter((day) => day.hasAvailability)).toEqual([
    { date: monday, hasAvailability: true },
  ]);
});

test('un barbero o un servicio inactivo da error', async () => {
  await db.service.update({ where: { id: catalog.serviceId }, data: { isActive: false } });
  await expect(availableStarts()).rejects.toMatchObject({ code: 'SERVICE_NOT_AVAILABLE' });

  await db.barber.update({ where: { id: catalog.barberId }, data: { isActive: false } });
  await expect(availableStarts()).rejects.toMatchObject({ code: 'BARBER_NOT_AVAILABLE' });
});
