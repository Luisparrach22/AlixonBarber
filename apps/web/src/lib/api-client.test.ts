import { barbersResponseSchema } from '@barber/shared';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { API, barbers, errorResponse, server } from '../test/server';
import { apiRequest } from './api-client';

const getBarbers = () => apiRequest('/public/barbers', barbersResponseSchema, { token: 'abc' });

describe('apiRequest', () => {
  it('envía el token en la cabecera y devuelve los datos', async () => {
    let token: string | null = null;
    server.use(
      http.get(`${API}/barbers`, ({ request }) => {
        token = request.headers.get('X-Booking-Token');
        return HttpResponse.json(barbers);
      }),
    );

    await expect(getBarbers()).resolves.toEqual(barbers);
    expect(token).toBe('abc');
  });

  it('convierte los errores de la API en ApiError', async () => {
    server.use(http.get(`${API}/barbers`, () => errorResponse('TOKEN_EXPIRED')));
    await expect(getBarbers()).rejects.toMatchObject({
      code: 'TOKEN_EXPIRED',
      message: 'Mensaje de la API',
      status: 410,
      requestId: 'req-1',
    });
  });

  it('avisa si la respuesta no cumple el contrato', async () => {
    server.use(http.get(`${API}/barbers`, () => HttpResponse.json({ items: [{ id: 1 }] })));
    await expect(getBarbers()).rejects.toMatchObject({ code: 'CONTRACT_MISMATCH', status: 200 });
  });

  it('avisa si el error no tiene el formato común', async () => {
    server.use(http.get(`${API}/barbers`, () => HttpResponse.json({}, { status: 502 })));
    await expect(getBarbers()).rejects.toMatchObject({ code: 'CONTRACT_MISMATCH', status: 502 });
  });

  it('avisa si no hay conexión', async () => {
    server.use(http.get(`${API}/barbers`, () => HttpResponse.error()));
    await expect(getBarbers()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
