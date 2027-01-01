import { Navigate, Route, Routes } from 'react-router';
import { LoadError } from '../../components/ui/load-error';
import { AdminLayout } from './admin-layout';
import { AgendaPage } from './agenda-page';
import { AppointmentPage } from './appointment-page';
import { LoginPage } from './login-page';
import { NewAppointmentPage } from './new-appointment-page';
import { useAdminUser } from './queries';
import { SettingsPage } from './settings-page';

// Panel del dueño (docs/02-diseno.md §11). Sin sesión, cualquier ruta muestra el inicio de sesión.
export function AdminApp() {
  const user = useAdminUser();

  if (user.isPending) return null;
  if (user.data === null) return <LoginPage />;
  if (!user.data) {
    return (
      <main className="mx-auto max-w-column px-page pt-24">
        <LoadError message="No pudimos cargar el panel." onRetry={() => void user.refetch()} />
      </main>
    );
  }
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<AgendaPage />} />
        <Route path="citas/nueva" element={<NewAppointmentPage />} />
        <Route path="citas/:id" element={<AppointmentPage />} />
        <Route path="ajustes" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
