import readExcelFile from 'read-excel-file/node';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { adminHeaders, createAdmin, createTestApp } from '../helpers/app';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

// Ahora es domingo 3 de enero de 2027 a las 10:00 en Bogotá
let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;
let headers: Awaited<ReturnType<typeof adminHeaders>>;
let brunoId: string;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
  headers = await adminHeaders((await createAdmin()).id);
  brunoId = (await db.barber.create({ data: { name: 'Bruno', displayOrder: 1 } })).id;
});
afterAll(() => db.$disconnect());

function appointmentAt(startsAt: string, change: object = {}) {
  const endsAt = new Date(Date.parse(startsAt) + 3_600_000).toISOString();
  return createAppointment({ ...catalog, startsAt, endsAt, ...change });
}

async function get(url: string) {
  const app = await createTestApp();
  return app.inject({ url: `/api/v1/admin${url}`, headers });
}

test('el resumen cuenta por estado y solo suma las completadas', async () => {
  // Las 23:30 del 31 de enero en Bogotá, que en UTC ya es 1 de febrero
  await appointmentAt('2027-02-01T04:30:00Z');
  await appointmentAt('2027-02-01T05:30:00Z');
  await appointmentAt('2027-01-02T15:00:00Z', { status: 'COMPLETED' });
  const cheap = await appointmentAt('2027-01-02T16:00:00Z', {
    status: 'COMPLETED',
    barberId: brunoId,
  });
  await db.appointment.update({ where: { id: cheap.id }, data: { priceCop: 20001 } });
  await appointmentAt('2027-01-02T17:00:00Z', { status: 'CANCELLED' });
  await appointmentAt('2027-01-02T18:00:00Z', { status: 'NO_SHOW' });
  // Confirmada pero ya pasada: no cuenta como próxima
  await appointmentAt('2027-01-02T20:00:00Z');

  const summary = (await get('/reports/summary?from=2027-01-01&to=2027-01-31')).json();

  expect(summary).toEqual({
    completedCount: 2,
    cancelledCount: 1,
    noShowCount: 1,
    confirmedUpcomingCount: 1,
    revenueCop: 65001,
    averageTicketCop: 32501,
    byBarber: [
      { barberId: catalog.barberId, name: 'Mateo', completedCount: 1, revenueCop: 45000 },
      { barberId: brunoId, name: 'Bruno', completedCount: 1, revenueCop: 20001 },
    ],
  });

  const url = `/reports/summary?from=2027-01-01&to=2027-01-31&barberId=${brunoId}`;
  expect((await get(url)).json()).toMatchObject({ completedCount: 1, revenueCop: 20001 });
});

test('sin citas el resumen está a cero', async () => {
  expect((await get('/reports/summary?from=2027-01-01&to=2027-01-01')).json()).toEqual({
    completedCount: 0,
    cancelledCount: 0,
    noShowCount: 0,
    confirmedUpcomingCount: 0,
    revenueCop: 0,
    averageTicketCop: 0,
    byBarber: [],
  });
});

test('el Excel tiene las dos hojas, la hora local y las fórmulas escapadas', async () => {
  const { id } = await appointmentAt('2027-01-02T15:00:00Z', { status: 'COMPLETED' });
  await db.appointment.update({
    where: { id },
    data: { customerName: '=1+1', createdAt: '2027-01-01T20:15:00Z' },
  });

  const response = await get('/exports/appointments.xlsx?from=2027-01-01&to=2027-01-31');

  expect(response.statusCode).toBe(200);
  expect(response.headers['content-type']).toBe(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  expect(response.headers['content-disposition']).toBe(
    'attachment; filename="citas_2027-01-01_2027-01-31.xlsx"',
  );

  const sheets = await readExcelFile(response.rawPayload);
  expect(sheets.map(({ sheet }) => sheet)).toEqual(['Citas', 'Resumen']);
  expect(sheets[0]?.data).toEqual([
    [
      'Fecha',
      'Hora',
      'Barbero',
      'Servicio',
      'Duración (min)',
      'Precio (COP)',
      'Estado',
      'Cliente',
      'Teléfono',
      'Origen',
      'Creada',
    ],
    [
      new Date('2027-01-02T10:00:00Z'),
      expect.anything(),
      'Mateo',
      'Corte',
      60,
      45000,
      'Completada',
      "'=1+1",
      '573001234567',
      'WhatsApp',
      new Date('2027-01-01T15:15:00Z'),
    ],
  ]);
  expect(sheets[1]?.data).toContainEqual(['Ingresos (COP)', 45000, null]);
  expect(sheets[1]?.data).toContainEqual(['Mateo', 1, 45000]);
});

test('las cifras del resumen son las de la hoja "Resumen" del mismo periodo', async () => {
  await appointmentAt('2027-01-02T15:00:00Z', { status: 'COMPLETED' });
  const cheap = await appointmentAt('2027-01-02T16:00:00Z', {
    status: 'COMPLETED',
    barberId: brunoId,
  });
  await db.appointment.update({ where: { id: cheap.id }, data: { priceCop: 20001 } });
  await appointmentAt('2027-01-02T17:00:00Z', { status: 'CANCELLED' });
  await appointmentAt('2027-01-02T18:00:00Z', { status: 'NO_SHOW' });
  await appointmentAt('2027-01-04T15:00:00Z');
  // Fuera del periodo
  await appointmentAt('2027-02-02T15:00:00Z', { status: 'COMPLETED' });

  const period = 'from=2027-01-01&to=2027-01-31';
  const summary = (await get(`/reports/summary?${period}`)).json();
  const sheets = await readExcelFile(
    (await get(`/exports/appointments.xlsx?${period}`)).rawPayload,
  );

  expect(summary).toMatchObject({ completedCount: 2, revenueCop: 65001 });
  expect(sheets[1]?.data.slice(1)).toEqual([
    ['Citas completadas', summary.completedCount, null],
    ['Citas canceladas', summary.cancelledCount, null],
    ['No se presentaron', summary.noShowCount, null],
    ['Próximas confirmadas', summary.confirmedUpcomingCount, null],
    ['Ingresos (COP)', summary.revenueCop, null],
    ['Ticket medio (COP)', summary.averageTicketCop, null],
    [null, null, null],
    ['Barbero', 'Citas completadas', 'Ingresos (COP)'],
    ...summary.byBarber.map(
      (barber: { name: string; completedCount: number; revenueCop: number }) => [
        barber.name,
        barber.completedCount,
        barber.revenueCop,
      ],
    ),
  ]);
});

test('sin citas el Excel también se puede abrir', async () => {
  const response = await get('/exports/appointments.xlsx?from=2027-01-01&to=2027-01-31');

  expect((await readExcelFile(response.rawPayload))[0]?.data).toHaveLength(1);
});

test('la exportación admite 366 días y las fechas en orden', async () => {
  const status = async (from: string, to: string) =>
    (await get(`/exports/appointments.xlsx?from=${from}&to=${to}`)).statusCode;

  expect(await status('2027-01-01', '2028-01-01')).toBe(200);
  expect(await status('2027-01-01', '2028-01-02')).toBe(422);
  expect(await status('2027-01-02', '2027-01-01')).toBe(422);
});
