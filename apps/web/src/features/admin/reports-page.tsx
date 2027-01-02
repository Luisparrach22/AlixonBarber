import {
  type DateRangeQuery,
  exportQuerySchema,
  type SummaryResponse,
  summaryQuerySchema,
} from '@barber/shared';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { LoadError } from '../../components/ui/load-error';
import { RadioOption } from '../../components/ui/radio-option';
import { SectionLabel } from '../../components/ui/section-label';
import { SelectField } from '../../components/ui/select-field';
import { Skeleton } from '../../components/ui/skeleton';
import { TextField } from '../../components/ui/text-field';
import {
  addDays,
  capitalize,
  endOfMonth,
  formatDateRange,
  formatPrice,
  startOfWeek,
  toLocalDate,
} from '../../lib/format';
import { AdminPage } from './admin-page';
import { errorMessage } from './error-message';
import { Figures } from './figures';
import { FormError } from './form-error';
import { useAdminBarbers, useExportAppointments, useSettings, useSummary } from './queries';

const PERIODS = [
  { id: 'day', label: 'Hoy' },
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mes' },
  { id: 'custom', label: 'Personalizado' },
] as const;

type Period = (typeof PERIODS)[number]['id'];

// D5 · Informes
export function ReportsPage() {
  const settings = useSettings();

  if (!settings.data) {
    return (
      <AdminPage title="Informes">
        {settings.isError ? (
          <LoadError
            message="No pudimos cargar los informes."
            onRetry={() => void settings.refetch()}
          />
        ) : (
          <Skeleton count={4} className="h-18" />
        )}
      </AdminPage>
    );
  }
  return <Reports today={toLocalDate(new Date().toISOString(), settings.data.timezone)} />;
}

function Reports({ today }: { today: string }) {
  const [period, setPeriod] = useState<Period>('day');
  const [customRange, setCustomRange] = useState({ from: today, to: today });
  const [barberId, setBarberId] = useState('');
  const barbers = useAdminBarbers();

  const ranges: Record<Period, DateRangeQuery> = {
    day: { from: today, to: today },
    week: { from: startOfWeek(today), to: addDays(startOfWeek(today), 6) },
    month: { from: `${today.slice(0, 7)}-01`, to: endOfMonth(today) },
    custom: customRange,
  };
  const range = ranges[period];
  const query = summaryQuerySchema.safeParse(barberId ? { ...range, barberId } : range);
  const summary = useSummary(query.data);

  function selectPeriod(newPeriod: Period) {
    // El personalizado empieza con las fechas que se estaban viendo
    if (newPeriod === 'custom') setCustomRange(range);
    setPeriod(newPeriod);
  }

  return (
    <AdminPage
      title="Informes"
      subtitle={period === 'custom' ? undefined : capitalize(formatDateRange(range.from, range.to))}
    >
      <div role="radiogroup" aria-label="Periodo" className="flex gap-1.5">
        {PERIODS.map(({ id, label }) => (
          <RadioOption
            key={id}
            name="period"
            label={label}
            checked={period === id}
            onSelect={() => selectPeriod(id)}
            className="min-h-touch grow justify-center bg-surface px-2 text-label-s"
          >
            {label}
          </RadioOption>
        ))}
      </div>
      {period === 'custom' && (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Desde"
            type="date"
            value={range.from}
            onChange={(event) => setCustomRange({ ...range, from: event.target.value })}
          />
          <TextField
            label="Hasta"
            type="date"
            value={range.to}
            onChange={(event) => setCustomRange({ ...range, to: event.target.value })}
          />
        </div>
      )}
      <SelectField
        label="Barbero"
        value={barberId}
        onChange={(event) => setBarberId(event.target.value)}
      >
        <option value="">Todos</option>
        {barbers.data?.items.map((barber) => (
          <option key={barber.id} value={barber.id}>
            {barber.name}
          </option>
        ))}
      </SelectField>

      {!query.success && (
        <FormError>Elige las dos fechas. «Hasta» no puede ser anterior a «Desde».</FormError>
      )}
      {summary.isLoading && <Skeleton count={4} className="h-18" />}
      {summary.isError && !summary.data && (
        <LoadError message="No pudimos cargar el informe." onRetry={() => void summary.refetch()} />
      )}
      {summary.data && <SummaryDetail summary={summary.data} />}
      {query.success && <ExportButton range={range} />}
    </AdminPage>
  );
}

function SummaryDetail({ summary }: { summary: SummaryResponse }) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Figures
          className="grid-cols-2"
          figures={[
            { label: 'Ingresos', value: formatPrice(summary.revenueCop) },
            { label: 'Ticket medio', value: formatPrice(summary.averageTicketCop) },
          ]}
        />
        <Figures
          className="grid-cols-3"
          figures={[
            { label: 'Completadas', value: summary.completedCount },
            { label: 'Canceladas', value: summary.cancelledCount },
            { label: 'No presentadas', value: summary.noShowCount },
          ]}
        />
      </div>
      <section className="mt-2 flex flex-col gap-2.5">
        <SectionLabel>Completadas por barbero</SectionLabel>
        {summary.byBarber.length === 0 ? (
          <p className="text-body-m text-ink-muted">No hay citas en este periodo.</p>
        ) : (
          <ul className="divide-y divide-line bg-surface">
            {summary.byBarber.map(({ barberId, name, completedCount, revenueCop }) => (
              <li key={barberId} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-body-m-strong">{name}</span>
                  <span className="text-body-s text-ink-muted">
                    {completedCount === 1 ? '1 cita' : `${completedCount} citas`}
                  </span>
                </span>
                <span className="text-title-card italic">{formatPrice(revenueCop)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function ExportButton({ range }: { range: DateRangeQuery }) {
  const exportAppointments = useExportAppointments();
  const canExport = exportQuerySchema.safeParse(range).success;
  return (
    <div className="mt-2 flex flex-col gap-3">
      <p className="text-body-s text-ink-muted">
        {canExport
          ? 'El Excel incluye todas las citas del periodo, de todos los barberos.'
          : 'Solo se pueden exportar 366 días como máximo. Elige un periodo más corto.'}
      </p>
      {exportAppointments.isError && (
        <FormError>{errorMessage(exportAppointments.error)}</FormError>
      )}
      <Button
        disabled={!canExport}
        loading={exportAppointments.isPending}
        onClick={() => exportAppointments.mutate(range)}
      >
        Exportar a Excel
      </Button>
    </div>
  );
}
