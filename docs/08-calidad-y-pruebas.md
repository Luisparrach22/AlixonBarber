# 08 · Calidad y pruebas

## 1. Pirámide de pruebas

| Nivel | Herramienta | Qué cubre | Dónde |
|---|---|---|---|
| Unitarias | Vitest | Funciones puras: disponibilidad, formatos, transiciones de estado, escape de Excel, firma del webhook | `apps/api/test/unit`, `apps/web/src/**/*.test.ts` |
| Integración | Vitest + Testcontainers (PostgreSQL real) + `app.inject()` de Fastify | Endpoints completos con BD real, restricciones, transacciones, outbox | `apps/api/test/integration` |
| Componentes | Vitest + Testing Library | Componentes y pasos de la web con la API simulada (MSW) | `apps/web/src` |
| End-to-end | Playwright (móvil: iPhone 15 Pro y Pixel 7; el panel, también en escritorio) | Flujo completo navegador → API → BD con `WHATSAPP_DRIVER=fake` | `apps/web/e2e` |

**No se usa SQLite ni mocks de Prisma** para pruebas de integración: la restricción `EXCLUDE` solo existe en Postgres.

## 2. Cobertura mínima

- `apps/api/src/domain/**`: **90 %** de líneas y ramas.
- Resto de la API: 80 %.
- Web: 70 % (prioridad a la lógica del flujo y al cliente HTTP).
- CI falla si baja de estos umbrales.

## 3. Pruebas obligatorias (no negociables)

### Backend
1. Los 10 casos del motor de disponibilidad (`05-backend.md §2`).
2. **Concurrencia**: 20 peticiones simultáneas `POST /public/bookings` al mismo barbero y hora con 20 clientes y tokens distintos → exactamente **1** `201` y 19 `409 SLOT_TAKEN`; en BD una sola cita.
3. **Idempotencia**: mismo `Idempotency-Key` dos veces → una sola cita, ambas respuestas 201 idénticas.
4. Token: caducado → 410; revocado → 410; reutilizado tras reservar → `GET session` devuelve `USED`, `POST` devuelve 410.
5. Consumo atómico: si falla el INSERT de la cita, el token sigue sin usar.
6. Reserva crea **en la misma transacción** la fila de outbox de confirmación.
7. Servidor rechaza `start` desalineado, en el pasado, fuera de horario y fuera de horizonte (`SLOT_NOT_OFFERED`).
8. `BOOKING_LIMIT_REACHED` al superar RN-11.
9. Webhook: firma válida procesa; firma inválida → 401; mismo `wamid` dos veces → un solo token y un solo mensaje en outbox; límite de enlaces por hora.
10. Outbox: éxito marca `SENT` y borra payload; error transitorio programa reintento con backoff; 8 fallos → `FAILED`; dos workers simultáneos no envían el mismo mensaje.
11. Admin: rutas sin token → 401; transiciones de estado válidas e inválidas; bloqueo tras 5 logins fallidos; rotación de refresh y detección de reutilización.
12. Excel: el archivo se abre (leerlo con `read-excel-file` en el test), tiene las hojas y columnas esperadas, y una celda `=1+1` queda escapada.
13. La migración contiene `appointments_no_overlap` y `working_hours_no_overlap`.
14. La API no arranca si falta una variable de entorno obligatoria.

### Web
1. Cada paso: estados de carga, vacío, error y selección.
2. "Continuar" deshabilitado hasta elegir.
3. Doble pulsación en "Confirmar cita" envía una sola petición.
4. `SLOT_TAKEN` → E2 → "Elegir otra hora" vuelve al paso 3 con barbero y servicio conservados y horas refrescadas.
5. Token inválido → E1. Recarga tras confirmar → pantalla 05.
6. Formatos: `$65.000`, `1 h 15 min`, `10:30 a. m.` con la zona del negocio aunque el navegador esté en otra (test con `TZ=Europe/Madrid`).

### E2E (Playwright)
1. Camino feliz completo: simular mensaje entrante → abrir enlace → reservar → ver confirmación → comprobar mensaje en `FakeWhatsAppClient`.
2. Hora ocupada entre medias (crear cita por API admin mientras el usuario está en el paso 4).
3. Enlace caducado.
4. Accesibilidad: `@axe-core/playwright` sin violaciones *serious* ni *critical* en cada pantalla.

## 4. Herramientas de calidad

- ESLint (config recomendada de TypeScript + `react-hooks` + `jsx-a11y` en la web) y Prettier.
- `tsc --noEmit` en todos los paquetes.
- Husky + lint-staged: lint y formato en *pre-commit*.
- Lighthouse CI sobre la build de la web: rendimiento ≥ 90, accesibilidad ≥ 95 (móvil).

