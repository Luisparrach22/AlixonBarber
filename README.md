# Barber — Especificación técnica para desarrollo por agentes

Sistema de reservas para la barbería **Barber Mafia**:

1. El cliente escribe por **WhatsApp**.
2. El bot responde con un **enlace único** de reserva.
3. En la **web** (móvil) elige barbero → servicio → día y hora → revisa → confirma.
4. El backend guarda la cita en **PostgreSQL** y envía la **confirmación por WhatsApp**.
5. El dueño gestiona todo desde una **API de administración** (consumida más adelante por la app iOS) y exporta a **Excel**.

> Diseño de referencia (Figma): https://www.figma.com/design/vrrvGp4taLqcYzUMemnQlg
> Página `📱 Pantallas` = flujo del cliente · Página `📲 App del dueño` = app iOS (fuera del alcance de esta entrega, solo su API).

---

## Desarrollo local

Requisitos: Node.js 26 (LTS), pnpm 12 (`npm install -g pnpm@12.30.1`) y Docker.

```bash
pnpm install
cp .env.example .env      # rellena los valores vacíos obligatorios: JWT_ACCESS_SECRET, TOKEN_PEPPER y SEED_ADMIN_*
docker compose up -d      # PostgreSQL en localhost:5432
pnpm db:migrate           # crea las tablas
pnpm db:seed              # datos iniciales; se puede repetir sin crear duplicados
pnpm dev                  # API en http://localhost:3000 (documentación en /docs) y web en http://localhost:5173
pnpm dev:link 573001234567  # simula un mensaje de ese teléfono y muestra su enlace de reserva
```

El contrato de la API está en [`docs/openapi.json`](docs/openapi.json).

Comprobaciones: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:coverage`, `pnpm build`, `pnpm test:e2e`, `pnpm test:lighthouse` y `pnpm test:load`. Los tests de integración, la cobertura y los tres últimos necesitan Docker en marcha: arrancan su propio PostgreSQL y no tocan la base de desarrollo. Antes de los E2E hay que instalar los navegadores (`docs/08-calidad-y-pruebas.md §6`).

---

## Orden de lectura

| # | Archivo | Para qué sirve | Lo necesita |
|---|---|---|---|
| 0 | [`AGENTS.md`](AGENTS.md) | Reglas obligatorias para cualquier agente | **Todos** |
| 1 | [`docs/01-producto-y-reglas.md`](docs/01-producto-y-reglas.md) | Alcance, flujos y reglas de negocio | Todos |
| 2 | [`docs/02-diseno.md`](docs/02-diseno.md) | Tokens, componentes, pantallas y estados | Frontend |
| 3 | [`docs/03-arquitectura.md`](docs/03-arquitectura.md) | Stack, monorepo, capas y decisiones | Todos |
| 4 | [`docs/04-datos.md`](docs/04-datos.md) | Modelo de datos, restricciones y migraciones | Backend |
| 5 | [`docs/05-backend.md`](docs/05-backend.md) | Lógica de negocio, algoritmos y servicios | Backend |
| 6 | [`docs/06-api-y-conexion.md`](docs/06-api-y-conexion.md) | Contrato REST, WhatsApp y conexión web ↔ API | Backend + Frontend |
| 7 | [`docs/07-seguridad.md`](docs/07-seguridad.md) | Requisitos de seguridad y privacidad | Todos |
| 8 | [`docs/08-calidad-y-pruebas.md`](docs/08-calidad-y-pruebas.md) | Estrategia de pruebas y Definition of Done | Todos |
| 9 | [`docs/09-fases.md`](docs/09-fases.md) | **Plan por fases, prompts y criterios de aceptación** | Orquestador |
| 10 | [`docs/10-despliegue.md`](docs/10-despliegue.md) | Entornos, despliegue, backups y monitorización | Fase final |

---

## Cómo lanzar los agentes (resumen)

1. Crea un repositorio vacío y copia esta carpeta tal cual (los `.md` viven en el repo).
2. Ejecuta las fases **en orden** siguiendo `docs/09-fases.md`. Cada fase tiene su *prompt* listo para copiar.
3. **Una fase = una rama = un Pull Request.** No empieces la siguiente hasta que la anterior cumpla sus criterios de aceptación y esté fusionada.
4. Solo se paralelizan las fases marcadas como paralelizables (F4 web y F5 WhatsApp), y **solo cuando el contrato de la API (F3) esté congelado**.
5. Tras cada fase, lanza un **agente revisor** (prompt incluido en `09-fases.md`) que verifique los criterios sin haber escrito el código.

```
F0 Base del repo ─► F1 Datos ─► F2 Núcleo de dominio ─► F3 API pública
                                                          ├─► F4 Web de reservas ─┐
                                                          └─► F5 WhatsApp ────────┤
                                                                                   ▼
                                       F6 API admin + Excel ─► F7 Endurecimiento + E2E ─► F8 Despliegue
```

---

## Recomendaciones clave

1. **La base de datos es la última defensa.** Las reglas críticas (no solapar citas, token de un solo uso) se garantizan con restricciones de PostgreSQL, no solo con código.
2. **El contrato manda.** Los esquemas Zod de `packages/shared` son la única fuente de verdad de los datos que viajan entre web y API. Si cambian, se actualiza `06-api-y-conexion.md` en el mismo PR.
3. **Nada externo en los tests.** WhatsApp se usa a través de una interfaz; en pruebas se inyecta un cliente falso.
4. **Los mensajes salientes no se pierden.** Se usa el patrón *outbox*: la confirmación se guarda en la misma transacción que la cita y un *worker* la envía con reintentos.
5. **Pequeño y verificable.** Que los agentes trabajen en PRs pequeños con tests; un PR de 3.000 líneas es imposible de revisar.
6. **Tú eres el responsable final.** Revisa cada PR (aunque lo haya revisado un agente), sobre todo seguridad y migraciones.

Decisiones abiertas que debes confirmar con el cliente antes de F1: ver la sección *Decisiones pendientes* de `docs/01-producto-y-reglas.md`.
# AlixonBarber
