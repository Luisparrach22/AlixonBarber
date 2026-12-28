import type { AppointmentStatus } from '../../src/generated/prisma/enums';
import { createDb } from '../../src/infra/db';

// La define global-setup.ts con la dirección del contenedor
export const db = createDb(process.env.DATABASE_URL ?? '');

export async function cleanDb() {
  await db.$executeRaw`
    truncate business_settings, admin_users, refresh_tokens, barbers, services, working_hours,
      time_off, customers, booking_tokens, appointments, outbox_messages, webhook_events, audit_log
  `;
}

// Crea lo mínimo para poder insertar citas
export async function createCatalog() {
  const barber = await db.barber.create({ data: { name: 'Mateo' } });
  const service = await db.service.create({
    data: { name: 'Corte', durationMinutes: 60, priceCop: 45000 },
  });
  const customer = await db.customer.create({ data: { waId: '573001234567', name: 'Ana' } });
  return { barberId: barber.id, serviceId: service.id, customerId: customer.id };
}

// Añade los ajustes del negocio y un horario de lunes de 9:00 a 19:00 para poder reservar
export async function createBookableCatalog() {
  const catalog = await createCatalog();
  await db.businessSettings.create({
    data: { address: 'Calle 70 #5-21', whatsappNumber: '573000000000' },
  });
  await db.workingHours.create({
    data: { barberId: catalog.barberId, weekday: 1, startMinute: 540, endMinute: 1140 },
  });
  return catalog;
}

interface AppointmentInput {
  barberId: string;
  serviceId: string;
  customerId: string;
  startsAt: string;
  endsAt: string;
  blockedUntil?: string;
  status?: AppointmentStatus;
  idempotencyKey?: string;
}

export function createAppointment(input: AppointmentInput) {
  return db.appointment.create({
    data: {
      blockedUntil: input.endsAt,
      ...input,
      source: 'WHATSAPP_WEB',
      customerName: 'Ana',
      serviceName: 'Corte',
      durationMinutes: 60,
      priceCop: 45000,
    },
  });
}
