import type { Env } from '../config/env';
import type { Db } from '../infra/db';
import type { Clock } from '../lib/time';

// Lo que las rutas pasan a los servicios de dominio
export interface AppDeps {
  db: Db;
  clock: Clock;
}

export type AppEnv = Pick<
  Env,
  | 'NODE_ENV'
  | 'LOG_LEVEL'
  | 'PUBLIC_WEB_URL'
  | 'TOKEN_PEPPER'
  | 'JWT_ACCESS_SECRET'
  | 'WHATSAPP_APP_SECRET'
  | 'WHATSAPP_VERIFY_TOKEN'
>;
