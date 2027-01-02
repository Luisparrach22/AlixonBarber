import {
  adminAppointmentDetailSchema,
  adminBarberSchema,
  adminBarbersResponseSchema,
  adminServiceSchema,
  adminServicesResponseSchema,
  type AdminUser,
  adminUserSchema,
  type AvailabilityQuery,
  availabilityResponseSchema,
  type ChangeStatusBody,
  type CreateAppointmentBody,
  type CreateTimeOffBody,
  type DateRangeQuery,
  listAppointmentsResponseSchema,
  settingsSchema,
  type SummaryQuery,
  summaryResponseSchema,
  timeOffResponseSchema,
  timeOffSchema,
  type UpdateBarberBody,
  type UpdateServiceBody,
  type UpdateSettingsBody,
  type WorkingHours,
  workingHoursResponseSchema,
} from '@barber/shared';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isUnauthorized } from '../../lib/api-client';
import { adminRequest, login, logout } from './session';

interface NewAppointment {
  body: CreateAppointmentBody;
  idempotencyKey: string;
}

// null: no hay sesión
export function useAdminUser() {
  return useQuery<AdminUser | null>({
    queryKey: ['admin-user'],
    queryFn: async () => {
      try {
        return await adminRequest('/me', adminUserSchema);
      } catch (error) {
        if (isUnauthorized(error)) return null;
        throw error;
      }
    },
    staleTime: Infinity,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: login,
    onSuccess: (user) => queryClient.setQueryData(['admin-user'], user),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      // No debe quedar ningún dato de clientes en memoria
      queryClient.removeQueries({ queryKey: ['admin'] });
      queryClient.setQueryData(['admin-user'], null);
    },
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => adminRequest('/settings', settingsSchema),
    staleTime: 60_000,
  });
}

export function useAdminBarbers() {
  return useQuery({
    queryKey: ['admin', 'barbers'],
    queryFn: () => adminRequest('/barbers', adminBarbersResponseSchema),
    staleTime: 60_000,
  });
}

export function useAdminServices() {
  return useQuery({
    queryKey: ['admin', 'services'],
    queryFn: () => adminRequest('/services', adminServicesResponseSchema),
    staleTime: 60_000,
  });
}

export function useDayAppointments(date: string) {
  return useQuery({
    queryKey: ['admin', 'appointments', date],
    queryFn: () => adminRequest(`/appointments?date=${date}`, listAppointmentsResponseSchema),
    // Las reservas nuevas aparecen sin recargar la página
    refetchInterval: 60_000,
  });
}

export function useAppointment(id: string) {
  return useQuery({
    queryKey: ['admin', 'appointment', id],
    queryFn: () => adminRequest(`/appointments/${id}`, adminAppointmentDetailSchema),
  });
}

export function useChangeStatus(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangeStatusBody) =>
      adminRequest(`/appointments/${id}/status`, adminAppointmentDetailSchema, {
        method: 'PATCH',
        body,
      }),
    onSuccess: (appointment) => queryClient.setQueryData(['admin', 'appointment', id], appointment),
    // También si falla: puede que la cita haya cambiado en otro dispositivo
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
}

// No pide nada hasta tener los tres datos
export function useAdminSlots(query: AvailabilityQuery) {
  return useQuery({
    queryKey: ['admin', 'slots', query],
    queryFn: () =>
      adminRequest(`/availability?${new URLSearchParams(query)}`, availabilityResponseSchema),
    enabled: Boolean(query.barberId && query.serviceId && query.date),
  });
}

export function useCreateAppointment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, idempotencyKey }: NewAppointment) =>
      adminRequest('/appointments', adminAppointmentDetailSchema, { body, idempotencyKey }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
}

// Guarda algo y vuelve a pedir lo que se esté viendo del panel
function useSave<Body, Result>(mutationFn: (body: Body) => Promise<Result>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
}

// Sin id se crea uno nuevo
export function useSaveBarber(id?: string) {
  return useSave((body: UpdateBarberBody) =>
    adminRequest(id ? `/barbers/${id}` : '/barbers', adminBarberSchema, {
      method: id ? 'PATCH' : 'POST',
      body,
    }),
  );
}

export function useSaveService(id?: string) {
  return useSave((body: UpdateServiceBody) =>
    adminRequest(id ? `/services/${id}` : '/services', adminServiceSchema, {
      method: id ? 'PATCH' : 'POST',
      body,
    }),
  );
}

export function useWorkingHours(barberId: string) {
  return useQuery({
    queryKey: ['admin', 'working-hours', barberId],
    queryFn: () => adminRequest(`/barbers/${barberId}/working-hours`, workingHoursResponseSchema),
    staleTime: 60_000,
  });
}

export function useSaveWorkingHours(barberId: string) {
  return useSave((body: WorkingHours) =>
    adminRequest(`/barbers/${barberId}/working-hours`, workingHoursResponseSchema, {
      method: 'PUT',
      body,
    }),
  );
}

export function useTimeOff(from: string, to: string) {
  return useQuery({
    queryKey: ['admin', 'time-off', from, to],
    queryFn: () => adminRequest(`/time-off?from=${from}&to=${to}`, timeOffResponseSchema),
  });
}

export function useCreateTimeOff() {
  return useSave((body: CreateTimeOffBody) => adminRequest('/time-off', timeOffSchema, { body }));
}

export function useDeleteTimeOff() {
  return useSave((id: string) =>
    adminRequest(`/time-off/${id}`, z.undefined(), { method: 'DELETE' }),
  );
}

export function useSaveSettings() {
  return useSave((body: UpdateSettingsBody) =>
    adminRequest('/settings', settingsSchema, { method: 'PATCH', body }),
  );
}

// Sin un periodo válido no se pide nada
export function useSummary(query: SummaryQuery | undefined) {
  return useQuery({
    queryKey: ['admin', 'summary', query],
    queryFn: () =>
      adminRequest(`/reports/summary?${new URLSearchParams(query)}`, summaryResponseSchema),
    enabled: Boolean(query),
  });
}

// Un enlace normal no sirve para descargarlo, porque no llevaría el token de acceso
export function useExportAppointments() {
  return useMutation({
    mutationFn: async ({ from, to }: DateRangeQuery) => {
      const file = await adminRequest(
        `/exports/appointments.xlsx?from=${from}&to=${to}`,
        z.instanceof(Blob),
      );
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = `citas_${from}_${to}.xlsx`;
      link.click();
      URL.revokeObjectURL(link.href);
    },
  });
}
