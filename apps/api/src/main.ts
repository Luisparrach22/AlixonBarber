import { buildApp } from './app';
import { type Env, loadEnv } from './config/env';
import { createDb } from './infra/db';
import { startOutboxWorker } from './infra/outbox/outbox-worker';
import { FakeWhatsAppClient } from './infra/whatsapp/fake-client';
import { MetaWhatsAppClient } from './infra/whatsapp/meta-client';
import { systemClock } from './lib/time';

function readEnv(): Env {
  try {
    return loadEnv(process.env);
  } catch (error) {
    // Todavía no hay logger porque su nivel depende de estas variables
    process.stderr.write(`${error instanceof Error ? error.message : 'Error de configuración'}\n`);
    process.exit(1);
  }
}

const env = readEnv();
const db = createDb(env.DATABASE_URL);
const app = await buildApp(env, { db, clock: systemClock });

const whatsapp =
  env.WHATSAPP_DRIVER === 'meta' ? new MetaWhatsAppClient(env) : new FakeWhatsAppClient();
const worker =
  env.OUTBOX_WORKER_ENABLED === 'true'
    ? startOutboxWorker({ db, clock: systemClock, whatsapp, log: app.log })
    : null;

async function shutdown() {
  await app.close();
  await worker?.stop();
  await db.$disconnect();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

try {
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
} catch (error) {
  app.log.fatal({ err: error }, 'No se pudo arrancar la API');
  process.exit(1);
}
