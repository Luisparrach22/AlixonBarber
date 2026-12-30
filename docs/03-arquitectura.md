# 03 · Arquitectura

## 1. Vista general

```
                ┌──────────────────────┐
   Cliente ───► │ WhatsApp (Meta Cloud │ ──webhook──┐
   (móvil)      │        API)          │ ◄──envío───┼──────────────┐
                └──────────────────────┘            │              │
                                                    ▼              │
 ┌───────────────────┐   HTTPS/JSON   ┌──────────────────────────┐ │
 │  apps/web          │ ─────────────► │  apps/api  (Fastify)     │ │
 │  React + Vite (SPA)│ ◄───────────── │  ├─ HTTP (rutas)         │ │
 └───────────────────┘                │  ├─ Dominio (servicios)  │ │
                                       │  ├─ Infra (Prisma, WA)   │ │
 ┌───────────────────┐   HTTPS/JSON   │  └─ Worker outbox ───────┼─┘
 │ App iOS (futura)  │ ─────────────► │                          │
 └───────────────────┘                └────────────┬─────────────┘
                                                    │ SQL
                                            ┌───────▼────────┐
                                            │  PostgreSQL     │
                                            └────────────────┘
```

**Principio:** la API es el único punto que toca la base de datos y WhatsApp. La web y la futura app iOS son clientes de la API.

## 2. Stack

| Capa | Tecnología | Motivo |
|---|---|---|
| Lenguaje | TypeScript (`strict`) en todo menos iOS | Un lenguaje y tipos compartidos |
| Runtime | Node.js **LTS activa** (comprobar en nodejs.org al iniciar) | Estable y con soporte |
| Gestor de paquetes | pnpm (workspaces) | Monorepo rápido |
| API | Fastify + `fastify-type-provider-zod` | Rendimiento, validación tipada |
| Validación | Zod | Esquemas compartidos web ↔ API |
| ORM | Prisma 7 (ver `04-datos.md §7`) | Migraciones y tipos generados |
| Base de datos | PostgreSQL (versión estable vigente) | Restricción de exclusión anti-solapes |
| Fechas | Luxon | Zonas horarias explícitas |
| Auth admin | argon2 (hash) + `jose` (JWT) | Estándares sólidos |
| Excel | `write-excel-file` (ver `05-backend.md §11`) | Genera .xlsx con filtros y formatos |
| Logs | pino (incluido en Fastify) | JSON estructurado |
| Web | React + Vite + React Router | SPA ligera |
| Datos en la web | TanStack Query | Caché, reintentos y estados de carga |
| Estilos | Tailwind CSS + tokens CSS | Fiel al sistema de diseño |
| Tests | Vitest, Testcontainers (Postgres real), Playwright | Ver `08-calidad-y-pruebas.md` |
| Calidad | ESLint, Prettier, `tsc --noEmit` | — |
| CI | GitHub Actions | — |
| Contenedores | Docker + Docker Compose | Mismo entorno en local y producción |
| Errores en producción | Sentry (API y web) | — |

## 3. Estructura del monorepo

```
barber/
├── AGENTS.md
├── README.md
├── docs/                         # Esta especificación
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts
│   │   ├── src/
│   │   │   ├── main.ts           # Arranque HTTP + worker
│   │   │   ├── app.ts            # buildApp(): registra plugins y rutas (usado por tests)
│   │   │   ├── config/env.ts     # Validación Zod de variables de entorno
│   │   │   ├── plugins/          # auth, errors, rate-limit, security headers, raw-body
│   │   │   ├── http/
│   │   │   │   ├── public/       # Rutas públicas (web de reservas)
│   │   │   │   ├── admin/        # Rutas de administración
│   │   │   │   └── webhooks/     # WhatsApp
│   │   │   ├── domain/           # Lógica pura y servicios de negocio (sin Fastify)
│   │   │   │   ├── availability/
│   │   │   │   ├── booking/
│   │   │   │   ├── booking-token/
│   │   │   │   ├── customers/
│   │   │   │   ├── catalog/      # barberos, servicios, horarios, ausencias
│   │   │   │   ├── reports/
│   │   │   │   └── errors.ts     # DomainError + códigos
│   │   │   ├── infra/
│   │   │   │   ├── db.ts         # PrismaClient único
│   │   │   │   ├── whatsapp/     # WhatsAppClient (interfaz) + MetaWhatsAppClient + FakeWhatsAppClient
│   │   │   │   ├── outbox/       # Encolar y worker de envío
│   │   │   │   └── excel/
│   │   │   └── lib/              # time.ts, crypto.ts, ids.ts
│   │   └── test/
│   │       ├── unit/
│   │       ├── integration/
│   │       └── helpers/
│   └── web/
│       ├── src/
│       │   ├── main.tsx
│       │   ├── app/              # router, providers
│       │   ├── features/booking/ # pasos, estado del flujo, hooks de datos
│       │   ├── components/ui/    # componentes del sistema de diseño
│       │   ├── lib/api-client.ts # cliente HTTP tipado
│       │   ├── lib/format.ts     # precio, hora, duración
│       │   └── styles/tokens.css
│       └── e2e/                  # Playwright
├── packages/
│   └── shared/
│       └── src/
│           ├── schemas/          # Zod: request/response de la API
│           ├── errors.ts         # Códigos de error (enum compartido)
│           └── index.ts
├── docker-compose.yml            # Postgres para desarrollo
├── docker-compose.prod.yml
├── .env.example
└── .github/workflows/ci.yml
```

