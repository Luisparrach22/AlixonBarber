import { Button } from '../../components/ui/button';
import { Screen } from '../../components/ui/screen';
import { StatusMessage } from '../../components/ui/status-message';
import { whatsappUrl } from '../../lib/whatsapp';

// Pantalla E1
export function ExpiredLinkScreen() {
  return (
    <Screen
      actions={
        <>
          <p className="text-center text-caption text-ink-muted">Tus datos no se han guardado.</p>
          <Button href={whatsappUrl()}>Pedir nuevo enlace</Button>
        </>
      }
    >
      <StatusMessage icon="clock" title="Este enlace ya caducó">
        Por seguridad, cada enlace de reserva dura 24 horas y solo sirve una vez. Escríbenos por
        WhatsApp y te enviamos uno nuevo al instante.
      </StatusMessage>
    </Screen>
  );
}
