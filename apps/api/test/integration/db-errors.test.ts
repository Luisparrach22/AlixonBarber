import { afterAll, beforeEach, expect, test } from 'vitest';
import { toDomainError } from '../../src/infra/db-errors';
import { cleanDb, createAppointment, createCatalog, db } from '../helpers/db';

beforeEach(cleanDb);
afterAll(() => db.$disconnect());

async function domainErrorOf(operation: Promise<unknown>) {
  try {
    await operation;
    return null;
  } catch (error) {
    return toDomainError(error);
  }
}

const slot = { startsAt: '2027-01-04T10:00:00Z', endsAt: '2027-01-04T11:00:00Z' };

test('una cita solapada se convierte en SLOT_TAKEN', async () => {
  const catalog = await createCatalog();
  await createAppointment({ ...catalog, ...slot });

  const error = await domainErrorOf(createAppointment({ ...catalog, ...slot }));

  expect(error).toMatchObject({ name: 'DomainError', code: 'SLOT_TAKEN' });
});

test('un tramo de horario solapado se convierte en WORKING_HOURS_OVERLAP', async () => {
  const { barberId } = await createCatalog();
  const data = { barberId, weekday: 1, startMinute: 540, endMinute: 1140 };
  await db.workingHours.create({ data });

  const error = await domainErrorOf(db.workingHours.create({ data }));

  expect(error).toMatchObject({ name: 'DomainError', code: 'WORKING_HOURS_OVERLAP' });
});

test('un nombre de servicio repetido se convierte en SERVICE_NAME_TAKEN', async () => {
  const data = { name: 'Corte', durationMinutes: 60, priceCop: 45000 };
  await db.service.create({ data });

  const error = await domainErrorOf(db.service.create({ data }));

  expect(error).toMatchObject({ name: 'DomainError', code: 'SERVICE_NAME_TAKEN' });
});

test('un CHECK se convierte en VALIDATION_ERROR, también en una consulta SQL directa', async () => {
  const error = await domainErrorOf(
    db.$executeRaw`insert into customers (wa_id) values ('no-es-un-numero')`,
  );

  expect(error).toMatchObject({ name: 'DomainError', code: 'VALIDATION_ERROR' });
});

test('una idempotency_key repetida no se convierte: la resuelve quien crea la reserva', async () => {
  const catalog = await createCatalog();
  const idempotencyKey = '11111111-1111-4111-8111-111111111111';
  await createAppointment({ ...catalog, ...slot, idempotencyKey });

  const error = await domainErrorOf(
    createAppointment({
      ...catalog,
      startsAt: '2027-01-05T10:00:00Z',
      endsAt: '2027-01-05T11:00:00Z',
      idempotencyKey,
    }),
  );

  expect(error).toMatchObject({ code: 'P2002' });
});

test('un error que no viene de Postgres se devuelve igual', () => {
  const error = new Error('otro');

  expect(toDomainError(error)).toBe(error);
});
