import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MetaWhatsAppClient } from '../../src/infra/whatsapp/meta-client';

// Sustituye a fetch: ningún test llama a Meta
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const client = new MetaWhatsAppClient({
  WHATSAPP_GRAPH_VERSION: 'v27.0',
  WHATSAPP_PHONE_NUMBER_ID: '111',
  WHATSAPP_ACCESS_TOKEN: 'token-de-prueba',
});

function sentBody() {
  return JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
}

test('envía el texto y devuelve el id del mensaje', async () => {
  fetchMock.mockResolvedValue(Response.json({ messages: [{ id: 'wamid.1' }] }));

  expect(await client.sendText('573001234567', 'Hola')).toEqual({ providerMessageId: 'wamid.1' });

  const [url, options] = fetchMock.mock.calls[0]!;
  expect(url).toBe('https://graph.facebook.com/v27.0/111/messages');
  expect(options?.headers).toMatchObject({ Authorization: 'Bearer token-de-prueba' });
  expect(sentBody()).toEqual({
    messaging_product: 'whatsapp',
    to: '573001234567',
    type: 'text',
    text: { body: 'Hola', preview_url: true },
  });
});

test.each([
  ['límite de envíos con estado 400', 400, 130429, 'META_130429', false],
  ['token de acceso caducado', 401, 190, 'META_190', false],
  ['estado 429 sin código conocido', 429, 999, 'META_999', false],
  ['fallo del servidor', 500, 999, 'META_999', false],
  ['número que no puede recibir mensajes', 400, 131026, 'META_131026', true],
])('clasifica el error: %s', async (_name, status, code, reason, permanent) => {
  fetchMock.mockResolvedValue(
    Response.json({ error: { code, message: 'texto con 573001234567' } }, { status }),
  );

  await expect(client.sendText('573001234567', 'Hola')).rejects.toMatchObject({
    reason,
    permanent,
    message: reason,
  });
});

test('un error sin JSON se clasifica por el estado HTTP', async () => {
  fetchMock.mockResolvedValue(new Response('<html>', { status: 502 }));

  await expect(client.sendText('573001234567', 'Hola')).rejects.toMatchObject({
    reason: 'META_HTTP_502',
    permanent: false,
  });
});

test('un fallo de red se puede reintentar', async () => {
  fetchMock.mockRejectedValue(new TypeError('fetch failed'));

  await expect(client.sendText('573001234567', 'Hola')).rejects.toMatchObject({
    reason: 'NETWORK_ERROR',
    permanent: false,
  });
});

test('una respuesta correcta sin id no se reintenta, para no enviar dos veces', async () => {
  fetchMock.mockResolvedValue(Response.json({}));

  await expect(client.sendText('573001234567', 'Hola')).rejects.toMatchObject({
    reason: 'META_UNEXPECTED_RESPONSE',
    permanent: true,
  });
});
