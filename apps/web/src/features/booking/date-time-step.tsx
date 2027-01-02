import type { AvailabilityResponse, AvailableDaysResponse } from '@barber/shared';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { LoadError } from '../../components/ui/load-error';
import { RadioOption } from '../../components/ui/radio-option';
import { Screen } from '../../components/ui/screen';
import { SectionLabel } from '../../components/ui/section-label';
import { Skeleton } from '../../components/ui/skeleton';
import { StepProgress } from '../../components/ui/step-progress';
import {
  addDays,
  formatDuration,
  formatHour,
  formatLongDay,
  formatMonth,
  formatShortDay,
  formatTime,
  formatTimeWithArticle,
  isMorning,
  toLocalDate,
} from '../../lib/format';
import { BarberSummaryBar } from './barber-summary-bar';
import { type Barber, type Business, type Service, useAvailableDays, useSlots } from './queries';

type Day = AvailableDaysResponse['items'][number];
type Slot = AvailabilityResponse['slots'][number];

interface DateTimeStepProps {
  token: string;
  barber: Barber;
  service: Service;
  business: Business;
  // Hora elegida, en UTC
  start: string | null;
  onSelect: (start: string | null) => void;
  onChangeBarber: () => void;
  onContinue: () => void;
}

export function DateTimeStep({
  token,
  barber,
  service,
  business,
  start,
  onSelect,
  onChangeBarber,
  onContinue,
}: DateTimeStepProps) {
  const { timezone, horizonDays } = business;
  // Al volver del paso 4 se recupera el día de la hora elegida
  const [chosenDate, setChosenDate] = useState(start ? toLocalDate(start, timezone) : null);

  const ids = { barberId: barber.id, serviceId: service.id };
  const today = toLocalDate(new Date().toISOString(), timezone);
  const days = useAvailableDays(token, { ...ids, from: today, to: addDays(today, horizonDays) });
  // Hasta que se elija uno, el primer día con horas libres
  const date = chosenDate ?? days.data?.items.find((day) => day.hasAvailability)?.date;
  const slots = useSlots(token, ids, date);

  // La hora elegida puede haberse ocupado mientras tanto
  const selectedSlot = slots.data?.slots.find((slot) => slot.start === start && slot.available);

  function selectDate(newDate: string) {
    setChosenDate(newDate);
    onSelect(null);
  }

  return (
    <Screen
      actions={
        <>
          <p aria-live="polite" className="text-center text-body-s text-ink-muted">
            {selectedSlot
              ? `Elegiste ${formatTimeWithArticle(selectedSlot.start, timezone)}`
              : 'Elige una hora para continuar'}
          </p>
          <Button disabled={!selectedSlot} onClick={onContinue}>
            Continuar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 px-page pt-2">
        <StepProgress step={3} />
        <BarberSummaryBar
          barber={barber}
          label={`${service.name} · ${formatDuration(service.durationMinutes)}`}
          onChange={onChangeBarber}
        />
        <h1 className="text-display-l uppercase italic">¿Cuándo vienes?</h1>

        {days.isPending && <Skeleton count={1} className="h-23" />}
        {days.isError && !days.data && (
          <LoadError message="No pudimos cargar los días." onRetry={() => void days.refetch()} />
        )}
        {days.data && <DayPicker days={days.data.items} date={date} onSelect={selectDate} />}
        {days.data && !date && (
          <p className="text-body-m text-ink-muted">
            {barber.name} no tiene horas libres por ahora. Prueba con otro barbero.
          </p>
        )}

        {date && slots.isPending && <Skeleton count={3} className="h-13" />}
        {slots.isError && !slots.data && (
          <LoadError message="No pudimos cargar las horas." onRetry={() => void slots.refetch()} />
        )}
        {slots.data && (
          <SlotPicker
            slots={slots.data.slots}
            timezone={timezone}
            selected={selectedSlot}
            onSelect={onSelect}
          />
        )}
      </div>
    </Screen>
  );
}

interface DayPickerProps {
  days: Day[];
  date: string | undefined;
  onSelect: (date: string) => void;
}

function DayPicker({ days, date, onSelect }: DayPickerProps) {
  // 'YYYY-MM' de cada día, sin repetir
  const months = [...new Set(days.map((day) => day.date.slice(0, 7)))];
  return (
    // La fila llega hasta el borde de la pantalla y se desplaza de lado
    <div role="radiogroup" aria-label="Día" className="-mx-page flex gap-4 overflow-x-auto px-page">
      {months.map((month) => (
        <div key={month} className="flex flex-col gap-3">
          <SectionLabel accent>{formatMonth(`${month}-01`)}</SectionLabel>
          <div className="flex gap-1.5">
            {days
              .filter((day) => day.date.startsWith(month))
              .map((day) => (
                <DayChip
                  key={day.date}
                  day={day}
                  checked={day.date === date}
                  onSelect={() => onSelect(day.date)}
                />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

interface DayChipProps {
  day: Day;
  checked: boolean;
  onSelect: () => void;
}

function DayChip({ day, checked, onSelect }: DayChipProps) {
  const { weekday, day: number } = formatShortDay(day.date);
  const longDay = formatLongDay(day.date);
  return (
    <RadioOption
      name="day"
      label={day.hasAvailability ? longDay : `${longDay}, cerrado`}
      checked={checked}
      disabled={!day.hasAvailability}
      onSelect={onSelect}
      className={`h-16 w-12.75 shrink-0 flex-col justify-center ${day.hasAvailability ? 'bg-surface-muted' : 'text-ink-disabled'}`}
    >
      <span className={`text-caption ${day.hasAvailability ? 'text-ink-muted' : ''}`}>
        {weekday}
      </span>
      <span className="text-title-number italic">{number}</span>
    </RadioOption>
  );
}

interface SlotPickerProps {
  slots: Slot[];
  timezone: string;
  selected: Slot | undefined;
  onSelect: (start: string) => void;
}

export function SlotPicker({ slots, timezone, selected, onSelect }: SlotPickerProps) {
  if (slots.length === 0) {
    return <p className="text-body-m text-ink-muted">Ya no quedan horas libres este día.</p>;
  }

  const groups = [
    { title: 'Mañana', slots: slots.filter((slot) => isMorning(slot.start, timezone)) },
    { title: 'Tarde', slots: slots.filter((slot) => !isMorning(slot.start, timezone)) },
  ].filter((group) => group.slots.length > 0);

  return (
    <div role="radiogroup" aria-label="Hora" className="flex flex-col gap-4">
      {groups.map((group) => (
        <div key={group.title} className="flex flex-col gap-2.5">
          <SectionLabel>{group.title}</SectionLabel>
          <div className="grid grid-cols-3 gap-2">
            {group.slots.map((slot) => (
              <TimeSlot
                key={slot.start}
                slot={slot}
                timezone={timezone}
                checked={slot.start === selected?.start}
                onSelect={() => onSelect(slot.start)}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

interface TimeSlotProps {
  slot: Slot;
  timezone: string;
  checked: boolean;
  onSelect: () => void;
}

function TimeSlot({ slot, timezone, checked, onSelect }: TimeSlotProps) {
  const time = formatTime(slot.start, timezone);
  return (
    <RadioOption
      name="slot"
      label={slot.available ? time : `${time}, no disponible`}
      checked={checked}
      disabled={!slot.available}
      onSelect={onSelect}
      className={`h-13 justify-center bg-surface-muted text-title-slot italic ${slot.available ? '' : 'text-ink-disabled line-through opacity-55'}`}
    >
      {formatHour(slot.start, timezone)}
    </RadioOption>
  );
}
