import { jwtVerify, SignJWT } from 'jose';
import type { Clock } from '../../lib/time';
import { DomainError } from '../errors';

export const ACCESS_TOKEN_SECONDS = 15 * 60;
const ISSUER = 'barber-api';
const AUDIENCE = 'barber-admin';

interface Deps {
  clock: Clock;
  jwtSecret: string;
}

export function createAccessToken({ clock, jwtSecret }: Deps, adminId: string): Promise<string> {
  const now = clock.now().toUnixInteger();
  return new SignJWT()
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(adminId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + ACCESS_TOKEN_SECONDS)
    .sign(Buffer.from(jwtSecret));
}

// Devuelve el id del dueño. El algoritmo, el emisor y la audiencia también se comprueban (SEC-42).
export async function verifyAccessToken({ clock, jwtSecret }: Deps, token: string) {
  try {
    const { payload } = await jwtVerify(token, Buffer.from(jwtSecret), {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
      requiredClaims: ['sub', 'exp'],
      currentDate: clock.now().toJSDate(),
    });
    return payload.sub!;
  } catch {
    throw new DomainError('UNAUTHORIZED');
  }
}
