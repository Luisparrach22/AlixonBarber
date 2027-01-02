import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ADMIN_API, adminBarbers, mockAdminApi, summary } from '../../test/admin-server';
import { openPage } from '../../test/open-page';
import { errorResponse, server } from '../../test/server';

const user = userEvent.setup();

// Lo que se ha pedido a la API, por ejemplo "from=2027-01-06&to=2027-01-06"
let requests: string[];

beforeEach(() => {
  requests = [];
  mockAdminApi();
  server.use(
    http.get(`${ADMIN_API}/reports/summary`, ({ request }) => {
      requests.push(new URL(request.url).searchParams.toString());
      return HttpResponse.json(summary);
    }),
  );
  // Las 22:00 del miércoles 6 de enero en Bogotá, que en UTC ya es día 7
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-07T03:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const figure = (label: string) => screen.getByText(label).parentElement;

function setDate(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

it('muestra las cifras de hoy y las citas de cada barbero', async () => {
  openPage('/admin/informes');

  expect(await screen.findByText('Ingresos')).toBeVisible();
  expect(screen.getByText('Miércoles 6 de enero')).toBeVisible();
  expect(figure('Ingresos')).toHaveTextContent('$155.000');
  expect(figure('Ticket medio')).toHaveTextContent('$51.667');
  expect(figure('Completadas')).toHaveTextContent('3');
  expect(figure('Canceladas')).toHaveTextContent('2');
  expect(figure('No presentadas')).toHaveTextContent('1');
  const [mateo, bruno] = within(screen.getByRole('main')).getAllByRole('listitem');
  expect(mateo).toHaveTextContent('Mateo2 citas$110.000');
  expect(bruno).toHaveTextContent('Bruno1 cita$45.000');
  expect(requests).toEqual(['from=2027-01-06&to=2027-01-06']);
});

it('cambia de periodo y filtra por barbero', async () => {
  openPage('/admin/informes');
  await user.click(await screen.findByRole('radio', { name: 'Semana' }));
  expect(await screen.findByText('Lunes 4 de enero al domingo 10 de enero')).toBeVisible();
  await user.click(screen.getByRole('radio', { name: 'Mes' }));
  await user.selectOptions(await screen.findByLabelText('Barbero'), 'Bruno');
  await screen.findByText('Ingresos');

  expect(requests).toEqual([
    'from=2027-01-06&to=2027-01-06',
    'from=2027-01-04&to=2027-01-10',
    'from=2027-01-01&to=2027-01-31',
    `from=2027-01-01&to=2027-01-31&barberId=${adminBarbers[1]?.id}`,
  ]);
});

it('explica las fechas desordenadas y el límite de la exportación', async () => {
  openPage('/admin/informes');
  await user.click(await screen.findByRole('radio', { name: 'Personalizado' }));

  setDate('Hasta', '2027-01-05');
  expect(screen.getByRole('alert')).toHaveTextContent('no puede ser anterior');
  expect(screen.queryByRole('button', { name: 'Exportar a Excel' })).toBeNull();

  // 367 días: se puede consultar, pero no exportar
  setDate('Hasta', '2028-01-07');
  expect(await screen.findByText('Ingresos')).toBeVisible();
  expect(screen.getByText(/366 días como máximo/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Exportar a Excel' })).toBeDisabled();

  setDate('Hasta', '2028-01-06');
  expect(screen.getByRole('button', { name: 'Exportar a Excel' })).toBeEnabled();
});

it('descarga el Excel del periodo', async () => {
  let query = '';
  server.use(
    http.get(`${ADMIN_API}/exports/appointments.xlsx`, ({ request }) => {
      query = new URL(request.url).searchParams.toString();
      return new HttpResponse('excel', {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        },
      });
    }),
  );
  // jsdom no sabe descargar archivos
  URL.createObjectURL = vi.fn(() => 'blob:excel');
  URL.revokeObjectURL = vi.fn();
  let fileName = '';
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    fileName = this.download;
  });
  openPage('/admin/informes');
  await user.click(await screen.findByRole('radio', { name: 'Mes' }));
  await user.click(screen.getByRole('button', { name: 'Exportar a Excel' }));

  await vi.waitFor(() => expect(fileName).toBe('citas_2027-01-01_2027-01-31.xlsx'));
  expect(query).toBe('from=2027-01-01&to=2027-01-31');
});

it('avisa si no se pudo exportar', async () => {
  server.use(
    http.get(`${ADMIN_API}/exports/appointments.xlsx`, () => errorResponse('RATE_LIMITED')),
  );
  openPage('/admin/informes');
  await user.click(await screen.findByRole('button', { name: 'Exportar a Excel' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos');
});

it('sin citas lo dice, y si falla ofrece reintentar', async () => {
  server.use(http.get(`${ADMIN_API}/reports/summary`, () => HttpResponse.error()));
  openPage('/admin/informes');
  const retry = await screen.findByRole('button', { name: 'Reintentar' }, { timeout: 5000 });

  server.use(
    http.get(`${ADMIN_API}/reports/summary`, () => HttpResponse.json({ ...summary, byBarber: [] })),
  );
  await user.click(retry);
  expect(await screen.findByText('No hay citas en este periodo.')).toBeVisible();
});
