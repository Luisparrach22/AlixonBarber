import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { handleIncomingMessage } from '../../domain/customers/incoming-message';
import { DomainError } from '../../domain/errors';
import { safeEqual, signWebhook } from '../../lib/crypto';
import type { AppDeps, AppEnv } from '../deps';

// Reacciones y avisos del sistema: no son mensajes que esperen respuesta
const IGNORED_TYPES = ['reaction', 'system'];

// El mismo formato que exige la tabla customers
const PHONE_PATTERN = /^\d{8,15}$/;

const messageSchema = z.object({
  id: z.string().min(1),
  // Falta si el cliente usa nombre de usuario y oculta su teléfono
  from: z.string().optional(),
  timestamp: z.string().regex(/^\d{1,10}$/),
  type: z.string(),
});

const contactSchema = z.object({
  wa_id: z.string().optional(),
  profile: z.object({ name: z.string().optional() }).optional(),
});

// Solo los campos que se usan (docs/06-api-y-conexion.md §6). Los demás se ignoran.
const webhookSchema = z.object({
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          value: z.object({
            contacts: z.array(contactSchema).default([]),
            messages: z.array(messageSchema).default([]),
            statuses: z.array(z.object({ status: z.string() })).default([]),
          }),
        }),
      ),
    }),
  ),
});

const verifyQuerySchema = z.object({
  'hub.mode': z.literal('subscribe'),
  'hub.verify_token': z.string(),
  'hub.challenge': z.string(),
});

export const whatsappWebhook: FastifyPluginAsync<{ env: AppEnv; deps: AppDeps }> = async (
  app,
  { env, deps },
) => {
  // La firma se calcula sobre el cuerpo tal como llega, así que aquí no se convierte a JSON
  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    '*',
    { parseAs: 'buffer' },
    async (_request: unknown, body: Buffer) => body,
  );

  // Sin el log de cada petición, porque la dirección lleva el token de verificación
  app.get('/whatsapp', { logLevel: 'warn' }, async (request, reply) => {
    const query = verifyQuerySchema.safeParse(request.query);
    if (!query.success || !safeEqual(query.data['hub.verify_token'], env.WHATSAPP_VERIFY_TOKEN)) {
      throw new DomainError('FORBIDDEN');
    }
    return reply.type('text/plain').send(query.data['hub.challenge']);
  });

  app.post('/whatsapp', { bodyLimit: 256 * 1024 }, async (request) => {
    const rawBody = request.body;
    const signature = request.headers['x-hub-signature-256'];
    if (
      !Buffer.isBuffer(rawBody) ||
      typeof signature !== 'string' ||
      !safeEqual(signature, signWebhook(rawBody, env.WHATSAPP_APP_SECRET))
    ) {
      throw new DomainError('UNAUTHORIZED');
    }

    const event = webhookSchema.safeParse(JSON.parse(rawBody.toString()));
    if (!event.success) {
      // Con otra respuesta que no sea 200, Meta repetiría durante días un evento que nunca valdrá
      const fields = event.error.issues.map((issue) => issue.path.join('.'));
      request.log.error({ fields }, 'Evento de WhatsApp con un formato desconocido');
      return { received: true };
    }

    const incomingDeps = {
      clock: deps.clock,
      tokenPepper: env.TOKEN_PEPPER,
      publicWebUrl: env.PUBLIC_WEB_URL,
    };
    const values = event.data.entry.flatMap((entry) => entry.changes.map((change) => change.value));

    for (const { contacts, messages, statuses } of values) {
      // El id de los mensajes no se registra: lleva el teléfono codificado (SEC-70)
      for (const { status } of statuses) {
        request.log.debug({ status }, 'Estado de un mensaje enviado');
      }

      for (const message of messages) {
        if (IGNORED_TYPES.includes(message.type)) continue;

        const { from } = message;
        if (!from || !PHONE_PATTERN.test(from)) {
          request.log.warn('Mensaje de WhatsApp sin teléfono');
          continue;
        }
        const contact = contacts.find(({ wa_id }) => wa_id === from);
        // PostgreSQL no admite el carácter nulo, y un salto de línea rompería el mensaje
        const profileName = contact?.profile?.name?.replace(/\p{Cc}/gu, ' ').trim();
        await deps.db.$transaction((tx) =>
          handleIncomingMessage(tx, incomingDeps, {
            id: message.id,
            from,
            // Un nombre vacío cuenta como que no viene
            profileName: profileName || undefined,
            timestamp: Number(message.timestamp),
          }),
        );
      }
    }
    return { received: true };
  });
};
