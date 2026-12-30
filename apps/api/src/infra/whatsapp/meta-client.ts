import { z } from 'zod';
import type { Env } from '../../config/env';
import { SendError, type WhatsAppClient } from './whatsapp-client';

const TIMEOUT_MS = 10_000;

const successSchema = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) });
const errorSchema = z.object({ error: z.object({ code: z.int() }) });

// Meta pide mirar el código del error y no el estado HTTP, que no documenta.
// 0 y 190 son del token de acceso: se reintenta para no perder mensajes mientras se renueva.
const TRANSIENT_CODES = [
  0, 1, 2, 4, 190, 80007, 130429, 131000, 131016, 131048, 131056, 131057, 133004, 133015,
];

type MetaEnv = Pick<
  Env,
  'WHATSAPP_GRAPH_VERSION' | 'WHATSAPP_PHONE_NUMBER_ID' | 'WHATSAPP_ACCESS_TOKEN'
>;

export class MetaWhatsAppClient implements WhatsAppClient {
  private readonly url: string;
  private readonly accessToken: string;

  constructor(env: MetaEnv) {
    this.url = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    this.accessToken = env.WHATSAPP_ACCESS_TOKEN;
  }

  async sendText(toWaId: string, body: string) {
    let response: Response;
    let data: unknown;
    try {
      response = await fetch(this.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toWaId,
          type: 'text',
          text: { body, preview_url: true },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      data = await response.json().catch(() => null);
    } catch {
      throw new SendError('NETWORK_ERROR', false);
    }

    if (!response.ok) {
      const code = errorSchema.safeParse(data).data?.error.code;
      const transient =
        response.status === 429 ||
        response.status >= 500 ||
        (code !== undefined && TRANSIENT_CODES.includes(code));
      throw new SendError(`META_${code ?? `HTTP_${response.status}`}`, !transient);
    }

    const result = successSchema.safeParse(data);
    // Meta lo aceptó: reintentar enviaría el mensaje dos veces
    if (!result.success) throw new SendError('META_UNEXPECTED_RESPONSE', true);
    return { providerMessageId: result.data.messages[0]!.id };
  }
}
