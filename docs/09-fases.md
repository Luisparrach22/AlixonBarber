# 09 · Plan por fases para agentes

Cada fase tiene: objetivo, documentos que el agente debe leer, entregables, criterios de aceptación (CA) y un **prompt listo para copiar**. Las fases se ejecutan en orden; F4 y F5 pueden ir en paralelo cuando F3 esté fusionada.

## Cómo usar este plan

1. Lanza **un agente constructor** por fase con su prompt.
2. Cuando abra el PR, lanza **un agente revisor** (prompt al final) que no haya participado en la construcción.
3. Revisa tú el resultado del revisor y el PR. Fusiona solo si todos los CA están en verde.
4. Si una fase falla dos veces seguidas, divídela en partes más pequeñas antes de reintentar.

**Plantilla común (anteponer a cada prompt):**

```
Eres un ingeniero de software senior. Trabajas en el monorepo "barber".
Lee primero AGENTS.md y respeta todas sus reglas.
Tu tarea es SOLO la fase indicada abajo. No implementes nada de otras fases.
Al terminar, abre un PR en la rama indicada con: resumen, criterios de aceptación marcados uno a uno,
decisiones tomadas y cómo probarlo. Si algo bloquea, pregunta en el PR en lugar de suponer.
```

---

## F0 · Base del repositorio

**Lee:** `AGENTS.md`, `03-arquitectura.md`, `08-calidad-y-pruebas.md §4–5`.
**Rama:** `fase-0/repo-base`

**Entregables**
- Monorepo pnpm con `apps/api`, `apps/web`, `packages/shared` según la estructura de `03-arquitectura.md`.
- TypeScript `strict` compartido (`tsconfig.base.json`), ESLint, Prettier, Husky + lint-staged.
- Scripts raíz: `dev`, `build`, `lint`, `typecheck`, `test`, `test:unit`, `test:integration`, `test:e2e`.
- API mínima: `buildApp()` con `/health`, validación de entorno con Zod, logger pino con `redact`, plugin de errores con el formato estándar, `X-Request-Id`.
- Web mínima: Vite + React + Router + Tailwind con `tokens.css` de `02-diseno.md` y la fuente Archivo autoalojada; página raíz con el logo.
- `packages/shared` con `errors.ts` (todos los códigos de `05-backend.md §8`).
- `docker-compose.yml` con Postgres para desarrollo; `.env.example` completo.
- CI de GitHub Actions con todos los pasos (los que aún no tengan tests deben pasar vacíos).

**CA**
- [ ] `pnpm install && pnpm lint && pnpm typecheck && pnpm test && pnpm build` pasa en limpio.
- [ ] `GET /health` responde 200 y la respuesta lleva `X-Request-Id`.
- [ ] La API no arranca si falta `DATABASE_URL` y dice qué falta (test).
- [ ] Un error lanzado en una ruta de prueba devuelve el formato estándar sin traza.
- [ ] La web muestra la raíz con fuente Archivo y colores de los tokens.
- [ ] CI en verde.

**Prompt:** *(plantilla común +)* `Fase F0 (rama fase-0/repo-base). Crea la base del monorepo según docs/03-arquitectura.md y la lista de entregables de docs/09-fases.md §F0. Sin lógica de negocio.`

---

## F1 · Base de datos

**Lee:** `01-producto-y-reglas.md`, `04-datos.md`, `07-seguridad.md §3`.
**Rama:** `fase-1/database`

**Entregables**
- `schema.prisma` con todas las tablas y enums de `04-datos.md`.
- Migración inicial con extensiones, `CHECK`, `EXCLUDE` e índices parciales en SQL.
- `seed.ts` idempotente.
- Helpers de test: arranque de Postgres con Testcontainers, aplicación de migraciones, limpieza entre tests.
- Mapeo de errores de Postgres → `DomainError` (`04-datos.md §5`).

**CA**
- [ ] `prisma migrate dev` desde cero y `pnpm db:seed` dos veces seguidas funcionan sin duplicados.
- [ ] Test: existen `appointments_no_overlap` y `working_hours_no_overlap`.
- [ ] Test: insertar dos citas CONFIRMED solapadas del mismo barbero falla con `23P01`; si una es CANCELLED, se permite.
- [ ] Test: los `CHECK` rechazan precio negativo, duración no múltiplo de 5 y `wa_id` con letras.
- [ ] El mapeo de errores convierte `23P01` en `SLOT_TAKEN`.

