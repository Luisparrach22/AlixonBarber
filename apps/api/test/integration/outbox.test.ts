import type { DateTime } from 'luxon';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  discardOldMessages,
  processOutbox,
  startOutboxWorker,
} from '../../src/infra/outbox/outbox-worker';
import { FakeWhatsAppClient } from '../../src/infra/whatsapp/fake-client';
import { SendError, type WhatsAppClient } from '../../src/infra/whatsapp/whatsapp-client';
import { now } from '../helpers/app';
import { cleanDb, db } from '../helpers/db';

const waId = '573001234567';
const log = { error: vi.fn(), warn: vi.fn() };

beforeEach(async () => {
  await cleanDb();
  log.error.mockClear();
  log.warn.mockClear();
  await db.customer.create({ data: { waId, lastInboundAt: now.toJSDate() } });
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(() => db.$disconnect());

function createMessage(dedupeKey = 'link:1', change: object = {}) {
  return db.outboxMessage.create({
    data: {
      kind: 'BOOKING_LINK',
      toWaId: waId,
      status: 'PENDING',
      dedupeKey,
      payload: { body: 'Enlace secreto' },
      createdAt: now.toJSDate(),
      nextAttemptAt: now.toJSDate(),
      ...change,
    },
  });
}

function depsAt(whatsapp: WhatsAppClient, time: DateTime = now) {
  return { db, clock: { now: () => time }, whatsapp, log };
}

function failingClient(error: Error): WhatsAppClient {
  return { sendText: () => Promise.reject(error) };
}

test('al enviar marca SENT y borra el contenido', async () => {
  await createMessage();
  const whatsapp = new FakeWhatsAppClient();

  await processOutbox(depsAt(whatsapp));

  expect(whatsapp.sent).toEqual([{ toWaId: waId, body: 'Enlace secreto' }]);
  const message = await db.outboxMessage.findFirstOrThrow();
  expect(message).toMatchObject({ status: 'SENT', attempts: 1, payload: null, lockedAt: null });
  expect(message.sentAt).toEqual(now.toJSDate());
  expect(message.providerMessageId).toMatch(/^fake-/);
});

test('un error temporal se reintenta cada vez más tarde y al octavo fallo queda FAILED', async () => {
  await createMessage();
  const whatsapp = failingClient(new SendError('NETWORK_ERROR', false));

  let time = now;
  for (const seconds of [10, 30, 120, 600, 1800, 3600, 3600]) {
    await processOutbox(depsAt(whatsapp, time));

    const message = await db.outboxMessage.findFirstOrThrow();
    time = time.plus({ seconds });
    expect(message).toMatchObject({ status: 'PENDING', lastError: 'NETWORK_ERROR' });
    expect(message.nextAttemptAt).toEqual(time.toJSDate());
    expect(message.payload).toEqual({ body: 'Enlace secreto' });
  }
  await processOutbox(depsAt(whatsapp, time));

  expect(await db.outboxMessage.findFirstOrThrow()).toMatchObject({
    status: 'FAILED',
    attempts: 8,
    payload: null,
    lastError: 'NETWORK_ERROR',
  });
  expect(log.error).toHaveBeenCalledOnce();
});

test('no reintenta antes de tiempo', async () => {
  await createMessage();
  await processOutbox(depsAt(failingClient(new SendError('NETWORK_ERROR', false))));

  const whatsapp = new FakeWhatsAppClient();
  await processOutbox(depsAt(whatsapp, now.plus({ seconds: 9 })));
  expect(whatsapp.sent).toHaveLength(0);

  await processOutbox(depsAt(whatsapp, now.plus({ seconds: 10 })));
  expect(whatsapp.sent).toHaveLength(1);
});

test('un error permanente queda FAILED al primer intento y borra el contenido', async () => {
  await createMessage();

  await processOutbox(depsAt(failingClient(new SendError('META_131026', true))));

  expect(await db.outboxMessage.findFirstOrThrow()).toMatchObject({
    status: 'FAILED',
    attempts: 1,
    payload: null,
    lastError: 'META_131026',
  });
});

test('un error inesperado se reintenta y no guarda su texto', async () => {
  await createMessage();

  await processOutbox(depsAt(failingClient(new Error(`fallo con ${waId}`))));

  const message = await db.outboxMessage.findFirstOrThrow();
  expect(message).toMatchObject({ status: 'PENDING', lastError: 'UNEXPECTED_ERROR' });
  expect(JSON.stringify(log.warn.mock.calls)).not.toContain(waId);
});

test('un mensaje descartado mientras se enviaba no se reintenta', async () => {
  await createMessage();
  const sendText = async () => {
    await db.outboxMessage.updateMany({ data: { status: 'FAILED', lastError: 'DISCARDED' } });
    throw new SendError('NETWORK_ERROR', false);
  };

  await processOutbox(depsAt({ sendText }));

  expect(await db.outboxMessage.findFirstOrThrow()).toMatchObject({
    status: 'FAILED',
    lastError: 'DISCARDED',
  });
});

test('pasadas 24 horas del último mensaje del cliente no se envía', async () => {
  await createMessage();
  const whatsapp = new FakeWhatsAppClient();

  await processOutbox(depsAt(whatsapp, now.plus({ hours: 24 })));

  expect(whatsapp.sent).toHaveLength(0);
  expect(await db.outboxMessage.findFirstOrThrow()).toMatchObject({
    status: 'FAILED',
    payload: null,
    lastError: 'WINDOW_CLOSED',
  });
});

test('dos workers a la vez no envían el mismo mensaje', async () => {
  for (let i = 0; i < 15; i++) await createMessage(`link:${i}`);
  const whatsapp = new FakeWhatsAppClient();

  await Promise.all([processOutbox(depsAt(whatsapp)), processOutbox(depsAt(whatsapp))]);

  expect(whatsapp.sent).toHaveLength(15);
  expect(await db.outboxMessage.count({ where: { status: 'SENT', attempts: 1 } })).toBe(15);
});

test('recupera un mensaje que otro proceso dejó a medias hace más de 2 minutos', async () => {
  const lockedAt = now.toJSDate();
  await createMessage('link:1', { status: 'SENDING', attempts: 1, lockedAt });
  const whatsapp = new FakeWhatsAppClient();

  await processOutbox(depsAt(whatsapp, now.plus({ minutes: 1 })));
  expect(whatsapp.sent).toHaveLength(0);

  await processOutbox(depsAt(whatsapp, now.plus({ minutes: 3 })));
  expect(whatsapp.sent).toHaveLength(1);
});

test('al parar, el worker termina el envío en curso', async () => {
  await createMessage();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let finishSending = () => {};
  const sending = new Promise<void>((resolve) => {
    finishSending = resolve;
  });
  const sendText = vi.fn(async () => {
    await sending;
    return { providerMessageId: 'wamid.1' };
  });

  const worker = startOutboxWorker(depsAt({ sendText }));
  vi.advanceTimersByTime(2000);
  await vi.waitFor(() => expect(sendText).toHaveBeenCalled());
  const stopped = worker.stop();
  finishSending();
  await stopped;

  expect((await db.outboxMessage.findFirstOrThrow()).status).toBe('SENT');
  vi.advanceTimersByTime(10_000);
  expect(sendText).toHaveBeenCalledOnce();
});

test('a las 48 horas se descarta lo que no se envió y se borra su contenido', async () => {
  await createMessage('link:old', { createdAt: now.minus({ hours: 49 }).toJSDate() });
  await createMessage('link:recent', { createdAt: now.minus({ hours: 47 }).toJSDate() });

  await discardOldMessages(depsAt(new FakeWhatsAppClient()));

  const messages = await db.outboxMessage.findMany({ orderBy: { createdAt: 'asc' } });
  expect(messages).toMatchObject([
    { dedupeKey: 'link:old', status: 'FAILED', payload: null, lastError: 'EXPIRED' },
    { dedupeKey: 'link:recent', status: 'PENDING', payload: { body: 'Enlace secreto' } },
  ]);
});

test('el worker hace la limpieza al arrancar y una vez al día', async () => {
  const old = { createdAt: now.minus({ hours: 49 }).toJSDate(), lockedAt: now.toJSDate() };
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  await createMessage('link:1', old);

  const worker = startOutboxWorker(depsAt(new FakeWhatsAppClient()));
  await vi.waitFor(async () => {
    expect(await db.outboxMessage.count({ where: { status: 'FAILED' } })).toBe(1);
  });
  await createMessage('link:2', old);
  vi.advanceTimersByTime(24 * 60 * 60 * 1000);
  await worker.stop();

  expect(await db.outboxMessage.count({ where: { status: 'FAILED' } })).toBe(2);
});