Decisiones de F0 (diciembre de 2026):

- **TypeScript 6.0.3** en lugar de la 7: `typescript-eslint` todavía no admite versiones `>=6.1`. Subir cuando lo soporte.
- **Husky** es una excepción aprobada a `AGENTS.md §6` (última publicación: noviembre de 2024).
- Para las reglas `jsx-a11y` se usa **`eslint-plugin-jsx-a11y-x`**, porque el paquete original no declara soporte para ESLint 10 ni publica desde octubre de 2024.

Decisiones de F2 (diciembre de 2026):

- **Luxon** es una excepción aprobada a `AGENTS.md §6` (última publicación: septiembre de 2025).
- La cobertura se mide con `@vitest/coverage-v8`. De momento solo se exige el umbral de `src/domain`.

## 5. Pipeline de CI (`.github/workflows/ci.yml`)

En cada PR y en `main`:

```
install (pnpm, caché) → lint → typecheck → test:unit → test:integration (servicio Postgres o Testcontainers)
→ test:coverage (tests de la API juntos; falla si el dominio baja del 90 %)
→ build → test:e2e (contra build + API con driver fake) → test:lighthouse → audit → gitleaks
```

Un PR no se fusiona con el CI en rojo.

## 6. Definition of Done global

Ver `AGENTS.md §3`. Además, para cada fase, los criterios de aceptación de `09-fases.md`.

Decisiones de F4 (diciembre de 2026):

- Las pruebas de la web se ejecutan con `TZ=Europe/Madrid` para comprobar que las horas salen en la zona del negocio.
- `pnpm test:coverage` exige ahora el 70 % de líneas y ramas en la web.

Decisiones de F7 (diciembre de 2026):

- **E2E**: `pnpm test:e2e` arranca una API con su propio Postgres y WhatsApp simulado (`apps/api/test/e2e/server.ts`), y la build de la web con las cabeceras de SEC-61. Necesita Docker y los puertos 3000 y 4173 libres. La primera vez: `pnpm --filter @barber/web exec playwright install chromium webkit`.
- Las rutas `/e2e/*` para leer los mensajes y caducar un enlace solo existen en ese servidor, no en la API.
- axe excluye un texto, el "a. m." de la tarjeta del paso 4, porque no sabe interpretar el degradado de la foto. Su contraste se midió a mano (`02-diseno.md §10`).
- **Lighthouse** (`pnpm test:lighthouse`): mide la raíz y el paso 1 de la reserva, tres veces cada uno. Resultado: rendimiento 99 y 97, accesibilidad 100 en ambos.
- **Vulnerabilidades**: `pnpm-workspace.yaml` fuerza versiones corregidas de `effect`, `mysql2` y `minimatch`, que llegan a través de otros paquetes. Quitarlas cuando Prisma y los demás las incluyan.

**Prueba de carga** (`pnpm test:load`, con autocannon; no va en la CI porque depende de la máquina)

50 usuarios a la vez, sin pausas, con 5.000 peticiones alternando días y horas y la agenda medio llena, en un MacBook Air:

| | p50 | p90 | p97,5 | Máxima | Errores |
|---|---|---|---|---|---|
| Resultado | 140 ms | 220 ms | **235 ms** | 331 ms | 0 |

autocannon no calcula el p95. Como el p97,5 está por debajo de 300 ms, el p95 también. Conviene repetirla en el servidor de F8, que será más lento.

Decisiones de F8 (diciembre de 2026):

- `pnpm build` construye la web siempre con `NODE_ENV=production`. Sin esto, Vite toma el `development` del `.env` local e incluye React en modo desarrollo: 210 KB gzip en lugar de 145.

Decisiones de F9 (enero de 2027):

- **E2E del panel** (`apps/web/e2e/admin.spec.ts`): sesión, reserva de la web que llega a la agenda y se completa, cita a mano que ocupa su hora, cambios del equipo y los ajustes que se ven en la web, y axe en cada pantalla.
- Cada navegador se lanza en una ejecución aparte, con su propia API y base de datos. Todos juntos pasarían de las 10 reservas por minuto que admite SEC-30.
- El servidor de los E2E tiene una ruta más, `/e2e/move-to-past/:id`, para poder completar una cita sin esperar a que empiece.
- Los cambios de barberos y servicios tardan hasta un minuto en verse en un navegador que ya tenía la web abierta, por la caché de `06-api-y-conexion.md §3`.
