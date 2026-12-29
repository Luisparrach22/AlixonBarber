import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { LoadError } from '../../components/ui/load-error';
import { RadioOption } from '../../components/ui/radio-option';
import { Screen } from '../../components/ui/screen';
import { Skeleton } from '../../components/ui/skeleton';
import { StepProgress } from '../../components/ui/step-progress';
import { formatDuration, formatPrice } from '../../lib/format';
import { BarberSummaryBar } from './barber-summary-bar';
import { type Barber, type Service, useServices } from './queries';

interface ServiceStepProps {
  barber: Barber;
  selected: Service | null;
  onSelect: (service: Service) => void;
  onChangeBarber: () => void;
  onContinue: () => void;
}

export function ServiceStep({
  barber,
  selected,
  onSelect,
  onChangeBarber,
  onContinue,
}: ServiceStepProps) {
  const services = useServices();

  return (
    <Screen
      actions={
        <Button disabled={!selected} onClick={onContinue}>
          Continuar
        </Button>
      }
    >
      <div className="flex flex-col gap-4 px-page pt-2">
        <StepProgress step={2} />
        <BarberSummaryBar barber={barber} label="Tu barbero" onChange={onChangeBarber} />
        <h1 className="text-display-l uppercase italic">Elige tu servicio</h1>
        <div role="radiogroup" aria-label="Servicio" className="flex flex-col gap-2">
          {services.data?.items.map((service) => (
            <ServiceCard
              key={service.id}
              service={service}
              checked={service.id === selected?.id}
              onSelect={() => onSelect(service)}
            />
          ))}
          {services.isPending && <Skeleton count={5} className="h-18.5" />}
        </div>
        {services.data?.items.length === 0 && (
          <p className="text-body-m text-ink-muted">Ahora mismo no hay servicios disponibles.</p>
        )}
        {services.isError && !services.data && (
          <LoadError
            message="No pudimos cargar los servicios."
            onRetry={() => void services.refetch()}
          />
        )}
      </div>
    </Screen>
  );
}

interface ServiceCardProps {
  service: Service;
  checked: boolean;
  onSelect: () => void;
}

function ServiceCard({ service, checked, onSelect }: ServiceCardProps) {
  const price = formatPrice(service.priceCop);
  const duration = formatDuration(service.durationMinutes);
  return (
    <RadioOption
      name="service"
      label={`${service.name}, ${price}, ${duration}`}
      checked={checked}
      onSelect={onSelect}
      className="gap-3.5 bg-surface p-4"
    >
      <span
        className={`flex size-5 shrink-0 items-center justify-center rounded-base border-[1.5px] border-accent ${checked ? 'bg-accent' : ''}`}
      >
        {checked && <Icon name="check" className="size-3.5" />}
      </span>
      <span className="flex min-w-0 grow flex-col gap-1">
        <span className="text-title-card uppercase italic">{service.name}</span>
        <span className="text-body-s text-ink-muted">{service.description}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-title-price italic">{price}</span>
        <span className="text-caption text-ink-muted">{duration}</span>
      </span>
    </RadioOption>
  );
}
