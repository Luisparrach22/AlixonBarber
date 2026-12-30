import { z } from 'zod';

const requiredText = z.string().min(1);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().min(1).max(65535),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  PUBLIC_WEB_URL: z.url({ protocol: /^https?$/ }),
  ADMIN_ALLOWED_ORIGINS: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(64),
  JWT_REFRESH_SECRET: z.string().min(64),
  TOKEN_PEPPER: z.string().min(32),
  WHATSAPP_PHONE_NUMBER_ID: requiredText,
  WHATSAPP_ACCESS_TOKEN: requiredText,
  WHATSAPP_APP_SECRET: requiredText,
  WHATSAPP_VERIFY_TOKEN: requiredText,
  WHATSAPP_GRAPH_VERSION: requiredText,
  WHATSAPP_DRIVER: z.enum(['meta', 'fake']),
  OUTBOX_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  SENTRY_DSN: z.url().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  // Una variable vacía en .env cuenta como no definida
  const values = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(values);

  if (!result.success) {
    // Se nombran las variables, pero nunca se muestran sus valores
    const lines = result.error.issues.map((issue) => {
      const name = String(issue.path[0]);
      return values[name] === undefined ? `- ${name}: falta` : `- ${name}: valor no válido`;
    });
    throw new Error(`Variables de entorno incorrectas:\n${lines.join('\n')}`);
  }

  return result.data;
}
