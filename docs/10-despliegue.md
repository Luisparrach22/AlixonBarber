# 10 · Despliegue y operación

## 1. Entornos

| Entorno | Dominio | Datos | WhatsApp |
|---|---|---|---|
| Local | `localhost` | Seed | `fake` |
| Staging | `staging-reservas.<dominio>` / `staging-api.<dominio>` | Seed + pruebas | Número de prueba de Meta |
| Producción | `reservas.<dominio>` / `api.<dominio>` | Reales | Número de la barbería |

Staging y producción usan la **misma imagen Docker**; solo cambian las variables de entorno.

## 2. Opciones de alojamiento

| Opción | Ventajas | Inconvenientes |
|---|---|---|
| **VPS** (1 vCPU, 2 GB RAM) + Docker Compose + Caddy | Barato, control total, HTTPS automático con Caddy | Tú gestionas actualizaciones y backups |
| PaaS (Railway, Render, Fly.io) + Postgres gestionado | Despliegue sencillo, backups del proveedor | Más caro a medio plazo |
| Servidor casero | Coste cero | **No recomendado para un cliente**: cortes de luz o internet = reservas perdidas |

Recomendación para este cliente: **VPS o PaaS** con Postgres con backups automáticos. Las cuentas de pago, **a nombre del cliente**.

## 3. Topología (VPS)

```
Internet ─► Caddy (443, HTTPS automático)
              ├─ reservas.<dominio>  → archivos estáticos de apps/web (con cabeceras de seguridad de SEC-61)
              │    └─ /api/*         → api:3000 (mismo dominio que la web, ver 06 §12)
              └─ api.<dominio>       → api:3000
           api (Node, usuario no root)  ─► postgres:5432 (red interna, sin puerto público)
```

- Postgres **no** se expone a internet.
- Cortafuegos: solo 22 (SSH con clave, sin contraseña), 80 y 443.

## 4. Proceso de despliegue

1. Merge a `main` → CI construye y publica la imagen con etiqueta del commit (`ghcr.io/<usuario>/barber-api:<sha>`).
2. Despliegue a staging automático; a producción **manual con aprobación** (environment protegido de GitHub).
3. Al arrancar, el contenedor ejecuta `prisma migrate deploy`; si falla, no arranca y la versión anterior sigue sirviendo.
4. Comprobación posterior: `GET /ready` y una reserva de prueba en staging.
5. **Reversión**: volver a desplegar la etiqueta anterior. Las migraciones deben ser compatibles hacia atrás (añadir columnas primero, borrar en un despliegue posterior).

## 5. Backups

- `pg_dump` diario comprimido y cifrado, copiado **fuera del servidor** (almacenamiento de objetos S3 compatible).
- Retención: 7 diarios, 4 semanales, 6 mensuales.
- Prueba de restauración **mensual** en una BD temporal (documentada en `RUNBOOK.md`).

## 6. Monitorización y alertas

| Qué | Herramienta | Alerta |
|---|---|---|
| Caídas | UptimeRobot (u otro) sobre `/ready` cada 5 min | Email/WhatsApp al responsable |
| Errores | Sentry (API y web) | Error nuevo o >10 en 10 min |
| Outbox | Consulta programada: mensajes `FAILED` o `PENDING` con más de 15 min | Email diario si hay alguno |
| Disco y memoria | Proveedor del VPS | >80 % |
| Logs | stdout JSON del contenedor, rotación 14 días | — |

## 7. Puesta en marcha de WhatsApp

1. El cliente crea (o te da acceso a) su **Meta Business** y una app de tipo empresa con el producto WhatsApp.
2. Registrar el número de la barbería y verificar el negocio.
3. Crear un **usuario de sistema** con token permanente y permisos de mensajería → `WHATSAPP_ACCESS_TOKEN`.
4. Copiar `Phone number ID` y `App secret`.
5. Configurar el webhook: URL `https://api.<dominio>/webhooks/whatsapp`, `WHATSAPP_VERIFY_TOKEN`, suscribir `messages`.
6. Enviar un mensaje de prueba y comprobar enlace y confirmación.
7. (v2) Crear y aprobar la plantilla de utilidad para recordatorios.

## 8. Checklist de salida a producción

- [ ] Variables de entorno de producción cargadas y distintas de staging.
- [ ] Seed de catálogo real (barberos, servicios, horarios, fotos) y admin creado con contraseña fuerte.
- [ ] Política de privacidad publicada.
- [ ] Backups funcionando y restauración probada.
- [ ] Monitorización y alertas activas.
- [ ] Prueba completa con el número real.
- [ ] Lanzamiento suave (1–2 semanas en paralelo con el método anterior).
