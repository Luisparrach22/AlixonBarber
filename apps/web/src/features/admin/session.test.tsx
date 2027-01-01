import { adminUserSchema } from '@barber/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_API, adminUser, mockAdminApi, mockClosedSession } from '../../test/admin-server';
import { openPage } from '../../test/open-page';
import { errorResponse, server } from '../../test/server';
import { adminRequest } from './session';

const user = userEvent.setup();

beforeEach(mockAdminApi);

async function fillLogin() {
  await user.type(await screen.findByLabelText('Correo electrónico'), 'admin@example.test');
  await user.type(screen.getByLabelText('Contraseña'), 'una-contraseña');
  await user.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('inicio de sesión', () => {
  it('sin sesión pide entrar y después muestra la página pedida', async () => {
    mockClosedSession();
    const router = openPage('/admin/ajustes');

    await fillLogin();

    expect(await screen.findByRole('heading', { name: 'Ajustes' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/admin/ajustes');
  });

  it.each([
    ['UNAUTHORIZED', 'Correo o contraseña incorrectos.'],
    ['ACCOUNT_LOCKED', 'Demasiados intentos. Espera 15 minutos y vuelve a probar.'],
    ['RATE_LIMITED', 'Demasiados intentos. Espera un minuto.'],
  ] as const)('explica el error %s', async (code, message) => {
    mockClosedSession();
    server.use(http.post(`${ADMIN_API}/session`, () => errorResponse(code)));
    openPage('/admin');

    await fillLogin();

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('admin@example.test');
  });

  it('con la sesión abierta entra sin pedir la contraseña', async () => {
    openPage('/admin');
    expect(await screen.findByRole('heading', { name: 'Agenda' })).toBeVisible();
  });

  it('al cerrar sesión vuelve a pedir la contraseña', async () => {
    openPage('/admin/ajustes');
    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));

    expect(await screen.findByLabelText('Contraseña')).toBeVisible();
    expect(sessionStorage).toHaveLength(0);
  });

  it('si la sesión termina mientras se usa, vuelve al inicio de sesión', async () => {
    openPage('/admin/ajustes');
    await screen.findByRole('heading', { name: 'Ajustes' });

    mockClosedSession();
    server.use(
      http.get(`${ADMIN_API}/settings`, () => errorResponse('UNAUTHORIZED')),
      http.get(`${ADMIN_API}/appointments`, () => errorResponse('UNAUTHORIZED')),
    );
    await user.click(screen.getByRole('link', { name: 'Agenda' }));

    expect(await screen.findByLabelText('Contraseña')).toBeVisible();
  });
});

describe('renovación del token de acceso', () => {
  it('varias peticiones a la vez con el token caducado lo renuevan una sola vez', async () => {
    sessionStorage.setItem('admin-access-token', 'caducado');
    let refreshes = 0;
    server.use(
      http.post(`${ADMIN_API}/session/refresh`, () => {
        refreshes++;
        return HttpResponse.json({ accessToken: 'nuevo', expiresIn: 900 });
      }),
      http.get(`${ADMIN_API}/me`, ({ request }) =>
        request.headers.get('Authorization') === 'Bearer nuevo'
          ? HttpResponse.json(adminUser)
          : errorResponse('UNAUTHORIZED'),
      ),
    );

    const requests = [1, 2, 3].map(() => adminRequest('/me', adminUserSchema));

    await expect(Promise.all(requests)).resolves.toEqual([adminUser, adminUser, adminUser]);
    expect(refreshes).toBe(1);
  });
});