**Prompt:** *(plantilla común +)* `Fase F1 (rama fase-1/database). Implementa el modelo de datos exacto de docs/04-datos.md con Prisma y SQL manual para las restricciones, el seed y los helpers de test de integración.`

---

## F2 · Núcleo de dominio

**Lee:** `01-producto-y-reglas.md §5`, `05-backend.md §1–4, §7 (transiciones), §8`.
**Rama:** `fase-2/domain-core`

**Entregables**
- `lib/time.ts` y `Clock` inyectable.
- Motor de disponibilidad (función pura + servicio con repositorio).
- Servicio de tokens (`issue`, `resolve`, `consume`).
- Servicio `createBooking` con idempotencia, validación del slot en servidor, límite RN-11, transacción y fila de outbox.
- Función de transiciones de estado.
- **Sin rutas HTTP** todavía.

**CA**
- [ ] Los 10 casos de disponibilidad de `05-backend.md §2` como tests unitarios, en verde.
- [ ] Test de concurrencia: 20 clientes distintos reservan la misma hora a la vez → 1 éxito, 19 `SLOT_TAKEN`.
- [ ] Tests de token: caducado, revocado, usado, límite de enlaces por hora.
- [ ] Test: fallo al insertar la cita deja el token sin consumir.
- [ ] Test: una reserva crea su fila en `outbox_messages` en la misma transacción.
- [ ] Cobertura de `src/domain` ≥ 90 %.

**Prompt:** *(plantilla común +)* `Fase F2 (rama fase-2/domain-core). Implementa la lógica de docs/05-backend.md secciones 1 a 4 y las transiciones de estado, como servicios de dominio sin Fastify, con todos los tests indicados en docs/08-calidad-y-pruebas.md §3 (backend, puntos 1–8).`

---

## F3 · API pública (contrato congelado)

**Lee:** `06-api-y-conexion.md §1–3, §5, §7 (CORS)`, `07-seguridad.md` (SEC-13, SEC-30…32, SEC-53, SEC-54, SEC-60…62, SEC-70).
**Rama:** `fase-3/public-api`

**Entregables**
- Esquemas Zod en `packages/shared/src/schemas` para todos los endpoints públicos (request y response).
- Rutas `GET /public/session`, `/public/barbers`, `/public/services`, `/public/availability/days`, `/public/availability`, `POST /public/bookings`, `GET /ready`.
- Plugin de token de reserva (`X-Booking-Token`), rate limiting, CORS, helmet.
- Documentación OpenAPI generada desde Zod y servida en `/docs` **solo en desarrollo**.

**CA**
- [ ] Cada endpoint tiene tests de integración de éxito y de cada error listado en `06-api-y-conexion.md`.
- [ ] Las respuestas se validan contra el esquema compartido en los tests.
- [ ] `waId` nunca aparece en respuestas públicas (test).
- [ ] El token nunca aparece en logs (test que captura la salida del logger).
- [ ] Idempotencia y concurrencia verificadas también a nivel HTTP.
- [ ] Tras fusionar: **el contrato público queda congelado**. Cambios posteriores requieren actualizar este documento y avisar a F4.

**Prompt:** *(plantilla común +)* `Fase F3 (rama fase-3/public-api). Expón el dominio de F2 mediante los endpoints públicos de docs/06-api-y-conexion.md §3 con esquemas Zod compartidos, cumpliendo los requisitos SEC indicados en docs/09-fases.md §F3.`

---

## F4 · Web de reservas ∥ (paralelizable con F5)

**Lee:** `02-diseno.md` completo, `06-api-y-conexion.md §3 y §7`, Figma (página 📱 Pantallas).
**Rama:** `fase-4/booking-web`

**Entregables**
- Componentes UI de `02-diseno.md §3` con los tokens.
- Flujo `/r/:token`: carga, pasos 1–4, pantalla 05, E1, E2, raíz.
- Cliente HTTP tipado + TanStack Query según `06 §7`.
- Formatos con zona horaria del negocio.
- Tests de componentes con MSW.

**CA**
- [ ] Las 7 pantallas coinciden visualmente con Figma (adjuntar capturas a 440 px en el PR).
- [ ] Todos los tests de web de `08-calidad-y-pruebas.md §3` en verde.
- [ ] Funciona a 360 px de ancho sin desbordes y centrado en escritorio.
- [ ] Navegación con teclado y lector de pantalla en los selectores (roles `radiogroup`/`radio`).
- [ ] JS inicial < 200 KB gzip (`vite build` + informe).
- [ ] No se usa `localStorage`/`sessionStorage` para el token.

