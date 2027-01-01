import type { AdminAppointmentDetail } from '@barber/shared';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Button } from '../../components/ui/button';
import { LoadError } from '../../components/ui/load-error';
import { Skeleton } from '../../components/ui/skeleton';
import { TextField } from '../../components/ui/text-field';
import { formatLongDay, formatPhone, toLocalDate } from '../../lib/format';
import { whatsappUrl } from '../../lib/whatsapp';
import { AppointmentCard, SummaryRow } from '../booking/appointment-card';
import { AdminPage } from './admin-page';
import { StatusBadge } from './appointment-status';
import { errorMessage } from './error-message';
import { FormError } from './form-error';
import { useAdminBarbers, useAppointment, useChangeStatus, useSettings } from './queries';

// D3 · Detalle de cita
export function AppointmentPage() {
  const { id = '' } = useParams();
  const appointment = useAppointment(id);
  const settings = useSettings();
  const barbers = useAdminBarbers();

  if (!appointment.data || !settings.data) {
    return (
      <AdminPage title="Cita" back={{ to: '/admin', label: 'Agenda' }}>
        {appointment.isError || settings.isError ? (
          <LoadError
            message="No pudimos cargar la cita."
            onRetry={() => {
              void appointment.refetch();
              void settings.refetch();
            }}
          />
        ) : (
          <Skeleton count={2} className="h-60" />
        )}
      </AdminPage>
    );
  }

  const { start, createdAt, source, status, barber, service, customer, cancelReason } =
    appointment.data;
  const { timezone } = settings.data;
  const origin = source === 'ADMIN' ? 'Creada a mano' : 'Reservada por WhatsApp';
  const photoUrl = barbers.data?.items.find((item) => item.id === barber.id)?.photoUrl ?? null;

  return (
    <AdminPage
      title="Cita"
      subtitle={`${origin} · ${formatLongDay(toLocalDate(createdAt, timezone))}`}
      back={{ to: `/admin?fecha=${toLocalDate(start, timezone)}`, label: 'Agenda' }}
      actions={<StatusBadge status={status} />}
    >
      <AppointmentCard
        barber={{ name: barber.name, photoUrl }}
        service={service}
        start={start}
        timezone={timezone}
      >
        <dl>
          <SummaryRow label="A nombre de">{customer.name}</SummaryRow>
          <SummaryRow label="Teléfono">{formatPhone(customer.waId)}</SummaryRow>
          <SummaryRow label="Citas anteriores">{customer.previousAppointmentsCount}</SummaryRow>
          {cancelReason && <SummaryRow label="Motivo">{cancelReason}</SummaryRow>}
        </dl>
      </AppointmentCard>
      <AppointmentActions appointment={appointment.data} />
    </AdminPage>
  );
}

// Solo se ofrecen los cambios que permite la API (docs/05-backend.md §7)
function AppointmentActions({ appointment }: { appointment: AdminAppointmentDetail }) {
  const [confirming, setConfirming] = useState<'CANCELLED' | 'NO_SHOW' | null>(null);
  const [reason, setReason] = useState('');
  const changeStatus = useChangeStatus(appointment.id);

  const isConfirmed = appointment.status === 'CONFIRMED';
  const hasStarted = new Date(appointment.start) <= new Date();
  const close = { onSuccess: () => setConfirming(null) };

  if (isConfirmed && confirming) {
    const isCancel = confirming === 'CANCELLED';
    return (
      <section className="flex flex-col gap-4 bg-surface p-4">
        <h2 className="text-title-card uppercase italic">
          {isCancel ? '¿Cancelar la cita?' : '¿No se presentó?'}
        </h2>
        <p className="text-body-m text-ink-muted">
          {isCancel
            ? 'La hora vuelve a quedar libre. El cliente no recibe ningún WhatsApp: avísale tú. '
            : ''}
          Este cambio no se puede deshacer.
        </p>
        {isCancel && (
          <TextField
            label="Motivo (opcional)"
            maxLength={200}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
        {changeStatus.isError && <FormError>{errorMessage(changeStatus.error)}</FormError>}
        <Button
          loading={changeStatus.isPending}
          onClick={() =>
            changeStatus.mutate(
              { status: confirming, cancelReason: (isCancel && reason.trim()) || undefined },
              close,
            )
          }
        >
          {isCancel ? 'Sí, cancelar la cita' : 'Sí, no se presentó'}
        </Button>
        <Button variant="secondary" onClick={() => setConfirming(null)}>
          Volver
        </Button>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {changeStatus.isError && <FormError>{errorMessage(changeStatus.error)}</FormError>}
      {isConfirmed && hasStarted && (
        <>
          <Button
            loading={changeStatus.isPending}
            onClick={() => changeStatus.mutate({ status: 'COMPLETED' })}
          >
            Marcar como completada
          </Button>
          <Button variant="secondary" onClick={() => setConfirming('NO_SHOW')}>
            No se presentó
          </Button>
        </>
      )}
      <Button variant="secondary" icon="chat" href={whatsappUrl(appointment.customer.waId)}>
        Escribir al cliente
      </Button>
      {isConfirmed && (
        <button
          type="button"
          className="min-h-touch text-button-m text-danger"
          onClick={() => setConfirming('CANCELLED')}
        >
          Cancelar cita
        </button>
      )}
    </div>
  );
}
