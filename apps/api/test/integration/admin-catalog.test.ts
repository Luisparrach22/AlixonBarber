import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { adminHeaders, createAdmin, createTestApp } from '../helpers/app';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;
let headers: Awaited<ReturnType<typeof adminHeaders>>;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
  headers = await adminHeaders((await createAdmin()).id);
});
afterAll(() => db.$disconnect());

async function send(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  payload?: object,
) {
  const app = await createTestApp();
  return app.inject({ method, url: `/api/v1/admin${url}`, headers, payload });
}

async function auditActions() {
  return (await db.auditLog.findMany({ orderBy: { createdAt: 'asc' } })).map((row) => row.action);
}

test('crear y editar un barbero', async () => {
  const created = await send('POST', '/barbers', { name: 'Bruno', displayOrder: 2 });
  expect(created.statusCode).toBe(201);
  const barber = created.json();
  expect(barber).toEqual({
    id: expect.any(String),
    name: 'Bruno',
    photoUrl: null,
    displayOrder: 2,
    isActive: true,
  });

  const photoUrl = 'https://example.com/bruno.jpg';
  const updated = await send('PATCH', `/barbers/${barber.id}`, { photoUrl });
  expect(updated.json()).toEqual({ ...barber, photoUrl });

  const names = (await send('GET', '/barbers')).json().items.map((b: { name: string }) => b.name);
  expect(names).toEqual(['Mateo', 'Bruno']);
  expect(await auditActions()).toEqual(['barber.created', 'barber.updated']);
});

test('desactivar un barbero lo oculta al público y mantiene sus citas', async () => {
  await createAppointment({
    ...catalog,
    startsAt: '2027-01-04T15:00:00Z',
    endsAt: '2027-01-04T16:00:00Z',
  });

  await send('PATCH', `/barbers/${catalog.barberId}`, { isActive: false });

  const app = await createTestApp();
  expect((await app.inject('/api/v1/public/barbers')).json().items).toEqual([]);
  expect((await send('GET', '/barbers')).json().items).toMatchObject([{ isActive: false }]);
  const agenda = (await send('GET', '/appointments?date=2027-01-04')).json();
  expect(agenda.items).toMatchObject([{ status: 'CONFIRMED', barber: { name: 'Mateo' } }]);
});

test('el horario se reemplaza entero y admite turnos partidos', async () => {
  const url = `/barbers/${catalog.barberId}/working-hours`;
  const ranges = [
    { weekday: 2, startMinute: 540, endMinute: 720 },
    { weekday: 2, startMinute: 720, endMinute: 1140 },
  ];

  const response = await send('PUT', url, { ranges });

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ ranges });
  expect((await send('GET', url)).json()).toEqual({ ranges });
  expect(await auditActions()).toEqual(['working_hours.replaced']);
});

test('un horario con tramos solapados se rechaza y se conserva el anterior', async () => {
  const url = `/barbers/${catalog.barberId}/working-hours`;

  const overlap = await send('PUT', url, {
    ranges: [
      { weekday: 2, startMinute: 540, endMinute: 720 },
      { weekday: 2, startMinute: 700, endMinute: 800 },
    ],
  });
  expect(overlap.statusCode).toBe(422);
  expect(overlap.json().error.code).toBe('WORKING_HOURS_OVERLAP');

  const backwards = [{ weekday: 2, startMinute: 720, endMinute: 540 }];
  expect((await send('PUT', url, { ranges: backwards })).json().error.code).toBe(
    'VALIDATION_ERROR',
  );

  expect((await send('GET', url)).json().ranges).toEqual([
    { weekday: 1, startMinute: 540, endMinute: 1140 },
  ]);
  expect(await auditActions()).toEqual([]);
});

test('dos cambios de horario a la vez no se mezclan', async () => {
  const url = `/barbers/${catalog.barberId}/working-hours`;
  const morning = { ranges: [{ weekday: 1, startMinute: 540, endMinute: 720 }] };
  const evening = { ranges: [{ weekday: 1, startMinute: 900, endMinute: 1140 }] };

  await Promise.all([send('PUT', url, morning), send('PUT', url, evening)]);

  expect((await send('GET', url)).json().ranges).toHaveLength(1);
});

