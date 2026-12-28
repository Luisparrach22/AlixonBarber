import argon2 from 'argon2';
import { z } from 'zod';
import { createDb } from '../src/infra/db';

// Los id son fijos para que repetir el seed no cree duplicados aunque se cambie un nombre
const barbers = [
  { id: 'b0000000-0000-4000-8000-000000000001', name: 'Mateo' },
  { id: 'b0000000-0000-4000-8000-000000000002', name: 'Bruno' },
  { id: 'b0000000-0000-4000-8000-000000000003', name: 'Santi' },
  { id: 'b0000000-0000-4000-8000-000000000004', name: 'Valeria' },
  { id: 'b0000000-0000-4000-8000-000000000005', name: 'Ramón' },
];

const services = [
  {
    id: 'c0000000-0000-4000-8000-000000000001',
    name: 'Corte',
    description: 'Lavado, corte y peinado',
    durationMinutes: 60,
    priceCop: 45000,
  },
  {
    id: 'c0000000-0000-4000-8000-000000000002',
    name: 'Corte y barba',
    description: 'Con navaja y toalla caliente',
    durationMinutes: 75,
    priceCop: 65000,
  },
  {
    id: 'c0000000-0000-4000-8000-000000000003',
    name: 'Barba',
    description: 'Perfilado, toalla caliente y aceites',
    durationMinutes: 45,
    priceCop: 35000,
  },
  {
    id: 'c0000000-0000-4000-8000-000000000004',
    name: 'Afeitado clásico',
    description: 'Espuma caliente y bálsamo',
    durationMinutes: 45,
    priceCop: 40000,
  },
  {
    id: 'c0000000-0000-4000-8000-000000000005',
    name: 'Full Mafia',
    description: 'Corte, barba, mascarilla y bebida',
    durationMinutes: 105,
    priceCop: 95000,
  },
];

// Lunes a sábado de 9:00 a 19:00
const workingHours = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  startMinute: 9 * 60,
  endMinute: 19 * 60,
}));

const adminSchema = z.object({
  email: z.email('SEED_ADMIN_EMAIL debe ser un correo válido').toLowerCase(),
  password: z
    .string('Falta SEED_ADMIN_PASSWORD')
    .min(12, 'SEED_ADMIN_PASSWORD debe tener 12 caracteres o más'),
});

const databaseUrl = z.string('Falta DATABASE_URL').min(1).parse(process.env.DATABASE_URL);
const db = createDb(databaseUrl);

try {
  if ((await db.adminUser.count()) === 0) {
    const admin = adminSchema.parse({
      email: process.env.SEED_ADMIN_EMAIL,
      password: process.env.SEED_ADMIN_PASSWORD,
    });
    // argon2 usa argon2id por defecto (SEC-40)
    const passwordHash = await argon2.hash(admin.password);
    await db.adminUser.create({ data: { email: admin.email, passwordHash, name: 'Dueño' } });
  }

  // "update" vacío: el seed crea lo que falta, pero no pisa lo que haya cambiado el dueño
  await db.businessSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      address: 'Calle 70 #5-21, local 3 · Bogotá',
      // Provisional hasta tener el número real (D6)
      whatsappNumber: '573000000000',
    },
  });

  for (const [index, barber] of barbers.entries()) {
    await db.barber.upsert({
      where: { id: barber.id },
      update: {},
      create: { ...barber, displayOrder: index + 1, workingHours: { create: workingHours } },
    });
  }

  for (const [index, service] of services.entries()) {
    await db.service.upsert({
      where: { id: service.id },
      update: {},
      create: { ...service, displayOrder: index + 1 },
    });
  }

  process.stdout.write('Datos iniciales listos.\n');
} finally {
  await db.$disconnect();
}
