import { type Settings, updateSettingsBodySchema } from '@barber/shared';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/ui/button';
import { LoadError } from '../../components/ui/load-error';
import { SectionLabel } from '../../components/ui/section-label';
import { SelectField } from '../../components/ui/select-field';
import { Skeleton } from '../../components/ui/skeleton';
import { TextField } from '../../components/ui/text-field';
import { formatPhone, normalizePhone } from '../../lib/format';
import { AdminPage } from './admin-page';
import { errorMessage } from './error-message';
import { FormError } from './form-error';
import { useAdminUser, useLogout, useSaveSettings, useSettings } from './queries';
import { SaveButton } from './save-button';
import { TimeOffSection } from './time-off-section';

// Los mismos límites que comprueba la API
const RULES = [
  { name: 'minLeadMinutes', label: 'Antelación mínima (minutos)', min: 0, max: 1440 },
  { name: 'horizonDays', label: 'Días que se pueden reservar', min: 1, max: 90 },
  {
    name: 'maxActiveBookingsPerCustomer',
    label: 'Citas pendientes por cliente',
    min: 1,
    max: 10,
  },
  { name: 'bufferMinutes', label: 'Descanso entre citas (minutos)', min: 0, max: 60 },
  { name: 'tokenTtlHours', label: 'Validez del enlace (horas)', min: 1, max: 72 },
  { name: 'maxLinksPerHour', label: 'Enlaces por cliente y hora', min: 1, max: 20 },
] as const;

const SLOT_OPTIONS = [5, 10, 15, 20, 30, 60];

export function SettingsPage() {
  const user = useAdminUser();
  const settings = useSettings();
  const logout = useLogout();

  return (
    <AdminPage title="Ajustes" subtitle={user.data?.email}>
      {settings.data ? (
        <SettingsForm settings={settings.data} />
      ) : settings.isError ? (
        <LoadError
          message="No pudimos cargar los ajustes."
          onRetry={() => void settings.refetch()}
        />
      ) : (
        <Skeleton count={6} className="h-12" />
      )}
      <TimeOffSection title="Cierres de todo el local" barberId={null} />
      <section className="mt-4 flex flex-col gap-3">
        <SectionLabel>Sesión</SectionLabel>
        {logout.isError && <FormError>{errorMessage(logout.error)}</FormError>}
        <Button variant="secondary" loading={logout.isPending} onClick={() => logout.mutate()}>
          Cerrar sesión
        </Button>
      </section>
    </AdminPage>
  );
}

function SettingsForm({ settings }: { settings: Settings }) {
  const save = useSaveSettings();
  const [form, setForm] = useState({
    name: settings.name,
    address: settings.address,
    whatsappNumber: formatPhone(settings.whatsappNumber),
    timezone: settings.timezone,
    slotMinutes: String(settings.slotMinutes),
    minLeadMinutes: String(settings.minLeadMinutes),
    horizonDays: String(settings.horizonDays),
    maxActiveBookingsPerCustomer: String(settings.maxActiveBookingsPerCustomer),
    bufferMinutes: String(settings.bufferMinutes),
    tokenTtlHours: String(settings.tokenTtlHours),
    maxLinksPerHour: String(settings.maxLinksPerHour),
  });
  const body = updateSettingsBodySchema.safeParse({
    name: form.name,
    address: form.address,
    whatsappNumber: normalizePhone(form.whatsappNumber),
    timezone: form.timezone,
    slotMinutes: Number(form.slotMinutes),
    ...Object.fromEntries(RULES.map(({ name }) => [name, Number(form[name])])),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (body.success) save.mutate(body.data);
  }

  const field = (name: keyof typeof form) => ({
    required: true,
    value: form[name],
    onChange: (event: { target: { value: string } }) =>
      setForm({ ...form, [name]: event.target.value }),
  });

  return (
    <form onSubmit={submit} onChange={() => save.reset()} className="flex flex-col gap-5">
      <SectionLabel>Negocio</SectionLabel>
      <TextField label="Nombre" minLength={2} maxLength={60} {...field('name')} />
      <TextField label="Dirección" minLength={2} maxLength={200} {...field('address')} />
      <TextField
        label="Teléfono de WhatsApp"
        type="tel"
        hint="Con el prefijo del país."
        {...field('whatsappNumber')}
      />
      <SelectField label="Zona horaria" {...field('timezone')}>
        {Intl.supportedValuesOf('timeZone').map((zone) => (
          <option key={zone}>{zone}</option>
        ))}
      </SelectField>

      <SectionLabel>Reglas de reserva</SectionLabel>
      <div className="grid gap-5 md:grid-cols-2">
        <SelectField label="Ofrecer horas cada" {...field('slotMinutes')}>
          {SLOT_OPTIONS.map((minutes) => (
            <option key={minutes} value={minutes}>
              {minutes} minutos
            </option>
          ))}
        </SelectField>
        {RULES.map(({ name, label, min, max }) => (
          <TextField key={name} label={label} type="number" min={min} max={max} {...field(name)} />
        ))}
      </div>
      {!body.success && <FormError>Revisa los datos: hay algún valor que no es válido.</FormError>}
      <SaveButton mutation={save} disabled={!body.success}>
        Guardar ajustes
      </SaveButton>
    </form>
  );
}
