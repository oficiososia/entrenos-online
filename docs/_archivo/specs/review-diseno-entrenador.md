# Revisión de diseño — interfaz del entrenador

Auditoría de **calidad visual / UX percibida** (no de bugs ni de a11y-sola).
Pregunta guía: *"¿parece un producto premium o un dashboard genérico de IA?"*
Solo lectura: esto **propone**, no aplica.

Pantallas auditadas (por código): Dashboard (`app/(app)/dashboard/page.tsx` +
`components/dashboard/*`), Hoja del catálogo (`components/library/catalog-sheet.tsx`),
Foto del plan (`components/periodization/periodization-foto.tsx`), copiloto +
Individualización (`components/periodization/planning-copilot-panel.tsx`,
`coach-dials-panel.tsx`, `mesocycle-mode-panel.tsx`) y los tokens en
`app/globals.css`.

## Veredicto en una línea

El producto tiene una **excelente base de color de dominio** (zonas Z1–Z8 y
disciplinas ya tienen paleta propia y coherente) pero el **cromo de la app es
100% gris neutro de shadcn por defecto** y las dos hojas de cálculo (catálogo y
foto) están **ahogadas en texto de 9–11px y en `—`/`·`** por todas partes. El
resultado se lee como *wireframe de herramienta interna*, no como *producto*. Con
3 movimientos (acento de marca, jerarquía de las hojas, y rediseño de los diales)
sube de golpe la percepción sin tocar la densidad de datos.

---

## P0 — Rompe la percepción "premium"

### P0.1 · No hay color de marca: todo lo "importante" es gris
**Pantalla:** todas. **Fichero:** `app/globals.css:164` (`--primary: oklch(0.205 0 0)`),
`:218` (dark `oklch(0.922 0 0)`), `--ring` `:175`/`:229`.

**Problema:** `--primary` es gris neutro puro (croma 0 = el default intacto de
shadcn "neutral"). Por tanto los botones primarios, la pestaña activa
(`border-primary text-primary` en `library-topbar.tsx:89`), el anillo de foco, el
✨ del Copiloto (`planning-copilot-panel.tsx:187`) y el realce de N10 en el
catálogo (`bg-primary/10 text-primary`, `catalog-sheet.tsx:781`) salen todos en
negro/blanco/gris. Es **la huella #1 de "IA por defecto"**: la app tiene color
donde manda el dominio, pero es incolora donde manda la marca.

**Cambio:** define UNA sola tinta de marca desaturada para `--primary`, `--ring`
y `--sidebar-primary`. Restricción clave: no puede colisionar con las disciplinas
(cian/ámbar/verde) ni con el espectro de zonas (slate→azul→cian→verde→ámbar→
naranja→rojo→rosa). La única región libre del círculo es **índigo/violeta
apagado**:
```css
/* :root */  --primary: oklch(0.52 0.12 280); --primary-foreground: oklch(0.985 0 0);
             --ring: oklch(0.52 0.12 280);
/* .dark  */ --primary: oklch(0.72 0.13 280); --primary-foreground: oklch(0.16 0 0);
             --ring: oklch(0.62 0.14 280);
```
Saturación moderada a propósito (que lea "considerado", no "gradiente IA"). Si se
prefiere conservador: deja `--primary` casi-neutro e inyecta la tinta **solo** en
`--ring`, la pestaña activa y el acento del Copiloto. Es el cambio de mayor
impacto/coste del informe.

### P0.2 · Las dos hojas se ahogan en `—` y `·`; el dato lleno no pesa
**Pantalla:** Foto y Catálogo. **Fichero:** `periodization-foto.tsx` — placeholders
`·`/`—` a `text-muted-foreground/50` en decenas de celdas (p.ej. `:1060, :1091,
:1217, :1269, :1295, :1348, :1406, :1450`); `catalog-sheet.tsx:832` (`—` de zona).

**Problema:** el contraste entre "hay dato" y "no hay dato" es demasiado bajo
porque **todo** es texto gris pequeño — el ojo no encuentra la señal. Hay además
tres tratamientos distintos de vacío (`—`, `·`, `≈`) compitiendo.

**Cambio:** una sola convención de vacío, casi invisible, y **peso real** en el
dato lleno.
- Vacío: `text-muted-foreground/25` y un único glifo (o `·`); nunca `—` en celdas
  de datos. En el catálogo el `Plus` on-hover ya lo hace bien: replícalo.
- Lleno: número en `text-foreground font-medium tabular-nums`; que el relleno de
  zona/tipo (que sí lleva fondo) sea el acento, no el texto gris.

### P0.3 · Suelo tipográfico demasiado bajo (9–10px) en las pantallas núcleo
**Pantalla:** Foto y Catálogo. **Fichero:** `catalog-sheet.tsx:1111` (sub-label
`text-[10px]`), `:1116/:1121/:1127` (badges `text-[9px]`), `:770/:812/:857`
(row-labels `text-[10px]`); `periodization-foto.tsx:838-839` (ROW_LABEL_CLS
`text-[10px]` uppercase) y `text-[10px]`/`text-[11px]` omnipresentes.

