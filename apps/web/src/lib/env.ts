import { z } from 'zod';

// Sin esto Zod prueba a usar eval, que la CSP bloquea (SEC-51 y SEC-61)
z.config({ jitless: true });

// Variables VITE_ del archivo .env de la raíz
export const env = z
  .object({
    VITE_API_URL: z.string().min(1).default('/api/v1'),
    VITE_WHATSAPP_NUMBER: z.string().regex(/^\d{8,15}$/),
    // Vacía hasta que se publique la política: entonces no se muestra el enlace
    VITE_PRIVACY_URL: z.union([z.url(), z.literal('')]).default(''),
  })
  .parse(import.meta.env);
