# 06 · API y conexión

Contrato entre la web, la futura app iOS, WhatsApp y la API. Los esquemas Zod de `packages/shared/src/schemas` son la implementación de este documento; **deben coincidir**.

## 1. Convenciones generales

- Base: `https://api.<dominio>/api/v1`. Webhooks en `https://api.<dominio>/webhooks/...` (sin versión, la URL la fija Meta).
- JSON UTF-8. Campos en `camelCase`.
- Fechas: ISO 8601 en UTC (`2026-12-07T15:30:00.000Z`). Fechas sin hora: `YYYY-MM-DD` en hora local del negocio.
- Dinero: enteros en COP (`priceCop: 65000`).
- IDs: UUID.
- Cada respuesta lleva la cabecera `X-Request-Id` (se genera si el cliente no la envía) para poder rastrear errores.
- Paginación (solo admin, listas largas): `?limit=50&cursor=<opaco>` → `{ items, nextCursor }`.

### Formato de error (siempre igual)

```json
{
  "error": {
    "code": "SLOT_TAKEN",
    "message": "Esa hora se acaba de ocupar.",
    "details": { "field": "start" }
  },
  "requestId": "01J…"
}
```

- `code`: uno de los códigos de `05-backend.md §8`. La web decide qué mostrar **por el código**, nunca por el texto.
- `message`: texto en español apto para el usuario.
- `details`: opcional. En `VALIDATION_ERROR` incluye `issues: [{ path, message }]`.
- Los 500 nunca incluyen trazas ni mensajes internos.
- Una ruta inexistente devuelve `NOT_FOUND`. Los errores 4xx del propio Fastify (JSON mal formado, cuerpo demasiado grande…) se devuelven como `VALIDATION_ERROR` (422).
- El `X-Request-Id` del cliente se respeta si tiene de 1 a 64 letras, números, `-` o `_`; si no, se genera un UUID.

## 2. Autenticación

| Ámbito | Mecanismo |
|---|---|
| Público (web de reservas) | Cabecera `X-Booking-Token: <token>` en las rutas que la requieren. **Nunca** en query string. |
| Admin | `Authorization: Bearer <accessToken>` (JWT, 15 min). La app iOS renueva con el refresh token; el panel web, con una cookie `HttpOnly` (ver `07-seguridad.md`, SEC-43 y SEC-47). |
| Webhook WhatsApp | Firma `X-Hub-Signature-256`. |

## 3. Endpoints públicos (web de reservas)

### `GET /public/session` 🔑 token
Valida el token y devuelve el contexto del flujo.

**200 – token activo**
```json
{
  "status": "ACTIVE",
  "customer": { "name": "Andrés" },
  "expiresAt": "2026-12-08T15:00:00.000Z",
  "business": {
    "name": "Barber Mafia",
    "address": "Calle 70 #5-21, local 3 · Bogotá",
    "timezone": "America/Bogota",
    "whatsappNumber": "573000000000",
    "horizonDays": 14
  }
}
```
**200 – token ya usado (recarga tras confirmar)**
```json
{ "status": "USED", "booking": { /* PublicBooking */ }, "business": { /* igual */ } }
```
**404** `TOKEN_INVALID` · **410** `TOKEN_EXPIRED` | `TOKEN_REVOKED`

### `GET /public/barbers`
```json
{ "items": [ { "id": "uuid", "name": "Mateo", "photoUrl": null, "displayOrder": 1 } ] }
```
Solo activos, ordenados por `displayOrder`, `name`. Cacheable 60 s (`Cache-Control: public, max-age=60`).

### `GET /public/services`
```json
{ "items": [ { "id": "uuid", "name": "Corte y barba", "description": "Con navaja y toalla caliente", "durationMinutes": 75, "priceCop": 65000, "displayOrder": 2 } ] }
```

### `GET /public/availability/days` 🔑 token
Query: `barberId`, `serviceId`, `from` (YYYY-MM-DD), `to` (YYYY-MM-DD, máx. `from + horizonDays`).
```json
{ "items": [ { "date": "2026-12-07", "hasAvailability": true }, { "date": "2026-12-13", "hasAvailability": false } ] }
```

### `GET /public/availability` 🔑 token
Query: `barberId`, `serviceId`, `date`.
```json
{
  "date": "2026-12-07",
  "slots": [
    { "start": "2026-12-07T14:00:00.000Z", "available": true },
    { "start": "2026-12-07T15:00:00.000Z", "available": false }
  ]
}
```
La web agrupa en Mañana/Tarde y formatea la hora con la `timezone` de la sesión. `Cache-Control: no-store`.

