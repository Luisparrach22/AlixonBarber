import { Button } from '../components/ui/button';
import { Screen } from '../components/ui/screen';
import { env } from '../lib/env';
import { whatsappUrl } from '../lib/whatsapp';

// Raíz y rutas desconocidas: solo se puede reservar con el enlace de WhatsApp
export function HomePage() {
  return (
    <Screen
      actions={
        <>
          {env.VITE_PRIVACY_URL && (
            <a
              href={env.VITE_PRIVACY_URL}
              className="text-center text-caption text-ink-muted underline"
            >
              Política de privacidad
            </a>
          )}
          <Button variant="secondary" icon="chat" href={whatsappUrl()}>
            Escríbenos por WhatsApp
          </Button>
        </>
      }
    >
      <h1 className="px-page pt-24 text-center text-display-l uppercase italic">
        Para reservar, escríbenos por WhatsApp
      </h1>
    </Screen>
  );
}
