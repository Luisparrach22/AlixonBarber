import argon2 from 'argon2';
import { SignJWT } from 'jose';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import {
  adminHeaders,
  adminPassword,
  createAdmin,
  createTestApp,
  jwtSecret,
  now,
} from '../helpers/app';
import { cleanDb, db } from '../helpers/db';

const base = '/api/v1/admin';
const email = 'admin@example.test';
let adminId: string;

beforeEach(async () => {
  await cleanDb();
  adminId = (await createAdmin()).id;
});
afterAll(() => db.$disconnect());

type App = Awaited<ReturnType<typeof createTestApp>>;

// La IP cambia en cada intento para no chocar con el límite de peticiones
let lastIp = 0;
function login(app: App, password = adminPassword, change: object = {}) {
  return app.inject({
    method: 'POST',
    url: `${base}/auth/login`,
    remoteAddress: `10.0.0.${++lastIp}`,
    payload: { email, password },
    ...change,
  });
}

function refresh(app: App, refreshToken: string) {
  return app.inject({ method: 'POST', url: `${base}/auth/refresh`, payload: { refreshToken } });
}

function signedToken(claims: { issuer?: string; audience?: string; secret?: string } = {}) {
  return new SignJWT()
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(adminId)
    .setIssuer(claims.issuer ?? 'barber-api')
    .setAudience(claims.audience ?? 'barber-admin')
    .setExpirationTime(now.toUnixInteger() + 60)
    .sign(Buffer.from(claims.secret ?? jwtSecret));
}

test('todas las rutas de administración rechazan sin token o con uno caducado', async () => {
  // La lista sale de la documentación generada, que recorre todas las rutas registradas
  const app = await createTestApp({ NODE_ENV: 'development' });
  const { paths } = (await app.inject('/docs/json')).json();
  // La sesión del panel web usa su cookie en lugar del token: admin-web-session.test.ts
  const open = ['/auth/login', '/auth/refresh', '/session', '/session/refresh'].map(
    (path) => base + path,
  );
  const expired = await adminHeaders(adminId, now.minus({ minutes: 16 }));

  let checked = 0;
  for (const [path, methods] of Object.entries<object>(paths)) {
    if (!path.startsWith(base) || open.includes(path)) continue;
    for (const method of Object.keys(methods)) {
      const url = path.replace('{id}', adminId);
      for (const headers of [{}, expired]) {
        const response = await app.inject({ method: method.toUpperCase() as 'GET', url, headers });
        expect(response.statusCode, `${method} ${path}`).toBe(401);
        expect(response.json().error.code).toBe('UNAUTHORIZED');
        checked++;
      }
    }
  }
  // 22 rutas, cada una con las dos comprobaciones
  expect(checked).toBe(44);
});

test('el token debe ser nuestro, para esta API y con su firma', async () => {
  const app = await createTestApp();
  const me = async (token: string) =>
    (await app.inject({ url: `${base}/me`, headers: { authorization: `Bearer ${token}` } }))
      .statusCode;

  expect(await me(await signedToken())).toBe(200);
  expect(await me(await signedToken({ issuer: 'otro' }))).toBe(401);
  expect(await me(await signedToken({ audience: 'otra' }))).toBe(401);
  expect(await me(await signedToken({ secret: 'x'.repeat(64) }))).toBe(401);
  // Sin firma (alg: none)
  const payload = Buffer.from(JSON.stringify({ sub: adminId, exp: 9999999999 }));
  expect(await me(`eyJhbGciOiJub25lIn0.${payload.toString('base64url')}.`)).toBe(401);
});

test('el inicio de sesión devuelve los tokens y deja registro', async () => {
  const app = await createTestApp();

  const response = await login(app, adminPassword, {
    payload: { email: 'Admin@Example.test', password: adminPassword },
  });

  expect(response.statusCode).toBe(200);
  const body = response.json();
  expect(body).toEqual({
    accessToken: expect.any(String),
    refreshToken: expect.stringMatching(/^[\w-]{43}$/),
    expiresIn: 900,
    user: { id: adminId, name: 'Dueño', email },
  });
  const me = await app.inject({
    url: `${base}/me`,
    headers: { authorization: `Bearer ${body.accessToken}` },
  });
  expect(me.json()).toEqual({ id: adminId, name: 'Dueño', email });

  const saved = await db.refreshToken.findFirstOrThrow();
  expect(saved.tokenHash).not.toBe(body.refreshToken);
  expect(saved.expiresAt).toEqual(now.plus({ days: 30 }).toJSDate());
  expect((await db.adminUser.findFirstOrThrow()).lastLoginAt).toEqual(now.toJSDate());
  expect(await db.auditLog.findMany()).toMatchObject([
    { action: 'auth.login', actorType: 'ADMIN', actorId: adminId },
  ]);
});

