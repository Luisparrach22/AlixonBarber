import autocannon from 'autocannon';
import { z } from 'zod';
import { buildApp } from '../../src/app';
import { issueToken } from '../../src/domain/booking-token/booking-token-service';
import { createDb } from '../../src/infra/db';
import { systemClock } from '../../src/lib/time';
import startPostgres from '../helpers/global-setup';

// Prueba de carga: 50 usuarios a la vez consultando días y horas (docs/09-fases.md, F7).
// Uso: pnpm test:load
const USERS = 50;
// Por debajo del límite de 120 por minuto de cada usuario
const REQUESTS_PER_USER = 100;
const MAX_MS = 300;

process.env.SEED_ADMIN_EMAIL = 'admin@example.test';
process.env.SEED_ADMIN_PASSWORD = 'carga-carga-carga';
const stopPostgres = await startPostgres();
await import('../../prisma/seed');

const databaseUrl = z.string().parse(process.env.DATABASE_URL);
const db = createDb(databaseUrl);
const tokenPepper = 'p'.repeat(32);
const app = await buildApp(
  {
    NODE_ENV: 'production',
    LOG_LEVEL: 'silent',
    PUBLIC_WEB_URL: 'http://localhost:4173',
    TOKEN_PEPPER: tokenPepper,
    JWT_ACCESS_SECRET: 'j'.repeat(64),
    WHATSAPP_APP_SECRET: 'carga',
    WHATSAPP_VERIFY_TOKEN: 'carga',
  },
  { db, clock: systemClock },
);

const customer = await db.customer.create({ data: { waId: '573000000010' } });
const token = await db.$transaction((tx) =>
  issueToken(tx, { clock: systemClock, tokenPepper }, customer.id),
);
// Media agenda llena: 4 citas al día por barbero durante las dos semanas
await db.$executeRaw`
  insert into appointments (customer_id, barber_id, service_id, starts_at, ends_at, blocked_until,
    source, customer_name, service_name, duration_minutes, price_cop)
  select (select id from customers limit 1), b.id, s.id, t, t + interval '1 hour',
    t + interval '1 hour', 'ADMIN', 'Carga', s.name, 60, s.price_cop
  from barbers b, services s, generate_series(1, 14) day, generate_series(9, 15, 2) hour,
    lateral (
      select (current_date + day + make_interval(hours => hour)) at time zone 'America/Bogota' as t
    ) times
  where s.name = 'Corte'
`;

// Cada conexión simula un usuario con su propia IP, para que el límite por IP cuente como en la realidad
let connections = 0;
app.server.on('connection', (socket) => {
  connections += 1;
  Object.defineProperty(socket, 'remoteAddress', { value: `10.0.0.${connections}` });
});
const url = await app.listen({ port: 0 });

const barber = await db.barber.findFirstOrThrow();
const service = await db.service.findFirstOrThrow({ where: { name: 'Corte' } });
const today = systemClock.now().setZone('America/Bogota');
const query = `barberId=${barber.id}&serviceId=${service.id}`;
const lastDay = today.plus({ days: 14 }).toISODate();
const base = '/api/v1/public/availability';

const result = await autocannon({
  url,
  connections: USERS,
  amount: USERS * REQUESTS_PER_USER,
  requests: [
    { path: `${base}/days?${query}&from=${today.toISODate()}&to=${lastDay}` },
    { path: `${base}?${query}&date=${today.plus({ days: 2 }).toISODate()}` },
  ],
  headers: { 'x-booking-token': token },
  // En otro hilo, para no quitarle CPU a la API
  workers: 1,
});

await app.close();
await db.$disconnect();
await stopPostgres();

const { latency } = result;
process.stdout.write(
  `Correctas: ${result['2xx']} · Con error: ${result.non2xx + result.errors}\n` +
    `Peticiones por segundo: ${result.requests.average}\n` +
    `Latencia en ms: p50 ${latency.p50} · p90 ${latency.p90} · p97,5 ${latency.p97_5} · máxima ${latency.max}\n`,
);
// autocannon no da el p95: si el p97,5 cumple, el p95 también
const passed = result.non2xx + result.errors === 0 && latency.p97_5 < MAX_MS;
process.exitCode = passed ? 0 : 1;
