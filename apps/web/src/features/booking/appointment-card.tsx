import type { ReactNode } from 'react';
import {
  capitalize,
  formatDuration,
  formatHour,
  formatLongDay,
  formatPeriod,
  formatPrice,
  toLocalDate,
} from '../../lib/format';
import { BarberPhoto } from './barber-photo';
import type { Barber, Service } from './queries';

interface AppointmentCardProps {
  barber: Pick<Barber, 'name' | 'photoUrl'>;
  service: Pick<Service, 'name' | 'durationMinutes' | 'priceCop'>;
  start: string;
  timezone: string;
  // Más filas: en la reserva, "A nombre de"
  children: ReactNode;
}

export function AppointmentCard({
  barber,
  service,
  start,
  timezone,
  children,
}: AppointmentCardProps) {
  return (
    <div className="bg-surface">
      <div className="relative flex h-62.5 flex-col justify-between overflow-hidden bg-dark p-5 text-on-dark">
        <BarberPhoto
          name={barber.name}
          photoUrl={barber.photoUrl}
          className="absolute inset-y-0 -right-7 h-full w-[65%] mask-l-from-45% mask-l-to-90% mask-b-from-45% mask-b-to-90%"
        />
        <div className="relative">
          <p className="mb-1 text-body-s opacity-70">Tu barbero</p>
          <p className="truncate text-display-xl uppercase italic">{barber.name}</p>
        </div>
        <p className="relative flex items-baseline gap-2.5 italic">
          <span className="text-display-time">{formatHour(start, timezone)}</span>
          <span className="text-display-m text-accent uppercase">
            {formatPeriod(start, timezone)}
          </span>
        </p>
      </div>
      <dl>
        <SummaryRow label="Día">
          {capitalize(formatLongDay(toLocalDate(start, timezone)))}
        </SummaryRow>
        <SummaryRow label="Servicio">
          {service.name} · {formatDuration(service.durationMinutes)}
        </SummaryRow>
        <SummaryRow label="Precio">{formatPrice(service.priceCop)}</SummaryRow>
      </dl>
      {children}
    </div>
  );
}

export function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12.5 items-center justify-between gap-4 border-b border-line px-4">
      <dt className="shrink-0 text-body-s text-ink-muted">{label}</dt>
      <dd className="text-right text-body-m-strong">{children}</dd>
    </div>
  );
}
