import { type AdminBarber, createBarberBodySchema } from '@barber/shared';
import { type FormEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { LoadError } from '../../components/ui/load-error';
import { SectionLabel } from '../../components/ui/section-label';
import { Skeleton } from '../../components/ui/skeleton';
import { TextField } from '../../components/ui/text-field';
import { AdminPage } from './admin-page';
import { useAdminBarbers, useSaveBarber, useWorkingHours } from './queries';
import { SaveButton } from './save-button';
import { ScheduleForm } from './schedule-form';
import { TimeOffSection } from './time-off-section';

const back = { to: '/admin/equipo', label: 'Equipo' };

// Sin id en la ruta es un barbero nuevo. El horario y las ausencias se añaden después de crearlo.
export function BarberPage() {
  const { id } = useParams();
  const barbers = useAdminBarbers();
  const barber = barbers.data?.items.find((item) => item.id === id);

  if (!barbers.data) {
    return (
      <AdminPage title="Barbero" back={back}>
        {barbers.isError ? (
          <LoadError
            message="No pudimos cargar el barbero."
            onRetry={() => void barbers.refetch()}
          />
        ) : (
          <Skeleton count={3} className="h-16" />
        )}
      </AdminPage>
    );
  }
  if (id && !barber) {
    return (
      <AdminPage title="Barbero" back={back}>
        <p className="text-body-m text-ink-muted">Este barbero no existe.</p>
      </AdminPage>
    );
  }
  return (
    <AdminPage title={barber?.name ?? 'Nuevo barbero'} back={back}>
      <BarberForm
        key={barber?.id}
        barber={barber}
        // Uno nuevo se añade al final
        nextOrder={Math.max(0, ...barbers.data.items.map((item) => item.displayOrder)) + 1}
      />
      {barber && (
        <>
          <WorkingHoursSection barberId={barber.id} />
          <TimeOffSection title="Ausencias" barberId={barber.id} />
        </>
      )}
    </AdminPage>
  );
}

function BarberForm({ barber, nextOrder }: { barber?: AdminBarber; nextOrder: number }) {
  const navigate = useNavigate();
  const save = useSaveBarber(barber?.id);
  const [name, setName] = useState(barber?.name ?? '');
  const [photoUrl, setPhotoUrl] = useState(barber?.photoUrl ?? '');
  const [displayOrder, setDisplayOrder] = useState(String(barber?.displayOrder ?? nextOrder));
  const body = createBarberBodySchema.safeParse({
    name,
    photoUrl: photoUrl.trim() || null,
    displayOrder: Number(displayOrder),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!body.success) return;
    save.mutate(body.data, {
      onSuccess: ({ id }) => {
        if (!barber) navigate(`/admin/equipo/barberos/${id}`, { replace: true });
      },
    });
  }

  return (
    <form onSubmit={submit} onChange={() => save.reset()} className="flex flex-col gap-5">
      <TextField
        label="Nombre"
        required
        minLength={2}
        maxLength={40}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField
        label="Foto (opcional)"
        type="url"
        pattern="https://.+"
        placeholder="https://"
        hint="Dirección de la imagen. Mejor en vertical, de 640 × 960."
        value={photoUrl}
        onChange={(event) => setPhotoUrl(event.target.value)}
      />
      <TextField
        label="Orden en la web"
        type="number"
        required
        min={0}
        value={displayOrder}
        onChange={(event) => setDisplayOrder(event.target.value)}
      />
      <SaveButton mutation={save}>{barber ? 'Guardar' : 'Crear barbero'}</SaveButton>
    </form>
  );
}

function WorkingHoursSection({ barberId }: { barberId: string }) {
  const workingHours = useWorkingHours(barberId);
  return (
    <section className="mt-4 flex flex-col gap-4">
      <SectionLabel>Horario semanal</SectionLabel>
      {workingHours.data ? (
        <ScheduleForm barberId={barberId} initialRanges={workingHours.data.ranges} />
      ) : workingHours.isError ? (
        <LoadError
          message="No pudimos cargar el horario."
          onRetry={() => void workingHours.refetch()}
        />
      ) : (
        <Skeleton count={7} className="h-12" />
      )}
    </section>
  );
}
