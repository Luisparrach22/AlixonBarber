# 01 · Producto y reglas de negocio

## 1. Objetivo

Que los clientes de la barbería reserven una cita **en menos de un minuto** desde WhatsApp, sin llamadas ni mensajes de ida y vuelta, y que el dueño tenga la agenda ordenada sin trabajo manual.

## 2. Alcance de esta entrega (MVP web)

| Incluido | Fuera de alcance (versiones futuras) |
|---|---|
| Bot de WhatsApp que responde con enlace de reserva | App iOS del dueño (solo se construye su API) |
| Web de reservas móvil (4 pasos + confirmación + errores) | Recordatorios automáticos (plantilla de pago de Meta) |
| Confirmación automática por WhatsApp | Cancelar o mover cita desde WhatsApp por el cliente |
| API de administración (agenda, estados, equipo, servicios, horarios, ausencias, informes) | Pagos o señal online |
| Exportación de citas a Excel (.xlsx) | Varios locales / multi-empresa |
| Autenticación del dueño | Notificaciones push |
| Panel web del dueño: agenda, equipo, servicios, informes y ajustes (F9) | Subir fotos desde el panel |
| Web pública con servicios, equipo y dirección (F10) | Reservar sin pasar por WhatsApp |

## 3. Actores

- **Cliente**: persona que escribe por WhatsApp y reserva. No tiene cuenta ni contraseña; se identifica por su número de WhatsApp.
- **Dueño (admin)**: gestiona la barbería desde el panel web (`/admin`). Accede con correo y contraseña.
- **Sistema WhatsApp (Meta)**: envía eventos al webhook y recibe mensajes salientes.

## 4. Flujo principal del cliente

```
1. Cliente escribe cualquier mensaje al WhatsApp de la barbería.
2. Meta → POST /webhooks/whatsapp.
3. Sistema: busca o crea el cliente por su teléfono (wa_id) y guarda su nombre de perfil.
4. Sistema: genera un token de reserva (24 h, un solo uso) y responde:
   "¡Hola {nombre}! 💈 Reserva tu cita aquí: {WEB_URL}/r/{token}"
5. Cliente abre el enlace:
   Paso 1 Elige barbero → Paso 2 Elige servicio → Paso 3 Elige día y hora → Paso 4 Revisa (puede editar "A nombre de")
6. Pulsa "Confirmar cita" → POST /api/v1/public/bookings.
7. Sistema (una transacción): crea la cita, consume el token, encola el mensaje de confirmación.
8. Web muestra "¡Listo, {nombre}!" con botón "Volver a WhatsApp".
9. Worker envía: "✅ Cita confirmada: {servicio}, {día} a las {hora} con {barbero}. 📍 {dirección}".
```

### Flujos alternativos

| Caso | Comportamiento |
|---|---|
| Token caducado, usado o inexistente | Pantalla **E1 · Enlace caducado** con botón para pedir uno nuevo por WhatsApp |
| La hora se ocupa mientras el cliente completaba la reserva | Pantalla **E2 · Hora ocupada**; vuelve al paso 3 conservando barbero y servicio |
| El cliente escribe de nuevo teniendo un enlace activo | Se genera un enlace nuevo y se revocan los anteriores |
| El cliente supera el límite de enlaces (ver reglas) | Se responde "Ya te enviamos un enlace hace poco, revisa los mensajes anteriores" sin generar otro |
| El cliente ya tiene el máximo de citas futuras | El paso 4 muestra error `BOOKING_LIMIT_REACHED` con mensaje claro |
| Fallo al enviar la confirmación | La cita **sigue siendo válida**; el worker reintenta (ver `05-backend.md`) |
| Mensaje entrante no textual (audio, imagen, sticker) | Se trata igual que un texto: se responde con el enlace |

## 5. Reglas de negocio

Todos los valores marcados como *config* se leen de la tabla `business_settings` (ver `04-datos.md`) y tienen el valor por defecto indicado.