**Problema:** 9–10px de gris denso sobre oscuro se siente apretado y "de
ingeniero", y roza el mínimo AA en el gris-sobre-gris. La densidad es legítima,
pero el suelo está un punto por debajo de lo cómodo.

**Cambio:** sube el suelo de datos a **11–12px** y reserva 10px solo para
micro-etiquetas verdaderas.
- Números de la foto: de `text-[11px]` → `text-xs` (12px) `tabular-nums text-foreground`.
- Badges del catálogo (`auto`/`N10`/`fijado`): de `text-[9px]` → `text-[10px]`.
- Row-labels: mantener 10px pero subir el contraste (`text-muted-foreground` →
  `text-foreground/70`) y peso `font-medium`.

---

## P1 — Mejora clara

### P1.1 · La foto es un muro: sin zebra ni separación de columnas por mesociclo
**Pantalla:** Foto. **Fichero:** `periodization-foto.tsx` — `CELL_CLS:840`, filas
de métrica (TSB `:1307`, Ramp `:1376`, ACWR `:1415`, Sesiones `:1441`) sin banda.

**Problema:** 25–30 filas × N semanas sin rayado ni agrupación vertical. Leer una
fila hasta la semana correcta es difícil; las columnas no se agrupan por
mesociclo/fase.

**Cambio:**
- Zebra en las filas de métrica: `even:bg-muted/20`.
- Regla vertical más marcada donde **cambia el mesociclo/fase** (borde grueso en
  el primer `<td>` de cada bloque de fase): `border-l-2 border-l-border`.
- Refuerza la primera columna sticky (etiqueta): `border-r-2` + sombra sutil
  (`shadow-[1px_0_0_0_var(--border)]`) para que "flote" sobre el scroll horizontal.
  El header sticky ya existe (bien).

### P1.2 · Catálogo monocromo: las bandas de zona son casi invisibles
**Pantalla:** Catálogo. **Fichero:** `catalog-sheet.tsx:100-108` (`ZONE_BAND_TINT`
a `/8` y `/12`).

**Problema:** salvo esas bandas al 8–12% (imperceptibles), la hoja entera es un
gris slate (level-badge es un gradiente slate). Todo compite en el mismo registro
de bajo contraste; no hay ancla de color que diga "esto es Z5".

**Cambio:** sube las bandas a `/15`–`/20` y **ancla color en la etiqueta sticky**:
en vez de solo `col.objective.short` en gris, mete un `ZoneBadge` sólido a la
izquierda del grupo de zona (ya tienes el componente). El color = zona, de un
vistazo. Sube también la etiqueta de objetivo a `text-[11px] text-foreground/80`.

**Estado (2026-07-17):** HECHO — commit `33e7613` (bandas de zona `/8`→`/15-20` +
`ZoneBadge` anclado por fila, no se pierde al scrollear).

### P1.3 · "Individualización": diales en decimales crudos y el `hint` escrito pero no pintado
**Pantalla:** Detalle de plan → Copiloto. **Fichero:** `coach-dials-panel.tsx:53-72`
(cada dial define `hint`… ) vs `:289-304` (el render solo pinta `label` +
`value.toFixed(2)` + low/high — **el `hint` nunca se renderiza**).

**Problema:** son los "3 sliders crudos" del brief. Técnicamente SÍ tienen
etiqueta, pero el coach ve un número de ingeniería (`-0.20`, `0.35`) sin unidad y
sin la explicación que **ya está escrita** en el código. Al lado, el panel de
MODOS (`mesocycle-mode-panel.tsx:262-264`) sí pinta su `hint` y se lee de maravilla
— hay dos estándares conviviendo.

**Cambio (elige una vía):**
- **Mínimo:** pinta el `hint` bajo cada slider (copia el patrón de modos:
  `text-[10px] leading-snug text-muted-foreground`) y **sustituye `value.toFixed(2)`**
  por una posición cualitativa (p.ej. "Base ◀ · neutro · ▶ Específico") o un índice
  −2…+2 en vez de decimales. Añade detén central visible en el track.
- **Recomendado:** invierte la jerarquía del panel — encabeza con los **MODOS**
  (base/calidad/descarga/afinamiento), que son legibles y "en doctrina", y mueve
  los 3 diales crudos a un `<details>` "Ajuste avanzado". Los modos ya existen y
  son el lenguaje correcto para el coach.

### P1.4 · Mismo concepto, dos idiomas de color (zonas y tipos de semana)
**Pantalla:** Foto. **Fichero:** `periodization-foto.tsx:1458` (todas las filas de
zona con el mismo `bg-amber-50/30`), `:43-50` (MICROCYCLE_TYPE_BG rojo/ámbar/
verde/púrpura/cian propios), `:52-60` (PHASE_BG).

**Problema:** "Z5" en el catálogo es un chip ámbar saturado (token `--zone-z5`),
pero la **fila** "Z5" de la foto es un ámbar-50 genérico igual que todas. El mismo
concepto (zona) usa dos paletas distintas según la pantalla; se pierde el mapa
mental de color que el resto de la app enseña.

