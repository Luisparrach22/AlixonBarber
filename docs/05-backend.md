# 05 · Lógica del backend

Este documento define **cómo se comporta** el dominio. Cada sección indica el módulo de `apps/api/src/domain/` donde vive.

## 1. Tiempo y zonas horarias (`lib/time.ts`)

- Toda la lógica recibe un `Clock` inyectado: `interface Clock { now(): DateTime }` (Luxon, en UTC). En tests se usa un reloj fijo.
- Conversión local ↔ UTC siempre con la zona de `business_settings.timezone`.
- Un "día" del negocio = de 00:00 a 24:00 **en hora local**. Nunca usar la zona del servidor.
- Funciones mínimas: `localDayBounds(date, tz)`, `toLocal(dt, tz)`, `fromLocalMinutes(date, minute, tz)`, `formatTime12h(dt, tz)` (→ "10:30 a. m."), `isoWeekday(date)`.
- Los horarios en zonas con cambio de hora (DST) deben funcionar: construir cada instante con Luxon desde la fecha local + minuto, nunca sumando milisegundos.

## 2. Motor de disponibilidad (`domain/availability`)

Función **pura** (sin BD) más un servicio que reúne los datos.

### Entrada

```ts
interface AvailabilityInput {
  date: string;                 // 'YYYY-MM-DD' en hora local del negocio
  serviceDurationMin: number;
  settings: { timezone: string; slotMinutes: number; bufferMinutes: number; minLeadMinutes: number; horizonDays: number };
  workingRanges: { startMinute: number; endMinute: number }[]; // del barbero para ese weekday
  busy: { start: DateTime; end: DateTime }[];                  // citas CONFIRMED (start, blocked_until) + time_off que intersecten el día
  now: DateTime;
}
interface Slot { start: DateTime; available: boolean }
```

### Algoritmo

```
1. Si date < hoy (local) o date > hoy + horizonDays → devolver [] (fuera de rango).
2. Para cada tramo [startMinute, endMinute) de workingRanges (ordenados):
     para m = startMinute; m + duración <= endMinute; m += slotMinutes:
        start = fromLocalMinutes(date, m, tz)
        end   = start + duración
        blockedUntil = end + bufferMinutes
        available =
             start >= now + minLeadMinutes
          && ningún busy b cumple  start < b.end && b.start < blockedUntil
        añadir { start, available }
3. Ordenar por start. Devolver.
```

Notas:
- Los slots no disponibles **se devuelven** (`available: false`) para mostrarlos tachados, salvo los anteriores a `now` en el día actual, que se omiten.
- El margen (`bufferMinutes`) se aplica después de la cita nueva; las citas existentes ya lo traen en `blocked_until`.
- `time_off` con `barber_id NULL` afecta a todos los barberos.

### Días disponibles

`getAvailableDays(barberId, serviceId, from, to)` → lista de `{ date, hasAvailability }` para pintar la fila de días. Implementación: una consulta para traer horarios, ausencias y citas del rango completo, y el algoritmo anterior por día (no N consultas).

### Casos de prueba obligatorios (unitarios)

1. Día sin horario → `[]`.
2. Servicio de 105 min en tramo 9:00–19:00 con slots de 15 → último inicio 17:15.
3. Cita existente 10:00–11:15 → 10:00, 10:15 … 11:00 no disponibles para un servicio de 60 min; 9:00 sí; **9:15 no** (acabaría 10:15).
4. Buffer de 10 min respetado en ambos sentidos.
5. `minLead` de 60: a las 9:20 el primer slot disponible es 10:30 (con slots de 15 → 10:30 porque 10:20 no es múltiplo).
6. Ausencia de media jornada bloquea solo esa parte.
7. Cierre del local (`barber_id NULL`) bloquea a todos.
8. Turno partido (9–13 y 15–19) no ofrece slots que crucen la pausa.
9. Fecha fuera del horizonte → `[]`.
10. Zona con DST (usar `Europe/Madrid` en un test) genera horas correctas el día del cambio.

## 3. Tokens de reserva (`domain/booking-token`)

