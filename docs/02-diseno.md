# 02 · Diseño (UI/UX de la web de reservas)

> Fuente visual: Figma `Barber` → página **📱 Pantallas** (pantallas 01–05, E1, E2) y **🧩 Componentes**.
> https://www.figma.com/design/vrrvGp4taLqcYzUMemnQlg
> Si este documento y Figma difieren, **gana Figma** en lo visual y **este documento** en comportamiento.

## 1. Principios

1. **Móvil primero.** Diseño base 440 × 956 (iPhone 17 Pro Max). Debe verse bien desde 360 px de ancho.
2. **Una decisión por pantalla.** Cada paso pide una sola cosa.
3. **El botón principal siempre visible** abajo, fijo, respetando `safe-area-inset-bottom`.
4. **Sin sorpresas.** El precio y la duración se ven antes de confirmar.
5. **Escritorio**: el contenido se centra en una columna de máximo 480 px sobre el fondo `color/bg`.

## 2. Tokens

Implementar como variables CSS en `apps/web/src/styles/tokens.css` y mapearlas en la configuración de Tailwind. **No usar colores ni tamaños sueltos en los componentes.**

### Colores

| Token | Hex | Uso |
|---|---|---|
| `--color-bg` | `#F2F1EF` | Fondo de página |
| `--color-surface` | `#FFFFFF` | Tarjetas, filas |
| `--color-surface-muted` | `#E8E7E4` | Botones de número, días, horas |
| `--color-ink` | `#111111` | Texto principal |
| `--color-ink-muted` | `#666666` | Texto secundario |
| `--color-ink-disabled` | `#B4B3B0` | Texto deshabilitado |
| `--color-line` | `#D9D8D5` | Bordes y divisores |
| `--color-accent` | `#EF7B32` | CTA, selección, progreso |
| `--color-accent-text` | `#B44E0E` | Texto naranja sobre fondo claro |
| `--color-accent-soft` | `#FCEADF` | Fondo de elemento seleccionado |
| `--color-accent-disabled` | `#F6CBB0` | CTA deshabilitado |
| `--color-dark` | `#141414` | Cabecera de la tarjeta de cita |
| `--color-on-dark` | `#FFFFFF` | Texto sobre oscuro |
| `--color-danger` | `#C8372D` | Errores y acciones destructivas |

### Tipografía

Fuente: **Archivo** (Google Fonts, autoalojada con `@fontsource/archivo`, pesos 400, 500, 600, 800 italic y 900 italic). Respaldo: `system-ui, sans-serif`.

| Estilo | Peso / estilo | Tamaño / interlineado | Transformación |
|---|---|---|---|
| Display/XL | Black Italic | 40 / 100 % | MAYÚSCULAS |
| Display/L | Black Italic | 32 / 100 % | MAYÚSCULAS |
| Display/M | Black Italic | 22 / 110 % | MAYÚSCULAS |
| Display/Time | Black Italic | 56 / 100 % | — |
| Display/Vertical | Black Italic | 84 / 90 % | MAYÚSCULAS, rotado 90° |
| Title/Card | Black Italic | 17 / 120 % | MAYÚSCULAS |
| Title/Price | Black Italic | 19 / 120 % | — |
| Title/Slot | Black Italic | 20 / 120 % | — |
| Title/Number | Black Italic | 24 / 120 % | — |
| Title/Time | Black Italic | 26 / 120 % | — |
| Button/L | Black Italic | 20 / 120 % | — |
| Button/M | SemiBold | 14 / 140 % | — |
| Brand | Medium | 17 / 120 % | — |
| Overline | ExtraBold Italic | 13 / 120 %, +0.5 px | MAYÚSCULAS |
| Body/M | Regular | 15 / 140 % | — |
| Body/M Strong | SemiBold | 15 / 140 % | — |
| Body/S | Regular | 13 / 140 % | — |
| Label/S | SemiBold | 12 / 130 % | — |
| Caption | Medium | 11 / 130 % | — |

### Espaciado y forma

- Escala de espaciado: 4, 8, 12, 16, 20, 24, 32, 40 px. Margen lateral de página: **24 px**.
- Radio: 2 px (estética recta, deliberada). Insignias: 4 px.
- Sombra de tarjeta (opcional): `0 2px 8px rgba(0,0,0,.06)`.
- Objetivo táctil mínimo: **44 × 44 px**.

## 3. Componentes (mapeo Figma → React)

