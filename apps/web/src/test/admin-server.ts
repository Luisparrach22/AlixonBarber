import type {
  AdminAppointment,
  AdminAppointmentDetail,
  AdminBarber,
  AdminService,
  AdminUser,
  ChangeStatusBody,
  Settings,
  SummaryResponse,
} from '@barber/shared';
import { http, HttpResponse } from 'msw';
import { errorResponse, server, services, slotsFor } from './server';

// API simulada del panel. "session" es lo que el navegador guardaría en la cookie.

export const ADMIN_API = 'http://localhost/api/v1/admin';

export const adminUser: AdminUser = {
  id: 'a0000000-0000-4000-8000-000000000001',
  name: 'Dueño',
  email: 'admin@example.test',
};

export const settings: Settings = {
  name: 'Barber Mafia',
  address: 'Calle 70 #5-21, local 3 · Bogotá',
  timezone: 'America/Bogota',
  slotMinutes: 15,
  bufferMinutes: 0,
  minLeadMinutes: 60,
  horizonDays: 14,
  tokenTtlHours: 24,
  maxLinksPerHour: 5,
  maxActiveBookingsPerCustomer: 2,
  whatsappNumber: '573111111111',
};

export const adminBarbers: AdminBarber[] = [
  {
    id: 'b0000000-0000-4000-8000-000000000001',
    name: 'Mateo',
    photoUrl: null,
    displayOrder: 1,
    isActive: true,
  },
  {
    id: 'b0000000-0000-4000-8000-000000000002',
    name: 'Bruno',
    photoUrl: null,
    displayOrder: 2,
    isActive: true,
  },
  {
    id: 'b0000000-0000-4000-8000-000000000003',
    name: 'Santi',
    photoUrl: null,
    displayOrder: 3,
    isActive: false,
  },
];

// De lunes a viernes de 9:00 a 19:00
export const workingRanges = [1, 2, 3, 4, 5].map((weekday) => ({
  weekday,
  startMinute: 540,
  endMinute: 1140,
}));

export const adminServices: AdminService[] = [
  { ...services.items[0]!, isActive: true },
  { ...services.items[1]!, isActive: true },
  {
    id: 'c0000000-0000-4000-8000-000000000003',
    name: 'Tinte',
    description: '',
    durationMinutes: 90,
    priceCop: 80000,
    displayOrder: 3,
    isActive: false,
  },
];

export const summary: SummaryResponse = {
  completedCount: 3,
  cancelledCount: 2,
  noShowCount: 1,
  confirmedUpcomingCount: 4,
  revenueCop: 155000,
  averageTicketCop: 51667,
  byBarber: [
    { barberId: adminBarbers[0]!.id, name: 'Mateo', completedCount: 2, revenueCop: 110000 },
    { barberId: adminBarbers[1]!.id, name: 'Bruno', completedCount: 1, revenueCop: 45000 },
  ],
};

export function appointment(change: Partial<AdminAppointment> = {}): AdminAppointment {
  return {
    id: 'd0000000-0000-4000-8000-000000000001',
    status: 'CONFIRMED',
    source: 'WHATSAPP_WEB',
    // Las 10:30 en Bogotá
    start: '2026-12-07T15:30:00.000Z',
    end: '2026-12-07T16:45:00.000Z',
    barber: { id: 'b0000000-0000-4000-8000-000000000001', name: 'Mateo' },
    service: {
      id: 'c0000000-0000-4000-8000-000000000002',
      name: 'Corte y barba',
      durationMinutes: 75,
      priceCop: 65000,
    },
    customer: { name: 'Andrés Gómez', waId: '573001234567' },
    cancelReason: null,
    createdAt: '2026-12-05T15:00:00.000Z',
    ...change,
  };
}

export function appointmentDetail(change: Partial<AdminAppointment> = {}): AdminAppointmentDetail {
  const item = appointment(change);
  return { ...item, customer: { ...item.customer, previousAppointmentsCount: 6 } };
}

let accessTokens = 0;
const newAccessToken = () => `acceso-${++accessTokens}`;

// Con sesión abierta: cualquier token de acceso vale
export function mockAdminApi() {
  server.use(
    http.post(`${ADMIN_API}/session`, () =>
      HttpResponse.json({ accessToken: newAccessToken(), expiresIn: 900, user: adminUser }),
    ),
    http.post(`${ADMIN_API}/session/refresh`, () =>
      HttpResponse.json({ accessToken: newAccessToken(), expiresIn: 900 }),
    ),
    // Como en la API, al cerrar la sesión la cookie deja de valer
    http.delete(`${ADMIN_API}/session`, () => {
      mockClosedSession();
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(`${ADMIN_API}/me`, () => HttpResponse.json(adminUser)),
    http.get(`${ADMIN_API}/settings`, () => HttpResponse.json(settings)),
    http.get(`${ADMIN_API}/barbers`, () => HttpResponse.json({ items: adminBarbers })),
    http.get(`${ADMIN_API}/barbers/:id/working-hours`, () =>
      HttpResponse.json({ ranges: workingRanges }),
    ),
    http.get(`${ADMIN_API}/time-off`, () => HttpResponse.json({ items: [] })),
    http.get(`${ADMIN_API}/services`, () => HttpResponse.json({ items: adminServices })),
    http.get(`${ADMIN_API}/reports/summary`, () => HttpResponse.json(summary)),
    http.get(`${ADMIN_API}/availability`, ({ request }) =>
      HttpResponse.json(slotsFor(new URL(request.url).searchParams.get('date') ?? '')),
    ),
    http.post(`${ADMIN_API}/appointments`, () =>
      HttpResponse.json(appointmentDetail({ source: 'ADMIN' }), { status: 201 }),
    ),
    http.get(`${ADMIN_API}/appointments`, () =>
      HttpResponse.json({ items: [appointment()], nextCursor: null }),
    ),
    http.get(`${ADMIN_API}/appointments/:id`, () => HttpResponse.json(appointmentDetail())),
    http.patch<{ id: string }, ChangeStatusBody>(
      `${ADMIN_API}/appointments/:id/status`,
      async ({ request }) => {
        const { status, cancelReason = null } = await request.json();
        return HttpResponse.json(appointmentDetail({ status, cancelReason }));
      },
    ),
  );
}

export function mockClosedSession() {
  server.use(http.post(`${ADMIN_API}/session/refresh`, () => errorResponse('UNAUTHORIZED')));
}
