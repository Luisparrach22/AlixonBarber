import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { type APIRequestContext, expect } from '@playwright/test';

export const API_URL = 'http://localhost:3000';
export const WEB_URL = 'http://localhost:4173';

// Valores de prueba para la API que arranca Playwright, con una base de datos que se borra al acabar
export const apiEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  PUBLIC_WEB_URL: WEB_URL,
  JWT_ACCESS_SECRET: 'e2e'.repeat(22),
  TOKEN_PEPPER: 'e2e'.repeat(11),
  WHATSAPP_DRIVER: 'fake',
  WHATSAPP_PHONE_NUMBER_ID: 'e2e',
  WHATSAPP_ACCESS_TOKEN: 'e2e',
  WHATSAPP_APP_SECRET: 'e2e',
  WHATSAPP_VERIFY_TOKEN: 'e2e',
  WHATSAPP_GRAPH_VERSION: 'e2e',
  LOG_LEVEL: 'warn',
  SEED_ADMIN_EMAIL: 'admin@example.test',
  SEED_ADMIN_PASSWORD: 'e2e-e2e-e2e-e2e',
};

export function newPhone() {
  return `57300${randomInt(1_000_000, 10_000_000)}`;
}

// Espera a que el bot envíe un mensaje que contenga el texto
export async function waitForMessage(request: APIRequestContext, waId: string, text: string) {
  let message: string | undefined;
  await expect(async () => {
    const messages: string[] = await (await request.get(`${API_URL}/e2e/messages/${waId}`)).json();
    message = messages.find((body) => body.includes(text));
    expect(message).toBeDefined();
  }).toPass({ timeout: 10_000 });
  return message ?? '';
}

// Simula que el cliente escribe por WhatsApp y devuelve el enlace que recibe
export async function requestLink(request: APIRequestContext, waId: string) {
  const event = JSON.stringify({
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ wa_id: waId, profile: { name: 'Andrés' } }],
              messages: [
                {
                  id: `wamid.${randomUUID()}`,
                  from: waId,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: 'text',
                },
              ],
            },
          },
        ],
      },
    ],
  });
  const signature = createHmac('sha256', apiEnv.WHATSAPP_APP_SECRET).update(event).digest('hex');
  const response = await request.post(`${API_URL}/webhooks/whatsapp`, {
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${signature}` },
    data: event,
  });
  expect(response.ok()).toBe(true);

  const message = await waitForMessage(request, waId, `${WEB_URL}/r/`);
  return message.split('\n').find((line) => line.startsWith(WEB_URL)) ?? '';
}

export async function expireLinks(request: APIRequestContext, waId: string) {
  const response = await request.post(`${API_URL}/e2e/expire-links/${waId}`);
  expect(await response.json()).toEqual({ count: 1 });
}

let accessToken = '';

// Se entra una sola vez: la API admite 5 inicios de sesión por minuto
export async function getAccessToken(request: APIRequestContext) {
  if (!accessToken) {
    const response = await request.post(`${API_URL}/api/v1/admin/auth/login`, {
      data: { email: apiEnv.SEED_ADMIN_EMAIL, password: apiEnv.SEED_ADMIN_PASSWORD },
    });
    expect(response.ok()).toBe(true);
    accessToken = (await response.json()).accessToken;
  }
  return accessToken;
}

// Adelanta el tiempo para una cita: la mueve 30 días atrás y devuelve su nuevo inicio
export async function moveToPast(request: APIRequestContext, appointmentId: string) {
  const response = await request.post(`${API_URL}/e2e/move-to-past/${appointmentId}`);
  const { startsAt }: { startsAt: string } = await response.json();
  return startsAt;
}

// El dueño apunta una cita a mano para otro cliente
export async function bookAsAdmin(
  request: APIRequestContext,
  appointment: { barberId: string; serviceId: string; start: string },
) {
  const response = await request.post(`${API_URL}/api/v1/admin/appointments`, {
    headers: {
      Authorization: `Bearer ${await getAccessToken(request)}`,
      'Idempotency-Key': randomUUID(),
    },
    data: { ...appointment, customerWaId: newPhone(), customerName: 'Otro cliente' },
  });
  expect(response.status()).toBe(201);
}
