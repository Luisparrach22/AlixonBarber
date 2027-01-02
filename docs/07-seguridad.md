# 07 · Seguridad y privacidad

Modelo de amenazas resumido y requisitos obligatorios. Cada requisito tiene un ID (`SEC-xx`) que los tests y el agente revisor deben comprobar.

## 1. Qué protegemos

| Activo | Riesgo si se compromete |
|---|---|
| Teléfonos y nombres de clientes | Fuga de datos personales (sanción legal, pérdida de confianza) |
| Agenda de la barbería | Citas falsas, borrados, sabotaje |
| Cuenta del dueño | Control total del sistema |
| Credenciales de Meta | Envío de mensajes en nombre de la barbería, costes |
| Disponibilidad del servicio | Pérdida de reservas |

## 2. Amenazas principales y mitigación

| Amenaza | Mitigación |
|---|---|
| Alguien reserva con el número de otra persona | El cliente solo se identifica por un token enviado a **su** WhatsApp (SEC-10) |
| Adivinar o reutilizar enlaces | Token de 256 bits, un solo uso, caducidad, revocación (SEC-10…13) |
| Webhooks falsos | Verificación de firma HMAC (SEC-20) |
| Reservas masivas / spam | Rate limiting y límites de negocio RN-10, RN-11 (SEC-30) |
| Robo de la cuenta del dueño | argon2id, bloqueo por intentos, JWT corto + refresh rotatorio (SEC-40…46) |
| Inyección SQL | Solo Prisma / consultas parametrizadas (SEC-50) |
| XSS | React escapa por defecto; prohibido `dangerouslySetInnerHTML`; CSP (SEC-51, SEC-60) |
| Inyección de fórmulas en Excel | Escapar celdas (SEC-52) |
| Fuga por logs | Redacción de datos sensibles (SEC-70) |
| Doble reserva por concurrencia | Restricción `EXCLUDE` (RN-08) |

## 3. Requisitos

### Tokens de reserva
- **SEC-10** Generar con `crypto.randomBytes(32)` codificado en base64url. Nunca `Math.random`, UUID ni datos derivados del teléfono.
- **SEC-11** Guardar solo `HMAC-SHA256(TOKEN_PEPPER, token)`. El token en claro solo existe en el mensaje de WhatsApp y en el payload del outbox hasta su envío.
- **SEC-12** Caducidad (24 h), un solo uso (consumo atómico en la transacción de la reserva) y revocación al emitir uno nuevo.
- **SEC-13** El token viaja en la ruta de la web (`/r/{token}`) y hacia la API **solo** en la cabecera `X-Booking-Token`. La web sirve `Referrer-Policy: no-referrer` para que el token no se filtre a terceros. No usar analítica de terceros en la web de reservas.
- **SEC-14** El payload del outbox se pone a `NULL` cuando el mensaje se envía o falla definitivamente. Un job diario descarta los mensajes de más de 48 h sin enviar y borra su payload por si acaso.

### Webhook de WhatsApp
- **SEC-20** Verificar `X-Hub-Signature-256` = `sha256=` + `HMAC-SHA256(WHATSAPP_APP_SECRET, cuerpo_crudo)` con comparación de tiempo constante (`crypto.timingSafeEqual`). Requiere acceso al cuerpo **crudo** (configurar el parser de Fastify para esa ruta). Firma ausente o inválida → 401, sin procesar.
- **SEC-21** Idempotencia por `provider_message_id` (`webhook_events`).
- **SEC-22** Límite de tamaño de cuerpo en el webhook: 256 KB.
- **SEC-23** Verificación GET: comparar `hub.verify_token` en tiempo constante.

### Abuso y disponibilidad
- **SEC-30** `@fastify/rate-limit` por IP (y por token cuando exista):
  - Público lectura: 120 req/min por IP.
  - `POST /public/bookings`: 10 req/min por IP y 5 por token.
  - `POST /admin/auth/login`: 5 req/min por IP.
  - Webhook: sin límite estricto por IP (Meta comparte IPs), protegido por la firma.
- **SEC-31** Límite de cuerpo global de 100 KB (salvo webhook).
- **SEC-32** Timeouts de servidor (`connectionTimeout`, `requestTimeout` de 30 s).

### Autenticación del dueño
- **SEC-40** Contraseñas con **argon2id** (parámetros por defecto de la librería o superiores). Longitud mínima 12.
- **SEC-41** Bloqueo: 5 intentos fallidos → bloqueo 15 min (`locked_until`), respuesta `ACCOUNT_LOCKED`. El mensaje de credenciales incorrectas es genérico ("Correo o contraseña incorrectos").
- **SEC-42** Access token JWT (HS256 con `jose`): 15 min, claims `sub`, `iat`, `exp`, `iss`, `aud`. Verificar algoritmo, emisor y audiencia.
- **SEC-43** Refresh token: opaco aleatorio (32 bytes), 30 días, guardado como SHA-256, **rotación** en cada uso. Si se presenta un refresh ya rotado → revocar toda la familia (detección de robo).
- **SEC-44** Logout revoca la familia.
- **SEC-45** En iOS, los tokens se guardarán en el **Keychain** (requisito para la fase de la app).
- **SEC-46** Login exitoso y fallido se registran en `audit_log` (sin la contraseña).
- **SEC-47** Panel web: el refresh token viaja solo en una cookie `HttpOnly`, `Secure` (en producción), `SameSite=Strict` y con `Path=/api/v1/admin/session`, y nunca en el cuerpo de la respuesta. El access token va en la cabecera `Authorization`, así que una página ajena no puede usar la sesión (CSRF).

