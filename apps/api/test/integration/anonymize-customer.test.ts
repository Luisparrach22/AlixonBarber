import { afterAll, beforeEach, expect, test } from 'vitest';
import { anonymizeCustomer } from '../../src/domain/customers/anonymize-customer';
import { issueTestToken, now } from '../helpers/app';
import { cleanDb, createAppointment, createBookableCatalog, db } from '../helpers/db';

const waId = '573001234567';
const deps = { db, clock: { now: () => now } };
let catalog: Awaited<ReturnType<typeof createBookableCatalog>>;

beforeEach(async () => {
  await cleanDb();
  catalog = await createBookableCatalog();
});
afterAll(() => db.$disconnect());

// Con la misma forma que los de Meta
function messageId(phone: string) {
  return `wamid.${Buffer.from(`\x1c\x18\x0c${phone}\x15\x02`).toString('base64')}`;
}

test('borra los datos personales del cliente y conserva sus citas', async () => {
  await createAppointment({
    ...catalog,
    startsAt: '2026-12-07T15:00:00Z',
    endsAt: '2026-12-07T16:00:00Z',
    status: 'COMPLETED',
  });
  await issueTestToken(catalog.customerId);
  const otherWaId = '573009999999';
  await db.customer.create({ data: { waId: otherWaId, name: 'Bruno' } });
  for (const phone of [waId, otherWaId]) {
    const id = messageId(phone);
    await db.webhookEvent.create({ data: { providerMessageId: id } });
    await db.outboxMessage.create({
      data: { kind: 'BOOKING_LINK', toWaId: phone, status: 'SENT', dedupeKey: `link:${id}` },
    });
  }

  await anonymizeCustomer(deps, waId);

  const customer = await db.customer.findUniqueOrThrow({
    where: { id: catalog.customerId },
    include: { appointments: true, bookingTokens: true },
  });
  expect(customer.waId).toMatch(/^000\d{12}$/);
  expect(customer).toMatchObject({
    name: 'Cliente',
    lastInboundAt: null,
    appointments: [{ customerName: 'Cliente', status: 'COMPLETED', priceCop: 45000 }],
    bookingTokens: [{ revokedAt: now.toJSDate() }],
  });
  // Los datos del otro cliente siguen igual
  expect(await db.customer.count({ where: { waId: otherWaId, name: 'Bruno' } })).toBe(1);
  expect(await db.webhookEvent.findMany()).toMatchObject([
    { providerMessageId: messageId(otherWaId) },
  ]);
  expect(await db.outboxMessage.findMany()).toMatchObject([{ toWaId: otherWaId }]);
  expect(await db.auditLog.findMany()).toMatchObject([
    { actorType: 'SYSTEM', action: 'customer.anonymized', entityId: catalog.customerId },
  ]);
});

test('con citas pendientes o un teléfono desconocido no cambia nada', async () => {
  await createAppointment({
    ...catalog,
    startsAt: '2027-01-04T15:00:00Z',
    endsAt: '2027-01-04T16:00:00Z',
  });

  await expect(anonymizeCustomer(deps, waId)).rejects.toThrow('citas pendientes');
  await expect(anonymizeCustomer(deps, '573000000001')).rejects.toThrow('ningún cliente');

  expect(await db.customer.findMany()).toMatchObject([{ waId, name: 'Ana' }]);
});
