import { type AdminAppointment, inputDate } from '@barber/shared';
import { Link, useSearchParams } from 'react-router';
import { Icon } from '../../components/ui/icon';
import { LoadError } from '../../components/ui/load-error';
import { RadioOption } from '../../components/ui/radio-option';
import { SectionLabel } from '../../components/ui/section-label';
import { Skeleton } from '../../components/ui/skeleton';
import {
  addDays,
  capitalize,
  formatHour,
  formatLongDay,
  formatPeriod,
  formatPrice,
  formatShortDay,
  isMorning,
  startOfWeek,
  toLocalDate,
} from '../../lib/format';
import { AddLink } from './add-link';
import { AdminPage } from './admin-page';
import { StatusBadge } from './appointment-status';
import { useAdminBarbers, useDayAppointments, useSettings } from './queries';

// D2 · Agenda. El día y el barbero van en la URL para que "atrás" vuelva al mismo sitio.
export function AgendaPage() {
  const settings = useSettings();

  if (settings.isError && !settings.data) {
    return (
      <AdminPage title="Agenda">
        <LoadError message="No pudimos cargar la agenda." onRetry={() => void settings.refetch()} />
      </AdminPage>
    );
  }
  if (!settings.data) {
    return (
      <AdminPage title="Agenda">
        <Skeleton count={4} className="h-18" />
      </AdminPage>
    );
  }
  return <Agenda timezone={settings.data.timezone} />;
}