### Código y datos
- **SEC-50** Prohibido concatenar SQL. `$queryRaw` solo con plantillas parametrizadas (`Prisma.sql`).
- **SEC-51** Prohibido `dangerouslySetInnerHTML` y `eval`.
- **SEC-52** Excel: prefijar con `'` los valores que empiecen por `= + - @ \t \r`.
- **SEC-53** Validar con Zod todo input; usar `.strict()` en bodies para rechazar campos desconocidos.
- **SEC-54** Respuestas de la API: solo los campos del DTO (no devolver entidades de Prisma directamente). El `waId` del cliente nunca se devuelve en endpoints públicos.

### Cabeceras y transporte
- **SEC-60** HTTPS obligatorio en producción (HSTS `max-age=31536000; includeSubDomains`).
- **SEC-61** API con `@fastify/helmet`. Web servida con: `Content-Security-Policy: default-src 'self'; img-src 'self' data: https:; connect-src 'self' https://api.<dominio> https://*.sentry.io; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- **SEC-62** CORS restringido (ver `06-api-y-conexion.md §7`).

### Logs y secretos
- **SEC-70** Configurar `pino` con `redact` para: `req.headers.authorization`, `req.headers.cookie`, `req.headers["x-booking-token"]`, `req.headers["x-hub-signature-256"]`, `*.password`, `*.refreshToken`, `*.token`, `*.waId`, `*.to_wa_id`. Los teléfonos que haya que registrar se enmascaran (`57300****567`). No registrar cuerpos de petición del webhook.
- **SEC-71** Secretos solo en variables de entorno / gestor de secretos del proveedor. `.env` en `.gitignore`. CI con *secret scanning* (p. ej. `gitleaks`).
- **SEC-72** Rotación: documentar cómo cambiar `JWT_*`, `TOKEN_PEPPER` (invalida enlaces activos) y el token de Meta.

### Dependencias y CI
- **SEC-80** `pnpm audit --prod` en CI; fallar con vulnerabilidades *high* o *critical*.
- **SEC-81** Dependabot o Renovate activado.
- **SEC-82** Imagen Docker con usuario no root, basada en una imagen oficial *slim* de Node LTS, sin herramientas de compilación en la imagen final (multi-stage).

## 4. Privacidad y protección de datos

- **Datos que se guardan:** teléfono (wa_id), nombre de perfil o el indicado por el cliente, historial de citas. **Nada más.** No se guarda el contenido de los mensajes de WhatsApp.
- **Base legal y aviso:** la web muestra un enlace a la **política de privacidad** en el paso 4 ("Al confirmar aceptas…") y en la raíz. Aplicar la ley del país del negocio: en Colombia, la Ley 1581 de 2012 (habeas data); si el negocio estuviera en España/UE, el RGPD. Confirmar el texto legal con un profesional.
- **Roles:** la barbería es responsable del tratamiento; el desarrollador/hosting, encargado (contrato de encargo).
- **Retención:** citas y clientes se conservan mientras haya relación comercial; definir con el cliente un plazo (p. ej. 3 años sin actividad → anonimizar `name` y `wa_id`). Implementar un script `anonymize-customer <waId>` para atender solicitudes de supresión.
- **Backups** cifrados y con la misma política de acceso que la BD.

## 5. Checklist del revisor de seguridad (por PR)

- [ ] ¿Hay alguna entrada externa sin validar con Zod?
- [ ] ¿Se registra algún dato sensible en logs?
- [ ] ¿Alguna consulta SQL construida con concatenación?
- [ ] ¿Algún endpoint admin sin el *hook* de autenticación?
- [ ] ¿Algún secreto o credencial en el diff?
- [ ] ¿Respuestas que devuelvan campos internos (`passwordHash`, `tokenHash`, `waId` en público)?
- [ ] ¿Nuevas dependencias justificadas y sin vulnerabilidades?

## 6. Rotación de secretos (SEC-72)

En todos los casos: cambiar la variable de entorno y reiniciar la API.

| Variable | Cómo se obtiene | Qué pasa al cambiarla |
|---|---|---|
| `JWT_ACCESS_SECRET` | `openssl rand -hex 32` | Los tokens de acceso dejan de valer. La app pide otro con el de renovación, sin volver a iniciar sesión |
| `TOKEN_PEPPER` | `openssl rand -hex 32` | Los enlaces de reserva ya enviados dejan de funcionar. El cliente escribe otra vez y recibe uno nuevo |
| `WHATSAPP_ACCESS_TOKEN` | Usuario de sistema de Meta Business | Crear el nuevo antes de revocar el antiguo. Los mensajes se reintentan durante unas 2 h 40 min |
| `WHATSAPP_APP_SECRET` | Panel de la app de Meta | Hasta reiniciar, los webhooks se rechazan con 401 y Meta los repite |
| `WHATSAPP_VERIFY_TOKEN` | Cualquier texto aleatorio | Hay que verificar otra vez el webhook en el panel de Meta |

Si se sospecha que han robado la cuenta del dueño, cambiar `JWT_ACCESS_SECRET` no basta: hay que revocar también sus tokens de renovación con `update refresh_tokens set revoked_at = now() where revoked_at is null;`.

## 7. Trazabilidad (auditoría de F7, diciembre de 2026)

Rutas desde `apps/api/`, salvo que se indique otra. Las pruebas `*.test.ts` están en `test/integration` si no se dice lo contrario.

| Requisito | Dónde se cumple | Prueba |
|---|---|---|
| SEC-10 | `src/lib/crypto.ts` | `booking-token.test.ts` |
| SEC-11 | `src/lib/crypto.ts`, `src/domain/booking-token/` | `booking-token.test.ts` (en la BD solo está el hash) |
| SEC-12 | `src/domain/booking-token/`, `src/domain/booking/create-booking.ts` | `booking-token.test.ts`, `create-booking.test.ts` |
| SEC-13 | `src/plugins/booking-token.ts`, `apps/web/index.html` | `public-api.test.ts` (el token en la URL no vale) |
| SEC-14 | `src/infra/outbox/outbox-worker.ts` | `outbox.test.ts` |
| SEC-20 | `src/http/webhooks/whatsapp.ts` | `whatsapp-webhook.test.ts` |
| SEC-21 | `src/domain/customers/incoming-message.ts` | `whatsapp-webhook.test.ts` |
| SEC-22 | `src/http/webhooks/whatsapp.ts` | `whatsapp-webhook.test.ts` |
| SEC-23 | `src/http/webhooks/whatsapp.ts` | `whatsapp-webhook.test.ts` |
| SEC-30 | `src/http/public/routes.ts`, `src/http/admin/auth.ts` | `http-security.test.ts`, `admin-auth.test.ts` |
| SEC-31 | `src/app.ts` | `http-security.test.ts` |
| SEC-32 | `src/app.ts` | `http-security.test.ts` |
| SEC-40 | `prisma/seed.ts`, `src/domain/auth/auth-service.ts` | `seed.test.ts`, `admin-auth.test.ts` |
| SEC-41 | `src/domain/auth/auth-service.ts` | `admin-auth.test.ts` |
| SEC-42 | `src/domain/auth/access-token.ts` | `admin-auth.test.ts` |
| SEC-43 | `src/domain/auth/auth-service.ts` | `admin-auth.test.ts` |
| SEC-44 | `src/domain/auth/auth-service.ts` | `admin-auth.test.ts` |
| SEC-45 | **App iOS**, fuera de este repositorio | — |
| SEC-46 | `src/domain/auth/auth-service.ts` | `admin-auth.test.ts` |
| SEC-47 | `src/http/admin/web-session.ts` | `admin-web-session.test.ts`, `apps/web/e2e/admin.spec.ts` |
| SEC-50 | Todo `src/`: solo `$queryRaw` con plantillas | Revisión: no hay `$queryRawUnsafe` ni `Prisma.raw` |
| SEC-51 | Toda la web; `apps/web/src/lib/env.ts` evita el `eval` de Zod | Revisión, y la CSP en `apps/web/e2e/booking.spec.ts` |
| SEC-52 | `src/infra/excel/appointments-workbook.ts` | `test/unit/escape-formula.test.ts`, `admin-reports.test.ts` |
| SEC-53 | `packages/shared/src/schemas/` (`strictObject` en los *bodies*) | `public-api.test.ts`, `admin-*.test.ts` |
| SEC-54 | Esquemas de respuesta de `src/http/` | `public-api.test.ts` (el teléfono nunca aparece) |
| SEC-60 | `src/app.ts` (HSTS). **El HTTPS se configura en F8** | `http-security.test.ts` (cabecera) |
| SEC-61 | API: `src/app.ts`. Web: `apps/web/vite.config.ts`. **En producción las pondrá Caddy (F8)** | `http-security.test.ts`, `apps/web/e2e/booking.spec.ts` |
| SEC-62 | `src/http/public/routes.ts` | `http-security.test.ts` |
| SEC-70 | `src/lib/logger.ts` | `test/unit/logger.test.ts`, `http-security.test.ts`, `whatsapp-webhook.test.ts` |
| SEC-71 | `src/config/env.ts`, `.gitignore`, gitleaks en la CI | `test/unit/env.test.ts`, CI |
| SEC-72 | §6 de este documento | — |
| SEC-80 | `.github/workflows/ci.yml` | CI |
| SEC-81 | `.github/dependabot.yml` | — |
| SEC-82 | **Imagen Docker: entregable de F8** | — |

Checklist de §5 repasada sobre todo el código: sin hallazgos abiertos. Dos cosas dependen de F8: `trustProxy`, sin el que todos los clientes comparten el límite de peticiones (`06-api-y-conexion.md §8`), y las tres filas marcadas.