### `POST /public/bookings` 🔑 token
Cabeceras: `X-Booking-Token`, `Idempotency-Key: <uuid v4>` (obligatoria; la web la genera **una vez** al entrar en el paso 4 y la reutiliza en reintentos).

Body:
```json
{ "barberId": "uuid", "serviceId": "uuid", "start": "2026-12-07T15:30:00.000Z", "customerName": "Andrés" }
```
**201**
```json
{
  "booking": {
    "id": "uuid",
    "status": "CONFIRMED",
    "start": "2026-12-07T15:30:00.000Z",
    "end": "2026-12-07T16:45:00.000Z",
    "barber": { "id": "uuid", "name": "Mateo", "photoUrl": null },
    "service": { "name": "Corte y barba", "durationMinutes": 75, "priceCop": 65000 },
    "customerName": "Andrés"
  }
}
```
Errores: 404 `TOKEN_INVALID`, 410 `TOKEN_EXPIRED|TOKEN_REVOKED`, 409 `SLOT_TAKEN|BOOKING_LIMIT_REACHED`, 422 `VALIDATION_ERROR|SLOT_NOT_OFFERED|BARBER_NOT_AVAILABLE|SERVICE_NOT_AVAILABLE`, 429 `RATE_LIMITED`.

El mismo `Idempotency-Key` repetido devuelve **la misma** cita con 201 (no crea otra).

## 4. Endpoints de administración (`/admin`, requieren Bearer salvo login/refresh)

### Autenticación
| Método y ruta | Body | Respuesta |
|---|---|---|
| `POST /admin/auth/login` | `{ email, password }` | `{ accessToken, refreshToken, expiresIn, user: { id, name, email } }` |
| `POST /admin/auth/refresh` | `{ refreshToken }` | Nuevo par `{ accessToken, refreshToken, expiresIn }` (rotación) |
| `POST /admin/auth/logout` | `{ refreshToken }` | 204 (revoca la familia) |
| `GET /admin/me` | — | `{ id, name, email }` |

**Sesión del panel web** (F9). Hace lo mismo que `auth/*`, pero el token de renovación va en una cookie y nunca en el cuerpo:

| Método y ruta | Body | Respuesta |
|---|---|---|
| `POST /admin/session` | `{ email, password }` | `{ accessToken, expiresIn, user }` + cookie. Mismos errores y límite que `auth/login` |
| `POST /admin/session/refresh` | — (cookie) | `{ accessToken, expiresIn }` + cookie nueva |
| `DELETE /admin/session` | — (cookie) | 204, borra la cookie y revoca la familia |

### Agenda
| Método y ruta | Descripción |
|---|---|
| `GET /admin/appointments?date=YYYY-MM-DD&barberId=` | Citas del día (todas las de estado), ordenadas por hora. Incluye `customer: { name, waId }` |
| `GET /admin/appointments?from=&to=&status=&limit=&cursor=` | Búsqueda por rango |
| `GET /admin/appointments/:id` | Detalle + `customer.previousAppointmentsCount` |
| `POST /admin/appointments` | Crear cita manual `{ barberId, serviceId, start, customerWaId, customerName }` (cabecera `Idempotency-Key`) |
| `PATCH /admin/appointments/:id/status` | `{ status: "COMPLETED" \| "CANCELLED" \| "NO_SHOW", cancelReason? }` |
| `GET /admin/availability?barberId&serviceId&date` | Igual que la pública, sin token |

### Catálogo
| Método y ruta | Descripción |
|---|---|
| `GET /admin/barbers` · `POST /admin/barbers` · `PATCH /admin/barbers/:id` | Incluye inactivos. PATCH admite `name`, `photoUrl`, `displayOrder`, `isActive` |
| `GET /admin/barbers/:id/working-hours` · `PUT /admin/barbers/:id/working-hours` | `{ ranges: [{ weekday, startMinute, endMinute }] }` reemplaza el horario completo |
| `GET /admin/time-off?from&to` · `POST /admin/time-off` · `DELETE /admin/time-off/:id` | `{ barberId \| null, startsAt, endsAt, reason? }` |
| `GET /admin/services` · `POST /admin/services` · `PATCH /admin/services/:id` | `name`, `description`, `durationMinutes`, `priceCop`, `displayOrder`, `isActive` |
| `GET /admin/settings` · `PATCH /admin/settings` | Campos de `business_settings` |

### Informes y exportación
| Método y ruta | Descripción |
|---|---|
| `GET /admin/reports/summary?from&to&barberId=` | Ver `05-backend.md §7` |
| `GET /admin/exports/appointments.xlsx?from&to` | Descarga del Excel |

