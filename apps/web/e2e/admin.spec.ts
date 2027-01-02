import { expect, type Page, test } from '@playwright/test';
import { addDays, formatLongDay, toLocalDate } from '../src/lib/format';
import { apiEnv, getAccessToken, moveToPast, newPhone, requestLink } from './api';
import { chooseBarberAndService, chooseTime, expectAccessible, expectScreen } from './pages';

const TIMEZONE = 'America/Bogota';

// Abre el panel con la sesión ya iniciada
async function openPanel(page: Page, path: string) {
  const token = await getAccessToken(page.request);
  await page.addInitScript((value) => sessionStorage.setItem('admin-access-token', value), token);
  await page.goto(path);
}

async function expectSaved(page: Page, button: string) {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();
}

test('la sesión sigue al recargar, no se ve desde JavaScript y se puede cerrar', async ({
  page,
}) => {
  await page.goto('/admin/equipo');
  await expectScreen(page, 'Panel del dueño');
  await expectAccessible(page);
  await page.getByLabel('Correo electrónico').fill(apiEnv.SEED_ADMIN_EMAIL);
  await page.getByLabel('Contraseña').fill(apiEnv.SEED_ADMIN_PASSWORD);
  await page.keyboard.press('Enter');

  // Se ve la página que se había pedido
  await expectScreen(page, 'Equipo');
  const cookies = await page.context().cookies();
  expect(cookies).toMatchObject([{ name: 'admin_session', httpOnly: true, sameSite: 'Strict' }]);
  const visible = await page.evaluate(
    () => document.cookie + JSON.stringify({ ...sessionStorage, ...localStorage }),
  );
  expect(visible).not.toContain(cookies[0]?.value);

  // Sin el token de acceso, la cookie basta para seguir dentro
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expectScreen(page, 'Equipo');

  await page.getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expectScreen(page, 'Panel del dueño');
  await page.goto('/admin');
  await expectScreen(page, 'Panel del dueño');
});

