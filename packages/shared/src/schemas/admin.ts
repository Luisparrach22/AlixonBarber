import { z } from 'zod';
import { createBookingBodySchema, inputDate, inputDateTime } from './public';

// Endpoints de administración de docs/06-api-y-conexion.md §4

const appointmentStatus = z.enum(['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']);

// Texto de una línea: algunos van en los mensajes de WhatsApp
function lineOfText(min: number, max: number) {
  return z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^\P{Cc}*$/u, 'Contiene caracteres no válidos');
}

const displayOrder = z.int32().min(0);
const phone = z.string().regex(/^\d{8,15}$/, 'Formato internacional, solo dígitos y sin +');

function daysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

export const idParamsSchema = z.object({ id: z.uuid() });

// Autenticación

export const loginBodySchema = z.strictObject({
  email: z.email().toLowerCase(),
  password: z.string().min(1).max(200),
});

export const refreshBodySchema = z.strictObject({
  refreshToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export const adminUserSchema = z.object({ id: z.uuid(), name: z.string(), email: z.string() });

export const tokensResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  // Segundos de validez del accessToken
  expiresIn: z.int(),
});

export const loginResponseSchema = tokensResponseSchema.extend({ user: adminUserSchema });

// Panel web: el token de renovación va en una cookie, nunca en el cuerpo (SEC-47)
export const sessionRefreshResponseSchema = tokensResponseSchema.omit({ refreshToken: true });
export const sessionLoginResponseSchema = loginResponseSchema.omit({ refreshToken: true });

// Agenda

export const adminAppointmentSchema = z.object({
  id: z.uuid(),
  status: appointmentStatus,
  source: z.enum(['WHATSAPP_WEB', 'ADMIN']),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  barber: z.object({ id: z.uuid(), name: z.string() }),
  // Nombre, duración y precio en el momento de reservar (RN-13)
  service: z.object({
    id: z.uuid(),
    name: z.string(),
    durationMinutes: z.int(),
    priceCop: z.int(),
  }),
  customer: z.object({ name: z.string(), waId: z.string() }),
  cancelReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const adminAppointmentDetailSchema = adminAppointmentSchema.extend({
  customer: adminAppointmentSchema.shape.customer.extend({
    previousAppointmentsCount: z.int(),
  }),
});

// Un día completo (date) o una búsqueda por páginas (from y to)
export const listAppointmentsQuerySchema = z
  .strictObject({
    date: inputDate.optional(),
    from: inputDate.optional(),
    to: inputDate.optional(),
    barberId: z.uuid().optional(),
    status: appointmentStatus.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    // Fecha e id de la última cita de la página anterior
    cursor: z
      .string()
      .regex(/^2\d{3}-\d{2}-\d{2}T[\d:.]{12}Z_[0-9a-f-]{36}$/)
      .optional(),
  })
  .refine((query) => (query.date ? !query.from && !query.to : query.from && query.to), {
    message: 'Indica "date", o bien "from" y "to"',
    path: ['date'],
  });

export const listAppointmentsResponseSchema = z.object({
  items: z.array(adminAppointmentSchema),
  nextCursor: z.string().nullable(),
});

export const createAppointmentBodySchema = createBookingBodySchema.extend({
  customerWaId: phone,
});

export const changeStatusBodySchema = z.strictObject({
  status: z.enum(['COMPLETED', 'CANCELLED', 'NO_SHOW']),
  cancelReason: lineOfText(1, 200).optional(),
});

// Barberos

export const adminBarberSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  photoUrl: z.string().nullable(),
  displayOrder: z.int(),
  isActive: z.boolean(),
});

export const adminBarbersResponseSchema = z.object({ items: z.array(adminBarberSchema) });

export const createBarberBodySchema = z.strictObject({
  name: lineOfText(2, 40),
  photoUrl: z
    .url({ protocol: /^https$/ })
    .nullable()
    .optional(),
  displayOrder: displayOrder.optional(),
});

export const updateBarberBodySchema = createBarberBodySchema
  .partial()
  .extend({ isActive: z.boolean().optional() });

const workingRange = z.object({
  weekday: z.int().min(1).max(7),
  startMinute: z.int().min(0).max(1439),
  endMinute: z.int().min(1).max(1440),
});

export const workingHoursResponseSchema = z.object({ ranges: z.array(workingRange) });

export const workingHoursBodySchema = z.strictObject({
  ranges: z.array(
    workingRange.strict().refine((range) => range.endMinute > range.startMinute, {
      message: 'Debe terminar después de empezar',
      path: ['endMinute'],
    }),
  ),
});

// Ausencias. Sin barbero (null) = cierre de todo el local

