import { execFileSync } from 'node:child_process';
import { chromium, test } from '@playwright/test';
import { newPhone, requestLink, WEB_URL } from './api';

// Lighthouse CI sobre la raíz y el paso 1 de la reserva. Los mínimos están en lighthouserc.json.
test('la web cumple los mínimos de Lighthouse en móvil', async ({ request }) => {
  test.setTimeout(180_000);
  const link = await requestLink(request, newPhone());

  execFileSync('lhci', ['autorun', `--collect.url=${WEB_URL}/`, `--collect.url=${link}`], {
    env: { ...process.env, CHROME_PATH: chromium.executablePath() },
    stdio: 'inherit',
  });
});