| Operación | Comportamiento |
|---|---|
| `issue(customerId)` | 1) Cuenta tokens creados por el cliente en la última hora; si ≥ `max_links_per_hour` → `LINK_RATE_LIMITED`. 2) Revoca los tokens vigentes del cliente (`revoked_at = now`). 3) Genera 32 bytes aleatorios (`crypto.randomBytes`) → base64url (43 caracteres). 4) Guarda `token_hash = HMAC-SHA256(TOKEN_PEPPER, token)` y `expires_at = now + token_ttl_hours`. 5) Devuelve el token en claro **solo** al llamador. |
| `resolve(token)` | Calcula el hash, busca la fila. No existe → `TOKEN_INVALID`. Revocado → `TOKEN_REVOKED`. Expirado → `TOKEN_EXPIRED`. Usado → devuelve `{ status: 'USED', appointmentId }` (para mostrar la pantalla de confirmación al recargar). Vigente → `{ status: 'ACTIVE', customer }`. |
| `consume(tx, tokenId, appointmentId)` | `UPDATE booking_tokens SET used_at = now(), appointment_id = $2 WHERE id = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()`. Si afecta 0 filas → `TOKEN_EXPIRED` (la transacción se revierte). |

La comparación se hace por **hash en la BD** (búsqueda por índice único), por lo que no hay fuga por tiempo de comparación.

## 4. Crear una reserva (`domain/booking/create-booking.ts`)

### Entrada
`{ token, barberId, serviceId, start (ISO UTC), customerName, idempotencyKey }`

### Pasos

```
0. Validación de forma (Zod) en la capa HTTP.
1. Idempotencia: si existe una cita con idempotency_key = key → devolverla (201 con la misma respuesta). Fin.
2. resolve(token): debe estar ACTIVE (si está USED y su appointment tiene esta idempotency_key → devolverla).
3. Cargar barbero y servicio: deben existir y estar activos → si no, BARBER_NOT_AVAILABLE / SERVICE_NOT_AVAILABLE.
4. Recalcular disponibilidad del slot en el servidor (NUNCA confiar en la web):
   - start debe estar alineado a slot_minutes, dentro del horario, del horizonte y de la antelación mínima.
   - Las ausencias y cierres también cuentan. Si no se cumple → SLOT_NOT_OFFERED (422).
   - Las otras citas no se miran aquí: si la hora está ocupada, lo detecta la restricción en 6a (SLOT_TAKEN).
5. Límite RN-11: contar citas CONFIRMED futuras del cliente; si ≥ máximo → BOOKING_LIMIT_REACHED (409).
6. TRANSACCIÓN (nivel READ COMMITTED basta gracias a la restricción), con la fila del barbero bloqueada (FOR UPDATE):
   a. INSERT appointment (status CONFIRMED, copias de nombre/precio/duración, blocked_until = end + buffer, idempotency_key).
      - Error 23P01 → SLOT_TAKEN (409).
      - Error 23505 en idempotency_key → volver al paso 1.
   b. consume(tx, token, appointment.id).
   c. UPDATE customers SET name = customerName.
   d. INSERT outbox_messages (kind BOOKING_CONFIRMATION, dedupe_key 'confirmation:{appointmentId}', payload con el texto ya formateado).
   e. INSERT audit_log ('appointment.created', actor CUSTOMER).
7. Devolver la cita (DTO público).
```

**Por qué recalcular en el paso 4 y además tener la restricción:** el paso 4 da errores claros (hora fuera de horario, pasada); la restricción `EXCLUDE` es la única que gana la carrera entre dos peticiones simultáneas.

## 5. Webhook de WhatsApp (`http/webhooks` + `domain/customers`)

### GET (verificación de Meta)
Si `hub.mode === 'subscribe'` y `hub.verify_token === WHATSAPP_VERIFY_TOKEN` → responder `hub.challenge` en texto plano con 200. Si no → 403.

### POST (eventos)

