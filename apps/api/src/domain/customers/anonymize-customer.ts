import { randomInt } from 'node:crypto';
import type { Db } from '../../infra/db';
import type { Clock } from '../../lib/time';

const ANONYMOUS_NAME = 'Cliente';

// Ningún teléfono internacional empieza por 0, así que nunca coincide con uno real
function anonymousWaId() {
  return `000${String(randomInt(10 ** 12)).padStart(12, '0')}`;
}

// Los id de WhatsApp (wamid) llevan el teléfono del cliente codificado en base64
function containsPhone(messageId: string, waId: string) {
  return Buffer.from(messageId.replace('wamid.', ''), 'base64').includes(waId);
}

// Borra los datos personales de un cliente y conserva sus citas para los informes
export async function anonymizeCustomer(
  { db, clock }: { db: Db; clock: Clock },
  waId: string,
): Promise<void> {
  const now = clock.now().toJSDate();

  await db.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { waId } });
    if (!customer) throw new Error('No hay ningún cliente con ese teléfono.');

    const pending = await tx.appointment.count({
      where: { customerId: customer.id, status: 'CONFIRMED', startsAt: { gt: now } },
    });
    if (pending > 0) throw new Error('El cliente tiene citas pendientes: cancélalas antes.');

    await tx.customer.update({
      where: { id: customer.id },
      data: { waId: anonymousWaId(), name: ANONYMOUS_NAME, lastInboundAt: null },
    });
    await tx.appointment.updateMany({
      where: { customerId: customer.id },
      data: { customerName: ANONYMOUS_NAME, cancelReason: null },
    });
    await tx.bookingToken.updateMany({
      where: { customerId: customer.id, usedAt: null, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.outboxMessage.deleteMany({ where: { toWaId: waId } });

    const events = await tx.webhookEvent.findMany({ select: { providerMessageId: true } });
    const customerEvents = events
      .map((event) => event.providerMessageId)
      .filter((id) => containsPhone(id, waId));
    await tx.webhookEvent.deleteMany({ where: { providerMessageId: { in: customerEvents } } });

    await tx.auditLog.create({
      data: {
        actorType: 'SYSTEM',
        action: 'customer.anonymized',
        entityType: 'customer',
        entityId: customer.id,
      },
    });
  });
}
