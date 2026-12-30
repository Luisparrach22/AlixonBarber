import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { loadEnv } from '../src/config/env';
import { handleIncomingMessage } from '../src/domain/customers/incoming-message';
import { createDb } from '../src/infra/db';
import { systemClock } from '../src/lib/time';

// Simula un mensaje entrante de WhatsApp y muestra la respuesta con el enlace de reserva.
// Uso: pnpm dev:link 573001234567

const env = loadEnv(process.env);
if (env.NODE_ENV !== 'development') throw new Error('dev:link solo funciona en desarrollo');

const waId = z
  .string('Falta el teléfono: pnpm dev:link 573001234567')
  .regex(/^\d{8,15}$/, 'El teléfono va en formato internacional y sin +')
  .parse(process.argv[2]);

const db = createDb(env.DATABASE_URL);
const id = `dev-${randomUUID()}`;

// La respuesta se lee dentro de la transacción: al terminar, el worker la envía y borra el texto
const reply = await db.$transaction(async (tx) => {
  await handleIncomingMessage(
    tx,
    { clock: systemClock, tokenPepper: env.TOKEN_PEPPER, publicWebUrl: env.PUBLIC_WEB_URL },
    { id, from: waId, timestamp: Math.floor(Date.now() / 1000) },
  );
  return tx.outboxMessage.findFirst({ where: { dedupeKey: { in: [`link:${id}`, `info:${id}`] } } });
});
await db.$disconnect();

const message = z.object({ body: z.string() }).safeParse(reply?.payload);
process.stdout.write(
  `${message.data?.body ?? 'Sin respuesta: este teléfono ya superó el límite de enlaces por hora.'}\n`,
);
