import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

// Pasos y comprobaciones que comparten las pruebas

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    // El "a. m." de la tarjeta: axe no ve el degradado y toma la foto como fondo. Medido: 3,6:1 o más
    .exclude('.bg-dark .text-accent')
    .analyze();
  const important = violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => ({ id, elements: nodes.map(({ html }) => html) }));
  expect(important).toEqual([]);
}

export function expectScreen(page: Page, title: string | RegExp) {
  return expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

// Del paso 1 al 3. Por defecto, con Bruno y el servicio Corte
export async function chooseBarberAndService(page: Page, barber = 'Bruno', service = 'Corte') {
  await expectScreen(page, 'Elige tu barbero');
  await page.getByRole('radio', { name: barber }).check();
  await page.getByRole('button', { name: 'Agendar cita' }).click();
  await expectScreen(page, 'Elige tu servicio');
  await page.getByRole('radio', { name: new RegExp(`^${service},`) }).check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expectScreen(page, '¿Cuándo vienes?');
}

// Elige la primera hora libre del segundo día disponible y devuelve la cita elegida
export async function chooseTime(page: Page) {
  const hours = page.getByRole('radiogroup', { name: 'Hora' });
  const day = page.getByRole('radiogroup', { name: 'Día' }).locator('input:enabled').nth(1);
  // De "jueves 31 de diciembre" a "31"
  const dayNumber = (await day.getAttribute('aria-label'))?.match(/\d+/)?.[0] ?? '';
  const [response] = await Promise.all([
    page.waitForResponse((res) => {
      const { pathname, searchParams } = new URL(res.url());
      return (
        pathname.endsWith('/public/availability') &&
        Number(searchParams.get('date')?.slice(-2)) === Number(dayNumber)
      );
    }),
    day.check(),
  ]);
  const { slots }: { slots: { start: string; available: boolean }[] } = await response.json();
  const freeSlots = slots.filter(({ available }) => available);
  const query = new URL(response.url()).searchParams;

  await expect(hours.locator('input:enabled')).toHaveCount(freeSlots.length);
  const slot = hours.locator('input:enabled').first();
  await slot.check();
  return {
    time: (await slot.getAttribute('aria-label')) ?? '',
    barberId: query.get('barberId') ?? '',
    serviceId: query.get('serviceId') ?? '',
    start: freeSlots[0]?.start ?? '',
  };
}
