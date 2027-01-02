import { z } from 'zod';
import { buildApp } from '../../src/app';
import { loadEnv } from '../../src/config/env';
import { createDb } from '../../src/infra/db';
import { startOutboxWorker } from '../../src/infra/outbox/outbox-worker';
import { FakeWhatsAppClient } from '../../src/infra/whatsapp/fake-client';
import { systemClock } from '../../src/lib/time';
import startPostgres from '../helpers/global-setup';

// API para las pruebas E2E: la de siempre, con su propio Postgres y WhatsApp simulado.
// La arranca Playwright (apps/web/playwright.config.ts), que define las variables de entorno.
await startPostgres();
await import('../../prisma/seed');

const env = loadEnv(process.env);
const db = createDb(env.DATABASE_URL);
const whatsapp = new FakeWhatsAppClient();
const app = await buildApp(env, { db, clock: systemClock });
startOutboxWorker({ db, clock: systemClock, whatsapp, log: app.log });

// Rutas que solo existen aquí
const paramsSchema = z.object({ waId: z.string() });

app.get('/e2e/messages/:waId', async (request) => {
  const { waId } = paramsSchema.parse(request.params);
  return whatsapp.sent.filter((message) => message.toWaId === waId).map(({ body }) => body);
});

app.post('/e2e/expire-links/:waId', async (request) => {
  const { waId } = paramsSchema.parse(request.params);
  const expiresAt = systemClock.now().minus({ minutes: 1 }).toJSDate();
  return db.bookingToken.updateMany({ where: { customer: { waId } }, data: { expiresAt } });
});

app.post('/e2e/move-to-past/:id', async (request) => {
  const { id } = z.object({ id: z.uuid() }).parse(request.params);
  const { startsAt, endsAt } = await db.appointment.findUniqueOrThrow({ where: { id } });
  const monthBefore = (date: Date) => new Date(date.getTime() - 30 * 24 * 60 * 60 * 1000);
  return db.appointment.update({
    where: { id },
    data: {
      startsAt: monthBefore(startsAt),
      endsAt: monthBefore(endsAt),
      blockedUntil: monthBefore(endsAt),
    },
  });
});

await app.listen({ port: env.PORT });
