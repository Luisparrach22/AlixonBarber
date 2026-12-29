import type { CreateBookingBody } from '@barber/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';
import { routes } from '../../app/router';
import { createQueryClient } from '../../lib/query-client';
import {
  API,
  barbers,
  booking,
  days,
  errorResponse,
  server,
  slotsFor,
  usedSession,
} from '../../test/server';

const user = userEvent.setup();

function openPage(url = '/r/token-de-prueba') {
  const queryClient = createQueryClient();
  // Reintenta igual que en la web, pero sin esperar
  const { queries } = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({ queries: { ...queries, retryDelay: 0 } });

  const router = createMemoryRouter(routes, { initialEntries: [url] });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const clickButton = async (name: string) => user.click(await screen.findByRole('button', { name }));
const choose = async (name: RegExp | string) =>
  user.click(await screen.findByRole('radio', { name }));

async function goToServices() {
  await clickButton('Agendar cita');
  await screen.findByRole('heading', { name: 'Elige tu servicio' });
}

async function goToDateTime() {
  await goToServices();
  await choose(/^Corte y barba/);
  await clickButton('Continuar');
  await screen.findByRole('heading', { name: '¿Cuándo vienes?' });
}

async function goToReview() {
  await goToDateTime();
  await choose('10:30 a. m.');
  await clickButton('Continuar');
  await screen.findByRole('heading', { name: 'Revisa tu cita' });
}

describe('carga inicial', () => {
  it('muestra que está cargando y después el paso 1', async () => {
    openPage();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
    expect(await screen.findByRole('heading', { name: 'Elige tu barbero' })).toBeVisible();
  });

  it.each(['TOKEN_INVALID', 'TOKEN_EXPIRED', 'TOKEN_REVOKED'] as const)(
    'con %s muestra la pantalla E1',
    async (code) => {
      server.use(http.get(`${API}/session`, () => errorResponse(code)));
      openPage();
      expect(await screen.findByRole('heading', { name: 'Este enlace ya caducó' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'Pedir nuevo enlace' })).toHaveAttribute(
        'href',
        'https://wa.me/573000000000',
      );
    },
  );

  it('si el enlace ya se usó muestra la cita confirmada', async () => {
    server.use(http.get(`${API}/session`, () => HttpResponse.json(usedSession)));
    openPage();
    expect(await screen.findByRole('heading', { name: '¡Listo, Andrés!' })).toBeVisible();
    expect(screen.getByText('10:30 a. m.')).toBeVisible();
    expect(screen.getByText('Lunes 7 de diciembre')).toBeVisible();
  });

  it('si falla la carga deja reintentar', async () => {
    server.use(http.get(`${API}/session`, () => errorResponse('INTERNAL_ERROR'), { once: true }));
    openPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar la página');
    await clickButton('Reintentar');
    expect(await screen.findByRole('heading', { name: 'Elige tu barbero' })).toBeVisible();
  });

  it('nunca muestra un 404 técnico', async () => {
    openPage('/no-existe');
    expect(
      await screen.findByRole('heading', { name: 'Para reservar, escríbenos por WhatsApp' }),
    ).toBeVisible();
  });
});

describe('paso 1: barbero', () => {
  it('empieza con el primero y se cambia con el teclado', async () => {
    openPage();
    const mateo = await screen.findByRole('radio', { name: 'Mateo' });
    expect(mateo).toBeChecked();
    expect(screen.getByRole('radiogroup', { name: 'Barbero' })).toContainElement(mateo);

    mateo.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Bruno' })).toBeChecked();
    // Bruno no tiene foto: se ve su inicial
    expect(screen.getByRole('img', { name: 'Foto de Bruno' })).toHaveTextContent('B');
  });

  it('avisa si no hay barberos', async () => {
    server.use(http.get(`${API}/barbers`, () => HttpResponse.json({ items: [] })));
    openPage();
    expect(await screen.findByText(/no hay barberos disponibles/)).toBeVisible();
  });
});

describe('paso 2: servicio', () => {
  it('no deja continuar hasta elegir', async () => {
    openPage();
    await goToServices();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await choose('Corte y barba, $65.000, 1 h 15 min');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
  });

  it('muestra que está cargando', async () => {
    server.use(http.get(`${API}/services`, () => delay('infinite')));
    openPage();
    await goToServices();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
  });

  it('avisa si no hay servicios', async () => {
    server.use(http.get(`${API}/services`, () => HttpResponse.json({ items: [] })));
    openPage();
    await goToServices();
    expect(await screen.findByText(/no hay servicios disponibles/)).toBeVisible();
  });

  it('avisa si fallan los servicios', async () => {
    server.use(http.get(`${API}/services`, () => errorResponse('INTERNAL_ERROR')));
    openPage();
    await goToServices();
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar los servicios');
  });

  it('"Cambiar" vuelve al paso 1 y conserva el servicio', async () => {
    openPage();
    await goToServices();
    await choose(/^Corte y barba/);
    await clickButton('Cambiar barbero');
    await choose('Bruno');
    await goToServices();
    expect(screen.getByText('Bruno')).toBeVisible();
    expect(screen.getByRole('radio', { name: /^Corte y barba/ })).toBeChecked();
  });
});

describe('paso 3: fecha y hora', () => {
  it('elige el primer día libre y agrupa las horas en la zona del negocio', async () => {
    openPage();
    await goToDateTime();
    expect(await screen.findByRole('radio', { name: 'lunes 7 de diciembre' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'domingo 6 de diciembre, cerrado' })).toBeDisabled();
    expect(await screen.findByRole('radio', { name: '10:00 a. m., no disponible' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '2:00 p. m.' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'Mañana' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Tarde' })).toBeVisible();
  });

  it('no deja continuar hasta elegir y al cambiar de día borra la hora', async () => {
    openPage();
    await goToDateTime();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();

    await choose('10:30 a. m.');
    expect(screen.getByText('Elegiste las 10:30 a. m.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();

    await choose('martes 8 de diciembre');
    expect(screen.getByText('Elige una hora para continuar')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  });

  it('muestra que está cargando', async () => {
    server.use(http.get(`${API}/availability/days`, () => delay('infinite')));
    openPage();
    await goToDateTime();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando');
  });

  it('avisa si el barbero no tiene ningún día libre', async () => {
    server.use(
      http.get(`${API}/availability/days`, () =>
        HttpResponse.json({ items: days.items.slice(0, 1) }),
      ),
    );
    openPage();
    await goToDateTime();
    expect(await screen.findByText(/Mateo no tiene horas libres/)).toBeVisible();
  });

  it('avisa si el día se queda sin horas', async () => {
    server.use(
      http.get(`${API}/availability`, () => HttpResponse.json({ date: '2026-12-07', slots: [] })),
    );
    openPage();
    await goToDateTime();
    expect(await screen.findByText('Ya no quedan horas libres este día.')).toBeVisible();
  });

  it('avisa si fallan las horas y deja reintentar', async () => {
    server.use(http.get(`${API}/availability`, () => errorResponse('INTERNAL_ERROR')));
    openPage();
    await goToDateTime();
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar las horas');

    server.use(http.get(`${API}/availability`, () => HttpResponse.json(slotsFor('2026-12-07'))));
    await clickButton('Reintentar');
    expect(await screen.findByRole('radio', { name: '10:30 a. m.' })).toBeVisible();
  });

  it('si el enlace caduca a mitad del flujo muestra la pantalla E1', async () => {
    openPage();
    await goToServices();
    server.use(
      http.get(`${API}/session`, () => errorResponse('TOKEN_EXPIRED')),
      http.get(`${API}/availability/days`, () => errorResponse('TOKEN_EXPIRED')),
    );
    await choose(/^Corte y barba/);
    await clickButton('Continuar');
    expect(await screen.findByRole('heading', { name: 'Este enlace ya caducó' })).toBeVisible();
  });
});

describe('paso 4: confirmar', () => {
  // Guarda lo que recibe POST /bookings y responde lo que diga cada prueba
  function captureBookings(respond: () => Response | Promise<Response>) {
    const requests: { key: string | null; body: CreateBookingBody }[] = [];
    server.use(
      http.post<never, CreateBookingBody>(`${API}/bookings`, async ({ request }) => {
        requests.push({
          key: request.headers.get('Idempotency-Key'),
          body: await request.json(),
        });
        return respond();
      }),
    );
    return requests;
  }

  it('muestra el resumen y confirma con el nombre editado', async () => {
    const requests = captureBookings(() => HttpResponse.json({ booking }, { status: 201 }));
    openPage();
    await goToReview();
    expect(screen.getByText('Lunes 7 de diciembre')).toBeVisible();
    expect(screen.getByText('Corte y barba · 1 h 15 min')).toBeVisible();
    expect(screen.getByText('$65.000')).toBeVisible();

    const name = screen.getByRole('textbox', { name: 'A nombre de' });
    expect(name).toHaveValue('Andrés');
    await user.clear(name);
    await user.type(name, 'A');
    expect(screen.getByRole('button', { name: 'Confirmar cita' })).toBeDisabled();
    await user.type(name, 'na');
    await clickButton('Confirmar cita');

    expect(await screen.findByRole('heading', { name: /¡Listo/ })).toBeVisible();
    expect(requests).toHaveLength(1);
    expect(requests[0]?.body).toEqual({
      barberId: barbers.items[0]?.id,
      serviceId: 'c0000000-0000-4000-8000-000000000002',
      start: '2026-12-07T15:30:00.000Z',
      customerName: 'Ana',
    });
  });

  it('una doble pulsación envía una sola petición', async () => {
    const requests = captureBookings(async () => {
      await delay(50);
      return HttpResponse.json({ booking }, { status: 201 });
    });
    openPage();
    await goToReview();
    await user.dblClick(screen.getByRole('button', { name: 'Confirmar cita' }));
    expect(await screen.findByRole('heading', { name: '¡Listo, Andrés!' })).toBeVisible();
    expect(requests).toHaveLength(1);
  });

  it('con SLOT_TAKEN muestra la E2 y vuelve al paso 3 con horas nuevas', async () => {
    captureBookings(() => errorResponse('SLOT_TAKEN'));
    openPage();
    await goToReview();
    // A partir de ahora las 10:30 también están ocupadas
    server.use(
      http.get(`${API}/availability`, () => {
        const { date, slots } = slotsFor('2026-12-07');
        return HttpResponse.json({
          date,
          slots: slots.map((slot, index) => ({ ...slot, available: index === 2 })),
        });
      }),
    );
    await clickButton('Confirmar cita');
    expect(
      await screen.findByRole('heading', { name: 'Esa hora se acaba de ocupar' }),
    ).toBeVisible();

    await clickButton('Elegir otra hora');
    expect(await screen.findByRole('heading', { name: '¿Cuándo vienes?' })).toBeVisible();
    expect(screen.getByText('Mateo')).toBeVisible();
    expect(screen.getByText('Corte y barba · 1 h 15 min')).toBeVisible();
    expect(await screen.findByRole('radio', { name: '10:30 a. m., no disponible' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  });

  it('avisa en la misma pantalla si ya tiene demasiadas citas', async () => {
    captureBookings(() => errorResponse('BOOKING_LIMIT_REACHED'));
    openPage();
    await goToReview();
    await clickButton('Confirmar cita');
    expect(await screen.findByRole('alert')).toHaveTextContent('máximo de citas');
    expect(screen.getByRole('heading', { name: 'Revisa tu cita' })).toBeVisible();
  });

  it('"Reintentar" repite la petición con la misma clave', async () => {
    const requests = captureBookings(() => errorResponse('INTERNAL_ERROR'));
    openPage();
    await goToReview();
    await clickButton('Confirmar cita');
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos agendar tu cita');
    // Ningún reintento automático
    expect(requests).toHaveLength(1);

    await clickButton('Reintentar');
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(requests[1]?.key).toBe(requests[0]?.key);
  });

  it('si el enlace caduca al confirmar muestra la pantalla E1', async () => {
    captureBookings(() => errorResponse('TOKEN_EXPIRED'));
    openPage();
    await goToReview();
    server.use(http.get(`${API}/session`, () => errorResponse('TOKEN_EXPIRED')));
    await clickButton('Confirmar cita');
    expect(await screen.findByRole('heading', { name: 'Este enlace ya caducó' })).toBeVisible();
  });
});

describe('navegación', () => {
  it('el botón "atrás" vuelve al paso anterior con lo elegido', async () => {
    const router = openPage();
    await goToReview();
    expect(router.state.location.search).toBe('?paso=4');

    await router.navigate(-1);
    expect(await screen.findByRole('heading', { name: '¿Cuándo vienes?' })).toBeVisible();
    expect(await screen.findByRole('radio', { name: '10:30 a. m.' })).toBeChecked();
  });

  it('sin nada elegido no se puede saltar a un paso posterior', async () => {
    openPage('/r/token-de-prueba?paso=4');
    expect(await screen.findByRole('heading', { name: 'Elige tu servicio' })).toBeVisible();
  });

  it('no guarda nada en el navegador', async () => {
    openPage();
    await goToReview();
    expect(localStorage).toHaveLength(0);
    expect(sessionStorage).toHaveLength(0);
    expect(within(document.body).queryByText(/token-de-prueba/)).toBeNull();
  });
});