## 5. Salud

| Ruta | Respuesta |
|---|---|
| `GET /health` | 200 `{ status: "ok" }` (proceso vivo) |
| `GET /ready` | 200 si la BD responde (`SELECT 1`) y las migraciones están aplicadas; 503 si no |

## 6. WhatsApp (Meta Cloud API)

| Dirección | Detalle |
|---|---|
| Entrante | `GET /webhooks/whatsapp` (verificación) y `POST /webhooks/whatsapp` (eventos). Configurar en la app de Meta la URL y el `WHATSAPP_VERIFY_TOKEN`; suscribir el campo `messages`. |
| Saliente | `POST https://graph.facebook.com/{WHATSAPP_GRAPH_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages` con `Authorization: Bearer {WHATSAPP_ACCESS_TOKEN}` y body `{ "messaging_product": "whatsapp", "to": "<wa_id>", "type": "text", "text": { "body": "...", "preview_url": true } }`. |
| Timeouts | 10 s por petición saliente; reintentos los gestiona el outbox. |

Forma mínima del POST entrante que se valida (el resto se ignora):

```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "changes": [{
      "field": "messages",
      "value": {
        "contacts": [{ "wa_id": "573001234567", "profile": { "name": "Andrés" } }],
        "messages": [{ "id": "wamid.XXX", "from": "573001234567", "timestamp": "1765119600", "type": "text" }],
        "statuses": []
      }
    }]
  }]
}
```

Antes de producción, verificar estos campos contra la documentación vigente de Meta (developers.facebook.com → WhatsApp Cloud API) y fijar la versión de la Graph API en `WHATSAPP_GRAPH_VERSION`. Costes: desde octubre de 2026 Meta cobra por mensaje también dentro de la ventana de 24 h; presupuestar ~2 mensajes salientes por cita.

## 7. Conexión web ↔ API

### Cliente HTTP (`apps/web/src/lib/api-client.ts`)
- Envoltorio sobre `fetch` con base `VITE_API_URL`, timeout de 15 s (`AbortController`) y cabecera `X-Booking-Token` inyectada desde el contexto del flujo.
- Toda respuesta se valida con el esquema Zod compartido; si no coincide → error `CONTRACT_MISMATCH` registrado en Sentry y mensaje genérico al usuario.
- Errores con formato estándar se convierten en `ApiError { code, message, status, requestId }`.

### TanStack Query
| Consulta | Clave | `staleTime` | Reintentos |
|---|---|---|---|
| Sesión | `['session', token]` | ∞ | 0 |
| Barberos / servicios | `['barbers']`, `['services']` | 60 s | 2 |
| Días | `['days', barberId, serviceId]` | 30 s | 2 |
| Horas | `['slots', barberId, serviceId, date]` | 0 (siempre fresco) | 2 |
| Crear reserva | mutación | — | **0 automáticos**; botón "Reintentar" manual con la misma `Idempotency-Key` |

- Tras `SLOT_TAKEN`, invalidar `['slots', …]` y `['days', …]`.
- Errores 4xx no se reintentan automáticamente.

### CORS
- Rutas `/api/v1/public/*`: solo `PUBLIC_WEB_URL`.
- Rutas `/api/v1/admin/*`: sin CORS. La app iOS no lo usa y el panel llama a la API desde su mismo dominio (§12).
- Webhooks: sin CORS.
- Métodos y cabeceras permitidos explícitamente (`Content-Type`, `X-Booking-Token`, `Idempotency-Key`, `Authorization`, `X-Request-Id`).

### Desarrollo local
- `docker compose up -d` → Postgres.
- `pnpm dev` → API en `:3000` (con `WHATSAPP_DRIVER=fake`) y web en `:5173` (proxy de Vite `/api` → `:3000`).
- Script `pnpm dev:link <wa_id>` que simula un mensaje entrante y muestra en consola el enlace de reserva generado (solo en desarrollo).
- Para probar con Meta real: túnel HTTPS (Cloudflare Tunnel o ngrok) hacia `:3000/webhooks/whatsapp`.

## 8. Decisiones de F3 (diciembre de 2026)

**Contrato público congelado.** Al fusionar F3, los endpoints de §3 y sus esquemas (`packages/shared/src/schemas/public.ts`) solo cambian actualizando este documento y avisando a F4.

