import { workingHoursBodySchema } from '@barber/shared';
import { type FormEvent, useState } from 'react';
import { Icon } from '../../components/ui/icon';
import { FormError } from './form-error';
import { useSaveWorkingHours } from './queries';
import { SaveButton } from './save-button';
import { minutesToTime, timeToMinutes, WEEKDAYS, type WorkingRange } from './schedule';

interface ScheduleFormProps {
  barberId: string;
  initialRanges: WorkingRange[];
}

const timeClass =
  'h-touch min-w-0 grow rounded-base md:grow-0 border border-line bg-surface px-2 text-body-m outline-ink focus-visible:outline-2';

// Cada día puede tener varios tramos. La API sustituye el horario entero.
export function ScheduleForm({ barberId, initialRanges }: ScheduleFormProps) {
  const [ranges, setRanges] = useState(initialRanges);
  const save = useSaveWorkingHours(barberId);
  const isValid = workingHoursBodySchema.safeParse({ ranges }).success;

  function change(newRanges: WorkingRange[]) {
    setRanges(newRanges);
    save.reset();
  }

  function update(range: WorkingRange, newValues: Partial<WorkingRange>) {
    change(ranges.map((item) => (item === range ? { ...item, ...newValues } : item)));
  }

  // El primer tramo del día empieza a las 9:00 y los siguientes, al terminar el anterior
  function add(weekday: number) {
    const last = Math.max(
      0,
      ...ranges.filter((range) => range.weekday === weekday).map((range) => range.endMinute),
    );
    const startMinute = last === 0 ? 540 : Math.min(last + 60, 1380);
    const endMinute = last === 0 ? 1140 : Math.min(startMinute + 240, 1440);
    change([...ranges, { weekday, startMinute, endMinute }]);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate({ ranges });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ul className="divide-y divide-line bg-surface">
        {WEEKDAYS.map((dayName, index) => {
          const weekday = index + 1;
          const dayRanges = ranges.filter((range) => range.weekday === weekday);
          return (
            <li key={dayName} className="relative flex flex-col gap-x-3 px-4 py-2.5 md:flex-row">
              <span className="w-20 shrink-0 py-2.5 text-body-m-strong">{dayName}</span>
              <div className="flex min-w-0 grow flex-col gap-2 md:pr-14">
                {dayRanges.length === 0 && (
                  <span className="py-2.5 text-body-m text-ink-muted">Cerrado</span>
                )}
                {dayRanges.map((range, position) => (
                  <div key={position} className="flex items-center gap-1.5">
                    <input
                      type="time"
                      required
                      aria-label={`${dayName}, tramo ${position + 1}, desde`}
                      className={timeClass}
                      value={minutesToTime(range.startMinute)}
                      onChange={(event) =>
                        update(range, { startMinute: timeToMinutes(event.target.value) })
                      }
                    />
                    <input
                      type="time"
                      required
                      aria-label={`${dayName}, tramo ${position + 1}, hasta`}
                      className={timeClass}
                      value={minutesToTime(range.endMinute)}
                      onChange={(event) =>
                        // Las 00:00 como final son la medianoche
                        update(range, { endMinute: timeToMinutes(event.target.value) || 1440 })
                      }
                    />
                    <button
                      type="button"
                      aria-label={`Quitar tramo ${position + 1} del ${dayName.toLowerCase()}`}
                      className="flex size-touch shrink-0 items-center justify-center text-ink-muted"
                      onClick={() => change(ranges.filter((item) => item !== range))}
                    >
                      <Icon name="close" className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                aria-label={`Añadir tramo el ${dayName.toLowerCase()}`}
                className="absolute top-2.5 right-4 flex size-touch items-center justify-center text-accent-text"
                onClick={() => add(weekday)}
              >
                <Icon name="plus" className="size-5" />
              </button>
            </li>
          );
        })}
      </ul>
      {!isValid && <FormError>Cada tramo debe terminar después de empezar.</FormError>}
      <SaveButton mutation={save} disabled={!isValid}>
        Guardar horario
      </SaveButton>
    </form>
  );
}