**Prompt:** *(plantilla común +)* `Fase F4 (rama fase-4/booking-web). Construye la web de reservas de docs/02-diseno.md consumiendo exclusivamente la API pública congelada en F3 mediante los esquemas de packages/shared. Adjunta capturas de cada pantalla al PR.`

---

## F5 · Integración con WhatsApp ∥ (paralelizable con F4)

**Lee:** `05-backend.md §5–6`, `06-api-y-conexion.md §6`, `07-seguridad.md` (SEC-11, SEC-14, SEC-20…23).
**Rama:** `fase-5/whatsapp`

**Entregables**
- Rutas `GET/POST /webhooks/whatsapp` con cuerpo crudo y verificación de firma.
- Procesamiento de mensajes entrantes (cliente, token, outbox) con idempotencia.
- `WhatsAppClient` (interfaz), `MetaWhatsAppClient`, `FakeWhatsAppClient`.
- Worker de outbox con `SKIP LOCKED`, backoff, ventana de 24 h, redacción del payload y apagado limpio.
- Script `pnpm dev:link <wa_id>`.

**CA**
- [ ] Tests del webhook y del outbox de `08-calidad-y-pruebas.md §3` (puntos 9 y 10) en verde.
- [ ] Ningún test hace llamadas reales a Meta.
- [ ] Payload a `NULL` tras `SENT` y tras `FAILED` (test).
- [ ] Probado manualmente con un número de prueba de Meta a través de un túnel (describir en el PR; opcional si aún no hay cuenta).

**Prompt:** *(plantilla común +)* `Fase F5 (rama fase-5/whatsapp). Implementa el webhook de WhatsApp, el patrón outbox y el worker según docs/05-backend.md §5–6 y docs/07-seguridad.md, usando un FakeWhatsAppClient en todos los tests.`

---

## F6 · API de administración y Excel

**Lee:** `05-backend.md §7`, `06-api-y-conexion.md §4`, `07-seguridad.md` (SEC-40…46, SEC-52).
**Rama:** `fase-6/admin-api`

**Entregables**
- Auth del dueño: login, refresh con rotación y detección de reutilización, logout, `me`, bloqueo por intentos.
- Agenda, cita manual, cambio de estado, catálogo (barberos, horarios, ausencias, servicios, ajustes).
- Informes y exportación Excel en streaming.
- `audit_log` en todas las acciones de escritura.
- Esquemas Zod admin en `packages/shared` (los usará la app iOS como referencia; publicar también el OpenAPI).

**CA**
- [ ] Todas las rutas admin rechazan sin token o con token caducado (test que recorre la lista de rutas registradas).
- [ ] Tests de auth (SEC-41, SEC-43) en verde.
- [ ] Test de Excel (`08 §3` punto 12) en verde.
- [ ] Informe calculado con una consulta agregada (revisar el SQL en el PR).
- [ ] Desactivar un barbero lo oculta en `/public/barbers` y mantiene sus citas.

**Prompt:** *(plantilla común +)* `Fase F6 (rama fase-6/admin-api). Implementa la API de administración de docs/06-api-y-conexion.md §4 con la autenticación de docs/07-seguridad.md (SEC-40 a SEC-46), informes y exportación Excel según docs/05-backend.md §7.`

---

## F7 · Endurecimiento y E2E

**Lee:** `07-seguridad.md` completo, `08-calidad-y-pruebas.md` completo, `03-arquitectura.md §7`.
**Rama:** `fase-7/hardening`

**Entregables**
- Pruebas E2E con Playwright de `08 §3`.
- Auditoría de seguridad contra la checklist de `07 §5` y cada `SEC-xx` (tabla en el PR: requisito → dónde se cumple → test).
- Lighthouse CI, `axe`, `pnpm audit`, `gitleaks` en CI.
- Script `anonymize-customer` y job de limpieza de payloads.
- Prueba de carga ligera (k6 o autocannon): 50 usuarios concurrentes consultando disponibilidad, p95 < 300 ms.

**CA**
- [ ] E2E en verde en CI con perfiles móviles.
- [ ] Tabla SEC completa sin requisitos pendientes.
- [ ] Lighthouse móvil: rendimiento ≥ 90, accesibilidad ≥ 95.
- [ ] Sin vulnerabilidades *high/critical*.
- [ ] Resultado de la prueba de carga adjunto.