test('con el correo o la contraseña mal se responde lo mismo', async () => {
  const app = await createTestApp();

  const wrongPassword = await login(app, 'otra-contraseña');
  const wrongEmail = await login(app, adminPassword, {
    payload: { email: 'otro@example.test', password: adminPassword },
  });

  expect(wrongPassword.statusCode).toBe(401);
  expect(wrongPassword.json().error).toEqual({
    code: 'UNAUTHORIZED',
    message: 'Correo o contraseña incorrectos.',
  });
  expect(wrongEmail.json().error).toEqual(wrongPassword.json().error);
  expect(await db.auditLog.count({ where: { action: 'auth.login_failed' } })).toBe(2);
});

test('al quinto fallo la cuenta se bloquea 15 minutos', async () => {
  let time = now;
  const app = await createTestApp({}, { clock: { now: () => time } });

  for (let i = 0; i < 4; i++) expect((await login(app, 'mal')).statusCode).toBe(401);
  const fifth = await login(app, 'mal');
  expect(fifth.statusCode).toBe(423);
  expect(fifth.json().error.code).toBe('ACCOUNT_LOCKED');

  // Ni con la contraseña correcta
  time = now.plus({ minutes: 14 });
  expect((await login(app)).statusCode).toBe(423);
  time = now.plus({ minutes: 15 });
  expect((await login(app)).statusCode).toBe(200);
  expect(await db.auditLog.count({ where: { action: 'auth.login_failed' } })).toBe(6);
});

test('muchos intentos a la vez no esquivan el bloqueo', async () => {
  const app = await createTestApp();

  const responses = await Promise.all(Array.from({ length: 20 }, () => login(app, 'mal')));

  const count = (status: number) => responses.filter((res) => res.statusCode === status).length;
  expect(count(401)).toBe(4);
  expect(count(423)).toBe(16);
});

test('con un correo desconocido también se comprueba un hash, para tardar lo mismo', async () => {
  const app = await createTestApp();
  const verify = vi.spyOn(argon2, 'verify');

  await login(app, 'mal', { payload: { email: 'otro@example.test', password: 'mal' } });

  expect(verify).toHaveBeenCalledOnce();
  verify.mockRestore();
});

test('un inicio de sesión correcto pone a cero los fallos', async () => {
  const app = await createTestApp();

  for (let i = 0; i < 4; i++) await login(app, 'mal');
  await login(app);

  expect((await login(app, 'mal')).statusCode).toBe(401);
  expect((await db.adminUser.findFirstOrThrow()).failedLoginCount).toBe(1);
});

test('el inicio de sesión se limita a 5 por minuto e IP', async () => {
  const app = await createTestApp();
  const sameIp = { remoteAddress: '10.9.9.9', payload: { email: 'x@example.test', password: 'x' } };

  for (let i = 0; i < 5; i++) expect((await login(app, '', sameIp)).statusCode).toBe(401);
  expect((await login(app, '', sameIp)).statusCode).toBe(429);
});

test('cada token de renovación se cambia por otro y reutilizarlo cierra la sesión', async () => {
  const app = await createTestApp();
  const first = (await login(app)).json().refreshToken;
  const otherSession = (await login(app)).json().refreshToken;

  const rotated = await refresh(app, first);
  expect(rotated.statusCode).toBe(200);
  const second = rotated.json().refreshToken;
  expect(second).not.toBe(first);
  expect(rotated.json()).toEqual({
    accessToken: expect.any(String),
    refreshToken: second,
    expiresIn: 900,
  });

  // El primero ya se usó: puede ser un robo, así que el segundo tampoco vale
  expect((await refresh(app, first)).statusCode).toBe(401);
  expect((await refresh(app, second)).statusCode).toBe(401);
  expect(await db.auditLog.count({ where: { action: 'auth.refresh_reused' } })).toBe(2);
  // Las demás sesiones siguen
  expect((await refresh(app, otherSession)).statusCode).toBe(200);
});

test('de dos renovaciones a la vez con el mismo token solo vale una', async () => {
  const app = await createTestApp();
  const token = (await login(app)).json().refreshToken;

  const responses = await Promise.all([refresh(app, token), refresh(app, token)]);

  expect(responses.map((response) => response.statusCode).sort()).toEqual([200, 401]);
  expect(await db.refreshToken.count({ where: { revokedAt: null } })).toBe(0);
});

test('un token de renovación caducado o desconocido no vale', async () => {
  let time = now;
  const app = await createTestApp({}, { clock: { now: () => time } });
  const token = (await login(app)).json().refreshToken;
  time = now.plus({ days: 30 });

  expect((await refresh(app, token)).statusCode).toBe(401);
  expect((await refresh(app, 'A'.repeat(43))).statusCode).toBe(401);
});

test('cerrar sesión anula el token de renovación', async () => {
  const app = await createTestApp();
  const { accessToken, refreshToken } = (await login(app)).json();
  const logout = () =>
    app.inject({
      method: 'POST',
      url: `${base}/auth/logout`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { refreshToken },
    });

  expect((await logout()).statusCode).toBe(204);
  expect((await refresh(app, refreshToken)).statusCode).toBe(401);
  expect((await db.auditLog.findMany()).map((row) => row.action)).toContain('auth.logout');
});
