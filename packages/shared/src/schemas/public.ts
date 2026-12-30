import { z } from 'zod';

// Endpoints públicos de docs/06-api-y-conexion.md §3

// Fechas que envía el cliente. Solo del año 2000 en adelante: Postgres falla con el año 0.
export const inputDate = z.iso.date().regex(/^2/, 'La fecha no es válida');
export const inputDateTime = z.iso.datetime().regex(/^2/, 'La fecha no es válida');

export const publicBookingSchema = z.object({
  id: z.uuid(),
  status: z.enum(['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  barber: z.object({ id: z.uuid(), name: z.string(), photoUrl: z.string().nullable() }),
  service: z.object({
    name: z.string(),
    durationMinutes: z.int(),
    priceCop: z.int(),
  }),
  customerName: z.string(),
});

// GET /public/session

export const businessSchema = z.object({
  name: z.string(),
  address: z.string(),
  timezone: z.string(),
  whatsappNumber: z.string(),
  horizonDays: z.int(),
});

export const sessionResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ACTIVE'),
    customer: z.object({ name: z.string() }),
    expiresAt: z.iso.datetime(),
    business: businessSchema,
  }),
  z.object({
    status: z.literal('USED'),
    booking: publicBookingSchema,
    business: businessSchema,
  }),
]);

// GET /public/barbers

export const barbersResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      photoUrl: z.string().nullable(),
      displayOrder: z.int(),
    }),
  ),
});

// GET /public/services

export const servicesResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      description: z.string(),
      durationMinutes: z.int(),
      priceCop: z.int(),
      displayOrder: z.int(),
    }),
  ),
});

// GET /public/availability/days

export const availableDaysQuerySchema = z.object({
  barberId: z.uuid(),
  serviceId: z.uuid(),
  from: inputDate,
  to: inputDate,
});

export const availableDaysResponseSchema = z.object({
  items: z.array(z.object({ date: z.iso.date(), hasAvailability: z.boolean() })),
});

// GET /public/availability

export const availabilityQuerySchema = z.object({
  barberId: z.uuid(),
  serviceId: z.uuid(),
  date: inputDate,
});

export const availabilityResponseSchema = z.object({
  date: z.iso.date(),
  slots: z.array(z.object({ start: z.iso.datetime(), available: z.boolean() })),
});

// POST /public/bookings

// Admite otras cabeceras: aquí solo se valida la que usa este endpoint
export const createBookingHeadersSchema = z.looseObject({
  'idempotency-key': z.uuidv4(),
});

export const customerNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(60)
  // Sin saltos de línea ni otros caracteres de control: el nombre va en el mensaje de WhatsApp
  .regex(/^\P{Cc}*$/u, 'El nombre contiene caracteres no válidos');

export const createBookingBodySchema = z.strictObject({
  barberId: z.uuid(),
  serviceId: z.uuid(),
  start: inputDateTime,
  customerName: customerNameSchema,
});

export const createBookingResponseSchema = z.object({ booking: publicBookingSchema });

export type PublicBooking = z.infer<typeof publicBookingSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type BarbersResponse = z.infer<typeof barbersResponseSchema>;
export type ServicesResponse = z.infer<typeof servicesResponseSchema>;
export type AvailableDaysQuery = z.infer<typeof availableDaysQuerySchema>;
export type AvailableDaysResponse = z.infer<typeof availableDaysResponseSchema>;
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;
export type AvailabilityResponse = z.infer<typeof availabilityResponseSchema>;
export type CreateBookingBody = z.infer<typeof createBookingBodySchema>;
export type CreateBookingResponse = z.infer<typeof createBookingResponseSchema>;