function Agenda({ timezone }: { timezone: string }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const today = toLocalDate(new Date().toISOString(), timezone);
  const requestedDate = inputDate.safeParse(searchParams.get('fecha'));
  const date = requestedDate.success ? requestedDate.data : today;
  const barberId = searchParams.get('barbero');

  const appointments = useDayAppointments(date);
  const barbers = useAdminBarbers();

  function update(name: 'fecha' | 'barbero', value: string | null) {
    setSearchParams(
      (params) => {
        if (value) params.set(name, value);
        else params.delete(name);
        return params;
      },
      { replace: true },
    );
  }

  const dayItems = appointments.data?.items ?? [];
  const items = barberId ? dayItems.filter((item) => item.barber.id === barberId) : dayItems;
  // Un barbero desactivado solo aparece en los días en que tiene citas
  const visibleBarbers = (barbers.data?.items ?? []).filter(
    (barber) => barber.isActive || dayItems.some((item) => item.barber.id === barber.id),
  );
  const groups = [
    { title: 'Mañana', items: items.filter((item) => isMorning(item.start, timezone)) },
    { title: 'Tarde', items: items.filter((item) => !isMorning(item.start, timezone)) },
  ].filter((group) => group.items.length > 0);

  return (
    <AdminPage
      title="Agenda"
      subtitle={`${capitalize(formatLongDay(date))}${date === today ? ' · Hoy' : ''}`}
      actions={<AddLink to={`/admin/citas/nueva?fecha=${date}`} label="Nueva cita" />}
    >
      <WeekPicker date={date} today={today} onSelect={(newDate) => update('fecha', newDate)} />

      {appointments.isPending && <Skeleton count={4} className="h-18" />}
      {appointments.isError && !appointments.data && (
        <LoadError
          message="No pudimos cargar las citas."
          onRetry={() => void appointments.refetch()}
        />
      )}
      {appointments.data && (
        <>
          <DaySummary items={items} />
          {visibleBarbers.length > 0 && (
            <div
              role="radiogroup"
              aria-label="Barbero"
              className="-mx-page flex gap-2 overflow-x-auto px-page"
            >
              {[{ id: null, name: 'Todos' }, ...visibleBarbers].map(({ id, name }) => (
                <RadioOption
                  key={id}
                  name="barber"
                  label={name}
                  checked={barberId === id}
                  onSelect={() => update('barbero', id)}
                  className="min-h-touch shrink-0 bg-surface px-4 text-label-s"
                >
                  {name}
                </RadioOption>
              ))}
            </div>
          )}
          {groups.map((group) => (
            <section key={group.title} className="flex flex-col gap-2.5">
              <SectionLabel>{group.title}</SectionLabel>
              <ul className="flex flex-col gap-1.5">
                {group.items.map((item) => (
                  <li key={item.id}>
                    <AppointmentRow appointment={item} timezone={timezone} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {items.length === 0 && (
            <p className="py-8 text-center text-body-m text-ink-muted">No hay citas este día.</p>
          )}
        </>
      )}
    </AdminPage>
  );
}

interface WeekPickerProps {
  date: string;
  today: string;
  onSelect: (date: string) => void;
}

function WeekPicker({ date, today, onSelect }: WeekPickerProps) {
  const monday = startOfWeek(date);
  const arrowClass =
    'flex min-h-touch min-w-touch items-center justify-center rounded-base bg-surface';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="Semana anterior"
          className={arrowClass}
          onClick={() => onSelect(addDays(date, -7))}
        >
          <Icon name="chevron-left" className="size-5" />
        </button>
        <button
          type="button"
          className="min-h-touch px-4 text-label-s text-accent-text"
          onClick={() => onSelect(today)}
        >
          Ir a hoy
        </button>
        <button
          type="button"
          aria-label="Semana siguiente"
          className={arrowClass}
          onClick={() => onSelect(addDays(date, 7))}
        >
          <Icon name="chevron-right" className="size-5" />
        </button>
      </div>
      <div role="radiogroup" aria-label="Día" className="grid grid-cols-7 gap-1.5">
        {[0, 1, 2, 3, 4, 5, 6].map((offset) => {
          const day = addDays(monday, offset);
          const { weekday, day: number } = formatShortDay(day);
          return (
            <RadioOption
              key={day}
              name="day"
              label={formatLongDay(day)}
              checked={day === date}
              onSelect={() => onSelect(day)}
              className="h-16 flex-col justify-center bg-surface-muted"
            >
              <span className="text-caption text-ink-muted">{weekday}</span>
              <span className="text-title-number italic">{number}</span>
            </RadioOption>
          );
        })}
      </div>
    </div>
  );
}

function DaySummary({ items }: { items: AdminAppointment[] }) {
  const completed = items.filter((item) => item.status === 'COMPLETED');
  // Las canceladas y las no presentadas no dan ingresos
  const active = items.filter((item) => item.status === 'CONFIRMED').concat(completed);
  const expected = active.reduce((total, item) => total + item.service.priceCop, 0);
  const figures = [
    { label: 'Citas', value: active.length },
    { label: 'Completadas', value: completed.length },
    { label: 'Previsto', value: formatPrice(expected) },
  ];
  return (
    <dl className="grid grid-cols-[1fr_1fr_1.5fr] gap-1.5">
      {figures.map(({ label, value }) => (
        <div key={label} className="flex flex-col-reverse justify-end gap-1 bg-surface p-3">
          <dt className="text-caption text-ink-muted">{label}</dt>
          <dd className="text-title-card italic">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface AppointmentRowProps {
  appointment: AdminAppointment;
  timezone: string;
}

const ROW_BORDER: Record<AdminAppointment['status'], string> = {
  CONFIRMED: 'border-accent',
  COMPLETED: 'border-ink-disabled',
  CANCELLED: 'border-danger',
  NO_SHOW: 'border-danger',
};

function AppointmentRow({ appointment, timezone }: AppointmentRowProps) {
  const { id, start, status, customer, service, barber } = appointment;
  return (
    <Link
      to={`/admin/citas/${id}`}
      className={`flex min-h-18 items-center gap-3 border-l-3 bg-surface py-3 pr-3 pl-3.5 outline-ink focus-visible:outline-2 ${ROW_BORDER[status]}`}
    >
      <span className="w-15 shrink-0">
        <span
          className={`block text-title-slot italic ${status === 'CANCELLED' ? 'text-ink-muted line-through' : ''}`}
        >
          {formatHour(start, timezone)}
        </span>
        <span className="text-caption text-ink-muted">{formatPeriod(start, timezone)}</span>
      </span>
      <span className="flex min-w-0 grow flex-col">
        <span className="truncate text-body-m-strong">{customer.name}</span>
        <span className="truncate text-body-s text-ink-muted">
          {service.name} · {barber.name}
        </span>
      </span>
      <StatusBadge status={status} />
      <Icon name="chevron-right" className="size-4 text-ink-muted" />
    </Link>
  );
}
