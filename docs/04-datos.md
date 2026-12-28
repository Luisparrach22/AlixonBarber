# 04 · Modelo de datos (PostgreSQL)

## 1. Convenciones

- Identificadores: `uuid` (generado por la BD con `gen_random_uuid()`).
- Fechas y horas: `timestamptz` en **UTC**. Horarios semanales: minutos desde medianoche (`int`), en hora local del negocio.
- Dinero: `int` en COP.
- Nombres de tablas y columnas en `snake_case` (en Prisma, modelos en `PascalCase` con `@@map` / `@map`).
- Toda tabla tiene `created_at`; las editables también `updated_at`.
- Borrado: **lógico** para barberos y servicios (`is_active = false`); nunca se borran citas.

## 2. Diagrama

```
business_settings (1 fila)

admin_users 1──* refresh_tokens

barbers 1──* working_hours
barbers 1──* time_off            (barber_id NULL = cierre de todo el local)
barbers 1──* appointments
services 1──* appointments
customers 1──* appointments
customers 1──* booking_tokens ──0..1── appointments

outbox_messages        (mensajes salientes de WhatsApp)
webhook_events         (idempotencia de eventos entrantes)
audit_log              (acciones relevantes)
```

## 3. Tablas

### `business_settings` (una sola fila, `id = 1`)

| Columna | Tipo | Restricciones | Defecto |
|---|---|---|---|
| id | smallint | PK, `CHECK (id = 1)` | 1 |
| name | text | not null | 'Barber Mafia' |
| address | text | not null | — |
| timezone | text | not null (IANA) | 'America/Bogota' |
| slot_minutes | int | `CHECK (slot_minutes IN (5,10,15,20,30,60))` | 15 |
| buffer_minutes | int | `CHECK (0..60)` | 0 |
| min_lead_minutes | int | `CHECK (0..1440)` | 60 |
| horizon_days | int | `CHECK (1..90)` | 14 |
| token_ttl_hours | int | `CHECK (1..72)` | 24 |
| max_links_per_hour | int | `CHECK (1..20)` | 5 |
| max_active_bookings_per_customer | int | `CHECK (1..10)` | 2 |
| whatsapp_number | text | not null, solo dígitos | — |
| updated_at | timestamptz | not null | now() |

### `admin_users`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| email | text | not null, unique (guardar en minúsculas) |
| password_hash | text | not null (argon2id) |
| name | text | not null |
| failed_login_count | int | not null default 0 |
| locked_until | timestamptz | null |
| last_login_at | timestamptz | null |
| created_at / updated_at | timestamptz | not null |

### `refresh_tokens`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| admin_user_id | uuid | FK → admin_users, on delete cascade |
| token_hash | char(64) | not null, unique (SHA-256 hex) |
| family_id | uuid | not null (cadena de rotación) |
| expires_at | timestamptz | not null |
| revoked_at | timestamptz | null |
| replaced_by_id | uuid | null, FK → refresh_tokens |
| user_agent | text | null |
| created_at | timestamptz | not null |

### `barbers`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| name | text | not null, `CHECK (char_length(name) BETWEEN 2 AND 40)` |
| photo_url | text | null |
| display_order | int | not null default 0 |
| is_active | boolean | not null default true |
| created_at / updated_at | timestamptz | not null |

### `services`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| name | text | not null, unique, `CHECK (char_length BETWEEN 2 AND 40)` |
| description | text | not null default '' (máx. 120) |
| duration_minutes | int | not null, `CHECK (duration_minutes BETWEEN 5 AND 480 AND duration_minutes % 5 = 0)` |
| price_cop | int | not null, `CHECK (price_cop >= 0)` |
| display_order | int | not null default 0 |
| is_active | boolean | not null default true |
| created_at / updated_at | timestamptz | not null |

### `working_hours` (horario semanal; permite turnos partidos)

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| barber_id | uuid | FK → barbers, on delete cascade |
| weekday | smallint | not null, `CHECK (weekday BETWEEN 1 AND 7)` (ISO: 1 = lunes) |
| start_minute | int | not null, `CHECK (start_minute BETWEEN 0 AND 1439)` |
| end_minute | int | not null, `CHECK (end_minute BETWEEN 1 AND 1440 AND end_minute > start_minute)` |