```
1. Verificar la firma X-Hub-Signature-256 sobre el cuerpo CRUDO (ver 07-seguridad.md). Inválida → 401 y no procesar.
2. Validar la forma con Zod (ignorar campos desconocidos).
3. Responder 200 de inmediato… pero solo DESPUÉS de persistir lo necesario (ver 4). Meta reintenta si no recibe 200.
4. Para cada entry[].changes[].value:
   - messages[]: por cada mensaje entrante
       a. INSERT INTO webhook_events (provider_message_id) ON CONFLICT DO NOTHING; si ya existía → saltar (duplicado).
       b. Si el mensaje tiene más de 24 h, no seguir: ya no se puede responder. Si no, upsert customer por wa_id (from); actualizar name con contacts[].profile.name si viene; last_inbound_at = timestamp del mensaje, salvo que ya hubiera uno más reciente.
       c. issue(customerId):
            - OK → INSERT outbox (BOOKING_LINK, dedupe 'link:{provider_message_id}', payload con el texto y el enlace).
            - LINK_RATE_LIMITED → INSERT outbox (INFO, "Ya te enviamos un enlace hace poco…") solo si no se envió otro INFO en los últimos 10 min.
       d. Todo lo de (a)–(c) en UNA transacción.
   - statuses[]: (sent/delivered/read/failed de nuestros mensajes) → actualizar outbox por provider_message_id si se quiere; en MVP solo registrar en log a nivel debug sin datos personales.
5. Cualquier excepción inesperada: log con requestId, responder 500 (Meta reintentará; la idempotencia evita duplicados).
```

El procesamiento es rápido (pocas consultas). El envío real ocurre en el worker, nunca dentro de la petición del webhook.

## 6. Outbox y envío (`infra/outbox`)

### Interfaz

```ts
interface WhatsAppClient {
  sendText(toWaId: string, body: string): Promise<{ providerMessageId: string }>;
}
```
Implementaciones: `MetaWhatsAppClient` (HTTP a `https://graph.facebook.com/{version}/{phoneNumberId}/messages`) y `FakeWhatsAppClient` (guarda en memoria; para local y tests). Se elige con `WHATSAPP_DRIVER`.

### Worker

- Se ejecuta en el mismo proceso que la API (intervalo de 2 s; desactivable con `OUTBOX_WORKER_ENABLED=false` para tests).
- Reclama lotes con bloqueo seguro para varias instancias:

```sql
UPDATE outbox_messages SET status = 'SENDING', locked_at = now(), attempts = attempts + 1
WHERE id IN (
  SELECT id FROM outbox_messages
  WHERE status IN ('PENDING','SENDING')
    AND next_attempt_at <= now()
    AND (locked_at IS NULL OR locked_at < now() - interval '2 minutes')
  ORDER BY next_attempt_at
  LIMIT 10
  FOR UPDATE SKIP LOCKED
) RETURNING *;
```

- Éxito → `status = SENT`, `sent_at`, `provider_message_id`, `payload = NULL`.
- Error transitorio (red, 429, 5xx) → `status = PENDING`, `next_attempt_at = now + backoff`, `last_error` (sin datos personales). Backoff: 10 s, 30 s, 2 min, 10 min, 30 min, 1 h…, máximo **8 intentos**.
- Error permanente (4xx de validación, número inválido) o 8 intentos → `status = FAILED`, `payload = NULL`, log de nivel `error` y Sentry.
- Ventana de 24 h: antes de enviar un mensaje libre, comprobar `customers.last_inbound_at > now - 24 h`. Si está cerrada → `FAILED` con motivo `WINDOW_CLOSED` (en la v2 se usará una plantilla aprobada).
- Al apagar el proceso (SIGTERM), el worker termina el lote en curso y se detiene.
- Al arrancar y una vez al día, los mensajes sin enviar de más de 48 h pasan a `FAILED` con motivo `EXPIRED` y `payload = NULL` (SEC-14).

### Textos de los mensajes

```
BOOKING_LINK:
¡Hola {nombre}! 💈 Reserva tu cita en Barber Mafia aquí:
{PUBLIC_WEB_URL}/r/{token}
El enlace es personal y caduca en 24 horas.

BOOKING_CONFIRMATION:
✅ ¡Cita confirmada, {nombre}!
✂️ {servicio} con {barbero}
📅 {día largo} a las {hora}
💰 {precio}
📍 {dirección}
Si necesitas cambiarla, responde a este mensaje.

INFO (límite de enlaces):
Ya te enviamos un enlace hace poco. Revisa los mensajes anteriores 👆
```

## 7. Administración (`domain/*` usados por `http/admin`)

### Transiciones de estado (RN-14)