export const timeOffSchema = z.object({
  id: z.uuid(),
  barberId: z.uuid().nullable(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  reason: z.string().nullable(),
});

export const timeOffResponseSchema = z.object({ items: z.array(timeOffSchema) });

export const createTimeOffBodySchema = z
  .strictObject({
    barberId: z.uuid().nullable(),
    startsAt: inputDateTime,
    endsAt: inputDateTime,
    reason: lineOfText(1, 120).optional(),
  })
  .refine((timeOff) => Date.parse(timeOff.endsAt) > Date.parse(timeOff.startsAt), {
    message: 'Debe terminar después de empezar',
    path: ['endsAt'],
  });

// Servicios

export const adminServiceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  durationMinutes: z.int(),
  priceCop: z.int(),
  displayOrder: z.int(),
  isActive: z.boolean(),
});

export const adminServicesResponseSchema = z.object({ items: z.array(adminServiceSchema) });

export const createServiceBodySchema = z.strictObject({
  name: lineOfText(2, 40),
  description: lineOfText(0, 120).optional(),
  durationMinutes: z.int().min(5).max(480).multipleOf(5),
  priceCop: z.int32().min(0),
  displayOrder: displayOrder.optional(),
});

export const updateServiceBodySchema = createServiceBodySchema
  .partial()
  .extend({ isActive: z.boolean().optional() });

// Ajustes del negocio

export const settingsSchema = z.object({
  name: z.string(),
  address: z.string(),
  timezone: z.string(),
  slotMinutes: z.int(),
  bufferMinutes: z.int(),
  minLeadMinutes: z.int(),
  horizonDays: z.int(),
  tokenTtlHours: z.int(),
  maxLinksPerHour: z.int(),
  maxActiveBookingsPerCustomer: z.int(),
  whatsappNumber: z.string(),
});

export const updateSettingsBodySchema = z
  .strictObject({
    name: lineOfText(2, 60),
    address: lineOfText(2, 200),
    timezone: z
      .string()
      .refine(
        (zone) => Intl.supportedValuesOf('timeZone').includes(zone),
        'Zona horaria no válida',
      ),
    slotMinutes: z.literal([5, 10, 15, 20, 30, 60]),
    bufferMinutes: z.int().min(0).max(60),
    minLeadMinutes: z.int().min(0).max(1440),
    horizonDays: z.int().min(1).max(90),
    tokenTtlHours: z.int().min(1).max(72),
    maxLinksPerHour: z.int().min(1).max(20),
    maxActiveBookingsPerCustomer: z.int().min(1).max(10),
    whatsappNumber: phone,
  })
  .partial();

// Rangos de fechas locales, ambas incluidas

const dateRange = z.strictObject({ from: inputDate, to: inputDate });
const orderedDates = {
  message: '"to" no puede ser anterior a "from"',
  path: ['to'],
};

export const dateRangeQuerySchema = dateRange.refine(({ from, to }) => to >= from, orderedDates);

export const summaryQuerySchema = dateRange
  .extend({ barberId: z.uuid().optional() })
  .refine(({ from, to }) => to >= from, orderedDates);

export const exportQuerySchema = dateRangeQuerySchema.refine(
  ({ from, to }) => daysBetween(from, to) < 366,
  { message: 'El rango máximo es de 366 días', path: ['to'] },
);

// Informes

export const summaryResponseSchema = z.object({
  completedCount: z.int(),
  cancelledCount: z.int(),
  noShowCount: z.int(),
  confirmedUpcomingCount: z.int(),
  revenueCop: z.int(),
  averageTicketCop: z.int(),
  byBarber: z.array(
    z.object({
      barberId: z.uuid(),
      name: z.string(),
      completedCount: z.int(),
      revenueCop: z.int(),
    }),
  ),
});

export type AdminUser = z.infer<typeof adminUserSchema>;
export type TokensResponse = z.infer<typeof tokensResponseSchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
export type AdminAppointment = z.infer<typeof adminAppointmentSchema>;
export type AdminAppointmentDetail = z.infer<typeof adminAppointmentDetailSchema>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;
export type ListAppointmentsResponse = z.infer<typeof listAppointmentsResponseSchema>;
export type CreateAppointmentBody = z.infer<typeof createAppointmentBodySchema>;
export type ChangeStatusBody = z.infer<typeof changeStatusBodySchema>;
export type AdminBarber = z.infer<typeof adminBarberSchema>;
export type CreateBarberBody = z.infer<typeof createBarberBodySchema>;
export type UpdateBarberBody = z.infer<typeof updateBarberBodySchema>;
export type WorkingHours = z.infer<typeof workingHoursBodySchema>;
export type TimeOff = z.infer<typeof timeOffSchema>;
export type CreateTimeOffBody = z.infer<typeof createTimeOffBodySchema>;
export type AdminService = z.infer<typeof adminServiceSchema>;
export type CreateServiceBody = z.infer<typeof createServiceBodySchema>;
export type UpdateServiceBody = z.infer<typeof updateServiceBodySchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type UpdateSettingsBody = z.infer<typeof updateSettingsBodySchema>;
export type DateRangeQuery = z.infer<typeof dateRangeQuerySchema>;
export type SummaryQuery = z.infer<typeof summaryQuerySchema>;
export type SummaryResponse = z.infer<typeof summaryResponseSchema>;