**Prompt:** *(plantilla común +)* `Fase F7 (rama fase-7/hardening). Añade los tests E2E, audita y cierra todos los requisitos SEC de docs/07-seguridad.md, y completa las comprobaciones de calidad de docs/08-calidad-y-pruebas.md. Entrega en el PR la tabla de trazabilidad SEC → código → test.`

---

## F8 · Despliegue

**Lee:** `10-despliegue.md`.
**Rama:** `fase-8/deploy`

**Entregables**
- `Dockerfile` multi-stage de la API (usuario no root) y build estática de la web.
- `docker-compose.prod.yml` (API, web vía Caddy, Postgres) o configuración equivalente del proveedor elegido.
- Workflow de despliegue (manual con aprobación) y migraciones en el arranque.
- Backups diarios + script y prueba de restauración.
- Sentry y monitor de disponibilidad configurados.
- `RUNBOOK.md`: desplegar, revertir, restaurar backup, rotar secretos, conectar el número de WhatsApp.

**CA**
- [ ] Staging desplegado con HTTPS y `GET /ready` en verde.
- [ ] Restauración de un backup probada y documentada.
- [ ] Reversión a la versión anterior probada.
- [ ] Flujo completo probado en staging con un número de prueba de Meta.

**Prompt:** *(plantilla común +)* `Fase F8 (rama fase-8/deploy). Prepara el despliegue según docs/10-despliegue.md y escribe RUNBOOK.md con los procedimientos operativos.`

---

## F9 · Panel web del dueño

**Lee:** `02-diseno.md §11`, `05-backend.md §7`, `06-api-y-conexion.md §4 y §12`, `07-seguridad.md` (SEC-40 a SEC-47).
**Ramas:** `fase-9/<apartado>`, un PR por apartado.

**Entregables**
- Sesión del panel con cookie, inicio de sesión y navegación.
- Agenda, detalle de cita y cita a mano.
- Barberos, horarios, ausencias y servicios.
- Ajustes e informes con descarga en Excel.
- E2E y accesibilidad del panel.

**CA**
- [ ] Sin sesión, cualquier ruta del panel lleva al inicio de sesión. Con sesión, sigue activa al recargar.
- [ ] El token de renovación no es accesible desde JavaScript (test).
- [ ] Una reserva hecha desde la web aparece en la agenda, y una cita a mano ocupa su hora en la web.
- [ ] Solo se ofrecen los cambios de estado permitidos, y cancelar pide confirmación.
- [ ] Los cambios de barberos, horarios, ausencias, servicios y ajustes se reflejan en la web de reservas.
- [ ] Las cifras del informe coinciden con la hoja "Resumen" del Excel del mismo periodo.
- [ ] La web de reservas sigue por debajo de 200 KB de JS inicial.
- [ ] E2E en móvil y escritorio, y `axe` sin problemas graves ni críticos.

---

## F10 · Web pública

**Lee:** `02-diseno.md §12`, `06-api-y-conexion.md §12`.
**Ramas:** `fase-10/<apartado>`.

**Entregables**
- Portada con servicios, equipo y dirección, y `GET /public/business`.
- Cabecera con menú y página para direcciones desconocidas.
- Título, descripción, icono e imagen al compartir el enlace. `robots.txt`.

**CA**
- [ ] Si el dueño cambia un servicio, un precio o un barbero, la portada cambia.
- [ ] Si la API falla, la portada sigue mostrando cómo contactar.
- [ ] Se ve bien desde 360 px hasta escritorio.
- [ ] El menú funciona con el teclado y durante la reserva no aparece.
- [ ] Los buscadores no indexan `/r/` ni `/admin`.
- [ ] Lighthouse móvil: rendimiento de 90 o más y accesibilidad de 95 o más.

---

## Prompt del agente revisor (para cada PR)

```
Eres un revisor de código senior e independiente. NO escribiste este código.
1. Lee AGENTS.md, docs/09-fases.md (sección de la fase <N>) y los documentos que esa fase indica.
2. Revisa el PR <enlace o rama>.
3. Para CADA criterio de aceptación de la fase, indica: ✅ cumple (con evidencia: archivo/test) o ❌ no cumple (por qué).
4. Aplica la checklist de seguridad de docs/07-seguridad.md §5.
5. Busca: lógica de negocio en la capa HTTP, contratos que no coinciden con docs/06, tests que no prueban nada
   (sin aserciones o que siempre pasan), código muerto, TODOs sin issue.
6. No reescribas el código. Entrega un informe con: veredicto (APROBAR / CAMBIOS NECESARIOS),
   lista de problemas ordenada por gravedad y sugerencias concretas.
```
