import type { Db, DbTransaction } from '../../infra/db';
import { generateToken, hashToken } from '../../lib/crypto';
import type { Clock } from '../../lib/time';
import { getSettings } from '../catalog/catalog';
import { DomainError } from '../errors';

// Debe llamarse dentro de una transacción: revoca los enlaces anteriores y crea el nuevo.
// Devuelve el token en claro, que no se guarda en ningún sitio.
export async function issueToken(
  tx: DbTransaction,
  { clock, tokenPepper }: { clock: Clock; tokenPepper: string },
  customerId: string,
): Promise<string> {
  const now = clock.now();
  const settings = await getSettings(tx);

  const recentLinks = await tx.bookingToken.count({
    where: { customerId, createdAt: { gt: now.minus({ hours: 1 }).toJSDate() } },
  });
  if (recentLinks >= settings.maxLinksPerHour) throw new DomainError('LINK_RATE_LIMITED');

  await tx.bookingToken.updateMany({
    where: { customerId, usedAt: null, revokedAt: null, expiresAt: { gt: now.toJSDate() } },
    data: { revokedAt: now.toJSDate() },
  });

  const token = generateToken();
  await tx.bookingToken.create({
    data: {
      customerId,
      tokenHash: hashToken(token, tokenPepper),
      expiresAt: now.plus({ hours: settings.tokenTtlHours }).toJSDate(),
      createdAt: now.toJSDate(),
    },
  });
  return token;
}

export async function resolveToken(
  { db, clock, tokenPepper }: { db: Db; clock: Clock; tokenPepper: string },
  token: string,
) {
  const row = await db.bookingToken.findUnique({
    where: { tokenHash: hashToken(token, tokenPepper) },
    include: { customer: true },
  });

  if (!row) throw new DomainError('TOKEN_INVALID');
  if (row.revokedAt) throw new DomainError('TOKEN_REVOKED');
  if (row.expiresAt <= clock.now().toJSDate()) throw new DomainError('TOKEN_EXPIRED');
  // consumeToken guarda la cita y used_at a la vez
  if (row.appointmentId) return { status: 'USED' as const, appointmentId: row.appointmentId };
  return {
    status: 'ACTIVE' as const,
    tokenId: row.id,
    expiresAt: row.expiresAt,
    customer: row.customer,
  };
}

// Las condiciones van en el propio update para que dos reservas a la vez no usen el mismo token
export async function consumeToken(
  tx: DbTransaction,
  clock: Clock,
  tokenId: string,
  appointmentId: string,
): Promise<void> {
  const now = clock.now().toJSDate();
  const { count } = await tx.bookingToken.updateMany({
    where: { id: tokenId, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now, appointmentId },
  });
  if (count === 0) throw new DomainError('TOKEN_EXPIRED');
}