## 4. Capas del backend y reglas de dependencia

```
http  ──►  domain  ──►  infra
  │                       ▲
  └───────────────────────┘ (solo para inyectar dependencias)
```

- **http**: valida entrada con Zod, llama al servicio de dominio, transforma el resultado a la respuesta. **Sin lógica de negocio.**
- **domain**: reglas de negocio. Funciones puras donde sea posible (p. ej. el cálculo de disponibilidad). Recibe sus dependencias (repositorio, reloj, WhatsApp) por parámetro → fácil de testear.
- **infra**: Prisma, cliente de WhatsApp, Excel, outbox.
- `domain` **no** importa Fastify. `http` **no** importa Prisma directamente.
- El **reloj** se inyecta (`Clock` con `now(): DateTime`) para poder probar fechas.

## 5. Decisiones de arquitectura (ADR resumidos)

| # | Decisión | Alternativa descartada | Motivo |
|---|---|---|---|
| ADR-1 | Monolito modular (una API) | Microservicios | Un negocio pequeño; menos piezas que fallen |
| ADR-2 | Restricción `EXCLUDE` en Postgres contra solapes | Bloqueos en la aplicación | Garantía atómica ante concurrencia |
| ADR-3 | Outbox + worker en el mismo proceso | Cola externa (Redis/SQS) | Sin infraestructura extra; suficiente volumen |
| ADR-4 | Token opaco aleatorio, guardado como hash | JWT en el enlace | Revocable, de un solo uso, no filtra datos |
| ADR-5 | SPA estática servida por CDN/proxy | SSR (Next.js) | No necesita SEO; más simple de desplegar |
| ADR-6 | Excel generado bajo demanda | Excel como copia de datos | Una sola fuente de verdad: Postgres |
| ADR-7 | `packages/shared` con Zod | Tipos duplicados | Cambios de contrato detectados por el compilador |
| ADR-8 | API versionada `/api/v1` | Sin versión | La app iOS se actualiza más lento que la web |

## 6. Configuración (variables de entorno)

Todas se validan al arrancar con Zod en `config/env.ts`; si falta una, la API **no arranca** y dice cuál.

| Variable | Ejemplo | Descripción |
|---|---|---|
| `NODE_ENV` | `production` | `development` \| `test` \| `production` |
| `PORT` | `3000` | Puerto HTTP |
| `DATABASE_URL` | `postgresql://...` | Conexión a Postgres |
| `PUBLIC_WEB_URL` | `https://reservas.barbermafia.co` | Base del enlace de reserva y CORS |
| `ADMIN_ALLOWED_ORIGINS` | `https://admin...` | Orígenes extra para CORS admin (opcional) |
| `JWT_ACCESS_SECRET` | 64+ caracteres aleatorios | Firma del access token |
| `JWT_REFRESH_SECRET` | 64+ caracteres aleatorios | Firma del refresh token |
| `TOKEN_PEPPER` | 32+ caracteres aleatorios | Pimienta para el hash de tokens de reserva |
| `WHATSAPP_PHONE_NUMBER_ID` | `1234567890` | ID del número en Meta |
| `WHATSAPP_ACCESS_TOKEN` | — | Token de sistema de Meta |
| `WHATSAPP_APP_SECRET` | — | Para verificar la firma del webhook |
| `WHATSAPP_VERIFY_TOKEN` | — | Para la verificación GET del webhook |
| `WHATSAPP_GRAPH_VERSION` | `vXX.0` | Versión vigente de la Graph API |
| `WHATSAPP_DRIVER` | `meta` \| `fake` | `fake` en local y tests |
| `OUTBOX_WORKER_ENABLED` | `true` \| `false` | Envío de los mensajes pendientes en segundo plano. Opcional, `true` por defecto |
| `SENTRY_DSN` | — | Opcional |
| `LOG_LEVEL` | `info` | — |

Web (`apps/web`, prefijo `VITE_`): `VITE_API_URL`, `VITE_WHATSAPP_NUMBER` (formato internacional sin `+`), `VITE_SENTRY_DSN`, `VITE_PRIVACY_URL` (opcional: enlace a la política de privacidad).

## 7. Requisitos no funcionales

| Requisito | Objetivo |
|---|---|
| Rendimiento web | LCP < 2,5 s en 4G; JS inicial < 200 KB gzip |
| Rendimiento API | p95 < 300 ms en endpoints públicos |
| Disponibilidad | 99,5 % mensual |
| Concurrencia | Cero citas solapadas bajo reservas simultáneas (probado) |
| Recuperación | Backup diario, restauración probada, RPO ≤ 24 h |
| Compatibilidad | Safari iOS y Chrome Android de los últimos 2 años |
