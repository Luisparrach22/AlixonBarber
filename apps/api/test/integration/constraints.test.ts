import { afterAll, beforeEach, expect, test } from 'vitest';
import { getPgError } from '../../src/infra/db-errors';
import { cleanDb, createAppointment, createCatalog, db } from '../helpers/db';

beforeEach(cleanDb);
afterAll(() => db.$disconnect());

// Devuelve el error de Postgres que provoca la operación, o null si no falla
async function pgErrorOf(operation: Promise<unknown>) {
  try {
    await operation;
    return null;
  } catch (error) {
    return getPgError(error);
  }
}

const at10 = { startsAt: '2027-01-04T10:00:00Z', endsAt: '2027-01-04T11:00:00Z' };
const at1030 = { startsAt: '2027-01-04T10:30:00Z', endsAt: '2027-01-04T11:30:00Z' };
const at11 = { startsAt: '2027-01-04T11:00:00Z', endsAt: '2027-01-04T12:00:00Z' };

test('la migración contiene las restricciones contra solapes', async () => {
  const rows = await db.$queryRaw`
    select conname from pg_constraint where contype = 'x' order by conname
  `;

  expect(rows).toEqual([
    { conname: 'appointments_no_overlap' },
    { conname: 'working_hours_no_overlap' },
  ]);
});

test('dos citas CONFIRMED solapadas del mismo barbero fallan con 23P01', async () => {
  const catalog = await createCatalog();
  await createAppointment({ ...catalog, ...at10 });

  const error = await pgErrorOf(createAppointment({ ...catalog, ...at1030 }));

  expect(error?.code).toBe('23P01');
  expect(error?.message).toContain('appointments_no_overlap');
  expect(await db.appointment.count()).toBe(1);
});

test('una cita CANCELLED no ocupa la hora', async () => {
  const catalog = await createCatalog();
  await createAppointment({ ...catalog, ...at10, status: 'CANCELLED' });
  await createAppointment({ ...catalog, ...at1030 });

  expect(await db.appointment.count()).toBe(2);
});

test('otro barbero puede tener una cita a la misma hora', async () => {
  const catalog = await createCatalog();
  const otherBarber = await db.barber.create({ data: { name: 'Bruno' } });
  await createAppointment({ ...catalog, ...at10 });
  await createAppointment({ ...catalog, ...at10, barberId: otherBarber.id });

  expect(await db.appointment.count()).toBe(2);
});

test('dos citas seguidas se permiten, salvo que el margen de la primera lo impida', async () => {
  const catalog = await createCatalog();
  const first = await createAppointment({ ...catalog, ...at10 });
  const second = await createAppointment({ ...catalog, ...at11 });
  await db.appointment.delete({ where: { id: second.id } });
  await db.appointment.update({
    where: { id: first.id },
    data: { blockedUntil: '2027-01-04T11:10:00Z' },
  });

  const error = await pgErrorOf(createAppointment({ ...catalog, ...at11 }));

  expect(error?.code).toBe('23P01');
});

test('los tramos de horario solapados del mismo día fallan con 23P01', async () => {
  const { barberId } = await createCatalog();
  await db.workingHours.create({
    data: { barberId, weekday: 1, startMinute: 540, endMinute: 780 },
  });
  // Turno partido y otro día: permitidos
  await db.workingHours.createMany({
    data: [
      { barberId, weekday: 1, startMinute: 780, endMinute: 1140 },
      { barberId, weekday: 2, startMinute: 540, endMinute: 780 },
    ],
  });

  const error = await pgErrorOf(
    db.workingHours.create({ data: { barberId, weekday: 1, startMinute: 600, endMinute: 660 } }),
  );

  expect(error?.code).toBe('23P01');
  expect(error?.message).toContain('working_hours_no_overlap');
});

test('los CHECK de servicios rechazan precio negativo y duraciones no válidas', async () => {
  const service = { name: 'Corte', durationMinutes: 60, priceCop: 45000 };
  const create = (change: object) =>
    pgErrorOf(db.service.create({ data: { ...service, ...change } }));

  expect((await create({ priceCop: -1 }))?.message).toContain('services_price_cop_check');
  expect((await create({ durationMinutes: 62 }))?.message).toContain(
    'services_duration_minutes_check',
  );
  expect((await create({ durationMinutes: 485 }))?.message).toContain(
    'services_duration_minutes_check',
  );
  expect((await create({ name: 'C' }))?.message).toContain('services_name_check');
  expect(await create({ priceCop: 0 })).toBeNull();
});

test('el CHECK de clientes rechaza un wa_id que no sean de 8 a 15 dígitos', async () => {
  for (const waId of ['57300abc4567', '+573001234567', '1234567', '1234567890123456']) {
    const error = await pgErrorOf(db.customer.create({ data: { waId } }));
    expect(error?.code).toBe('23514');
    expect(error?.message).toContain('customers_wa_id_check');
  }
});

test('los CHECK de fechas rechazan un final anterior al inicio', async () => {
  const catalog = await createCatalog();
  const appointment = { ...catalog, startsAt: at10.endsAt, endsAt: at10.startsAt };
  const timeOff = { startsAt: at10.endsAt, endsAt: at10.startsAt };

  expect((await pgErrorOf(createAppointment(appointment)))?.code).toBe('23514');
  expect(
    (await pgErrorOf(createAppointment({ ...catalog, ...at10, blockedUntil: at10.startsAt })))
      ?.message,
  ).toContain('appointments_blocked_until_check');
  expect((await pgErrorOf(db.timeOff.create({ data: timeOff })))?.message).toContain(
    'time_off_ends_at_check',
  );
});

test('los ajustes del negocio solo admiten una fila y valores dentro de rango', async () => {
  const settings = { address: 'Calle 70', whatsappNumber: '573000000000' };
  const create = (change: object) =>
    pgErrorOf(db.businessSettings.create({ data: { ...settings, ...change } }));

  expect((await create({ id: 2 }))?.message).toContain('business_settings_id_check');
  expect((await create({ slotMinutes: 7 }))?.message).toContain(
    'business_settings_slot_minutes_check',
  );
  expect((await create({ horizonDays: 91 }))?.message).toContain(
    'business_settings_horizon_days_check',
  );
  expect(await create({})).toBeNull();
});
