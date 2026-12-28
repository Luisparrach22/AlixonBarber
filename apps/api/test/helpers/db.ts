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
