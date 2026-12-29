import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Button } from '../../components/ui/button';
import { LoadError } from '../../components/ui/load-error';
import { Screen } from '../../components/ui/screen';
import { Skeleton } from '../../components/ui/skeleton';
import { isTokenError } from '../../lib/api-client';
import { whatsappUrl } from '../../lib/whatsapp';
import { BarberStep } from './barber-step';
import { ConfirmedScreen } from './confirmed-screen';
import { DateTimeStep } from './date-time-step';
import { ExpiredLinkScreen } from './expired-link-screen';
import { type Barber, type Service, useBarbers, useServices, useSession } from './queries';
import { ReviewStep } from './review-step';
import { ServiceStep } from './service-step';

// Decide qué pantalla toca y guarda en memoria lo que se va eligiendo
export function BookingPage() {
  const { token = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const session = useSession(token);
  const barbers = useBarbers();
  // Se piden ya para que el paso 2 aparezca sin esperar
  useServices();

  const [chosenBarber, setChosenBarber] = useState<Barber | null>(null);
  const [service, setService] = useState<Service | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [editedName, setEditedName] = useState<string | null>(null);

  function goToStep(step: number, replace = false) {
    setSearchParams({ paso: String(step) }, { replace });
    window.scrollTo(0, 0);
  }

  if (isTokenError(session.error)) return <ExpiredLinkScreen />;
  if (session.data?.status === 'USED') {
    return <ConfirmedScreen booking={session.data.booking} business={session.data.business} />;
  }
  if (session.isPending || barbers.isPending) {
    return (
      <Screen>
        <div className="px-page pt-2">
          <Skeleton count={1} className="h-120" />
        </div>
      </Screen>
    );
  }
  if (!session.data || !barbers.data) {
    return (
      <Screen>
        <div className="px-page pt-24">
          <LoadError
            message="No pudimos cargar la página. Revisa tu conexión."
            onRetry={() => {
              void session.refetch();
              void barbers.refetch();
            }}
          />
        </div>
      </Screen>
    );
  }

  const { business, customer } = session.data;
  const barber = chosenBarber ?? barbers.data.items[0];
  if (!barber) {
    return (
      <Screen
        actions={
          <Button variant="secondary" icon="chat" href={whatsappUrl(business.whatsappNumber)}>
            Ayuda por WhatsApp
          </Button>
        }
      >
        <p className="px-page pt-24 text-center text-body-m text-ink-muted">
          Ahora mismo no hay barberos disponibles. Escríbenos por WhatsApp.
        </p>
      </Screen>
    );
  }

  // Al recargar se pierde lo elegido: nunca se muestra un paso al que le faltan datos
  const requestedStep = Number(searchParams.get('paso'));

  if (requestedStep >= 4 && service && start) {
    return (
      <ReviewStep
        token={token}
        barber={barber}
        service={service}
        business={business}
        start={start}
        customerName={editedName ?? customer.name}
        onCustomerNameChange={setEditedName}
        onChooseAnotherTime={() => {
          setStart(null);
          goToStep(3, true);
        }}
      />
    );
  }
  if (requestedStep >= 3 && service) {
    return (
      <DateTimeStep
        token={token}
        barber={barber}
        service={service}
        business={business}
        start={start}
        onSelect={setStart}
        onChangeBarber={() => goToStep(1)}
        onContinue={() => goToStep(4)}
      />
    );
  }
  if (requestedStep >= 2) {
    return (
      <ServiceStep
        barber={barber}
        selected={service}
        onSelect={(newService) => {
          setService(newService);
          setStart(null);
        }}
        onChangeBarber={() => goToStep(1)}
        onContinue={() => goToStep(3)}
      />
    );
  }
  return (
    <BarberStep
      barbers={barbers.data.items}
      selected={barber}
      business={business}
      onSelect={(newBarber) => {
        setChosenBarber(newBarber);
        setStart(null);
      }}
      onContinue={() => goToStep(2)}
    />
  );
}
