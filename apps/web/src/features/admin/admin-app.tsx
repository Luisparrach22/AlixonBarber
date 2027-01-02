import { Navigate, Route, Routes } from 'react-router';
import { LoadError } from '../../components/ui/load-error';
import { AdminLayout } from './admin-layout';
import { AgendaPage } from './agenda-page';
import { AppointmentPage } from './appointment-page';
import { BarberPage } from './barber-page';
import { LoginPage } from './login-page';
import { NewAppointmentPage } from './new-appointment-page';
import { useAdminUser } from './queries';
import { ReportsPage } from './reports-page';
import { ServicePage } from './service-page';
import { SettingsPage } from './settings-page';
import { TeamPage } from './team-page';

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
        <Route path="equipo" element={<TeamPage />} />
        <Route path="equipo/barberos/nuevo" element={<BarberPage />} />
        <Route path="equipo/barberos/:id" element={<BarberPage />} />
        <Route path="equipo/servicios/nuevo" element={<ServicePage />} />
        <Route path="equipo/servicios/:id" element={<ServicePage />} />
        <Route path="informes" element={<ReportsPage />} />
        <Route path="ajustes" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
