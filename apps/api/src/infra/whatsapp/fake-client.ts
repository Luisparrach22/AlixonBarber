import { randomUUID } from 'node:crypto';
import type { WhatsAppClient } from './whatsapp-client';

// Para desarrollo y tests: guarda los mensajes en memoria en lugar de enviarlos
export class FakeWhatsAppClient implements WhatsAppClient {
  readonly sent: { toWaId: string; body: string }[] = [];

  async sendText(toWaId: string, body: string) {
    this.sent.push({ toWaId, body });
    return { providerMessageId: `fake-${randomUUID()}` };
  }
}
