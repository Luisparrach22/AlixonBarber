import { Button } from '../../components/ui/button';
import { Screen } from '../../components/ui/screen';
import { StatusMessage } from '../../components/ui/status-message';
import { formatTimeWithArticle } from '../../lib/format';
import { whatsappUrl } from '../../lib/whatsapp';
import type { Business } from './queries';

interface SlotTakenScreenProps {
  barberName: string;
  start: string;
  business: Business;
  onChooseAnotherTime: () => void;
}

// Pantalla E2
export function SlotTakenScreen({
  barberName,
  start,
  business,
  onChooseAnotherTime,
}: SlotTakenScreenProps) {
  return (
    <Screen
      actions={
        <>
          <p className="text-center text-caption text-ink-muted">No se ha hecho ningún cargo.</p>
          <Button onClick={onChooseAnotherTime}>Elegir otra hora</Button>
          <Button variant="secondary" icon="chat" href={whatsappUrl(business.whatsappNumber)}>
            Ayuda por WhatsApp
          </Button>
        </>
      }
    >
      <StatusMessage icon="close" title="Esa hora se acaba de ocupar">
        Otra persona reservó {formatTimeWithArticle(start, business.timezone)} con {barberName}{' '}
        mientras completabas tu cita. Elige otra hora; tu barbero y tu servicio siguen guardados.
      </StatusMessage>
    </Screen>
  );
}
