import {
  type AvailabilityQuery,
  availabilityResponseSchema,
  type AvailableDaysQuery,
  availableDaysResponseSchema,
  barbersResponseSchema,
  type BarbersResponse,
  type CreateBookingBody,
  createBookingResponseSchema,
  servicesResponseSchema,
  type ServicesResponse,
  sessionResponseSchema,
  type SessionResponse,
} from '@barber/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, apiRequest } from '../../lib/api-client';

// Claves, caducidad y reintentos de docs/06-api-y-conexion.md §7

export type Barber = BarbersResponse['items'][number];
export type Service = ServicesResponse['items'][number];
export type Business = SessionResponse['business'];

export function useSession(token: string) {
  return useQuery({
    queryKey: ['session', token],
    queryFn: () => apiRequest('/public/session', sessionResponseSchema, { token }),
    staleTime: Infinity,
    retry: false,
  });
}

export function useBarbers() {
  return useQuery({
    queryKey: ['barbers'],
    queryFn: () => apiRequest('/public/barbers', barbersResponseSchema),
    staleTime: 60_000,
  });
}

export function useServices() {
  return useQuery({
    queryKey: ['services'],
    queryFn: () => apiRequest('/public/services', servicesResponseSchema),
    staleTime: 60_000,
  });
}

export function useAvailableDays(token: string, query: AvailableDaysQuery) {
  return useQuery({
    queryKey: ['days', query.barberId, query.serviceId],
    queryFn: () =>
      apiRequest(
        `/public/availability/days?${new URLSearchParams(query)}`,
        availableDaysResponseSchema,
        { token },
      ),
    staleTime: 30_000,
  });
}

// Sin fecha elegida no pide nada
export function useSlots(token: string, query: Omit<AvailabilityQuery, 'date'>, date?: string) {
  return useQuery({
    queryKey: ['slots', query.barberId, query.serviceId, date],
    queryFn: () =>
      apiRequest(
        `/public/availability?${new URLSearchParams({ ...query, date: date ?? '' })}`,
        availabilityResponseSchema,
        { token },
      ),
    enabled: date !== undefined,
    staleTime: 0,
  });
}

export function useCreateBooking(token: string, idempotencyKey: string, business: Business) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateBookingBody) =>
      apiRequest('/public/bookings', createBookingResponseSchema, { token, body, idempotencyKey }),
    onSuccess: ({ booking }) => {
      // Igual que respondería la API al recargar: el enlace ya está usado
      queryClient.setQueryData<SessionResponse>(['session', token], {
        status: 'USED',
        booking,
        business,
      });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'SLOT_TAKEN') {
        void queryClient.invalidateQueries({ queryKey: ['slots'] });
        void queryClient.invalidateQueries({ queryKey: ['days'] });
      }
    },
  });
}
