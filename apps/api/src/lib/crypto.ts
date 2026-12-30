import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// 32 bytes aleatorios en base64url: 43 caracteres (SEC-10)
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

// En la base de datos solo se guarda este hash, nunca el token (SEC-11)
export function hashToken(token: string, pepper: string): string {
  return createHmac('sha256', pepper).update(token).digest('hex');
}

// Para los tokens de renovación del dueño, que ya son aleatorios (SEC-43)
export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

// Comparación en tiempo constante: no da pistas de cuántos caracteres coinciden.
// timingSafeEqual exige la misma longitud, por eso se comparan los hashes.
export function safeEqual(a: string, b: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}

// Firma que Meta envía en X-Hub-Signature-256 (SEC-20)
export function signWebhook(rawBody: Buffer | string, appSecret: string): string {
  return `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}
