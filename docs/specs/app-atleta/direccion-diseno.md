# Dirección de diseño — app del atleta (cerrar producto coherente con el entrenador)

> Auditoría audit-first (8 agentes, skills ui-ux-pro-max + design-taste) del 2026-07-23.
> Repos: `entrenos-atleta` (móvil, dark-first) alineado a `entrenos-online`
> (`design-system/entrenos-online/MASTER.md`, escritorio). Una sola familia de producto.

## Diagnóstico

**Huesos de nivel alto, identidad de color rota.** Lo bueno es estructural y NO se toca:
render con streaming/Suspense, skeletons que imitan el layout, `tabular-nums` global,
dark off-black sin `#000`, `focus-visible` y `prefers-reduced-motion` globales, estados
vacíos compuestos, honestidad de dato (nunca un 0 inventado). Lo que separa la app de
"producto profesional coherente con el entrenador" son **cuatro deudas**:

1. **Color roto (sistémico).** El naranja de marca `#fc4c02` hace de marca, de disciplina
   ciclismo (`#f97316`), de zona Z6 (`#f97316` idéntico) y roza el warning ámbar — no hay
   "una sola tinta de acento", y va a ~98% de saturación. Conviven **tres paletas de zona
   contradictorias** (`--zone-1..7`, `HR/POWER_ZONE_COLORS`, `ZONE_COLORS` del SVG), ninguna
   coincide con el entrenador, con `Z5==Z7` duplicado y **falta Z8**. Disciplinas hardcodeadas
   en hex en 4 sitios, sin variante dark.
2. **Ergonomía móvil.** Casi todo control queda bajo 44px; la info de los charts vive solo en
   `:hover` (nula al tacto); ejes a ~4-5px; `--color-fg-subtle` rinde ~3.2-3.7:1 en dark (falla WCAG).
3. **Huecos.** `/ajustes` está huérfana (deja el opt-in de avisos push inalcanzable), faltan
   `not-found` y `global-error` (una ruta caducada cae al shell inglés/claro de Next), y la
   capa PWA (PNG, `theme_color`) está incompleta.
4. **Jerarquía.** La pantalla estrella abre con la gráfica de carga a 28 días, no con el
   entreno de HOY.

## Dirección unificada

- **Acento único = el del entrenador** (violeta-índigo apagado, `oklch(0.53 0.15 286)` luz /
  `oklch(0.66 0.16 286)` dark, <80% sat). El naranja `#fc4c02` **se retira como marca** y queda
  solo como `--brand-strava` en el botón "Ver en Strava" (afordancia externa).
- **Zonas = hex EXACTOS del entrenador**, única fuente `--zone-z1..z8`:
  Z1 `#94A3B8` · Z2 `#60A5FA` · Z3 `#22D3EE` · Z4 `#34D399` · Z5 `#FBBF24` · Z6 `#FB923C` ·
  Z7 `#F87171` · Z8 `#E11D48` luz / `#F43F5E` dark. Texto sobre zona por luminancia
  (`--zone-*-fg` = slate-900 en Z1-Z5, white en Z6-Z8).
- **Disciplinas tokenizadas** (par light/dark del entrenador): natación `#0891B2`/`#22D3EE`,
  ciclismo `#D97706`/`#FBBF24`, carrera `#16A34A`/`#4ADE80`. Esto separa por fin la bici del
  naranja de marca.
- **Tipografía**: Geist Sans + Geist Mono (ya convergen). **Mono + tabular-nums en TODA cifra
  con significado** (hoy salen en Sans en los componentes de Strava).
- **Densidad/motion RESTRINGIDO**: densidad media glanceable (targets ≥44px, no la tabla de
  36px del entrenador); motion actual (150ms interacción, 300ms progreso). Prohibido: glows de
  neón, `blur-3xl` de colores de zona, el violeta-IA `#8B5CF6` del chart de potencia.
- **Componentes**: un solo chip de estado (colapsar `statusBadge`+compliance; el % solo con
  resultado real). Escala de sensación como **módulo único** (5 caras Lucide tintadas, pills
  ≥44px), no emoji crudo del SO. `AlertDialog` in-app en vez de `window.confirm`.
- **Se mantiene distinto a propósito** (móvil vs escritorio): calendario como agenda vertical
  apilada <sm; inputs a 16px (anti zoom iOS); el "hoy" lidera el scroll; el naranja Strava
  sobrevive acotado.

## Fundación primero (Fase 0 — antes de tocar pantallas)

Repintar UNA vez. Todo en `entrenos-atleta`:
- `app/globals.css`: reescribir `--zone-z1..z8` con hex del entrenador **+ Z8 + `--zone-*-fg`**;
  crear `--discipline-*` light/dark; fijar `--color-brand` al violeta y sacar `--brand-strava`;
  subir `--color-fg-subtle` en dark a ≥4.5:1; alinear radios al entrenador.
- Borrar las otras dos paletas: `HR/POWER_ZONE_COLORS` (`lib/strava/zones.ts`) y `ZONE_COLORS`
  (`lib/workouts/profile.ts`) → consumir `var(--zone-z*)` por índice de intensidad. Mapear el
  modelo Strava (5 FC / 7 potencia) al de 8 del entrenador por **semántica de intensidad** (VT1/VT2).
- Eliminar los 4 hardcodes de disciplina (`_shared.tsx`, `icons/sport.tsx`, `strava/discipline.ts`)
  y el campo `emoji` de `discipline.ts`.
- Primitivas táctiles: `button`/`input` a `min-h-44px` móvil; helper `zoneFg`; token `--data-bar`
  para barras de magnitud (no color de zona); utilidad de cifra Mono.
- Extraer la escala de sensación a un módulo único (caras Lucide).

**Criterio de hecho Fase 0**: `grep` no encuentra hex de zona/disciplina fuera de `globals.css`;
una misma "Z3" se pinta igual en todos los charts; contraste `fg-subtle` ≥4.5:1 en dark.

## Plan por fases (tras Fase 0)

- **F1 · Home/Agenda** (estrella): el "hoy" lidera el scroll; un chip de estado; caras táctiles
  ≥44px; zona con contraste; KPIs en Mono.
- **F2 · Calendario + detalle actividad**: agenda vertical <sm; pantalla de día a tokens; fuera
  el sparkline falso (`Math.sin`) y el `#8B5CF6`; charts theme-aware.
- **F3 · Analítica + Zonas**: **tabla de zonas Z1-Z8 con la banda de color del entrenador** bajo
  los umbrales; charts navegables al tacto (hit-area ≥44px, tooltip on-tap); ejes legibles.
- **F4 · Objetivos + Ajustes + Auth**: enlazar `/ajustes` (desbloquea avisos push); toque ≥44px;
  `AlertDialog` en vez de `confirm`; formularios pulidos.
- **F5 · Chrome + estados + PWA**: `not-found`/`global-error` dark en español; marca instalable
  real (PNG maskable, `theme_color`); `id`/shortcuts en el manifest.

## Decisiones abiertas (gate antes de implementar) — ver chat
1. Marca: converger al violeta del entrenador (rec.) vs mantener naranja Strava desaturado.
2. Caras de sensación: Lucide tintadas (rec.) vs SVG propias vs emoji crudo.
3. Tipografía al 100% con Mono en todas las cifras (rec. sí).
4. Reconciliación de zonas Strava (5/7) ↔ entrenador (8): por semántica de intensidad (rec.).