| Figma | Componente React | Props principales |
|---|---|---|
| Header | `<AppHeader />` | — (logo "BM │ Barber Mafia") |
| Progreso | `<StepProgress step={1-4} />` | `step` |
| Botón | `<Button variant="primary\|secondary" disabled loading />` | `children`, `icon` |
| Selector barbero | `<BarberNumber selected />` | `number`, `onSelect` |
| Hero barbero | `<BarberHero barber />` | foto, nombre vertical, indicador 1–5 |
| Resumen barbero | `<BarberSummaryBar />` | foto, etiqueta, nombre, `onChange` ("Cambiar") |
| Tarjeta servicio | `<ServiceCard selected />` | nombre, descripción, precio, duración |
| Día | `<DayChip state="available\|closed" selected />` | día, número |
| Hora | `<TimeSlot state="available\|taken" selected />` | etiqueta |
| Etiqueta sección | `<SectionLabel />` | texto |
| Tarjeta cita | `<AppointmentCard />` | barbero, hora, filas |
| Fila resumen | `<SummaryRow />` | etiqueta, valor |
| Tarjeta confirmación | `<ConfirmationCard />` | hora, día, servicio, barbero, precio |

Iconos: SVG inline de 24 px, trazo 2 px, `currentColor` (arrow-right, check, search, menu, chat, close, map-pin, clock).

## 4. Pantallas y comportamiento

Ruta base: `/r/:token`. El estado del flujo vive en memoria (React state / contexto), **no** en la URL ni en `localStorage`, salvo `step` en la URL para que el botón "atrás" del navegador funcione (`/r/:token?paso=2`).

### Carga inicial (`/r/:token`)
- Muestra esqueleto de carga.
- Llama a `GET /public/session` (token en cabecera). Si responde 410/404 → **E1**.
- En paralelo carga barberos y servicios.

### 01 · Elige barbero
- Hero con foto, nombre en vertical e indicador del barbero seleccionado.
- Botones numéricos 1–N (uno por barbero activo, orden `displayOrder`). Por defecto, seleccionado el primero.
- "Agendar cita" → paso 2. "Ayuda por WhatsApp" → `https://wa.me/{WHATSAPP_NUMBER}`.

### 02 · Elige servicio
- Progreso 2/4, barra del barbero con "Cambiar" (vuelve al paso 1).
- Lista de servicios activos. Selección única.
- "Continuar" deshabilitado hasta elegir.

### 03 · ¿Cuándo vienes?
- Progreso 3/4, barra con "{servicio} · {duración}".
- Fila de días del horizonte (RN-06) agrupados por mes; los días sin horas libres aparecen como **cerrado** (no pulsables).
- Al elegir día: `GET /public/availability`. Horas agrupadas en **Mañana** (< 12:00) y **Tarde**.
- Horas no disponibles: tachadas, no pulsables.
- Texto inferior: "Elige una hora para continuar" o "Elegiste las 10:30 a. m.".
- Si cambia el día, se borra la hora elegida.

### 04 · Revisa tu cita
- Tarjeta con foto del barbero, hora grande, filas Día / Servicio / Precio / **A nombre de** (editable, con lápiz; validación 2–60 caracteres).
- "Confirmar cita": muestra estado `loading`, deshabilita doble pulsación y envía `POST /public/bookings` con `Idempotency-Key`.
- Respuestas: 201 → **05**; `SLOT_TAKEN` → **E2**; `TOKEN_*` → **E1**; `BOOKING_LIMIT_REACHED` → aviso en la misma pantalla; otro error → aviso genérico con "Reintentar".

### 05 · Cita confirmada
- Insignia naranja con check (rotada −6°), "¡LISTO, {NOMBRE}!", texto "Tu cita quedó agendada. Te enviamos la confirmación por WhatsApp."
- Tarjeta de confirmación, dirección del local, botón "Volver a WhatsApp".
- Si el usuario recarga la página: el token ya está consumido → `GET /public/session` devuelve `booking` (ver `06-api-y-conexion.md`) y se vuelve a mostrar esta pantalla, **no** E1.

### E1 · Enlace caducado
Insignia oscura con reloj, "ESTE ENLACE YA CADUCÓ", explicación, botón "Pedir nuevo enlace" → WhatsApp.

### E2 · Hora ocupada
Insignia oscura con ✕, "ESA HORA SE ACABA DE OCUPAR", botón "Elegir otra hora" (vuelve al paso 3, refresca disponibilidad, conserva barbero y servicio) y "Ayuda por WhatsApp".