```sql
-- Sin tramos solapados para el mismo barbero y día
ALTER TABLE working_hours ADD CONSTRAINT working_hours_no_overlap
  EXCLUDE USING gist (barber_id WITH =, weekday WITH =, int4range(start_minute, end_minute) WITH &&);
```

### `time_off` (vacaciones, festivos, cierres)

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| barber_id | uuid | null = **todo el local**, FK → barbers, on delete cascade |
| starts_at | timestamptz | not null |
| ends_at | timestamptz | not null, `CHECK (ends_at > starts_at)` |
| reason | text | null (máx. 120) |
| created_at | timestamptz | not null |

Índice: `(barber_id, starts_at, ends_at)`.

### `customers`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| wa_id | text | not null, unique, solo dígitos (E.164 sin `+`), `CHECK (wa_id ~ '^[0-9]{8,15}$')` |
| name | text | not null default 'Cliente' |
| last_inbound_at | timestamptz | null (último mensaje recibido → ventana de 24 h) |
| created_at / updated_at | timestamptz | not null |

### `booking_tokens`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| customer_id | uuid | FK → customers |
| token_hash | char(64) | not null, unique (HMAC-SHA256 hex, ver `07-seguridad.md`) |
| expires_at | timestamptz | not null |
| used_at | timestamptz | null |
| revoked_at | timestamptz | null |
| appointment_id | uuid | null, unique, FK → appointments |
| created_at | timestamptz | not null |

Índice: `(customer_id, created_at)` para el límite de enlaces por hora.
Token **vigente** = `used_at IS NULL AND revoked_at IS NULL AND expires_at > now()`.

### `appointments`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| customer_id | uuid | FK → customers |
| barber_id | uuid | FK → barbers |
| service_id | uuid | FK → services |
| starts_at | timestamptz | not null |
| ends_at | timestamptz | not null, `CHECK (ends_at > starts_at)` |
| blocked_until | timestamptz | not null, `CHECK (blocked_until >= ends_at)` = `ends_at + buffer` |
| status | `appointment_status` | not null default 'CONFIRMED' |
| source | `appointment_source` | not null ('WHATSAPP_WEB' \| 'ADMIN') |
| customer_name | text | not null (copia en el momento de reservar) |
| service_name | text | not null (copia) |
| duration_minutes | int | not null (copia) |
| price_cop | int | not null (copia) |
| idempotency_key | uuid | null, unique |
| completed_at | timestamptz | null |
| cancelled_at | timestamptz | null |
| cancel_reason | text | null |
| created_at / updated_at | timestamptz | not null |

```sql
CREATE TYPE appointment_status AS ENUM ('CONFIRMED','COMPLETED','CANCELLED','NO_SHOW');
CREATE TYPE appointment_source AS ENUM ('WHATSAPP_WEB','ADMIN');

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- RN-08: nunca dos citas activas del mismo barbero solapadas
ALTER TABLE appointments ADD CONSTRAINT appointments_no_overlap
  EXCLUDE USING gist (
    barber_id WITH =,
    tstzrange(starts_at, blocked_until, '[)') WITH &&
  ) WHERE (status = 'CONFIRMED');
```

> Por qué solo `CONFIRMED`: una cita completada nunca se solapa en la práctica (ya pasó), y una cancelada o *no-show* debe liberar el hueco. Cambiar a `COMPLETED`/`NO_SHOW` no reabre huecos pasados porque no se ofrecen horas en el pasado.

Índices: `(barber_id, starts_at)`, `(customer_id, status, starts_at)`, `(starts_at)`.

### `outbox_messages`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| kind | text | not null ('BOOKING_LINK' \| 'BOOKING_CONFIRMATION' \| 'INFO') |
| to_wa_id | text | not null |
| payload | jsonb | **null tras enviarse** (se redacta; ver `07-seguridad.md`) |
| status | text | not null ('PENDING' \| 'SENDING' \| 'SENT' \| 'FAILED') |
| attempts | int | not null default 0 |
| next_attempt_at | timestamptz | not null default now() |
| locked_at | timestamptz | null |
| last_error | text | null (sin datos personales) |
| provider_message_id | text | null |
| dedupe_key | text | not null, unique (p. ej. `confirmation:{appointmentId}`) |
| created_at / sent_at | timestamptz | — |