| Desde | Hacia | Condición | Efecto |
|---|---|---|---|
| CONFIRMED | COMPLETED | `starts_at <= now` | `completed_at = now` |
| CONFIRMED | NO_SHOW | `starts_at <= now` | — |
| CONFIRMED | CANCELLED | siempre | `cancelled_at`, `cancel_reason` (opcional, máx. 200) |
| Cualquier estado final | — | — | `INVALID_STATUS_TRANSITION` (409) |

Cada transición escribe `audit_log`. Cancelar **no** envía WhatsApp en el MVP, y descarta la confirmación de la cita si todavía no se ha enviado.

### Cita creada por el dueño (`POST /admin/appointments`)
Misma lógica que la reserva pública (disponibilidad + restricción) pero **sin token**, con `source = ADMIN`, y puede saltarse `min_lead_minutes` y el límite RN-11. Requiere `customerWaId` (crea el cliente si no existe) y `customerName`.

### Catálogo
- Barberos y servicios: crear, editar, activar/desactivar, reordenar. Desactivar no toca citas existentes (RN-12).
- Horario semanal: se reemplaza completo por barbero (`PUT /admin/barbers/:id/working-hours` con la lista de tramos); se valida solapamiento en Zod y en BD.
- Ausencias: crear y borrar.

### Informes (`domain/reports`)
`summary(from, to, barberId?)` (fechas locales inclusivas):
- `completedCount`, `cancelledCount`, `noShowCount`, `confirmedUpcomingCount`
- `revenueCop` = suma de `price_cop` de las **COMPLETED**
- `averageTicketCop` = `revenueCop / completedCount` (redondeado; 0 si no hay)
- `byBarber[]`: `{ barberId, name, completedCount, revenueCop }`
- Calculado con SQL agregado (una consulta), no cargando todas las citas en memoria.

### Exportación a Excel (`infra/excel`)
- `GET /admin/exports/appointments.xlsx?from&to` (rango máx. 366 días).
- Hoja "Citas": Fecha, Hora, Barbero, Servicio, Duración (min), Precio (COP), Estado (en español), Cliente, Teléfono, Origen, Creada.
- Hoja "Resumen": los datos de `summary`.
- Formatos: fechas en hora local, precio con formato de moneda, cabecera en negrita y fija, filtros automáticos, anchos de columna.
- Generar con `write-excel-file` y enviar el archivo en *streaming* (ver §11).
- **Protección contra inyección de fórmulas**: cualquier texto que empiece por `=`, `+`, `-`, `@`, tabulador o retorno de carro se prefija con `'`.
- Cabeceras: `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="citas_YYYY-MM-DD_YYYY-MM-DD.xlsx"`.

## 8. Errores de dominio

Definidos en `packages/shared/src/errors.ts` (enum compartido) y lanzados como `DomainError(code, details?)`. Un plugin de Fastify los convierte al formato estándar (ver `06-api-y-conexion.md`).

| Código | HTTP | Cuándo |
|---|---|---|
| `VALIDATION_ERROR` | 422 | Datos con forma o valores inválidos |
| `UNAUTHORIZED` | 401 | Falta o es inválida la autenticación |
| `FORBIDDEN` | 403 | Autenticado sin permiso |
| `NOT_FOUND` | 404 | Recurso inexistente |
| `TOKEN_INVALID` | 404 | Token de reserva desconocido |
| `TOKEN_EXPIRED` | 410 | Token caducado o ya consumido al intentar reservar |
| `TOKEN_REVOKED` | 410 | Token sustituido por uno más nuevo |
| `BARBER_NOT_AVAILABLE` | 422 | Barbero inexistente o inactivo |
| `SERVICE_NOT_AVAILABLE` | 422 | Servicio inexistente o inactivo |
| `SLOT_NOT_OFFERED` | 422 | Hora fuera de horario, pasada, desalineada o fuera de horizonte |
| `SLOT_TAKEN` | 409 | La hora la ocupó otra cita |
| `BOOKING_LIMIT_REACHED` | 409 | Cliente con el máximo de citas futuras |
| `LINK_RATE_LIMITED` | 429 | (interno, webhook) demasiados enlaces |
| `INVALID_STATUS_TRANSITION` | 409 | Cambio de estado no permitido |
| `WORKING_HOURS_OVERLAP` | 422 | Tramos de horario solapados |
| `SERVICE_NAME_TAKEN` | 409 | Nombre de servicio repetido |
| `ACCOUNT_LOCKED` | 423 | Demasiados intentos de login |
| `RATE_LIMITED` | 429 | Límite de peticiones HTTP |
| `INTERNAL_ERROR` | 500 | Error inesperado (nunca exponer detalles) |