test('crear, listar y borrar ausencias', async () => {
  // Del 3 al 6 de enero en hora de Bogotá, para todo el local
  const closed = await send('POST', '/time-off', {
    barberId: null,
    startsAt: '2027-01-03T05:00:00Z',
    endsAt: '2027-01-07T05:00:00Z',
    reason: 'Vacaciones',
  });
  expect(closed.statusCode).toBe(201);
  expect(closed.json()).toEqual({
    id: expect.any(String),
    barberId: null,
    startsAt: '2027-01-03T05:00:00.000Z',
    endsAt: '2027-01-07T05:00:00.000Z',
    reason: 'Vacaciones',
  });

  const list = async (from: string, to: string) =>
    (await send('GET', `/time-off?from=${from}&to=${to}`)).json().items.length;
  expect(await list('2027-01-06', '2027-01-20')).toBe(1);
  expect(await list('2027-01-07', '2027-01-20')).toBe(0);

  const url = `/time-off/${closed.json().id}`;
  expect((await send('DELETE', url)).statusCode).toBe(204);
  expect((await send('DELETE', url)).statusCode).toBe(404);
  expect(await auditActions()).toEqual(['time_off.created', 'time_off.deleted']);
});

test('una ausencia no puede acabar antes de empezar', async () => {
  const response = await send('POST', '/time-off', {
    barberId: catalog.barberId,
    startsAt: '2027-01-04T10:00:00Z',
    endsAt: '2027-01-04T10:00:00Z',
  });

  expect(response.statusCode).toBe(422);
  expect(response.json().error.details.issues[0].path).toBe('endsAt');
});

test('crear y editar un servicio', async () => {
  const data = { name: 'Barba', durationMinutes: 45, priceCop: 35000 };

  const created = await send('POST', '/services', data);
  expect(created.statusCode).toBe(201);
  const service = created.json();
  expect(service).toEqual({
    ...data,
    id: expect.any(String),
    description: '',
    displayOrder: 0,
    isActive: true,
  });

  const updated = await send('PATCH', `/services/${service.id}`, { priceCop: 38000 });
  expect(updated.json()).toEqual({ ...service, priceCop: 38000 });
  expect((await send('GET', '/services')).json().items).toHaveLength(2);

  const repeated = await send('POST', '/services', { ...data, name: 'Corte' });
  expect(repeated.statusCode).toBe(409);
  expect(repeated.json().error.code).toBe('SERVICE_NAME_TAKEN');
  expect(await auditActions()).toEqual(['service.created', 'service.updated']);
});

test('un nombre que solo rechaza la base de datos también da un error 422', async () => {
  // Un emoji cuenta como 2 en JavaScript y como 1 en Postgres
  const response = await send('POST', '/barbers', { name: '💈' });

  expect(response.statusCode).toBe(422);
  expect(response.json().error.code).toBe('VALIDATION_ERROR');
});

test('consultar y cambiar los ajustes', async () => {
  const before = (await send('GET', '/settings')).json();
  expect(before).toMatchObject({ name: 'Barber Mafia', slotMinutes: 15 });
  expect(before).not.toHaveProperty('id');

  const response = await send('PATCH', '/settings', { bufferMinutes: 10 });
  expect(response.json()).toEqual({ ...before, bufferMinutes: 10 });
  expect(await auditActions()).toEqual(['settings.updated']);

  for (const wrong of [{ slotMinutes: 7 }, { timezone: 'Bogota' }, { otro: 1 }]) {
    expect((await send('PATCH', '/settings', wrong)).statusCode).toBe(422);
  }
});

test('lo que no existe devuelve 404', async () => {
  const id = randomUUID();
  const range = { startsAt: '2027-01-04T10:00:00Z', endsAt: '2027-01-04T11:00:00Z' };

  const responses = [
    await send('PATCH', `/barbers/${id}`, { name: 'Otro' }),
    await send('GET', `/barbers/${id}/working-hours`),
    await send('PUT', `/barbers/${id}/working-hours`, { ranges: [] }),
    await send('PATCH', `/services/${id}`, { name: 'Otro' }),
    await send('POST', '/time-off', { barberId: id, ...range }),
  ];

  expect(responses.map((response) => response.statusCode)).toEqual([404, 404, 404, 404, 404]);
});
