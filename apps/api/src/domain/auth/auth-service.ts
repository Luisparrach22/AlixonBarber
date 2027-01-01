import { randomUUID } from 'node:crypto';
import type { AdminUser, LoginBody, LoginResponse, TokensResponse } from '@barber/shared';
import argon2 from 'argon2';
import type { Db, DbTransaction } from '../../infra/db';
import { generateToken, sha256 } from '../../lib/crypto';
import type { Clock } from '../../lib/time';
import { auditAdmin } from '../audit';
import { DomainError } from '../errors';
import { ACCESS_TOKEN_SECONDS, createAccessToken } from './access-token';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
export const REFRESH_TOKEN_DAYS = 30;
// Se comprueba cuando el correo no existe, para tardar lo mismo que con uno real
const UNKNOWN_USER_HASH = await argon2.hash(generateToken());

interface Deps {
  db: Db;
  clock: Clock;
  jwtSecret: string;
}

interface NewRefreshToken {
  adminUserId: string;
  // Todos los tokens que salen de un mismo inicio de sesión comparten familia
  familyId: string;
  userAgent?: string;
}

// Devuelve el token en claro. En la base de datos solo queda su hash (SEC-43).
async function createRefreshToken(tx: Db | DbTransaction, clock: Clock, data: NewRefreshToken) {
  const token = generateToken();
  const { id } = await tx.refreshToken.create({
    data: {
      ...data,
      tokenHash: sha256(token),
      expiresAt: clock.now().plus({ days: REFRESH_TOKEN_DAYS }).toJSDate(),
    },
  });
  return { id, token };
}

// Cuenta el intento antes de comprobar la contraseña. Al ir todo en un solo update, muchos intentos
// a la vez no esquivan el bloqueo (SEC-41). No devuelve nada si la cuenta está bloqueada.
async function countLoginAttempt({ db, clock }: Deps, adminId: string) {
  const now = clock.now().toJSDate();
  const lockedUntil = clock.now().plus({ minutes: LOCK_MINUTES }).toJSDate();
  // Con el último intento, el contador vuelve a 0 para que haya otros 5 después del bloqueo
  const rows = await db.$queryRaw<{ isLast: boolean }[]>`
    update admin_users
    set failed_login_count = (failed_login_count + 1) % ${MAX_FAILED_LOGINS}::int,
      locked_until = case
        when failed_login_count + 1 = ${MAX_FAILED_LOGINS}::int then ${lockedUntil}::timestamptz
      end
    where id = ${adminId}::uuid
      and (locked_until is null or locked_until <= ${now}::timestamptz)
    returning locked_until is not null as "isLast"
  `;
  return rows[0];
}

export async function login(
  deps: Deps,
  { email, password }: LoginBody,
  userAgent?: string,
): Promise<LoginResponse> {
  const { db, clock } = deps;
  const user = await db.adminUser.findUnique({ where: { email } });
  const attempt = user && (await countLoginAttempt(deps, user.id));

  if (user && !attempt) {
    await auditAdmin(db, { adminId: user.id, action: 'auth.login_failed' });
    throw new DomainError('ACCOUNT_LOCKED');
  }

  const validPassword = await argon2.verify(user?.passwordHash ?? UNKNOWN_USER_HASH, password);
  if (!user || !validPassword) {
    await auditAdmin(db, { adminId: user?.id, action: 'auth.login_failed' });
    if (attempt?.isLast) throw new DomainError('ACCOUNT_LOCKED');
    // El mismo mensaje si falla el correo o la contraseña (SEC-41)
    throw new DomainError('UNAUTHORIZED', undefined, 'Correo o contraseña incorrectos.');
  }

  await db.adminUser.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: clock.now().toJSDate() },
  });
  await auditAdmin(db, { adminId: user.id, action: 'auth.login' });
  const refreshToken = await createRefreshToken(db, clock, {
    adminUserId: user.id,
    familyId: randomUUID(),
    userAgent,
  });
  return {
    accessToken: await createAccessToken(deps, user.id),
    refreshToken: refreshToken.token,
    expiresIn: ACCESS_TOKEN_SECONDS,
    user: { id: user.id, name: user.name, email: user.email },
  };
}

// Cada token de renovación sirve una vez y se cambia por otro (SEC-43)
export async function refresh(
  deps: Deps,
  token: string,
  userAgent?: string,
): Promise<TokensResponse> {
  const { db, clock } = deps;
  const now = clock.now().toJSDate();
  const current = await db.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!current || current.expiresAt <= now) throw new DomainError('UNAUTHORIZED');
  const { adminUserId, familyId } = current;

  const newToken = await db.$transaction(async (tx) => {
    // La condición va en el propio update: de dos usos a la vez, solo uno lo consigue
    const { count } = await tx.refreshToken.updateMany({
      where: { id: current.id, revokedAt: null },
      data: { revokedAt: now },
    });
    if (count === 0) return null;

    const created = await createRefreshToken(tx, clock, { adminUserId, familyId, userAgent });
    await tx.refreshToken.update({
      where: { id: current.id },
      data: { replacedById: created.id },
    });
    return created.token;
  });

  if (!newToken) {
    // Alguien reutiliza un token ya cambiado: puede ser un robo, así que se cierra la sesión entera
    await revokeFamily(db, familyId, now);
    await auditAdmin(db, { adminId: adminUserId, action: 'auth.refresh_reused' });
    throw new DomainError('UNAUTHORIZED');
  }
  return {
    accessToken: await createAccessToken(deps, adminUserId),
    refreshToken: newToken,
    expiresIn: ACCESS_TOKEN_SECONDS,
  };
}

async function revokeFamily(db: Db, familyId: string, now: Date) {
  await db.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: now },
  });
}

// La app iOS indica además el dueño que cierra la sesión. El panel web solo tiene la cookie.
export async function logout({ db, clock }: Deps, token: string, adminId?: string): Promise<void> {
  const current = await db.refreshToken.findFirst({
    where: { tokenHash: sha256(token), adminUserId: adminId },
  });
  if (!current) return;
  await revokeFamily(db, current.familyId, clock.now().toJSDate());
  await auditAdmin(db, { adminId: current.adminUserId, action: 'auth.logout' });
}

export async function getAdmin(db: Db, id: string): Promise<AdminUser> {
  const user = await db.adminUser.findUnique({ where: { id } });
  if (!user) throw new DomainError('UNAUTHORIZED');
  return { id: user.id, name: user.name, email: user.email };
}