**Cambio:** usa `ZoneBadge`/tokens `--zone-*` en las etiquetas de fila de zona de
la foto, para que **color = zona en todas las pantallas**. La consistencia de
paleta es lo que hace que un producto lea "diseñado".

**Estado (2026-07-17):** HECHO — commit `d0640b6` (filas de zona de la foto usan
`ZoneBadge` anclado + tinte `--zone-*`, mismas intensidades `/15-/20` que el catálogo).

---

## P2 — Pulido

### P2.1 · Sin hover ni transición en el roster ni en las cards del dashboard
**Pantalla:** Dashboard. **Fichero:** `athlete-roster-table.tsx:270` (`<TableRow>`
sin hover), cards de KPI estáticas. El catálogo SÍ tiene hover fino
(`catalog-sheet.tsx:1102`) — es inconsistente que la tabla principal no.

**Cambio:** `hover:bg-muted/50 transition-colors` en las filas del roster; sombra/
elevación sutil on-hover en las cards accionables.

### P2.2 · Superficies planas: radio y sombra uniformes
**Pantalla:** todas. **Fichero:** `globals.css:181` (`--radius` único), casi sin
`shadow-*` salvo el FAB móvil (`library-workspace.tsx:144`).

**Cambio:** varía el radio (contenedores más suaves, celdas internas más tensas) y
mete **una** sombra sutil y tintada en las superficies realmente elevadas
(popovers, copiloto flotante, cards que importan): `shadow-sm` con un
`shadow-primary/5` en vez de negro puro. Suma "profundidad" sin ruido.

### P2.3 · Primer arranque del catálogo: 400 celdas vacías sin orientación
**Pantalla:** Catálogo. **Fichero:** `catalog-sheet.tsx:731-757` (cuando
`filledCount===0` solo hay una rejilla de `Plus` y el pill "0 / 400 celdas").

**Problema:** el estado vacío-total es una malla de 400 signos "+"; no guía el
flujo real (empezar por N10 y generar la columna con IA).

**Cambio:** cuando `filledCount===0`, superpón un empty-state compuesto (estilo
`EmptyLibrary`) — "Empieza por el entreno máximo (N10) de una zona y deja que la IA
genere N1–N9". Reutiliza el patrón que ya tienes en `components/empty-states/`.

**Estado (2026-07-17):** HECHO — commit `d0640b6` (empty-state guiado cuando
`filledCount===0`; la rejilla sigue accesible debajo, no la sustituye).

### P2.4 · Escala tipográfica de títulos incoherente entre secciones
**Pantalla:** Dashboard vs Biblioteca. **Fichero:** `dashboard/page.tsx:181`
(`text-2xl font-semibold`) vs `library/page.tsx:51` (`text-2xl font-extrabold`) —
mismo nivel jerárquico, dos pesos. Los KPI (`dashboard/page.tsx:326`) son el
patrón genérico "4 cards iguales en fila".

**Cambio:** unifica el H1 de página (`text-2xl font-semibold tracking-tight` en
ambos). Aligera los KPI: en vez de 4 cards con borde+sombra, agrúpalos como
número+etiqueta separados por divisores verticales — menos "plantilla", más señal.

**Estado (2026-07-17):** PARCIAL — commit `ad7f47a` unificó el H1 (`library/page.tsx`
`font-extrabold`→`font-semibold`, ya coincide con `dashboard/page.tsx`). El aligerado de
las 4 KPI cards a número+etiqueta con divisores verticales **NO se hizo** — ese commit
solo ajustó el `gap` de la rejilla (`gap-4`→`gap-3`); las cards siguen siendo el patrón
"4 cards con borde+sombra".

---

## Los 3 cambios que MÁS suben la calidad percibida

1. **Acento de marca (P0.1).** Una sola tinta índigo/violeta apagada en
   `--primary`/`--ring` mata la estética "shadcn por defecto" en toda la app de un
   solo golpe. Máximo impacto, mínimo riesgo.
2. **Jerarquía de las dos hojas (P0.2 + P0.3 + P1.1).** Subir el suelo tipográfico
   a 11–12px, callar los `—`/`·` vacíos, y meter zebra + reglas por mesociclo.
   Convierte "muro de datos" en "tabla legible" sin perder densidad.
3. **Rediseño de Individualización (P1.3).** Pintar los `hint` que ya existen,
   cambiar decimales por posición cualitativa, y encabezar con los MODOS. Pasa de
   "3 sliders crudos" a un control que un entrenador entiende.

## Lo que ya está bien (no tocar)

- Paleta de zonas Z1–Z8 y de disciplinas: bien pensada y coherente en oscuro
  (`globals.css:196-208, 245-257`).
- Skeletons de carga que imitan el layout (dashboard y `library/page.tsx:197-233`).
- Hover/teclado del catálogo (navegación tipo Excel) — muy cuidado.
- Chips de riesgo del dashboard (`risk-ribbon.tsx`): usan color semántico con
  intención y son accionables (filtran el roster).
- `tabular-nums` aplicado de forma consistente en los números.
