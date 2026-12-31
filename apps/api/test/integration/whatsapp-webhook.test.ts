import { Writable } from 'node:stream';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { hashToken, signWebhook } from '../../src/lib/crypto';
import { createTestApp, now } from '../helpers/app';
import { cleanDb, db } from '../helpers/db';

const waId = '573009998877';
const appSecret = 'app-secret';

beforeEach(async () => {
  await cleanDb();
  await db.businessSettings.create({
    data: { address: 'Calle 70 #5-21', whatsappNumber: '573000000000' },
  });
});
afterAll(() => db.$disconnect());

function textMessage(id: string, change: object = {}) {
  return { id, from: waId, timestamp: String(now.toUnixInteger()), type: 'text', ...change };
}

function webhookEvent(messages: object[], change: object = {}) {
  const contacts = [{ wa_id: waId, profile: { name: 'Andrés' } }];
  return {
    object: 'whatsapp_business_account',
    entry: [
      { id: '1', changes: [{ field: 'messages', value: { contacts, messages, ...change } }] },
    ],
  };
}

function signedRequest(event: object) {
  const payload = JSON.stringify(event);
  return {
    method: 'POST' as const,
    url: '/webhooks/whatsapp',
    headers: {
      'content-type': 'application/json',
      'x-hub-signature-256': signWebhook(payload, appSecret),
    },
    payload,
  };
}

test('responde al mensaje con un enlace de reserva', async () => {
  const app = await createTestApp();

  const response = await app.inject(signedRequest(webhookEvent([textMessage('wamid.1')])));

  expect(response.statusCode).toBe(200);
  const customer = await db.customer.findUniqueOrThrow({ where: { waId } });
  expect(customer.name).toBe('Andrés');
  expect(customer.lastInboundAt).toEqual(now.toJSDate());

  const message = await db.outboxMessage.findFirstOrThrow();
  expect(message).toMatchObject({
    kind: 'BOOKING_LINK',
    toWaId: waId,
    status: 'PENDING',
    dedupeKey: 'link:wamid.1',
  });
  const { body } = message.payload as { body: string };
  const link = /http:\/\/localhost:5173\/r\/(\S{43})/.exec(body);
  expect(body).toBe(
    [
      '¡Hola Andrés! 💈 Reserva tu cita en Barber Mafia aquí:',
      link?.[0],
      'El enlace es personal y caduca en 24 horas.',
    ].join('\n'),
  );
  // El token del mensaje es el que se guardó como hash
  const token = await db.bookingToken.findFirstOrThrow();
  expect(token.tokenHash).toBe(hashToken(link?.[1] ?? '', 'p'.repeat(32)));
});

test('una firma falsa o ausente se rechaza sin procesar nada', async () => {
  const app = await createTestApp();
  const request = signedRequest(webhookEvent([textMessage('wamid.1')]));
  const changed = { ...request, payload: request.payload.replace(waId, '573001111111') };
  const unsigned = { ...request, headers: { 'content-type': 'application/json' } };

  expect((await app.inject(changed)).statusCode).toBe(401);
  expect((await app.inject(unsigned)).statusCode).toBe(401);
  expect(await db.webhookEvent.count()).toBe(0);
  expect(await db.customer.count()).toBe(0);
});

test('el mismo mensaje entregado dos veces genera un solo enlace, también a la vez', async () => {
  const app = await createTestApp();
  const request = signedRequest(webhookEvent([textMessage('wamid.1')]));

  const responses = await Promise.all([app.inject(request), app.inject(request)]);
  responses.push(await app.inject(request));

  expect(responses.map((response) => response.statusCode)).toEqual([200, 200, 200]);
  expect(await db.bookingToken.count()).toBe(1);
  expect(await db.outboxMessage.count()).toBe(1);
});

test('dos mensajes distintos a la vez dejan un solo enlace vigente', async () => {
  const app = await createTestApp();

  await Promise.all([
    app.inject(signedRequest(webhookEvent([textMessage('wamid.1')]))),
    app.inject(signedRequest(webhookEvent([textMessage('wamid.2')]))),
  ]);

  expect(await db.bookingToken.count()).toBe(2);
  expect(await db.bookingToken.count({ where: { revokedAt: null } })).toBe(1);
});

test('al superar el límite por hora avisa una sola vez en 10 minutos', async () => {
  const app = await createTestApp();
  const messages = [1, 2, 3, 4, 5, 6, 7].map((i) => textMessage(`wamid.${i}`));

  expect((await app.inject(signedRequest(webhookEvent(messages)))).statusCode).toBe(200);

  expect(await db.bookingToken.count()).toBe(5);
  const notices = await db.outboxMessage.findMany({ where: { kind: 'INFO' } });
  expect(notices).toHaveLength(1);
  expect(notices[0]?.payload).toEqual({
    body: 'Ya te enviamos un enlace hace poco. Revisa los mensajes anteriores 👆',
  });

  // Pasados los 10 minutos se vuelve a avisar
  await db.outboxMessage.updateMany({ data: { createdAt: now.minus({ minutes: 11 }).toJSDate() } });
  await app.inject(signedRequest(webhookEvent([textMessage('wamid.8')])));
  expect(await db.outboxMessage.count({ where: { kind: 'INFO' } })).toBe(2);
});

test('un audio recibe el enlace, pero una reacción no', async () => {
  const app = await createTestApp();
  const event = webhookEvent([
    textMessage('wamid.1', { type: 'reaction' }),
    textMessage('wamid.2', { type: 'audio' }),
  ]);

  await app.inject(signedRequest(event));

  const messages = await db.outboxMessage.findMany();
  expect(messages.map((message) => message.dedupeKey)).toEqual(['link:wamid.2']);
});

