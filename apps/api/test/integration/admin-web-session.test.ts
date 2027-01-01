import { afterAll, beforeEach, expect, test } from 'vitest';
import { adminPassword, createAdmin, createTestApp } from '../helpers/app';
import { cleanDb, db } from '../helpers/db';

const url = '/api/v1/admin/session';
type App = Awaited<ReturnType<typeof createTestApp>>;

beforeEach(async () => {
  await cleanDb();
  await createAdmin();
});
afterAll(() => db.$disconnect());

function login(app: App, password = adminPassword) {
  return app.inject({
    method: 'POST',
    url,
    payload: { email: 'admin@example.test', password },
  });
}

function refresh(app: App, token?: string) {
  const cookies = token ? { admin_session: token } : undefined;
  return app.inject({ method: 'POST', url: `${url}/refresh`, cookies });
}

const tokenOf = (response: Awaited<ReturnType<typeof login>>) => response.cookies[0]?.value ?? '';

test('el token de renovación va en una cookie protegida y nunca en el cuerpo', async () => {
  const app = await createTestApp({ NODE_ENV: 'production' });

  const response = await login(app);

  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({
    accessToken: expect.any(String),
    expiresIn: 900,
    user: { id: expect.any(String), name: 'Dueño', email: 'admin@example.test' },
  });
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.cookies).toEqual([
    {
      name: 'admin_session',
      value: expect.stringMatching(/^[\w-]{43}$/),
      path: '/api/v1/admin/session',
      maxAge: 30 * 24 * 60 * 60,
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
    },
  ]);
});

test('renovar cambia la cookie y reutilizar la anterior cierra la sesión', async () => {
  const app = await createTestApp();
  const first = tokenOf(await login(app));

  const renewed = await refresh(app, first);
  const second = tokenOf(renewed);

  expect(renewed.statusCode).toBe(200);
  expect(renewed.json()).toEqual({ accessToken: expect.any(String), expiresIn: 900 });
  expect(second).not.toBe(first);
  const me = await app.inject({
    url: '/api/v1/admin/me',
    headers: { authorization: `Bearer ${renewed.json().accessToken}` },
  });
  expect(me.statusCode).toBe(200);

  expect((await refresh(app, first)).statusCode).toBe(401);
  expect((await refresh(app, second)).statusCode).toBe(401);
});

test('sin cookie o con una desconocida no se renueva', async () => {
  const app = await createTestApp();

  expect((await refresh(app)).statusCode).toBe(401);
  expect((await refresh(app, 'A'.repeat(43))).statusCode).toBe(401);
});

test('cerrar sesión borra la cookie y anula el token', async () => {
  const app = await createTestApp();
  const token = tokenOf(await login(app));

  const response = await app.inject({ method: 'DELETE', url, cookies: { admin_session: token } });

  expect(response.statusCode).toBe(204);
  expect(response.cookies[0]).toMatchObject({ name: 'admin_session', value: '' });
  expect((await refresh(app, token)).statusCode).toBe(401);
  expect((await db.auditLog.findMany()).map((row) => row.action)).toContain('auth.logout');
  // Sin cookie no hay nada que cerrar, pero no es un error
  expect((await app.inject({ method: 'DELETE', url })).statusCode).toBe(204);
});

test('tiene el mismo bloqueo y el mismo límite que el inicio de sesión de la app', async () => {
  const app = await createTestApp();

  for (let i = 0; i < 4; i++) expect((await login(app, 'mal')).statusCode).toBe(401);
  expect((await login(app, 'mal')).statusCode).toBe(423);
  expect((await login(app)).statusCode).toBe(429);
});
