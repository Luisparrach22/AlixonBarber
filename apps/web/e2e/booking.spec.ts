import { expect, test } from '@playwright/test';
import { bookAsAdmin, expireLinks, newPhone, requestLink, waitForMessage } from './api';
import { chooseBarberAndService, chooseTime, expectAccessible, expectScreen } from './pages';

test('reserva completa, del mensaje de WhatsApp a la confirmación', async ({ page, request }) => {
  // Lo que bloquea la CSP no sale en la consola de la página, pero sí como evento
  const cspErrors: string[] = [];
  await page.exposeFunction('saveCspError', (error: string) => cspErrors.push(error));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      Object(window).saveCspError(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
  const waId = newPhone();
  await page.goto(await requestLink(request, waId));

  await expectScreen(page, 'Elige tu barbero');
  await expectAccessible(page);
  await page.getByRole('radio', { name: 'Bruno' }).check();
  await page.getByRole('button', { name: 'Agendar cita' }).click();

  await expectScreen(page, 'Elige tu servicio');
  await page.getByRole('radio', { name: /^Corte,/ }).check();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expectScreen(page, '¿Cuándo vienes?');
  const { time } = await chooseTime(page);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Continuar' }).click();

  await expectScreen(page, 'Revisa tu cita');
  await expect(page.getByLabel('A nombre de')).toHaveValue('Andrés');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar cita' }).click();

  await expectScreen(page, '¡Listo, Andrés!');
  await expect(page.getByText(time)).toBeVisible();
  await expectAccessible(page);

  const confirmation = await waitForMessage(request, waId, '¡Cita confirmada, Andrés!');
  expect(confirmation).toContain('Corte con Bruno');
  expect(confirmation).toContain(`a las ${time}`);

  // Al volver a abrir el enlace se ve la cita, no el formulario
  await page.reload();
  await expectScreen(page, '¡Listo, Andrés!');
  expect(cspErrors).toEqual([]);
});

test('si otra persona ocupa la hora, se puede elegir otra', async ({ page, request }) => {
  await page.goto(await requestLink(request, newPhone()));
  await chooseBarberAndService(page);
  const { time, ...appointment } = await chooseTime(page);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expectScreen(page, 'Revisa tu cita');

  await bookAsAdmin(request, appointment);
  await page.getByRole('button', { name: 'Confirmar cita' }).click();

  await expectScreen(page, 'Esa hora se acaba de ocupar');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Elegir otra hora' }).click();

  // Se conservan el barbero y el servicio
  await expectScreen(page, '¿Cuándo vienes?');
  await expect(page.getByText('Bruno')).toBeVisible();
  await expect(page.getByText(/^Corte ·/)).toBeVisible();
  const other = await chooseTime(page);
  expect(other.time).not.toBe(time);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expectScreen(page, '¡Listo, Andrés!');
});

test('un enlace caducado ofrece pedir otro', async ({ page, request }) => {
  const waId = newPhone();
  const link = await requestLink(request, waId);
  await expireLinks(request, waId);

  await page.goto(link);

  await expectScreen(page, 'Este enlace ya caducó');
  await expect(page.getByRole('link', { name: 'Pedir nuevo enlace' })).toBeVisible();
  await expectAccessible(page);
});

test('sin enlace se explica cómo reservar', async ({ page }) => {
  await page.goto('/');

  await expectScreen(page, 'Para reservar, escríbenos por WhatsApp');
  await expectAccessible(page);
});