test('sin nombre de perfil conserva el que ya tenía el cliente', async () => {
  await db.customer.create({ data: { waId, name: 'Ana' } });
  const app = await createTestApp();

  await app.inject(signedRequest(webhookEvent([textMessage('wamid.1')], { contacts: [] })));

  expect((await db.customer.findUniqueOrThrow({ where: { waId } })).name).toBe('Ana');
});

test('un mensaje atrasado no hace retroceder la fecha del último', async () => {
  const app = await createTestApp();
  const timestamp = String(now.minus({ hours: 2 }).toUnixInteger());

  await app.inject(signedRequest(webhookEvent([textMessage('wamid.2')])));
  await app.inject(signedRequest(webhookEvent([textMessage('wamid.1', { timestamp })])));

  const customer = await db.customer.findUniqueOrThrow({ where: { waId } });
  expect(customer.lastInboundAt).toEqual(now.toJSDate());
});

test('un mensaje de hace más de 24 horas no anula el enlace vigente', async () => {
  const app = await createTestApp();
  const timestamp = String(now.minus({ hours: 30 }).toUnixInteger());

  await app.inject(signedRequest(webhookEvent([textMessage('wamid.2')])));
  const late = signedRequest(webhookEvent([textMessage('wamid.1', { timestamp })]));
  expect((await app.inject(late)).statusCode).toBe(200);

  expect(await db.bookingToken.findMany()).toMatchObject([{ revokedAt: null }]);
  expect(await db.outboxMessage.findMany()).toMatchObject([{ dedupeKey: 'link:wamid.2' }]);
});

test('los caracteres de control del nombre se quitan', async () => {
  const app = await createTestApp();
  const contacts = [{ wa_id: waId, profile: { name: '\u0000Ana\nMaría ' } }];

  const response = await app.inject(
    signedRequest(webhookEvent([textMessage('wamid.1')], { contacts })),
  );

  expect(response.statusCode).toBe(200);
  expect((await db.customer.findUniqueOrThrow({ where: { waId } })).name).toBe('Ana María');
  expect(await db.outboxMessage.count()).toBe(1);
});

test('un mensaje sin teléfono se ignora y no impide atender a los demás', async () => {
  const app = await createTestApp();
  const event = webhookEvent([
    textMessage('wamid.1', { from: undefined, from_user_id: 'CO.1234' }),
    textMessage('wamid.2'),
  ]);

  expect((await app.inject(signedRequest(event))).statusCode).toBe(200);

  const messages = await db.outboxMessage.findMany();
  expect(messages.map((message) => message.dedupeKey)).toEqual(['link:wamid.2']);
});

test('los estados de entrega y los eventos desconocidos se aceptan sin hacer nada', async () => {
  const app = await createTestApp();
  const statuses = [{ id: 'wamid.9', status: 'delivered', recipient_id: waId }];

  const status = await app.inject(signedRequest(webhookEvent([], { statuses })));
  const unknown = await app.inject(signedRequest({ entry: 'otra cosa' }));

  expect([status.statusCode, unknown.statusCode]).toEqual([200, 200]);
  expect(await db.outboxMessage.count()).toBe(0);
});

test('un fallo inesperado responde 500 y no deja nada a medias', async () => {
  await db.businessSettings.deleteMany();
  const app = await createTestApp();
  const request = signedRequest(webhookEvent([textMessage('wamid.1')]));

  expect((await app.inject(request)).statusCode).toBe(500);
  // Sin el evento guardado, el reintento de Meta sí se procesa
  expect(await db.webhookEvent.count()).toBe(0);
  expect(await db.customer.count()).toBe(0);
});

test('admite cuerpos de hasta 256 KB', async () => {
  const app = await createTestApp();
  const event = (size: number) => ({ ...webhookEvent([]), padding: 'x'.repeat(size) });

  expect((await app.inject(signedRequest(event(200 * 1024)))).statusCode).toBe(200);
  expect((await app.inject(signedRequest(event(256 * 1024)))).statusCode).toBe(422);
});

test('los logs no llevan el teléfono, la firma ni el token de verificación', async () => {
  let logs = '';
  const logStream = new Writable({
    write(chunk, _encoding, done) {
      logs += chunk;
      done();
    },
  });
  const app = await createTestApp({ LOG_LEVEL: 'debug' }, { logStream });
  const request = signedRequest(
    webhookEvent([textMessage('wamid.1')], {
      statuses: [{ id: 'wamid.9', status: 'read', recipient_id: waId }],
    }),
  );

  await app.inject(request);
  await app.inject('/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-token');

  expect(logs).toContain('Estado de un mensaje enviado');
  // El id del mensaje lleva el teléfono codificado
  expect(logs).not.toContain('wamid');
  expect(logs).not.toContain(waId);
  expect(logs).not.toContain(request.headers['x-hub-signature-256']);
  expect(logs).not.toContain('verify-token');
});

test('la verificación de Meta devuelve el reto solo con el token correcto', async () => {
  const app = await createTestApp();
  const url = (token: string) =>
    `/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=12345`;

  const valid = await app.inject(url('verify-token'));
  expect(valid.statusCode).toBe(200);
  expect(valid.headers['content-type']).toContain('text/plain');
  expect(valid.body).toBe('12345');

  expect((await app.inject(url('otro'))).statusCode).toBe(403);
  expect((await app.inject('/webhooks/whatsapp')).statusCode).toBe(403);
});