## 9. Decisiones de F2 (diciembre de 2026)

- **Bloqueo de la fila del barbero al reservar.** Con varias inserciones simultáneas sobre `appointments_no_overlap`, PostgreSQL puede detectar un *deadlock* (`40P01`) en lugar de devolver `23P01`, y las peticiones tardaban hasta 5 s y acababan en error 500. `createBooking` empieza la transacción con `select … for update` sobre el barbero. Quien cree citas por otra vía (F6) debe hacer lo mismo.
- **Hora ocupada = `SLOT_TAKEN`**, aunque la otra cita ya estuviera guardada antes de empezar. `SLOT_NOT_OFFERED` queda para horario, ausencias, alineación, antelación y horizonte.
- **Idempotencia simultánea.** Si la reserva falla y ya existe una cita con la misma clave, se devuelve esa cita.
- **Token usado y después caducado** → `TOKEN_EXPIRED`, por el orden de comprobación de §3.
- `issueToken` recibe la transacción de quien lo llama. El webhook (F5) debe actualizar antes al cliente, como indica §5, para que dos mensajes seguidos no generen dos enlaces vigentes.
- El `payload` del outbox es `{ "body": "<texto>" }`.
- Las transiciones de estado (`applyStatusChange`) son una función pura que valida y devuelve los campos a guardar. Guardarlos y escribir `audit_log` corresponde a F6.
- El rango `from`–`to` de los días disponibles lo valida el propio servicio, porque `horizonDays` está en la BD (cambiado en F3).

## 10. Decisiones de F5 (diciembre de 2026)

**Webhook**

- Un evento con firma válida pero con un formato desconocido se registra como `error` (solo los nombres de los campos) y se responde 200. Con otra respuesta, Meta lo repetiría durante días.
- Las reacciones (`reaction`) y los avisos del sistema (`system`) no reciben enlace. El resto de tipos, sí.
- **Mensajes sin teléfono.** Desde abril de 2026, si el cliente usa nombre de usuario en WhatsApp, Meta puede enviar el mensaje sin `from`, solo con `from_user_id`. Como `customers.wa_id` solo admite teléfonos, esos mensajes se ignoran y se registra un aviso. **Pendiente de decidir** si se atienden: exige cambiar el modelo de datos.
- El aviso de límite usa la clave `info:{provider_message_id}`. "Enviado en los últimos 10 min" cuenta desde que se creó, aunque aún no haya salido.
- El nombre del negocio y las horas de validez del enlace salen de `business_settings`.
- `GET /webhooks/whatsapp` no deja la línea de log de cada petición, porque la dirección lleva el token de verificación.

**Envío**

- Meta pide clasificar los errores por su código y no documenta el estado HTTP de cada uno. Los códigos que se reintentan están en `meta-client.ts`; también se reintentan los estados 429 y 5xx.
- Un token de Meta caducado (códigos 0 y 190) se reintenta: da unas 2 h 40 min para renovarlo sin perder mensajes.
- Si Meta acepta el mensaje pero la respuesta no trae su id, queda `FAILED` sin reintento, para no enviarlo dos veces.
- Si el proceso se cae entre el envío y el guardado del resultado, el mensaje se envía otra vez a los 2 minutos. Meta no ofrece una clave de idempotencia para evitarlo.
- Un mensaje fallido o reintentado se registra con su id, tipo, intentos y motivo, sin teléfono ni contenido. El aviso a Sentry se añade en F8, que es donde se configura.
- `pnpm dev:link` solo funciona con `NODE_ENV=development` y cuenta para el límite de enlaces por hora.

## 11. Decisiones de F6 (diciembre de 2026)

**Excel**

- **`write-excel-file` en lugar de ExcelJS** (decisión del responsable del proyecto). La última versión estable de ExcelJS es de octubre de 2023, así que incumple `AGENTS.md §6`, y arrastra una vulnerabilidad alta en `unzipper` que hace fallar la CI.
- Las filas se preparan en memoria y el archivo se envía en *streaming*. Con 18.000 citas (un año) tarda menos de 1 s, pero el proceso llega a unos 450 MB: tenerlo en cuenta al elegir el servidor en F8.
- La hora va en hora local como valor de Excel, no como texto, para poder ordenar y filtrar.

