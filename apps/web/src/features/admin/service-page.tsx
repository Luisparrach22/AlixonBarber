import { type AdminService, createServiceBodySchema } from '@barber/shared';
import { type FormEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { LoadError } from '../../components/ui/load-error';
import { Skeleton } from '../../components/ui/skeleton';
import { TextField } from '../../components/ui/text-field';
import { formatPrice } from '../../lib/format';
import { AdminPage } from './admin-page';
import { useAdminServices, useSaveService } from './queries';
import { SaveButton } from './save-button';

const back = { to: '/admin/equipo', label: 'Equipo' };

// Sin id en la ruta es un servicio nuevo
export function ServicePage() {
  const { id } = useParams();
  const services = useAdminServices();
  const service = services.data?.items.find((item) => item.id === id);

  if (!services.data) {
    return (
      <AdminPage title="Servicio" back={back}>
        {services.isError ? (
          <LoadError
            message="No pudimos cargar el servicio."
            onRetry={() => void services.refetch()}
          />
        ) : (
          <Skeleton count={4} className="h-16" />
        )}
      </AdminPage>
    );
  }
  if (id && !service) {
    return (
      <AdminPage title="Servicio" back={back}>
        <p className="text-body-m text-ink-muted">Este servicio no existe.</p>
      </AdminPage>
    );
  }
  return (
    <AdminPage title={service?.name ?? 'Nuevo servicio'} back={back}>
      <ServiceForm
        service={service}
        nextOrder={Math.max(0, ...services.data.items.map((item) => item.displayOrder)) + 1}
      />
    </AdminPage>
  );
}

function ServiceForm({ service, nextOrder }: { service?: AdminService; nextOrder: number }) {
  const navigate = useNavigate();
  const save = useSaveService(service?.id);
  const [name, setName] = useState(service?.name ?? '');
  const [description, setDescription] = useState(service?.description ?? '');
  const [duration, setDuration] = useState(String(service?.durationMinutes ?? 60));
  const [price, setPrice] = useState(String(service?.priceCop ?? ''));
  const [displayOrder, setDisplayOrder] = useState(String(service?.displayOrder ?? nextOrder));
  const body = createServiceBodySchema.safeParse({
    name,
    description,
    durationMinutes: Number(duration),
    priceCop: price ? Number(price) : undefined,
    displayOrder: Number(displayOrder),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!body.success) return;
    save.mutate(body.data, {
      onSuccess: () => {
        if (!service) navigate('/admin/equipo', { replace: true });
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
        label="Descripción (opcional)"
        maxLength={120}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <TextField
        label="Duración en minutos"
        type="number"
        required
        min={5}
        max={480}
        step={5}
        hint="De 5 en 5 minutos."
        value={duration}
        onChange={(event) => setDuration(event.target.value)}
      />
      <TextField
        label="Precio en pesos"
        inputMode="numeric"
        required
        hint={price ? `Se verá como ${formatPrice(Number(price))}` : 'Sin puntos ni decimales.'}
        value={price}
        // Así "65.000" se guarda como 65000
        onChange={(event) => setPrice(event.target.value.replace(/\D/g, '').slice(0, 9))}
      />
      <TextField
        label="Orden en la web"
        type="number"
        required
        min={0}
        value={displayOrder}
        onChange={(event) => setDisplayOrder(event.target.value)}
      />
      <p className="text-body-s text-ink-muted">
        Cambiar el precio o la duración no afecta a las citas ya creadas.
      </p>
      <SaveButton mutation={save}>{service ? 'Guardar' : 'Crear servicio'}</SaveButton>
    </form>
  );
}
