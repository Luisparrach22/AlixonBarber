import type { PublicBooking } from '@barber/shared';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { Screen } from '../../components/ui/screen';
import { capitalize, formatLongDay, formatPrice, formatTime, toLocalDate } from '../../lib/format';
import { whatsappUrl } from '../../lib/whatsapp';
import { BarberPhoto } from './barber-photo';
import type { Business } from './queries';

interface ConfirmedScreenProps {
  booking: PublicBooking;
  business: Business;
}

// Pantalla 05
export function ConfirmedScreen({ booking, business }: ConfirmedScreenProps) {
  return (
    <Screen
      actions={
        <>
          <p className="mb-0.5 flex items-center justify-center gap-1.5 text-caption text-ink-muted">
            <Icon name="map-pin" className="size-4" />
            {business.address}
          </p>
          <Button variant="secondary" icon="chat" href={whatsappUrl(business.whatsappNumber)}>
            Volver a WhatsApp
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-5 px-page pt-18 text-center">
        <div className="flex size-28 items-center justify-center">
          <div className="flex size-24 rotate-6 items-center justify-center rounded-badge bg-accent">
            <Icon name="check" className="size-12" strokeWidth={4} />
          </div>
        </div>
        <h1 className="max-w-full text-display-xl wrap-anywhere uppercase italic">
          ¡Listo, {booking.customerName}!
        </h1>
        <p className="text-body-m text-ink-muted">
          Tu cita quedó agendada. Te enviamos la confirmación por WhatsApp.
        </p>
        <ConfirmationCard booking={booking} timezone={business.timezone} />
      </div>
    </Screen>
  );
}

function ConfirmationCard({ booking, timezone }: { booking: PublicBooking; timezone: string }) {
  const { barber, service, start } = booking;
  return (
    <div className="mt-6 flex w-full items-center gap-3.5 border-l-3 border-accent bg-surface py-4 pr-4 pl-3.5 text-left">
      <BarberPhoto
        name={barber.name}
        photoUrl={barber.photoUrl}
        face
        className="size-14 shrink-0"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-title-time uppercase italic">{formatTime(start, timezone)}</p>
        <p className="text-body-s text-ink-muted">
          {capitalize(formatLongDay(toLocalDate(start, timezone)))}
        </p>
        <p className="text-body-s">
          <strong className="font-semibold">{service.name}</strong> con {barber.name} ·{' '}
          {formatPrice(service.priceCop)}
        </p>
      </div>
    </div>
  );
}
