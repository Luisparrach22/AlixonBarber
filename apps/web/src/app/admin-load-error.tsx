import { LoadError } from '../components/ui/load-error';
import { Screen } from '../components/ui/screen';

// No se pudo descargar el panel: sin conexión, o hay una versión nueva de la web
export function AdminLoadError() {
  return (
    <Screen>
      <div className="px-page pt-24">
        <LoadError message="No pudimos cargar el panel." onRetry={() => window.location.reload()} />
      </div>
    </Screen>
  );
}