Índice parcial: `(next_attempt_at) WHERE status IN ('PENDING','SENDING')`.

### `webhook_events`

| Columna | Tipo | Restricciones |
|---|---|---|
| provider_message_id | text | PK (id del mensaje de Meta: `wamid...`) |
| received_at | timestamptz | not null |
| processed_at | timestamptz | null |

Sirve para que un mismo mensaje entregado dos veces por Meta solo se procese una vez.

### `audit_log`

| Columna | Tipo | Restricciones |
|---|---|---|
| id | uuid | PK |
| actor_type | text | 'ADMIN' \| 'CUSTOMER' \| 'SYSTEM' |
| actor_id | uuid | null |
| action | text | p. ej. `appointment.cancelled`, `service.updated`, `auth.login_failed` |
| entity_type / entity_id | text / uuid | null |
| metadata | jsonb | sin datos sensibles |
| created_at | timestamptz | not null |

## 4. Migraciones

- Se gestionan con **Prisma Migrate**. Prisma no expresa `EXCLUDE`, `CHECK` ni índices parciales: se añaden en la misma migración editando el `.sql` generado (`prisma migrate dev --create-only`, editar, aplicar).
- La columna generada/rangos se tratan en Prisma como campos normales; las restricciones solo viven en SQL.
- Las migraciones **nunca** se editan después de fusionarse; los cambios van en una migración nueva.
- En producción: `prisma migrate deploy` en el arranque del contenedor (antes de servir tráfico).
- Test obligatorio: una prueba de integración comprueba que existen `appointments_no_overlap` y `working_hours_no_overlap` (consultando `pg_constraint`).

## 5. Mapeo de errores de Postgres

| Código SQLSTATE | Restricción | Error de dominio |
|---|---|---|
| `23P01` | `appointments_no_overlap` | `SLOT_TAKEN` |
| `23P01` | `working_hours_no_overlap` | `WORKING_HOURS_OVERLAP` |
| `23505` | `appointments_idempotency_key_key` | Devolver la cita existente (idempotencia) |
| `23505` | `services_name_key` | `SERVICE_NAME_TAKEN` |
| `23514` | cualquier `CHECK` | `VALIDATION_ERROR` |

## 6. Seed

`prisma/seed.ts` crea (de forma **idempotente**, con `upsert`): `business_settings`, los 5 barberos con horario L–S 9:00–19:00, los 5 servicios de `01-producto-y-reglas.md` y un admin con credenciales tomadas de `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` (solo si no existe ninguno). El seed **nunca** se ejecuta automáticamente en producción.

## 7. Decisiones de F1 (diciembre de 2026)

- **Prisma 7.10** en lugar de la 8: la 8 (22 de diciembre de 2026) elimina `prisma migrate dev` y `PrismaClient`, en los que se basa esta especificación. La 7 recibe correcciones hasta junio de 2028.
- **PostgreSQL 19** no aparece en la lista oficial de versiones compatibles de Prisma 7. Las migraciones, el seed y los tests de integración funcionan con ella; si diera problemas, la alternativa es la 18.
- El cliente de Prisma se genera en `apps/api/src/generated/` al ejecutar `pnpm install` y no se guarda en el repositorio.
- En la BD solo hay los `CHECK` que las tablas de §3 indican de forma explícita. El resto de límites (longitudes máximas, `whatsapp_number` solo con dígitos, valores de `kind`, `status` y `actor_type`) se validan con Zod donde se reciban o escriban.
- `working_hours`, `business_settings` y `webhook_events` siguen sus tablas de §3 y no llevan `created_at`, aunque §1 lo pida para todas.
- El seed usa `id` fijos para barberos y servicios y no modifica las filas que ya existen. El `whatsapp_number` es provisional (`573000000000`) hasta resolver D6.
- `toDomainError()` (`apps/api/src/infra/db-errors.ts`) traduce los errores de §5. La clave de idempotencia repetida no se traduce: la resuelve `createBooking` (F2).
