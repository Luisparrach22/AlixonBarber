import { createHmac, randomBytes } from 'node:crypto';

// 32 bytes aleatorios en base64url: 43 caracteres (SEC-10)
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

// En la base de datos solo se guarda este hash, nunca el token (SEC-11)
export function hashToken(token: string, pepper: string): string {
  return createHmac('sha256', pepper).update(token).digest('hex');
}