| ID | Regla | Valor por defecto |
|---|---|---|
| RN-01 | Zona horaria del negocio | `America/Bogota` *(config)* |
| RN-02 | Granularidad de las horas ofrecidas | 15 min *(config)* |
| RN-03 | Una hora solo se ofrece si **cabe la duración completa** del servicio dentro del horario del barbero y sin solapar otra cita | — |
| RN-04 | Margen entre citas del mismo barbero | 0 min *(config)* |
| RN-05 | Antelación mínima para reservar | 60 min *(config)* |
| RN-06 | Horizonte de reserva | 14 días desde hoy *(config)* |
| RN-07 | Días sin horario definido o con ausencia (vacaciones, festivo) no ofrecen horas | — |
| RN-08 | Dos citas no canceladas del mismo barbero **nunca** se solapan (restricción en BD) | — |
| RN-09 | Token de reserva: válido 24 h, un solo uso, ligado a un cliente | 24 h *(config)* |
| RN-10 | Máximo de enlaces generados por teléfono | 5 por hora *(config)* |
| RN-11 | Máximo de citas futuras activas (`CONFIRMED`) por cliente | 2 *(config)* |
| RN-12 | Barberos o servicios inactivos no se muestran ni se pueden reservar; sus citas existentes se mantienen | — |
| RN-13 | Precio y duración se **copian** a la cita al crearla (si luego cambia el servicio, la cita conserva sus valores) | — |
| RN-14 | Estados de cita: `CONFIRMED` → `COMPLETED` / `CANCELLED` / `NO_SHOW`. Desde un estado final no se puede volver | — |
| RN-15 | Solo las citas `CONFIRMED` ocupan horario | — |
| RN-16 | Nombre del cliente: se toma del perfil de WhatsApp y el cliente puede corregirlo en el paso 4 (2–60 caracteres) | — |

## 6. Datos iniciales (seed)

**Barberos:** Mateo, Bruno, Santi, Valeria, Ramón (todos activos; horario lunes a sábado 9:00–19:00, domingo cerrado).

**Servicios:**

| Nombre | Descripción | Duración | Precio (COP) |
|---|---|---|---|
| Corte | Lavado, corte y peinado | 60 min | 45.000 |
| Corte y barba | Con navaja y toalla caliente | 75 min | 65.000 |
| Barba | Perfilado, toalla caliente y aceites | 45 min | 35.000 |
| Afeitado clásico | Espuma caliente y bálsamo | 45 min | 40.000 |
| Full Mafia | Corte, barba, mascarilla y bebida | 105 min | 95.000 |

**Negocio:** "Barber Mafia", dirección "Calle 70 #5-21, local 3 · Bogotá".

## 7. Decisiones pendientes (confirmar con el cliente)

| # | Pregunta | Valor provisional usado en la especificación |
|---|---|---|
| D1 | ¿Zona horaria y país del negocio? | Bogotá, Colombia (COP) |
| D2 | ¿Horario real de cada barbero y festivos? | L–S 9:00–19:00 |
| D3 | ¿Cuántas citas futuras puede tener un cliente? | 2 |
| D4 | ¿Con cuánta antelación mínima se puede reservar? | 60 min |
| D5 | ¿Se permite elegir "cualquier barbero"? | No (MVP) |
| D6 | Número de WhatsApp Business y cuenta de Meta | Pendiente |
| D7 | Dominio | `reservas.<dominio>` y `api.<dominio>` |

## 8. Glosario

- **Token de reserva**: cadena aleatoria del enlace `/r/{token}` que identifica al cliente sin pedirle datos.
- **Ventana de atención (24 h)**: periodo tras el último mensaje del cliente en el que WhatsApp permite responder con mensajes libres.
- **Outbox**: tabla de mensajes pendientes de enviar que garantiza que ninguno se pierde.
- **Slot**: franja horaria de inicio ofrecida al cliente.