- Si `X-Booking-Token` falta o no tiene la forma correcta, la respuesta es 404 `TOKEN_INVALID`, igual que con un token desconocido.
- Con el token ya usado, los dos endpoints de disponibilidad devuelven 410 `TOKEN_EXPIRED`, igual que `POST /public/bookings`.
- `customerName` se recorta y no admite saltos de línea ni otros caracteres de control.
- Las fechas de entrada deben ser del año 2000 en adelante (PostgreSQL falla con el año 0).
- Al superar cualquier límite de peticiones: 429 `RATE_LIMITED`. Los contadores están en memoria, uno por proceso.
- `GET /ready` devuelve `{ "status": "ok" }` o 503 `{ "status": "unavailable" }`. Comprueba que hay migraciones y que ninguna quedó a medias; no compara con las del código, porque en producción se aplican antes de arrancar.
- Los errores se registran solo con tipo, código, mensaje y traza: el detalle que añade Prisma puede contener el teléfono del cliente (SEC-70).
- **Pendiente para F8:** detrás de un proxy hay que configurar `trustProxy` en Fastify. Sin eso, todos los clientes comparten la IP del proxy y, por tanto, el mismo límite de peticiones.

## 9. Decisiones de F4 (diciembre de 2026)

- Además de los códigos de la API, el cliente web usa `NETWORK_ERROR` cuando no hay respuesta o pasan los 15 s, y `CONTRACT_MISMATCH` cuando la respuesta no cumple el esquema. El registro en Sentry se hace en F8, que es donde se configura.
- El tiempo máximo usa `AbortSignal.timeout()`, que equivale a un `AbortController` con temporizador.

## 10. Decisiones de F5 (diciembre de 2026)

Campos de §6 comprobados con la documentación de Meta el 30 de diciembre de 2026:

- La versión vigente de la Graph API es `v27.0` (noviembre de 2026).
- `messages[].from` y `contacts[].wa_id` pueden faltar si el cliente usa nombre de usuario (ver `05-backend.md §10`).
- Meta admite eventos de hasta 3 MB. Se mantiene el límite de 256 KB (SEC-22): solo se reciben mensajes sueltos y sus archivos no van en el evento.
- Las respuestas de `POST /webhooks/whatsapp` son 200 `{ "received": true }`, 401 `UNAUTHORIZED` si la firma no es válida y 500 si falla el guardado. La verificación `GET` fallida es 403 `FORBIDDEN`.
- **Pendiente:** probar con un número real de Meta cuando exista la cuenta (D6).

## 11. Decisiones de F6 (diciembre de 2026)

- El OpenAPI se publica en [`openapi.json`](openapi.json). Una prueba falla si deja de coincidir con la API; se actualiza con `pnpm --filter @barber/api test:integration -u`.
- Los esquemas de administración están en `packages/shared/src/schemas/admin.ts`.
- Los `POST` devuelven 201 con el recurso creado; los `PATCH` y `PUT`, 200 con el recurso completo; los `DELETE`, 204. Las listas son `{ items }` y los horarios, `{ ranges }`.
- `GET /admin/appointments` pide `date`, o bien `from` y `to`, pero no ambos. Con `date` devuelve el día entero, sin páginas. `barberId` y `status` sirven en los dos casos.
- La cita lleva en `customer.name` el nombre dado al reservar, y en `service`, el precio y la duración de ese momento (RN-13).
- `GET /admin/time-off` exige `from` y `to`, y devuelve las ausencias que tocan algún día del rango.
- `photoUrl` debe ser `https`.
- Con el correo o la contraseña mal: 401 `UNAUTHORIZED` con el mensaje "Correo o contraseña incorrectos.".
- Las respuestas de administración llevan `Cache-Control: no-store`, salvo `login` y `refresh`.
- Administración no tiene CORS. `ADMIN_ALLOWED_ORIGINS` se usará si hay un panel web.

## 12. Decisiones de F9 y F10 (enero de 2027)

- **La web y la API comparten dominio en el navegador.** Caddy sirve la web en `reservas.<dominio>` y reenvía `/api/*` a la API, igual que el proxy de Vite en local. Así el panel no necesita CORS y la cookie solo vale para ese dominio. `api.<dominio>` se mantiene para el webhook de Meta y la app iOS.
- `ADMIN_ALLOWED_ORIGINS` deja de hacer falta y se elimina en F9.
- El panel guarda el token de acceso en `sessionStorage` y, al recibir un 401, pide otro y repite la petición. Las renovaciones van de una en una entre todas las pestañas (`navigator.locks`): dos a la vez con la misma cookie parecerían un robo y cerrarían la sesión.
- **Nuevo endpoint público en F10:** `GET /public/business` → `{ name, address, whatsappNumber }`, para la portada. No pide token. El resto del contrato público no cambia.