### Raíz `/` y rutas desconocidas
Página simple con el logo y "Para reservar, escríbenos por WhatsApp" + botón. Nunca un 404 técnico.

## 5. Formatos de presentación

| Dato | Formato | Ejemplo |
|---|---|---|
| Precio | `Intl.NumberFormat('es-CO', {style:'currency', currency:'COP', maximumFractionDigits:0})` | $65.000 |
| Duración | `1 h`, `45 min`, `1 h 15 min` | 1 h 45 min |
| Hora | 12 h con `a. m.` / `p. m.` | 10:30 a. m. |
| Día corto | `LUN 7` | MIÉ 9 |
| Día largo | `lunes 7 de diciembre` | — |

Todas las fechas se muestran en la **zona horaria del negocio**, que la API devuelve en `GET /public/session` (no se usa la del dispositivo).

## 6. Accesibilidad

- Contraste AA mínimo (el texto blanco sobre `--color-accent` **no** cumple: el CTA usa texto `--color-ink`).
- Elementos seleccionables con `role="radio"`/`aria-checked` dentro de `role="radiogroup"`; navegables con teclado.
- Horas tachadas con `aria-disabled="true"` y texto accesible "10:00, no disponible".
- Imágenes con `alt` ("Foto de Mateo").
- Respetar `prefers-reduced-motion` (sin animaciones de transición).
- `lang="es"` en `<html>`.

## 7. Animaciones

Transición entre pasos: deslizamiento + fundido de 250 ms `ease-out`. Selección: cambio de fondo y borde de 150 ms. Nada más.

## 8. Imágenes

Las fotos de los barberos vienen de la API (`photoUrl`). Mientras no haya foto real, se muestra un marcador gris con la inicial del nombre. Formato recomendado: WebP, 640 × 960 (retrato) y 160 × 160 (avatar), con `loading="lazy"` salvo la del hero.

## 9. Decisiones de F4 (diciembre de 2026)

- **Tipografía**: se añaden a la tabla Title/Time, Button/M y Brand, que Figma usa y faltaban. Display/XL lleva −1 px entre letras y Display/L −0,5 px. Se carga también Archivo 400 cursiva ("Barbero profesional").
- **Selectores**: números de barbero, servicios, días y horas usan `<input type="radio">` nativos dentro de un `radiogroup` (componente `RadioOption`). El navegador da el rol, el estado y las flechas del teclado. Los no disponibles usan `disabled`, que los lectores anuncian igual que `aria-disabled`.
- **Fila de días**: Figma muestra 7 días y el horizonte tiene más, así que la fila se desplaza de lado, con el nombre de cada mes encima. Se preselecciona el primer día con horas libres.
- **"Abrimos de lunes a sábado"** (Figma, paso 3) no se muestra: la API no devuelve el horario de apertura.
- **Lupa y menú** de la cabecera son decorativos: ningún documento define qué hacen.
- **Miniaturas**: la API da una sola foto por barbero, el retrato de 640 × 960. Las miniaturas recortan la cara de ese mismo retrato, con el encuadre de Figma.
- **Pantallas pequeñas**: la foto del paso 1 baja de altura (hasta 288 px) y los nombres largos encogen para que quepan.
- **Enlace usado o caducado a mitad del flujo**: con cualquier error `TOKEN_*` se vuelve a pedir la sesión. Si el enlace ya se usó se muestra la 05; si no, la E1.
- **Política de privacidad** (`07-seguridad.md §4`): el enlace sale de `VITE_PRIVACY_URL` y no se muestra mientras esté vacía. Hay que rellenarla antes de publicar (`10-despliegue.md`).
- **Contraste**: resuelto en F7 (§10).

## 10. Decisiones de F7 (diciembre de 2026)

Tres colores cambian respecto a Figma para cumplir AA:

- **Texto naranja sobre fondo claro** ("Cambiar" y el mes): usa `--color-accent-text` (#B44E0E, contraste 4,6 o más). Botones, bordes y selección siguen con `--color-accent`.
- **Texto secundario**: de #6B6B6B a #666666, porque el día de la semana sobre `--color-surface-muted` se quedaba en 4,3.
- **Tarjeta de la cita** (paso 4): el degradado inferior de la foto termina en el 90 % y no en el 110 %. Con una foto clara y una hora larga ("12:45 p. m.") en 360 px, el contraste bajaba a 1,7. Ahora es de 3,6 como mínimo, y el texto grande necesita 3.