test('una reserva de la web llega a la agenda, se completa y sale en los informes', async ({
  page,
  request,
}) => {
  const customer = `Ana ${newPhone()}`;
  await page.goto(await requestLink(request, newPhone()));
  await chooseBarberAndService(page);
  const { start } = await chooseTime(page);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('A nombre de').fill(customer);
  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expectScreen(page, /^¡Listo/);

  await openPanel(page, `/admin?fecha=${toLocalDate(start, TIMEZONE)}`);
  const appointment = page.getByRole('link', { name: customer });
  await expect(appointment).toContainText('Corte · Bruno');
  await expectAccessible(page);
  await appointment.click();

  // Todavía no ha empezado: solo se puede cancelar
  await expectScreen(page, 'Cita');
  await expect(page.getByRole('button', { name: 'Cancelar cita' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Marcar como completada' })).toBeHidden();
  await expectAccessible(page);

  const newStart = await moveToPast(request, page.url().split('/').at(-1) ?? '');
  await page.reload();
  await expect(page.getByRole('button', { name: 'No se presentó' })).toBeVisible();
  await page.getByRole('button', { name: 'Marcar como completada' }).click();
  await expect(page.getByText('Completada', { exact: true })).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);

  await page.getByRole('link', { name: 'Informes' }).click();
  await page.getByRole('radio', { name: 'Personalizado' }).check();
  const day = toLocalDate(newStart, TIMEZONE);
  await page.getByLabel('Desde').fill(day);
  await page.getByLabel('Hasta').fill(day);
  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Bruno' });
  await expect(row).toContainText(/[1-9]\d* citas?\$\d+\.000/);
  await expectAccessible(page);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar a Excel' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`citas_${day}_${day}.xlsx`);
});

test('una cita a mano ocupa su hora en la web y al cancelarla queda libre', async ({
  page,
  context,
  request,
}) => {
  const link = await requestLink(request, newPhone());
  await page.goto(link);
  await chooseBarberAndService(page);
  const { time, start } = await chooseTime(page);
  await page.getByRole('button', { name: 'Continuar' }).click();

  const panel = await context.newPage();
  await openPanel(panel, `/admin/citas/nueva?fecha=${toLocalDate(start, TIMEZONE)}`);
  await panel.getByLabel('Servicio').selectOption('Corte · 1 h');
  await panel.getByLabel('Barbero').selectOption('Bruno');
  await panel.getByRole('radio', { name: time, exact: true }).check();
  await panel.getByLabel('Nombre del cliente').fill('Carlos Ruiz');
  await panel.getByLabel('Teléfono').fill(newPhone());
  await expectAccessible(panel);
  await panel.getByRole('button', { name: 'Crear cita' }).click();
  await expectScreen(panel, 'Cita');

  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expectScreen(page, 'Esa hora se acaba de ocupar');
  await page.getByRole('button', { name: 'Elegir otra hora' }).click();
  const other = await chooseTime(page);
  expect(other.start).not.toBe(start);
  await expect(page.getByRole('radio', { name: `${time}, no disponible` })).toBeDisabled();

  await panel.getByRole('button', { name: 'Cancelar cita' }).click();
  await expect(panel.getByText('El cliente no recibe ningún WhatsApp')).toBeVisible();
  await expectAccessible(panel);
  await panel.getByRole('button', { name: 'Sí, cancelar la cita' }).click();
  await expect(panel.getByText('Cancelada', { exact: true })).toBeVisible();

  await page.goto(link);
  await chooseBarberAndService(page);
  expect((await chooseTime(page)).start).toBe(start);
});

test('los cambios del equipo y los ajustes se ven en la web de reservas', async ({
  page,
  context,
  browser,
  request,
}) => {
  // Nombres distintos en cada navegador: todos comparten la base de datos
  const barber = `Nico ${newPhone()}`;
  const service = `Cejas ${newPhone()}`;
  const today = toLocalDate(new Date().toISOString(), TIMEZONE);
  const panel = await context.newPage();

  // Un barbero que trabaja todos los días
  await openPanel(panel, '/admin/equipo/barberos/nuevo');
  await panel.getByLabel('Nombre').fill(barber);
  await panel.getByRole('button', { name: 'Crear barbero' }).click();
  await expectScreen(panel, barber);
  for (const button of await panel.getByRole('button', { name: /^Añadir tramo/ }).all()) {
    await button.click();
  }
  await expectSaved(panel, 'Guardar horario');

  await panel.goto('/admin/equipo/servicios/nuevo');
  await panel.getByLabel('Nombre').fill(service);
  await panel.getByLabel('Duración en minutos').fill('30');
  await panel.getByLabel('Precio en pesos').fill('12.000');
  await panel.getByRole('button', { name: 'Crear servicio' }).click();
  await expectScreen(panel, 'Equipo');

  const link = await requestLink(request, newPhone());
  const dayChips = page.getByRole('radiogroup', { name: 'Día' }).getByRole('radio');
  const dayChip = (date: string) => page.getByRole('radio', { name: formatLongDay(date) });
  async function openDays() {
    await page.goto(link);
    await chooseBarberAndService(page, barber, service);
    await expect(dayChips.first()).toBeVisible();
  }

  await openDays();
  const numberOfDays = await dayChips.count();
  // El último día que se ofrece ahora, y el que se ofrecerá al ampliar los ajustes
  const lastDay = addDays(today, numberOfDays - 1);
  const newDay = addDays(today, numberOfDays);
  await expect(dayChip(lastDay)).toBeEnabled();

  // Una ausencia del barbero
  await panel.getByRole('link', { name: barber }).click();
  await panel.getByLabel('Desde', { exact: true }).fill(lastDay);
  await expectSaved(panel, 'Añadir');

  // Un día más para reservar, con el local cerrado
  await panel.getByRole('link', { name: 'Ajustes' }).click();
  await panel.getByLabel('Días que se pueden reservar').fill(String(numberOfDays));
  await expectSaved(panel, 'Guardar ajustes');
  await panel.reload();
  await panel.getByLabel('Desde', { exact: true }).fill(newDay);
  await expectSaved(panel, 'Añadir');

  await openDays();
  await expect(dayChips).toHaveCount(numberOfDays + 1);
  await expect(dayChip(lastDay)).toBeDisabled();
  await expect(dayChip(newDay)).toBeDisabled();
  await expect(dayChip(addDays(lastDay, -1))).toBeEnabled();

  // Al borrarlos, los dos días vuelven a estar libres
  await panel.getByRole('button', { name: `Borrar: ${formatLongDay(newDay)}` }).click();
  await expect(panel.getByText(formatLongDay(newDay))).toBeHidden();
  await openDays();
  await expect(dayChip(newDay)).toBeEnabled();

  // Lo que se desactiva deja de verse
  await panel.getByRole('link', { name: 'Equipo' }).click();
  for (const name of [barber, service]) {
    await panel.getByRole('switch', { name: `${name} activo` }).click();
    await expect(panel.getByRole('switch', { name: `${name} activo` })).not.toBeChecked();
  }
  // Con otro navegador, porque la web guarda las listas durante un minuto
  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await otherPage.goto(link);
  await expect(otherPage.getByRole('radio', { name: 'Bruno' })).toBeVisible();
  await expect(otherPage.getByRole('radio', { name: barber })).toBeHidden();
  await otherPage.getByRole('radio', { name: 'Bruno' }).check();
  await otherPage.getByRole('button', { name: 'Agendar cita' }).click();
  await expect(otherPage.getByRole('radio', { name: /^Corte,/ })).toBeVisible();
  await expect(otherPage.getByRole('radio', { name: new RegExp(service) })).toBeHidden();
  await otherContext.close();
});

// La agenda, el detalle, la cita a mano y los informes se revisan en sus pruebas
for (const { path, title } of [
  { path: '/admin/equipo', title: 'Equipo' },
  { path: '/admin/equipo/barberos/b0000000-0000-4000-8000-000000000001', title: 'Mateo' },
  { path: '/admin/equipo/servicios/c0000000-0000-4000-8000-000000000001', title: 'Corte' },
  { path: '/admin/ajustes', title: 'Ajustes' },
]) {
  test(`accesibilidad de ${path}`, async ({ page }) => {
    await openPanel(page, path);
    await expectScreen(page, title);
    await expect(page.getByText('Cargando…')).toHaveCount(0);
    await expectAccessible(page);
  });
}
