import { type FormEvent, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Logo } from '../../components/ui/logo';
import { TextField } from '../../components/ui/text-field';
import { isUnauthorized } from '../../lib/api-client';
import { errorMessage } from './error-message';
import { FormError } from './form-error';
import { useLogin } from './queries';

// D1 · Inicio de sesión
export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useLogin();

  function submit(event: FormEvent) {
    event.preventDefault();
    login.mutate({ email, password });
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-column flex-col justify-center px-page py-10">
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Logo />
        <h1 className="text-display-xl uppercase italic">Panel del dueño</h1>
        <p className="text-body-m text-ink-muted">Gestiona citas, barberos y servicios.</p>
        <TextField
          label="Correo electrónico"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {login.isError && (
          <FormError>
            {isUnauthorized(login.error)
              ? 'Correo o contraseña incorrectos.'
              : errorMessage(login.error)}
          </FormError>
        )}
        <Button type="submit" loading={login.isPending}>
          Entrar
        </Button>
        <p className="text-center text-caption text-ink-muted">
          Acceso solo para el personal autorizado
        </p>
      </form>
    </main>
  );
}
