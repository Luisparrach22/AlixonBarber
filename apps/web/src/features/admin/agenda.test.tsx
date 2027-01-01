import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_API,
  adminBarbers,
  appointment,
  appointmentDetail,
  mockAdminApi,
} from '../../test/admin-server';
import { openPage } from '../../test/open-page';
import { errorResponse, server } from '../../test/server';

const user = userEvent.setup();
const [, bruno, santi] = adminBarbers;

beforeEach(mockAdminApi);

function mockDay(items: ReturnType<typeof appointment>[]) {
  server.use(
    http.get(`${ADMIN_API}/appointments`, () => HttpResponse.json({ items, nextCursor: null })),
  );
}

const id = (number: number) => `d0000000-0000-4000-8000-00000000000${number}`;

describe('agenda', () => {
  it('muestra las citas del día en la hora del negocio y resume el día', async () => {
    mockDay([
      appointment(),
      appointment({
        id: id(2),
        status: 'COMPLETED',
        customer: { name: 'Carlos', waId: '573001111111' },
      }),
      appointment({
        id: id(3),
        status: 'CANCELLED',
        start: '2026-12-07T19:00:00.000Z',
        customer: { name: 'Juan', waId: '573002222222' },
      }),
    ]);
    openPage('/admin?fecha=2026-12-07');

    const row = await screen.findByRole('link', { name: /Andrés Gómez/ });
    expect(row).toHaveTextContent('10:30a. m.Andrés GómezCorte y barba · MateoConfirmada');
    expect(row).toHaveAttribute('href', `/admin/citas/${id(1)}`);
    expect(screen.getByText('Lunes 7 de diciembre')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Tarde' })).toBeVisible();
    // La cancelada no cuenta
    expect(screen.getByText('Citas').nextSibling).toHaveTextContent('2');
    expect(screen.getByText('Completadas').nextSibling).toHaveTextContent('1');
    expect(screen.getByText('Previsto').nextSibling).toHaveTextContent('$130.000');
  });

  it('filtra por barbero, incluidos los desactivados que tienen citas ese día', async () => {
    mockDay([
      appointment(),
      appointment({
        id: id(2),
        barber: { id: santi!.id, name: 'Santi' },
        customer: { name: 'Carlos', waId: '573001111111' },
      }),
    ]);
    const router = openPage('/admin?fecha=2026-12-07');

    await user.click(await screen.findByRole('radio', { name: 'Santi' }));
    expect(screen.queryByText('Andrés Gómez')).not.toBeInTheDocument();
    expect(screen.getByText('Carlos')).toBeVisible();
    expect(router.state.location.search).toBe(`?fecha=2026-12-07&barbero=${santi!.id}`);

    await user.click(screen.getByRole('radio', { name: 'Bruno' }));
    expect(screen.getByText('No hay citas este día.')).toBeVisible();
    expect(router.state.location.search).toContain(bruno!.id);
  });

  it('permite cambiar de día y de semana', async () => {
    const router = openPage('/admin?fecha=2026-12-07');

    await user.click(await screen.findByRole('radio', { name: 'miércoles 9 de diciembre' }));
    expect(router.state.location.search).toBe('?fecha=2026-12-09');
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(router.state.location.search).toBe('?fecha=2026-12-16');
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(router.state.location.search).toBe('?fecha=2026-12-09');
  });

  it('con una fecha mal escrita muestra el día de hoy', async () => {
    openPage('/admin?fecha=2026-13-45');
    expect(await screen.findByText(/ · Hoy$/)).toBeVisible();
  });

  it('si falla la carga permite reintentar', async () => {
    server.use(http.get(`${ADMIN_API}/appointments`, () => HttpResponse.error()));
    openPage('/admin?fecha=2026-12-07');
    expect(await screen.findByText('No pudimos cargar las citas.')).toBeVisible();

    mockDay([appointment()]);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Andrés Gómez')).toBeVisible();
  });
});

describe('detalle de cita', () => {
  const openDetail = () => openPage(`/admin/citas/${id(1)}`);

  it('muestra los datos y vuelve al día de la cita', async () => {
    openDetail();

    expect(await screen.findByText('Andrés Gómez')).toBeVisible();
    expect(screen.getByText('Reservada por WhatsApp · sábado 5 de diciembre')).toBeVisible();
    expect(screen.getByText('+57 300 123 4567')).toBeVisible();
    expect(screen.getByText('Citas anteriores').nextSibling).toHaveTextContent('6');
    expect(screen.getByRole('link', { name: 'Escribir al cliente' })).toHaveAttribute(
      'href',
      'https://wa.me/573001234567',
    );
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Agenda' })).toHaveAttribute(
      'href',
      '/admin?fecha=2026-12-07',
    );
  });

  it('marca como completada una cita que ya empezó', async () => {
    openDetail();
    const button = await screen.findByRole('button', { name: 'Marcar como completada' });
    server.use(
      http.get(`${ADMIN_API}/appointments/:id`, () =>
        HttpResponse.json(appointmentDetail({ status: 'COMPLETED' })),
      ),
    );
    await user.click(button);

    expect(await screen.findByText('Completada')).toBeVisible();
    // Es un estado final: solo queda escribir al cliente
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('una cita futura solo se puede cancelar', async () => {
    server.use(
      http.get(`${ADMIN_API}/appointments/:id`, () =>
        HttpResponse.json(appointmentDetail({ start: '2999-01-04T15:00:00.000Z' })),
      ),
    );
    openDetail();

    expect(await screen.findByRole('button', { name: 'Cancelar cita' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Marcar como completada' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'No se presentó' })).toBeNull();
  });

  it('antes de cancelar avisa de que el cliente no recibe nada y pide confirmación', async () => {
    let body: unknown;
    openDetail();
    await user.click(await screen.findByRole('button', { name: 'Cancelar cita' }));
    expect(screen.getByText(/El cliente no recibe ningún WhatsApp/)).toBeVisible();

    // Volver no cancela nada
    await user.click(screen.getByRole('button', { name: 'Volver' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar cita' }));
    await user.type(screen.getByLabelText('Motivo (opcional)'), 'Viaje');
    server.use(
      http.patch(`${ADMIN_API}/appointments/:id/status`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(appointmentDetail({ status: 'CANCELLED', cancelReason: 'Viaje' }));
      }),
      http.get(`${ADMIN_API}/appointments/:id`, () =>
        HttpResponse.json(appointmentDetail({ status: 'CANCELLED', cancelReason: 'Viaje' })),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar la cita' }));

    expect(await screen.findByText('Cancelada')).toBeVisible();
    expect(screen.getByText('Viaje')).toBeVisible();
    expect(body).toEqual({ status: 'CANCELLED', cancelReason: 'Viaje' });
  });

  it('explica si otro dispositivo ya cambió la cita', async () => {
    server.use(
      http.patch(`${ADMIN_API}/appointments/:id/status`, () =>
        errorResponse('INVALID_STATUS_TRANSITION'),
      ),
    );
    openDetail();
    await user.click(await screen.findByRole('button', { name: 'No se presentó' }));
    await user.click(screen.getByRole('button', { name: 'Sí, no se presentó' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta cita ya no admite ese cambio.',
    );
  });
});
