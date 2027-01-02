import { createTimeOffBodySchema, type TimeOff } from '@barber/shared';
import { type FormEvent, useState } from 'react';
import { Icon } from '../../components/ui/icon';
import { LoadError } from '../../components/ui/load-error';
import { SectionLabel } from '../../components/ui/section-label';
import { Skeleton } from '../../components/ui/skeleton';
import { TextField } from '../../components/ui/text-field';
import { addDays, formatLongDay, formatTime, toIso, toLocalDate } from '../../lib/format';
import { errorMessage } from './error-message';
import { FormError } from './form-error';
import { useCreateTimeOff, useDeleteTimeOff, useSettings, useTimeOff } from './queries';
import { SaveButton } from './save-button';

interface TimeOffSectionProps {
  title: string;
  // null: cierre de todo el local
  barberId: string | null;
}

export function TimeOffSection({ title, barberId }: TimeOffSectionProps) {
  const timezone = useSettings().data?.timezone;
  return (
    <section className="mt-4 flex flex-col gap-4">
      <SectionLabel>{title}</SectionLabel>
      {timezone ? (
        <>
          <TimeOffList barberId={barberId} timezone={timezone} />
          <TimeOffForm barberId={barberId} timezone={timezone} />
        </>
      ) : (
        <Skeleton count={2} className="h-12" />
      )}
    </section>
  );
}

interface TimeOffProps {
  barberId: string | null;
  timezone: string;
}

// Las que aún no han terminado, hasta dentro de un año
function TimeOffList({ barberId, timezone }: TimeOffProps) {
  const today = toLocalDate(new Date().toISOString(), timezone);
  const timeOff = useTimeOff(today, addDays(today, 365));
  const remove = useDeleteTimeOff();
  const items = timeOff.data?.items.filter((item) => item.barberId === barberId);

  if (!items) {
    return timeOff.isError ? (
      <LoadError message="No pudimos cargar la lista." onRetry={() => void timeOff.refetch()} />
    ) : (
      <Skeleton count={1} className="h-12" />
    );
  }
  if (items.length === 0) {
    return <p className="text-body-m text-ink-muted">Nada previsto.</p>;
  }
  return (
    <>
      <ul className="divide-y divide-line bg-surface">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-2 pl-4">
            <span className="flex min-w-0 grow flex-col">
              <span className="text-body-m-strong">{describeTimeOff(item, timezone)}</span>
              {item.reason && (
                <span className="truncate text-body-s text-ink-muted">{item.reason}</span>
              )}
            </span>
            <button
              type="button"
              aria-label={`Borrar: ${describeTimeOff(item, timezone)}`}
              disabled={remove.isPending}
              className="flex size-touch shrink-0 items-center justify-center text-danger"
              onClick={() => remove.mutate(item.id)}
            >
              <Icon name="close" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      {remove.isError && <FormError>{errorMessage(remove.error)}</FormError>}
    </>
  );
}

// "lunes 4 de enero", "lunes 4 de enero al viernes 8 de enero" o, si no son días enteros, con las horas
function describeTimeOff({ startsAt, endsAt }: TimeOff, timezone: string): string {
  const firstDay = toLocalDate(startsAt, timezone);
  const isWholeDays = [startsAt, endsAt].every(
    (iso) => iso === toIso(toLocalDate(iso, timezone), '00:00', timezone),
  );
  if (!isWholeDays) {
    const lastDay = toLocalDate(endsAt, timezone);
    const end = `${formatTime(endsAt, timezone)}${lastDay === firstDay ? '' : ` del ${formatLongDay(lastDay)}`}`;
    return `${formatLongDay(firstDay)}, de ${formatTime(startsAt, timezone)} a ${end}`;
  }
  // Termina a las 00:00 del día siguiente al último
  const lastDay = addDays(toLocalDate(endsAt, timezone), -1);
  if (lastDay === firstDay) return formatLongDay(firstDay);
  return `${formatLongDay(firstDay)} al ${formatLongDay(lastDay)}`;
}

const EMPTY_FORM = { from: '', to: '', wholeDay: true, start: '09:00', end: '13:00', reason: '' };

function TimeOffForm({ barberId, timezone }: TimeOffProps) {
  const [form, setForm] = useState(EMPTY_FORM);
  const create = useCreateTimeOff();
  const { from, wholeDay, reason } = form;
  // Sin "Hasta" es un solo día
  const to = form.to || from;

  const body = createTimeOffBodySchema.safeParse({
    barberId,
    startsAt: from && toIso(from, wholeDay ? '00:00' : form.start, timezone),
    endsAt:
      from && (wholeDay ? toIso(addDays(to, 1), '00:00', timezone) : toIso(to, form.end, timezone)),
    reason: reason.trim() || undefined,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!body.success) return;
    create.mutate(body.data, { onSuccess: () => setForm(EMPTY_FORM) });
  }

  const field = (name: 'from' | 'to' | 'start' | 'end' | 'reason') => ({
    value: form[name],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [name]: event.target.value }),
  });

  return (
    <form
      onSubmit={submit}
      onChange={() => create.reset()}
      className="flex flex-col gap-4 bg-surface p-4"
    >
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Desde" type="date" required {...field('from')} />
        <TextField label="Hasta" type="date" min={from} {...field('to')} />
      </div>
      <label className="flex min-h-touch items-center gap-3 text-body-m">
        <input
          type="checkbox"
          className="size-5 accent-accent"
          checked={wholeDay}
          onChange={(event) => setForm({ ...form, wholeDay: event.target.checked })}
        />
        Todo el día
      </label>
      {!wholeDay && (
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Hora de inicio" type="time" required {...field('start')} />
          <TextField label="Hora de fin" type="time" required {...field('end')} />
        </div>
      )}
      <TextField label="Motivo (opcional)" maxLength={120} {...field('reason')} />
      <p className="text-body-s text-ink-muted">
        Las citas que ya estén dadas en esas fechas no se cancelan.
      </p>
      {from && !body.success && <FormError>Debe terminar después de empezar.</FormError>}
      <SaveButton mutation={create} disabled={!body.success}>
        Añadir
      </SaveButton>
    </form>
  );
}
