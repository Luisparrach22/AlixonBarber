import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { beforeEach, expect, it } from 'vitest';
import { addDays, toLocalDate } from '../../lib/format';
import {
  ADMIN_API,
  adminBarbers,
  adminServices,
  appointmentDetail,
  mockAdminApi,
} from '../../test/admin-server';
import { openPage } from '../../test/open-page';
import { errorResponse, server } from '../../test/server';

const user = userEvent.setup();
// Dentro del horizonte de reserva
const date = addDays(toLocalDate(new Date().toISOString(), 'America/Bogota'), 3);

beforeEach(mockAdminApi);

async function fillForm() {
  await screen.findByRole('option', { name: /^Corte ·/ });
  await user.selectOptions(screen.getByLabelText('Servicio'), 'Corte · 1 h');
  await user.selectOptions(screen.getByLabelText('Barbero'), 'Mateo');
  await user.click(await screen.findByRole('radio', { name: '10:30 a. m.' }));
  await user.type(screen.getByLabelText('Nombre del cliente'), 'Carlos Ruiz');
  await user.type(screen.getByLabelText('Teléfono'), '310 555 0000');
}

it('crea la cita con el teléfono completo y muestra su detalle', async () => {
  let body: unknown;
  server.use(
    http.post(`${ADMIN_API}/appointments`, async ({ request }) => {
      body = await request.json();
      return HttpResponse.json(appointmentDetail(), { status: 201 });
    }),
  );
  const router = openPage(`/admin/citas/nueva?fecha=${date}`);
  await fillForm();
  await user.click(screen.getByRole('button', { name: 'Crear cita' }));

  expect(await screen.findByRole('heading', { name: 'Cita' })).toBeVisible();
  expect(router.state.location.pathname).toBe(`/admin/citas/${appointmentDetail().id}`);
  expect(body).toEqual({
    serviceId: adminServices[0]?.id,
    barberId: adminBarbers[0]?.id,
    start: `${date}T15:30:00.000Z`,
    customerName: 'Carlos Ruiz',
    customerWaId: '573105550000',
  });
});

it('solo ofrece lo activo y las horas libres', async () => {
  openPage(`/admin/citas/nueva?fecha=${date}`);
  await fillForm();

  expect(screen.queryByRole('option', { name: /Tinte/ })).toBeNull();
  expect(screen.queryByRole('option', { name: 'Santi' })).toBeNull();
  // Las 10:00 están ocupadas
  expect(screen.getAllByRole('radio')).toHaveLength(2);
});

it('sin todos los datos no se puede enviar', async () => {
  openPage(`/admin/citas/nueva?fecha=${date}`);
  await fillForm();
  const button = screen.getByRole('button', { name: 'Crear cita' });
  expect(button).toBeEnabled();

  // Al cambiar de barbero hay que volver a elegir la hora
  await user.selectOptions(screen.getByLabelText('Barbero'), 'Bruno');
  expect(button).toBeDisabled();
});

it('si la hora se ocupa, avisa y conserva los demás datos', async () => {
  const keys: (string | null)[] = [];
  server.use(
    http.post(`${ADMIN_API}/appointments`, ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'));
      return errorResponse('SLOT_TAKEN');
    }),
  );
  openPage(`/admin/citas/nueva?fecha=${date}`);
  await fillForm();
  await user.click(screen.getByRole('button', { name: 'Crear cita' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Esa hora se acaba de ocupar');
  expect(screen.getByLabelText('Nombre del cliente')).toHaveValue('Carlos Ruiz');
  expect(screen.getByLabelText('Barbero')).toHaveValue(adminBarbers[0]?.id);
  expect(screen.getByRole('button', { name: 'Crear cita' })).toBeDisabled();

  await user.click(await screen.findByRole('radio', { name: '2:00 p. m.' }));
  await user.click(screen.getByRole('button', { name: 'Crear cita' }));
  await screen.findByRole('alert');
  // Otra hora es otra cita: la clave cambia
  expect(new Set(keys).size).toBe(2);
});

it('pulsar dos veces, o reintentar sin conexión, usa la misma clave', async () => {
  const keys: (string | null)[] = [];
  server.use(
    http.post(`${ADMIN_API}/appointments`, async ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'));
      await delay(20);
      return HttpResponse.error();
    }),
  );
  openPage(`/admin/citas/nueva?fecha=${date}`);
  await fillForm();
  const button = screen.getByRole('button', { name: 'Crear cita' });
  await user.dblClick(button);
  await screen.findByRole('alert');
  expect(keys).toHaveLength(1);

  await user.click(button);
  await screen.findByRole('alert');
  expect(new Set(keys).size).toBe(1);
});
