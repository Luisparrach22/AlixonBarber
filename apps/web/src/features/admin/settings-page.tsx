import { Button } from '../../components/ui/button';
import { AdminPage } from './admin-page';
import { errorMessage } from './error-message';
import { FormError } from './form-error';
import { useAdminUser, useLogout } from './queries';

export function SettingsPage() {
  const user = useAdminUser();
  const logout = useLogout();

  return (
    <AdminPage title="Ajustes" subtitle={user.data?.email}>
      {logout.isError && <FormError>{errorMessage(logout.error)}</FormError>}
      <Button variant="secondary" loading={logout.isPending} onClick={() => logout.mutate()}>
        Cerrar sesión
      </Button>
    </AdminPage>
  );
}