**Autenticación**

- El quinto intento fallido ya responde `ACCOUNT_LOCKED`. Al bloquear, el contador vuelve a 0: pasados los 15 minutos hay otros 5 intentos.
- Los intentos durante el bloqueo también se registran en `audit_log`, y además se registran `auth.logout` y `auth.refresh_reused`.
- Reutilizar un token de renovación cierra solo esa sesión. Las de otros dispositivos siguen abiertas.
- El token de acceso no se puede anular: tras cerrar sesión sigue valiendo hasta que caduca (15 min como máximo).
- `JWT_REFRESH_SECRET` se eliminó en F7: SEC-43 define el token de renovación como opaco y guardado con SHA-256, sin firma.

**Agenda**

- La cita creada por el dueño envía la confirmación por WhatsApp solo si el cliente ha escrito en las últimas 24 h. Si no, Meta la rechazaría, así que no se encola (decidido en F7).
- `GET /admin/availability` tampoco aplica la antelación mínima, para ofrecer las mismas horas que acepta `POST /admin/appointments`.
- `previousAppointmentsCount` cuenta todas las citas anteriores a esa, en cualquier estado.

**Catálogo e informes**

- El solapamiento de tramos lo comprueba solo la restricción de la BD, para que el error sea siempre `WORKING_HOURS_OVERLAP`. En Zod daría `VALIDATION_ERROR`.
- Crear una ausencia o cambiar un horario no toca las citas ya dadas ni avisa de ellas.
- `audit_log` guarda los campos cambiados en barberos, servicios, horarios y ajustes. En las ausencias no se guarda el motivo, por si es un dato médico.
- `byBarber` solo incluye a los barberos con alguna cita en el rango.

## 12. Decisiones de F7 (diciembre de 2026)

- **Limpieza de mensajes:** va en el worker del outbox, así que `OUTBOX_WORKER_ENABLED=false` también la desactiva.
- **Rendimiento de la disponibilidad:** la prueba de carga no llegaba al objetivo de 300 ms. `computeSlots` interpreta ahora la fecha una sola vez y descarta antes las citas de otros días. El algoritmo de §2 no cambia.
- **Los id de mensaje de WhatsApp (`wamid`) llevan el teléfono codificado en base64.** Por eso ya no se escriben en los logs, y `anonymize-customer` los borra de `webhook_events`.

**`pnpm anonymize-customer <teléfono>`** (solicitudes de supresión, `07-seguridad.md §4`)

- Sustituye el nombre por "Cliente" y el teléfono por un número ficticio que empieza por `000`, también en sus citas. Borra los motivos de cancelación, sus mensajes del outbox y sus eventos del webhook, y revoca sus enlaces.
- Conserva las citas, para que los informes no cambien. No se puede deshacer.
- Con citas pendientes se niega: hay que cancelarlas antes.
- En producción se ejecuta como `node dist/anonymize-customer.js <teléfono>`. Solo necesita `DATABASE_URL`.
- No alcanza a las copias de seguridad ni a los Excel ya descargados: hay que tenerlo en cuenta en `RUNBOOK.md` (F8).

## 13. Decisiones de F8 (diciembre de 2026)

Correcciones de la revisión de F5 y F6:

- **Bloqueo del inicio de sesión:** el intento se cuenta antes de comprobar la contraseña, en un solo `update`. Antes, muchos intentos simultáneos pasaban la comprobación del bloqueo a la vez. Con un correo desconocido también se comprueba un hash, para que el tiempo de respuesta no revele si existe.
- **Cita cancelada:** si su confirmación sigue sin enviarse, pasa a `FAILED` con motivo `APPOINTMENT_CANCELLED` y `payload = NULL`, en la misma transacción. Si WhatsApp la está enviando en ese momento, puede llegar igualmente.
- **Mensajes atrasados:** los de más de 24 h se guardan en `webhook_events` y no hacen nada más. Los más recientes sí reciben enlace, pero no hacen retroceder `last_inbound_at`.
- **Nombre del perfil:** los caracteres de control se cambian por espacios.
