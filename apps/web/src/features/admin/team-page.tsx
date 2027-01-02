import type { AdminBarber, AdminService } from '@barber/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LoadError } from '../../components/ui/load-error';
import { SectionLabel } from '../../components/ui/section-label';
import { Skeleton } from '../../components/ui/skeleton';
import { Switch } from '../../components/ui/switch';
import { formatDuration, formatPrice } from '../../lib/format';
import { BarberPhoto } from '../booking/barber-photo';
import { AddLink } from './add-link';
import { AdminPage } from './admin-page';
import { errorMessage } from './error-message';
import { FormError } from './form-error';
import {
  useAdminBarbers,
  useAdminServices,
  useSaveBarber,
  useSaveService,
  useWorkingHours,
} from './queries';
import { describeSchedule } from './schedule';

// D4 · Equipo y servicios
export function TeamPage() {
  const barbers = useAdminBarbers();
  const services = useAdminServices();

  return (
    <AdminPage title="Equipo" subtitle="Lo que desactives deja de verse en la web.">
      <ListSection
        title="Barberos"
        add={<AddLink to="/admin/equipo/barberos/nuevo" label="Añadir barbero" />}
        query={barbers}
      >
        {barbers.data?.items.map((barber) => (
          <BarberRow key={barber.id} barber={barber} />
        ))}
      </ListSection>
      <ListSection
        title="Servicios"
        add={<AddLink to="/admin/equipo/servicios/nuevo" label="Añadir servicio" />}
        query={services}
      >
        {services.data?.items.map((service) => (
          <ServiceRow key={service.id} service={service} />
        ))}
      </ListSection>
    </AdminPage>
  );
}

interface ListSectionProps {
  title: string;
  add: ReactNode;
  query: { data?: { items: unknown[] }; isError: boolean; refetch: () => unknown };
  children: ReactNode;
}

function ListSection({ title, add, query, children }: ListSectionProps) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <SectionLabel>{title}</SectionLabel>
        {add}
      </div>
      {query.data ? (
        <ul className="divide-y divide-line bg-surface">{children}</ul>
      ) : query.isError ? (
        <LoadError message="No pudimos cargar la lista." onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton count={4} className="h-16" />
      )}
      {query.data?.items.length === 0 && (
        <p className="text-body-m text-ink-muted">Todavía no hay ninguno.</p>
      )}
    </section>
  );
}

function BarberRow({ barber }: { barber: AdminBarber }) {
  const workingHours = useWorkingHours(barber.id);
  const save = useSaveBarber(barber.id);
  return (
    <ItemRow
      to={`/admin/equipo/barberos/${barber.id}`}
      name={barber.name}
      detail={workingHours.data ? describeSchedule(workingHours.data.ranges) : ''}
      isActive={barber.isActive}
      mutation={save}
      onToggle={(isActive) => save.mutate({ isActive })}
    >
      <BarberPhoto
        name={barber.name}
        photoUrl={barber.photoUrl}
        face
        className="size-11 shrink-0"
      />
    </ItemRow>
  );
}

function ServiceRow({ service }: { service: AdminService }) {
  const save = useSaveService(service.id);
  return (
    <ItemRow
      to={`/admin/equipo/servicios/${service.id}`}
      name={service.name}
      detail={`${formatDuration(service.durationMinutes)} · ${formatPrice(service.priceCop)}`}
      isActive={service.isActive}
      mutation={save}
      onToggle={(isActive) => save.mutate({ isActive })}
    />
  );
}

interface ItemRowProps {
  to: string;
  name: string;
  detail: string;
  isActive: boolean;
  mutation: { error: unknown; isError: boolean; isPending: boolean };
  onToggle: (isActive: boolean) => void;
  // Foto
  children?: ReactNode;
}

function ItemRow({ to, name, detail, isActive, mutation, onToggle, children }: ItemRowProps) {
  return (
    <li className="px-4 py-2.5">
      <div className="flex items-center gap-3">
        {children}
        <Link
          to={to}
          className="flex min-h-touch min-w-0 grow flex-col justify-center outline-ink focus-visible:outline-2"
        >
          <span className="truncate text-body-m-strong">{name}</span>
          <span className="text-body-s text-ink-muted">{detail}</span>
        </Link>
        <Switch
          label={`${name} activo`}
          checked={isActive}
          disabled={mutation.isPending}
          onChange={onToggle}
        />
      </div>
      {mutation.isError && <FormError>{errorMessage(mutation.error)}</FormError>}
    </li>
  );
}
