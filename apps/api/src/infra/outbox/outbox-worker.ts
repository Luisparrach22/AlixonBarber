import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client';
import type { Clock } from '../../lib/time';
import type { Db } from '../db';
import { canReceiveText, SendError, type WhatsAppClient } from '../whatsapp/whatsapp-client';

const INTERVAL_MS = 2000;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
// Segundos de espera tras cada intento fallido. Después del octavo ya no se reintenta.
const BACKOFF_SECONDS = [10, 30, 120, 600, 1800, 3600, 3600];
const MAX_ATTEMPTS = 8;

const payloadSchema = z.object({ body: z.string() });

export interface OutboxDeps {
  db: Db;
  clock: Clock;
  whatsapp: WhatsAppClient;
  log: Pick<FastifyBaseLogger, 'error' | 'warn'>;
}

interface ClaimedMessage {
  id: string;
  kind: string;
  toWaId: string;
  payload: unknown;
  attempts: number;
}

// "skip locked" evita que dos procesos cojan el mismo mensaje. Si uno se cae a medias,
// el mensaje queda libre otra vez a los 2 minutos.
async function claimMessages({ db, clock }: OutboxDeps): Promise<ClaimedMessage[]> {
  const now = clock.now().toJSDate();
  return db.$queryRaw<ClaimedMessage[]>`
    update outbox_messages
    set status = 'SENDING', locked_at = ${now}::timestamptz, attempts = attempts + 1
    where id in (
      select id from outbox_messages
      where status in ('PENDING', 'SENDING')
        and next_attempt_at <= ${now}::timestamptz
        and (locked_at is null or locked_at < ${now}::timestamptz - interval '2 minutes')
      order by next_attempt_at
      limit 10
      for update skip locked
    )
    returning id, kind, to_wa_id as "toWaId", payload, attempts
  `;
}

async function send({ db, clock, whatsapp }: OutboxDeps, message: ClaimedMessage) {
  const customer = await db.customer.findUnique({ where: { waId: message.toWaId } });
  if (!customer || !canReceiveText(customer.lastInboundAt, clock.now())) {
    throw new SendError('WINDOW_CLOSED', true);
  }

  const { body } = payloadSchema.parse(message.payload);
  return whatsapp.sendText(message.toWaId, body);
}

async function processMessage(deps: OutboxDeps, message: ClaimedMessage) {
  const { db, clock, log } = deps;
  const { id, kind, attempts } = message;

  let result: Awaited<ReturnType<WhatsAppClient['sendText']>>;
  try {
    result = await send(deps, message);
  } catch (error) {
    const reason = error instanceof SendError ? error.reason : 'UNEXPECTED_ERROR';
    const permanent = error instanceof SendError && error.permanent;

    if (permanent || attempts >= MAX_ATTEMPTS) {
      // El payload lleva el enlace de reserva: se borra en cuanto deja de hacer falta (SEC-14)
      await db.outboxMessage.update({
        where: { id },
        data: { status: 'FAILED', payload: Prisma.DbNull, lockedAt: null, lastError: reason },
      });
      log.error({ messageId: id, kind, attempts, reason }, 'Mensaje de WhatsApp no enviado');
      return;
    }

    const seconds = BACKOFF_SECONDS[attempts - 1];
    // Si se descartó mientras se enviaba (cita cancelada), se queda como está
    await db.outboxMessage.updateMany({
      where: { id, status: 'SENDING' },
      data: {
        status: 'PENDING',
        lockedAt: null,
        lastError: reason,
        nextAttemptAt: clock.now().plus({ seconds }).toJSDate(),
      },
    });
    log.warn(
      { messageId: id, kind, attempts, reason },
      'Envío de WhatsApp fallido: se reintentará',
    );
    return;
  }

  await db.outboxMessage.update({
    where: { id },
    data: {
      status: 'SENT',
      payload: Prisma.DbNull,
      lockedAt: null,
      lastError: null,
      sentAt: clock.now().toJSDate(),
      providerMessageId: result.providerMessageId,
    },
  });
}

export async function processOutbox(deps: OutboxDeps): Promise<void> {
  const messages = await claimMessages(deps);
  await Promise.all(messages.map((message) => processMessage(deps, message)));
}

// Un mensaje que sigue sin enviarse a las 48 h ya no se envía: se borra su contenido (SEC-14)
export async function discardOldMessages({ db, clock, log }: OutboxDeps): Promise<void> {
  const { count } = await db.outboxMessage.updateMany({
    where: {
      payload: { not: Prisma.DbNull },
      createdAt: { lt: clock.now().minus({ hours: 48 }).toJSDate() },
    },
    data: { status: 'FAILED', payload: Prisma.DbNull, lockedAt: null, lastError: 'EXPIRED' },
  });
  if (count > 0) log.warn({ count }, 'Mensajes de WhatsApp descartados por antiguos');
}

export function startOutboxWorker(deps: OutboxDeps) {
  let running: Promise<void> | null = null;

  const cleanUp = () =>
    discardOldMessages(deps).catch((error: unknown) =>
      deps.log.error({ err: error }, 'Error en la limpieza de mensajes'),
    );
  // Al arrancar y después una vez al día
  let cleaning = cleanUp();
  const cleanupTimer = setInterval(() => {
    cleaning = cleanUp();
  }, CLEANUP_INTERVAL_MS);

  const timer = setInterval(() => {
    // Si el lote anterior sigue en marcha, se espera a la próxima vuelta
    running ??= processOutbox(deps)
      .catch((error: unknown) => deps.log.error({ err: error }, 'Error en el envío de mensajes'))
      .finally(() => {
        running = null;
      });
  }, INTERVAL_MS);

  return {
    // Termina el lote en curso antes de parar
    async stop() {
      clearInterval(timer);
      clearInterval(cleanupTimer);
      await running;
      await cleaning;
    },
  };
}
