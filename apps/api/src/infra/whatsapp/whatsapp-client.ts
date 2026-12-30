import type { DateTime } from 'luxon';

export interface WhatsAppClient {
  sendText(toWaId: string, body: string): Promise<{ providerMessageId: string }>;
}

// Meta solo admite texto libre en las 24 h siguientes al último mensaje del cliente
export function canReceiveText(lastInboundAt: Date | null, now: DateTime): boolean {
  return lastInboundAt !== null && lastInboundAt > now.minus({ hours: 24 }).toJSDate();
}

// Fallo al enviar. "reason" se guarda en la BD y en los logs: nunca lleva datos personales.
export class SendError extends Error {
  readonly reason: string;
  // Los permanentes no se reintentan
  readonly permanent: boolean;

  constructor(reason: string, permanent: boolean) {
    super(reason);
    this.name = 'SendError';
    this.reason = reason;
    this.permanent = permanent;
  }
}
