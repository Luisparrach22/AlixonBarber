# AGENTS.md — Reglas obligatorias para agentes

Este archivo se lee **antes de cualquier tarea**. Si una instrucción de una fase contradice este archivo, gana este archivo; si detectas una contradicción, detente y repórtala en el PR.

## 1. Fuente de verdad

- Los documentos de `docs/` describen **qué** construir. No inventes funcionalidades, endpoints, campos ni pantallas que no estén especificados.
- Si algo no está especificado y bloquea tu trabajo: elige la opción más simple y segura, **documéntala** en la sección "Decisiones tomadas" del PR y en el `.md` correspondiente.
- Si cambias un contrato (esquema Zod, endpoint, tabla, código de error), actualiza **en el mismo PR** el documento afectado (`04-datos.md`, `06-api-y-conexion.md`, etc.).

## 2. Alcance por fase

- Trabaja **solo** en la fase asignada (`docs/09-fases.md`). No adelantes trabajo de fases futuras.
- No refactorices código ajeno a tu fase salvo que sea imprescindible; si lo haces, justifícalo.

## 3. Calidad mínima (Definition of Done)

Un PR solo está terminado si:

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build` pasan sin errores ni *warnings* nuevos.
- [ ] Toda lógica de negocio nueva tiene tests (ver `08-calidad-y-pruebas.md`).
- [ ] TypeScript en modo `strict`. **Prohibido** `any` (usa `unknown` + validación), `@ts-ignore` y `eslint-disable` sin comentario que lo justifique.
- [ ] No hay `console.log` en el código de producción (usa el logger).
- [ ] Se cumplen todos los criterios de aceptación de la fase.
- [ ] El PR incluye: resumen, lista de criterios marcados, decisiones tomadas y cómo probarlo.

## 4. Seguridad (no negociable)

- **Nunca** escribas secretos en el código ni en el repo. Usa variables de entorno y documenta cada una en `.env.example` (sin valores reales).
- Valida con Zod **toda** entrada externa (body, query, params, headers, webhooks, variables de entorno).
- No registres en logs: teléfonos completos, tokens, contraseñas, cabeceras `Authorization` ni el cuerpo de los webhooks.
- Toda escritura en BD que deba ser atómica va dentro de una transacción.
- Lee `docs/07-seguridad.md` antes de tocar autenticación, webhooks o tokens.

## 5. Convenciones

- Idioma del código: **inglés** (variables, funciones, tablas). Idioma de la interfaz y de los mensajes al usuario: **español**.
- Commits: [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `refactor:`).
- Ramas: `fase-N/descripcion-corta` (ej. `fase-2/availability-engine`).
- Fechas: en BD y API siempre en **UTC ISO 8601**. La zona horaria del negocio solo se usa para calcular y mostrar.
- Dinero: **enteros** en pesos colombianos (`priceCop`). Nunca `float`.
- Nombres de archivos: `kebab-case.ts`. Componentes React: `PascalCase.tsx`.

## 6. Dependencias

- Antes de añadir una dependencia, comprueba que no lo resuelva ya el stack definido en `03-arquitectura.md`.
- Usa la **última versión estable** de cada paquete en el momento de instalar y fija versiones con el lockfile (`pnpm-lock.yaml`).
- No añadas dependencias abandonadas (sin publicaciones en más de 12 meses) ni con vulnerabilidades conocidas (`pnpm audit`).

## 7. Cuando no estés seguro

Detente y deja una pregunta clara en el PR en lugar de suponer. Un PR incompleto con una pregunta es mejor que uno completo construido sobre una suposición equivocada.
