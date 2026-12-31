import { DateTime } from 'luxon';
import type { DbTransaction } from '../../infra/db';
import { canReceiveText } from '../../infra/whatsapp/whatsapp-client';
import type { Clock } from '../../lib/time';
import { issueToken } from '../booking-token/booking-token-service';
import { getSettings } from '../catalog/catalog';
import { DomainError } from '../errors';

const RATE_LIMITED_TEXT = 'Ya te enviamos un enlace hace poco. Revisa los mensajes anteriores 👆';

export interface IncomingMessage {
  id: string;
  from: string;
  profileName?: string;
  // Segundos desde 1970, como los envía Meta
  timestamp: number;
}

interface Deps {
  clock: Clock;
  tokenPepper: string;
  publicWebUrl: string;
}

// Pasos a-c de docs/05-backend.md §5. Todo va en la transacción de quien la llama.
export async function handleIncomingMessage(
  tx: DbTransaction,
  deps: Deps,
  message: IncomingMessage,
): Promise<void> {
  const now = deps.clock.now();

  // Meta puede entregar el mismo mensaje varias veces (SEC-21)
  const { count } = await tx.webhookEvent.createMany({
    data: {
      providerMessageId: message.id,
      receivedAt: now.toJSDate(),
      processedAt: now.toJSDate(),
    },
    skipDuplicates: true,
  });
  if (count === 0) return;

  // Meta puede entregar un mensaje con mucho retraso. Pasadas 24 h ya no se puede responder.
  const sentAt = DateTime.fromSeconds(message.timestamp).toJSDate();
  if (!canReceiveText(sentAt, now)) return;

  // Guardar el cliente también bloquea su fila: dos mensajes seguidos se atienden de uno en uno
  const customer = await tx.customer.upsert({
    where: { waId: message.from },
    create: { waId: message.from, name: message.profileName, lastInboundAt: sentAt },
    update: { name: message.profileName },
  });
  // Los mensajes pueden llegar desordenados: se guarda la fecha del más reciente
  if (!customer.lastInboundAt || customer.lastInboundAt < sentAt) {
    await tx.customer.update({ where: { id: customer.id }, data: { lastInboundAt: sentAt } });
  }

  const reply = { toWaId: message.from, status: 'PENDING', createdAt: now.toJSDate() };

  let token: string;
  try {
    token = await issueToken(tx, deps, customer.id);
  } catch (error) {
    if (!(error instanceof DomainError) || error.code !== 'LINK_RATE_LIMITED') throw error;

    const recentNotice = await tx.outboxMessage.findFirst({
      where: {
        toWaId: message.from,
        kind: 'INFO',
        createdAt: { gt: now.minus({ minutes: 10 }).toJSDate() },
      },
    });
    if (recentNotice) return;
    await tx.outboxMessage.create({
      data: {
        ...reply,
        kind: 'INFO',
        dedupeKey: `info:${message.id}`,
        payload: { body: RATE_LIMITED_TEXT },
      },
    });
    return;
  }

  const settings = await getSettings(tx);
  const link = new URL(`/r/${token}`, deps.publicWebUrl).href;
  await tx.outboxMessage.create({
    data: {
      ...reply,
      kind: 'BOOKING_LINK',
      dedupeKey: `link:${message.id}`,
      payload: {
        body: [
          `¡Hola ${customer.name}! 💈 Reserva tu cita en ${settings.name} aquí:`,
          link,
          `El enlace es personal y caduca en ${settings.tokenTtlHours} horas.`,
        ].join('\n'),
      },
    },
  });
}
