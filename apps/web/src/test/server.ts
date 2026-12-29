import type {
  AvailabilityResponse,
  AvailableDaysResponse,
  BarbersResponse,
  CreateBookingBody,
  ErrorCode,
  PublicBooking,
  ServicesResponse,
  SessionResponse,
} from '@barber/shared';
import { ERROR_STATUS } from '@barber/shared';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

// API simulada con las respuestas del camino feliz. Cada prueba cambia lo que necesite con server.use()

export const API = 'http://localhost/api/v1/public';

const business = {
  name: 'Barber Mafia',
  address: 'Calle 70 #5-21, local 3 · Bogotá',
  timezone: 'America/Bogota',
  whatsappNumber: '573111111111',
  horizonDays: 14,
};

export const activeSession: SessionResponse = {
  status: 'ACTIVE',
  customer: { name: 'Andrés' },
  expiresAt: '2026-12-08T12:00:00.000Z',
  business,
};

export const barbers: BarbersResponse = {
  items: [
    {
      id: 'b0000000-0000-4000-8000-000000000001',
      name: 'Mateo',
      photoUrl: 'http://localhost/mateo.webp',
      displayOrder: 1,
    },
    {
      id: 'b0000000-0000-4000-8000-000000000002',
      name: 'Bruno',
      photoUrl: null,
      displayOrder: 2,
    },
  ],
};

export const services: ServicesResponse = {
  items: [
    {
      id: 'c0000000-0000-4000-8000-000000000001',
      name: 'Corte',
      description: 'Lavado, corte y peinado',
      durationMinutes: 60,
      priceCop: 45000,
      displayOrder: 1,
    },
    {
      id: 'c0000000-0000-4000-8000-000000000002',
      name: 'Corte y barba',
      description: 'Con navaja y toalla caliente',
      durationMinutes: 75,
      priceCop: 65000,
      displayOrder: 2,
    },
  ],
};

export const days: AvailableDaysResponse = {
  items: [
    { date: '2026-12-06', hasAvailability: false },
    { date: '2026-12-07', hasAvailability: true },
    { date: '2026-12-08', hasAvailability: true },
  ],
};

// 10:00 (ocupada), 10:30 y 14:00 en Bogotá
export function slotsFor(date: string): AvailabilityResponse {
  return {
    date,
    slots: [
      { start: `${date}T15:00:00.000Z`, available: false },
      { start: `${date}T15:30:00.000Z`, available: true },
      { start: `${date}T19:00:00.000Z`, available: true },
    ],
  };
}

export const booking: PublicBooking = {
  id: 'd0000000-0000-4000-8000-000000000001',
  status: 'CONFIRMED',
  start: '2026-12-07T15:30:00.000Z',
  end: '2026-12-07T16:45:00.000Z',
  barber: {
    id: 'b0000000-0000-4000-8000-000000000001',
    name: 'Mateo',
    photoUrl: 'http://localhost/mateo.webp',
  },
  service: { name: 'Corte y barba', durationMinutes: 75, priceCop: 65000 },
  customerName: 'Andrés',
};

export const usedSession: SessionResponse = { status: 'USED', booking, business };

export function errorResponse(code: ErrorCode) {
  return HttpResponse.json(
    { error: { code, message: 'Mensaje de la API' }, requestId: 'req-1' },
    { status: ERROR_STATUS[code] },
  );
}

export const server = setupServer(
  http.get(`${API}/session`, () => HttpResponse.json(activeSession)),
  http.get(`${API}/barbers`, () => HttpResponse.json(barbers)),
  http.get(`${API}/services`, () => HttpResponse.json(services)),
  http.get(`${API}/availability/days`, () => HttpResponse.json(days)),
  http.get(`${API}/availability`, ({ request }) =>
    HttpResponse.json(slotsFor(new URL(request.url).searchParams.get('date') ?? '')),
  ),
  http.post<never, CreateBookingBody>(`${API}/bookings`, async ({ request }) => {
    const { customerName } = await request.json();
    return HttpResponse.json({ booking: { ...booking, customerName } }, { status: 201 });
  }),
);
