import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_API,
  adminBarbers,
  adminServices,
  mockAdminApi,
  settings,
  workingRanges,
} from '../../test/admin-server';
import { openPage } from '../../test/open-page';
import { errorResponse, server } from '../../test/server';

const user = userEvent.setup();
const mateo = adminBarbers[0]!;
const corte = adminServices[0]!;

// Lo que se ha enviado a la API
let sent: { method: string; path: string; body: unknown }[];

function capture(method: 'post' | 'patch' | 'put', path: string, response: object) {
  server.use(
    http[method](`${ADMIN_API}${path}`, async ({ request }) => {
      sent.push({ method, path, body: await request.json() });
      return HttpResponse.json(response);
    }),
  );
}

beforeEach(() => {
  sent = [];
  mockAdminApi();
});

const clickButton = async (name: string) => user.click(await screen.findByRole('button', { name }));

async function fill(label: string, value: string) {
  const field = await screen.findByLabelText(label);
  await user.clear(field);
  await user.type(field, value);
}

describe('equipo', () => {
  it('muestra el horario de cada barbero y permite desactivarlo', async () => {
    capture('patch', '/barbers/:id', { ...mateo, isActive: false });
    openPage('/admin/equipo');

    expect(await screen.findByRole('switch', { name: 'Santi activo' })).not.toBeChecked();
    await waitFor(() => expect(screen.getAllByText('Lun a Vie · 09:00 – 19:00')).toHaveLength(3));
    await user.click(screen.getByRole('switch', { name: 'Mateo activo' }));

    expect(sent).toEqual([{ method: 'patch', path: '/barbers/:id', body: { isActive: false } }]);
  });

  it('avisa si no se pudo cambiar', async () => {
    server.use(http.patch(`${ADMIN_API}/services/:id`, () => HttpResponse.error()));
    openPage('/admin/equipo');
    await user.click(await screen.findByRole('switch', { name: 'Corte activo' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByRole('switch', { name: 'Corte activo' })).toBeChecked();
  });
});

describe('barbero', () => {
  const url = `/admin/equipo/barberos/${mateo.id}`;

  it('crea uno al final de la lista y abre su ficha', async () => {
    capture('post', '/barbers', mateo);
    const router = openPage('/admin/equipo/barberos/nuevo');
    await fill('Nombre', 'Nicolás');
    await clickButton('Crear barbero');

    expect(await screen.findByRole('heading', { name: 'Mateo' })).toBeVisible();
    expect(router.state.location.pathname).toBe(url);
    expect(sent[0]?.body).toEqual({ name: 'Nicolás', photoUrl: null, displayOrder: 4 });
  });

  it('guarda un horario con turno partido y días cerrados', async () => {
    capture('put', '/barbers/:id/working-hours', { ranges: [] });
    openPage(url);
    await clickButton('Quitar tramo 1 del lunes');
    await clickButton('Añadir tramo el martes');
    await clickButton('Guardar horario');

    expect(await screen.findByText('Cambios guardados.')).toBeVisible();
    expect(sent[0]?.body).toEqual({
      ranges: [...workingRanges.slice(1), { weekday: 2, startMinute: 1200, endMinute: 1440 }],
    });
  });

  it('explica si los tramos se solapan', async () => {
    server.use(
      http.put(`${ADMIN_API}/barbers/:id/working-hours`, () =>
        errorResponse('WORKING_HOURS_OVERLAP'),
      ),
    );
    openPage(url);
    await clickButton('Guardar horario');
    expect(await screen.findByRole('alert')).toHaveTextContent('se solapan');
  });

  it('añade una ausencia de días enteros en la hora del negocio', async () => {
    capture('post', '/time-off', {
      id: 'f0000000-0000-4000-8000-000000000001',
      barberId: mateo.id,
      startsAt: '2027-02-01T05:00:00.000Z',
      endsAt: '2027-02-04T05:00:00.000Z',
      reason: 'Vacaciones',
    });
    openPage(url);
    await fill('Desde', '2027-02-01');
    await fill('Hasta', '2027-02-03');
    await fill('Motivo (opcional)', 'Vacaciones');
    await clickButton('Añadir');

    expect(await screen.findByText('Cambios guardados.')).toBeVisible();
    // Hasta el final del día 3
    expect(sent[0]?.body).toEqual({
      barberId: mateo.id,
      startsAt: '2027-02-01T05:00:00.000Z',
      endsAt: '2027-02-04T05:00:00.000Z',
      reason: 'Vacaciones',
    });
  });

  it('solo muestra sus ausencias y permite borrarlas', async () => {
    const timeOff = {
      id: 'f0000000-0000-4000-8000-000000000001',
      barberId: mateo.id,
      startsAt: '2027-02-01T05:00:00.000Z',
      endsAt: '2027-02-04T05:00:00.000Z',
      reason: 'Vacaciones',
    };
    let items = [
      timeOff,
      { ...timeOff, id: adminBarbers[1]!.id, barberId: null, reason: 'Festivo' },
    ];
    server.use(
      http.get(`${ADMIN_API}/time-off`, () => HttpResponse.json({ items })),
      http.delete(`${ADMIN_API}/time-off/:id`, ({ params }) => {
        items = items.filter((item) => item.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    openPage(url);

    expect(await screen.findByText('lunes 1 de febrero al miércoles 3 de febrero')).toBeVisible();
    expect(screen.queryByText('Festivo')).not.toBeInTheDocument();
    await clickButton('Borrar: lunes 1 de febrero al miércoles 3 de febrero');
    expect(await screen.findByText('Nada previsto.')).toBeVisible();
  });
});

describe('servicio', () => {
  it('crea un servicio con el precio en pesos enteros', async () => {
    capture('post', '/services', corte);
    const router = openPage('/admin/equipo/servicios/nuevo');
    await fill('Nombre', 'Cejas');
    await fill('Duración en minutos', '15');
    await fill('Precio en pesos', '12.000');
    expect(screen.getByText(/^Se verá como/)).toHaveTextContent('$12.000');
    await clickButton('Crear servicio');

    expect(await screen.findByRole('heading', { name: 'Equipo' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/admin/equipo');
    expect(sent[0]?.body).toEqual({
      name: 'Cejas',
      description: '',
      durationMinutes: 15,
      priceCop: 12000,
      displayOrder: 4,
    });
  });

  it('explica si el nombre ya existe', async () => {
    server.use(http.patch(`${ADMIN_API}/services/:id`, () => errorResponse('SERVICE_NAME_TAKEN')));
    openPage(`/admin/equipo/servicios/${corte.id}`);
    await fill('Nombre', 'Barba');
    await clickButton('Guardar');
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un servicio con ese nombre');
  });
});

describe('ajustes', () => {
  it('guarda los datos del negocio y las reglas de reserva', async () => {
    capture('patch', '/settings', settings);
    openPage('/admin/ajustes');
    await fill('Teléfono de WhatsApp', '320 000 1122');
    await fill('Días que se pueden reservar', '21');
    await clickButton('Guardar ajustes');

    expect(await screen.findByText('Cambios guardados.')).toBeVisible();
    expect(sent[0]?.body).toEqual({
      ...settings,
      whatsappNumber: '573200001122',
      horizonDays: 21,
    });
  });

  it('no deja guardar valores fuera de los límites', async () => {
    openPage('/admin/ajustes');
    await fill('Días que se pueden reservar', '200');
    expect(screen.getByRole('button', { name: 'Guardar ajustes' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('algún valor que no es válido');
  });

  it('añade un cierre de todo el local por horas', async () => {
    capture('post', '/time-off', {});
    openPage('/admin/ajustes');
    await fill('Desde', '2027-02-01');
    await user.click(screen.getByLabelText('Todo el día'));
    const form = within(screen.getByLabelText('Desde').closest('form')!);
    await user.click(form.getByRole('button', { name: 'Añadir' }));

    await screen.findByRole('alert');
    expect(sent[0]?.body).toEqual({
      barberId: null,
      startsAt: '2027-02-01T14:00:00.000Z',
      endsAt: '2027-02-01T18:00:00.000Z',
    });
  });
});
