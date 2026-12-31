import { z } from 'zod';
import { anonymizeCustomer } from '../src/domain/customers/anonymize-customer';
import { createDb } from '../src/infra/db';
import { systemClock } from '../src/lib/time';

// Atiende una solicitud de supresión de datos (docs/07-seguridad.md §4). No se puede deshacer.
// Uso: pnpm anonymize-customer 573001234567

const waId = z
  .string('Falta el teléfono: pnpm anonymize-customer 573001234567')
  .regex(/^\d{8,15}$/, 'El teléfono va en formato internacional y sin +')
  .parse(process.argv[2]);

const databaseUrl = z.string('Falta DATABASE_URL').min(1).parse(process.env.DATABASE_URL);
const db = createDb(databaseUrl);

try {
  await anonymizeCustomer({ db, clock: systemClock }, waId);
  process.stdout.write('Datos personales borrados.\n');
} finally {
  await db.$disconnect();
}
