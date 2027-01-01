import { createAppointmentBodySchema, inputDate } from '@barber/shared';
import { type FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button } from '../../components/ui/button';
import { LoadError } from '../../components/ui/load-error';
import { SelectField } from '../../components/ui/select-field';
import { Skeleton } from '../../components/ui/skeleton';
import { TextField } from '../../components/ui/text-field';
import { ApiError } from '../../lib/api-client';
import { addDays, formatDuration, normalizePhone, toLocalDate } from '../../lib/format';
import { SlotPicker } from '../booking/date-time-step';
import { AdminPage } from './admin-page';
import { errorMessage } from './error-message';
import { FormError } from './form-error';
import {
  useAdminBarbers,
  useAdminServices,
  useAdminSlots,
  useCreateAppointment,
  useSettings,
} from './queries';

// Cita a mano, para quien llama por teléfono o llega sin cita
export function NewAppointmentPage() {
  const [searchParams] = useSearchParams();
  const settings = useSettings();
  const requestedDate = inputDate.safeParse(searchParams.get('fecha'));
  const back = {
    to: requestedDate.success ? `/admin?fecha=${requestedDate.data}` : '/admin',
    label: 'Agenda',
  };

  return (
    <AdminPage title="Nueva cita" back={back}>
      {settings.data ? (
        <AppointmentForm
          initialDate={requestedDate.data}
          timezone={settings.data.timezone}
          horizonDays={settings.data.horizonDays}
        />
      ) : settings.isError ? (
        <LoadError
          message="No pudimos cargar el formulario."
          onRetry={() => void settings.refetch()}
        />
      ) : (
        <Skeleton count={4} className="h-12" />
      )}
    </AdminPage>
  );
}

interface AppointmentFormProps {
  initialDate: string | undefined;
  timezone: string;
  horizonDays: number;
}

function AppointmentForm({ initialDate, timezone, horizonDays }: AppointmentFormProps) {
  const navigate = useNavigate();
  const today = toLocalDate(new Date().toISOString(), timezone);
  const [form, setForm] = useState({
    serviceId: '',
    barberId: '',
    // En un día pasado no se puede reservar
    date: initialDate && initialDate > today ? initialDate : today,
    start: '',
    customerName: '',
    phone: '',
  });
  // Repetir el envío no crea otra cita. Si cambia algún dato, ya es una cita distinta.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const services = useAdminServices();
  const barbers = useAdminBarbers();
  const { barberId, serviceId, date } = form;
  const slots = useAdminSlots({ barberId, serviceId, date });
  const createAppointment = useCreateAppointment();

  const freeSlots = slots.data?.slots.filter((slot) => slot.available);
  const selectedSlot = freeSlots?.find((slot) => slot.start === form.start);
  const body = createAppointmentBodySchema.safeParse({
    barberId,
    serviceId,
    start: selectedSlot?.start,
    customerName: form.customerName,
    customerWaId: normalizePhone(form.phone),
  });

  function update(change: Partial<typeof form>) {
    setForm({ ...form, ...change });
    setIdempotencyKey(crypto.randomUUID());
    createAppointment.reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!body.success) return;
    createAppointment.mutate(
      { body: body.data, idempotencyKey },
      {
        onSuccess: ({ id }) => navigate(`/admin/citas/${id}`, { replace: true }),
        onError: (error) => {
          // Se conservan los demás datos: solo hay que elegir otra hora
          const isSlotGone =
            error instanceof ApiError && ['SLOT_TAKEN', 'SLOT_NOT_OFFERED'].includes(error.code);
          if (isSlotGone) setForm({ ...form, start: '' });
        },
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="grid gap-5 md:grid-cols-2">
        <SelectField
          label="Servicio"
          required
          value={serviceId}
          onChange={(event) => update({ serviceId: event.target.value, start: '' })}
        >
          <option value="">Elige un servicio</option>
          {services.data?.items
            .filter((service) => service.isActive)
            .map((service) => (
              <option key={service.id} value={service.id}>
                {service.name} · {formatDuration(service.durationMinutes)}
              </option>
            ))}
        </SelectField>
        <SelectField
          label="Barbero"
          required
          value={barberId}
          onChange={(event) => update({ barberId: event.target.value, start: '' })}
        >
          <option value="">Elige un barbero</option>
          {barbers.data?.items
            .filter((barber) => barber.isActive)
            .map((barber) => (
              <option key={barber.id} value={barber.id}>
                {barber.name}
              </option>
            ))}
        </SelectField>
        <TextField
          label="Día"
          type="date"
          required
          min={today}
          max={addDays(today, horizonDays)}
          value={date}
          onChange={(event) => update({ date: event.target.value, start: '' })}
        />
      </div>

      {slots.isLoading && <Skeleton count={2} className="h-13" />}
      {slots.isError && !slots.data && (
        <LoadError message="No pudimos cargar las horas." onRetry={() => void slots.refetch()} />
      )}
      {freeSlots && (
        <SlotPicker
          slots={freeSlots}
          timezone={timezone}
          selected={selectedSlot}
          onSelect={(start) => update({ start })}
        />
      )}
      {!slots.data && !slots.isLoading && !slots.isError && (
        <p className="text-body-m text-ink-muted">
          Elige servicio, barbero y día para ver las horas.
        </p>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <TextField
          label="Nombre del cliente"
          required
          minLength={2}
          maxLength={60}
          autoComplete="off"
          value={form.customerName}
          onChange={(event) => update({ customerName: event.target.value })}
        />
        <TextField
          label="Teléfono"
          type="tel"
          required
          autoComplete="off"
          hint="Si no es de Colombia, escribe también el prefijo del país."
          value={form.phone}
          onChange={(event) => update({ phone: event.target.value })}
        />
      </div>

      <p className="text-body-s text-ink-muted">
        La confirmación por WhatsApp solo le llega si ha escrito a la barbería en las últimas 24
        horas.
      </p>
      {createAppointment.isError && <FormError>{errorMessage(createAppointment.error)}</FormError>}
      <Button type="submit" disabled={!body.success} loading={createAppointment.isPending}>
        Crear cita
      </Button>
    </form>
  );
}
