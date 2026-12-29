import { createBookingBodySchema } from '@barber/shared';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { Screen } from '../../components/ui/screen';
import { StepProgress } from '../../components/ui/step-progress';
import { ApiError } from '../../lib/api-client';
import { env } from '../../lib/env';
import { AppointmentCard } from './appointment-card';
import { type Barber, type Business, type Service, useCreateBooking } from './queries';
import { SlotTakenScreen } from './slot-taken-screen';

interface ReviewStepProps {
  token: string;
  barber: Barber;
  service: Service;
  business: Business;
  start: string;
  customerName: string;
  onCustomerNameChange: (name: string) => void;
  onChooseAnotherTime: () => void;
}

export function ReviewStep({
  token,
  barber,
  service,
  business,
  start,
  customerName,
  onCustomerNameChange,
  onChooseAnotherTime,
}: ReviewStepProps) {
  // Una sola clave por visita al paso 4: "Reintentar" nunca crea una segunda cita
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const createBooking = useCreateBooking(token, idempotencyKey, business);

  const name = createBookingBodySchema.shape.customerName.safeParse(customerName);
  const error = createBooking.error;
  const errorCode = error instanceof ApiError ? error.code : null;

  function confirm() {
    setSending(true);
    createBooking.mutate(
      { barberId: barber.id, serviceId: service.id, start, customerName },
      { onSettled: () => setSending(false) },
    );
  }

  if (errorCode === 'SLOT_TAKEN') {
    return (
      <SlotTakenScreen
        barberName={barber.name}
        start={start}
        business={business}
        onChooseAnotherTime={onChooseAnotherTime}
      />
    );
  }

  return (
    <Screen
      actions={
        <>
          {error && !sending && (
            <p role="alert" className="text-center text-body-s text-danger">
              {errorCode === 'BOOKING_LIMIT_REACHED'
                ? 'Ya tienes el máximo de citas pendientes. Escríbenos por WhatsApp si necesitas cambiarlas.'
                : 'No pudimos agendar tu cita. Inténtalo de nuevo.'}
            </p>
          )}
          <p className="text-center text-caption text-ink-muted">
            ¿Necesitas moverla? Escríbenos por WhatsApp.
            {env.VITE_PRIVACY_URL && (
              <>
                <br />
                Al confirmar aceptas la{' '}
                <a href={env.VITE_PRIVACY_URL} target="_blank" className="underline">
                  política de privacidad
                </a>
                .
              </>
            )}
          </p>
          <Button disabled={!name.success} loading={sending} onClick={confirm}>
            {error ? 'Reintentar' : 'Confirmar cita'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 px-page pt-2">
        <StepProgress step={4} />
        <h1 className="text-display-l uppercase italic">Revisa tu cita</h1>
        <AppointmentCard
          barber={barber}
          service={service}
          start={start}
          timezone={business.timezone}
        >
          <label className="flex min-h-12.5 items-center gap-2 border-b border-line px-4 focus-within:border-accent">
            <span className="shrink-0 text-body-s text-ink-muted">A nombre de</span>
            <input
              value={customerName}
              onChange={(event) => onCustomerNameChange(event.target.value)}
              maxLength={60}
              autoComplete="name"
              aria-invalid={!name.success}
              className="min-h-touch w-full min-w-0 text-right text-body-m-strong outline-none"
            />
            <Icon name="pencil" className="size-4 text-ink-muted" />
          </label>
        </AppointmentCard>
        {!name.success && (
          <p role="alert" className="text-body-s text-danger">
            Escribe un nombre de entre 2 y 60 caracteres.
          </p>
        )}
      </div>
    </Screen>
  );
}
