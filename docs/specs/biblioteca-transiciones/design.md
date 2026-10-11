# Transiciones en la biblioteca — diseño

> ## ⚠️ AVISO 2026-08-21 — el §5 nació falso, y el backfill sigue sin aplicar
>
> El §5 dice que el constructor «hoy solo ofrece `segment_kind` warmup/main/cooldown».
> Era falso ya al escribirse: dos meses antes, `components/sessions/session-segment-row.tsx`
> ya listaba los cinco (warmup · main · transition · cooldown · free). No envejeció mal
> — se escribió sin abrir el fichero que citaba.
>
> Lo construido sí existe (`lib/library/transitions-queries.ts`,
> `components/library/library-transitions-grid.tsx`, la pestaña de `library-topbar.tsx`).
> Pero el backfill `20260810170000_backfill_transition_segment_discipline.sql` **sigue
> escrito y sin aplicar**, así que la decisión #2 continúa abierta.
>
> Nota menor: la cabecera habla de cuatro pestañas; hoy son cinco.


> Estado: **propuesto + MVP construido** (2026-08-10). Rama `fix/errores-tragados-y-migajas`.
> Encargo: crear la sección que falta en `/library` (hoy Bloques · Calentamientos ·
> Cooldowns · Sesiones). Time-boxed por indicación del coach: diseño por delante de
> construcción exhaustiva.

## 1. Qué dice su método (evidencia, no suposición)

- **2 años de histórico (1112 sesiones reales): 9 bricks** (0,8% del corpus) — 7
  bici→carrera, 2 nado→carrera. Concentrados **jul-ago** (7 de 9, fase de
  competición), **nunca lunes ni sábado**. Fuente: investigación previa ya hecha
  — `docs/specs/autoria-directa-entrenador/multizona-y-transiciones.md`
  (2026-08-03, cero código, solo lectura de `Title`/`WorkoutType`/`WorkoutDescription`).
- **Cero** prácticas de T1/T2 como sesión propia (montar/desmontar, cambio de
  material) en los 2 años. La destilación de 14 principios lo dice de forma
  literal: *"No hace bricks. Ni una sesión bici→carrera encadenada en dos
  años"* — cierto si solo miras el `WorkoutType=Brick` de TrainingPeaks (6 de 12
  con esa etiqueta son en realidad pliometría), **falso en el fondo**: hay 9
  reales escondidos bajo otros tipos (`Custom`, `Run`, `Swim`).
- Su propia palabra para esto **es "transición"**: tituló una sesión nado→carrera
  *"transicion"* (2024-07-05) y otra *"transiciones:"* (2025-12-26, bici+carrera
  repetido ×2). La usa para **la fase de cambio dentro de una sesión combinada**,
  y a veces para la sesión entera — nunca para un simulacro técnico aislado.

**Lectura: cuando dice "transición" quiere decir BRICK (sesión combinada con
fase de cambio), no un simulacro de T1/T2.** No hay evidencia de la segunda
cosa. No la descarto — la dejo como pregunta abierta en §6, no la construyo sin
que él la pida.

## 2. Qué hay ya en BD y en código (nada se inventa)

- El modelo **ya existe end-to-end**: `workout_sessions` (`kind='session'`) +
  `session_segments`, con `segment_kind` incluyendo `'transition'` desde el
  diseño original de la tabla. **7 bricks reales ya están migrados así**
  (`supabase/migrations/20260617160000_remodel_bricks_to_sessions.sql`):
  patrón `main(bici, duración real) → transition → main(carrera, duración real)`.
- `lib/workouts/brick-split.ts` (2026-08-08, commit `95dbea6`) ya calcula
  detección de brick, reparto de dosis por disciplina y etiqueta (`brickLabel`),
  con tests. Ya está enganchado en `lib/periodization/fetch-foto-core.ts`,
  `lib/periodization/queries.ts`, `lib/coaching/analysis-queries.ts` (fuera de
  mi alcance — no lo toco).
- `SEGMENT_KIND_META['transition']` (`components/sessions/segment-kind-meta.ts`)
  ya tiene icono (`Shuffle`), color (violeta) y label ("Transición") — la UI de
  sesiones ya sabe pintar un segmento de transición.
- **Gap real #1 — el backfill que falta.** Los 7 bricks tienen
  `session_segments.discipline_id = NULL` en **todos** sus segmentos (incluido
  el `main` de carrera). `effectiveSegmentDiscipline` cae al líder (ciclismo)
  para los tres → con datos reales, `isBrickSession` da **`false`**. Los tests
  de `brick-split.test.ts` pasan porque usan fixtures con `disciplineCode`
  relleno a mano, no los datos reales. Efecto: aunque el reparto de dosis ya
  está enganchado en la foto, **hoy no ve la 2ª disciplina de ninguno de los 7
  bricks** — el mismo bug que la migración de junio decía dejar pendiente sigue
  abierto.
- **Gap real #2 — invisibles hoy.** Los 7 bricks tienen `owner_user_id = NULL`
  (seed, no del coach). La pestaña **Sesiones los excluye a propósito**
  (`getUserSessionsRaw`: `.not("owner_user_id", "is", null)`, para no mezclar
  seed con lo suyo). Resultado: **hoy esos 7 bricks no aparecen en ningún sitio
  de la biblioteca.** La pestaña Transiciones es la primera pantalla que los
  muestra.

## 3. El modelo elegido

**Reutilizar el 100% de lo que existe. Cero migración de esquema.**

| Pregunta | Respuesta |
|---|---|
| ¿Qué ES una transición? | Una `workout_sessions` con ≥1 `session_segments.segment_kind='transition'`. **Derivado**, no columna — mismo criterio que `isBrickSession`, pero sin depender del backfill del gap #1 (ver abajo). |
| ¿Disciplina líder? | `workout_sessions.discipline_id` — ya `NOT NULL`, ya poblada (la de arranque, tal y como la fijó la migración de junio). |
| ¿Filtro Natación/Bici/Carrera? | **No aplica.** Se oculta para esta pestaña — una transición no es ninguna de las tres, es su categoría propia (ver §5). |
| ¿Cómo se prescribe? | Mismo camino que "Sesiones": `session_id` en `workout_assignments`. No abro un camino nuevo — heredo el hueco YA conocido (`docs/_archivo/ui-review/02-biblioteca.md` P1#1: las tarjetas de listas no son clicables/asignables todavía). No lo arreglo aquí: toca `components/periodization/*`, fuera de mi alcance y con agentes ya trabajando ahí. |
| ¿Horas / reparto por disciplina? | Hereda la contabilidad de `brick-split.ts`, ya enganchada en la foto (fuera de mi alcance). En cuanto el backfill del gap #1 se aplique, empieza a contar bien **sin código nuevo** — el enganche ya existe, solo faltan los datos. |

## 4. Migración escrita, NO aplicada

`supabase/migrations/20260810170000_backfill_transition_segment_discipline.sql`
— backfill de `session_segments.discipline_id` en los segmentos `main` de los 7
bricks existentes, leyendo su propio `custom_description` (dice literalmente
"Bici .../ Carrera ..."). Es un `UPDATE` sobre **filas existentes** → por la
regla del encargo la dejo escrita y sin aplicar (no se llamó `apply_migration`).
No cambia ningún comportamiento hasta que algo lea `session_segments.discipline_id`
por segmento (que hoy ya ocurre en `lib/periodization/*`, fuera de mi alcance).
Es reversible (vuelve a poner NULL) y no toca ninguna otra tabla.

## 5. La sección construida

- **Pestaña "Transiciones"** en `LibraryTopbar`, mismo patrón visual que las
  otras 4 (icono `Shuffle`, coherente con el color ya asignado a
  `segment_kind='transition'` en el resto de la app). `/library?type=transition`.
- **Sin pills de disciplina** para esta pestaña (se ocultan junto con el
  separador) — es la resolución concreta del punto "el filtro no vale tal
  cual": en vez de forzar una disciplina falsa, la pestaña es su propia
  categoría transversal, sin sub-filtro. Cuando el gap #1 se cierre, agrupar por
  PAR (bici→carrera / nado→carrera / nado→bici) es un `sessionDisciplineSplit` +
  `brickLabel` de `brick-split.ts` — cero código nuevo, ya construido y testeado.
- **Grid plano** (sin buckets de disciplina, a diferencia de Calentamientos/
  Cooldowns/Sesiones): cada tarjeta muestra el nombre, la disciplina líder como
  pista secundaria, y **los segmentos reales en texto** (`SessionBlocksSummary`,
  reusado tal cual de Sesiones) — el coach lee literalmente "Bici 60 min Z2 →
  Transición → Carrera 15 min Z2" sin que yo tenga que inventar un parser de
  disciplina por segmento a partir del texto libre.
- **Criterio visual**: acento lateral violeta (el mismo tono ya usado por
  `SEGMENT_KIND_META.transition`, no un color nuevo), tipografía como jerarquía
  principal (nombre en semibold, metadatos en mono/tabular-nums pequeños),
  ningún recuadro adicional alrededor del resumen de segmentos — reusa
  exactamente la superficie de `SessionBlocksSummary`, que ya resuelve "aire sin
  caja" con fondo sutil solo en la fila `main`.
- **Archivos nuevos** (míos): `docs/specs/biblioteca-transiciones/design.md`,
  `lib/library/transitions-queries.ts`, `components/library/library-transitions-grid.tsx`,
  `supabase/migrations/20260810170000_backfill_transition_segment_discipline.sql`.
- **Archivos tocados** (ediciones pequeñas y aditivas): `lib/library/types.ts`
  (+ `"transition"` a `SidebarTipo`, + tipo `TransitionCardData`),
  `lib/library/queries.ts` (+ `"transition"` a `validTypes`; `export` en
  `mapSegmentSummary`/`RawSegmentJoinRow`/`createStaticClient` para reusarlos —
  sin cambiar su comportamiento), `components/library/library-topbar.tsx`
  (+ pestaña, ocultar pills de disciplina cuando `type=transition`),
  `app/(app)/library/page.tsx` (+ rama `nav.type === "transition"`).
- **Deliberadamente NO construido**: crear una transición nueva desde la UI. El
  `session-builder.tsx` (`/sessions/new`) hoy solo ofrece `segment_kind`
  warmup/main/cooldown en su selector — ni transición ni disciplina por
  segmento. Extenderlo es la pieza grande que queda (no es un fichero
  restringido, pero es un builder de 928 líneas y tocarlo a fondo no cabía en
  el time-box). Los 7 bricks se ven, se leen y (en teoría, heredado de
  Sesiones) son asignables — pero no hay "Nueva transición" en el `+Nuevo`
  todavía. Ver §6.

## 6. Decisiones que son tuyas

1. **¿Brick, T1/T2, o las dos?** Construido: brick, con evidencia real detrás.
   Si además quieres práctica técnica de T1/T2 (montar/desmontar, sin carga),
   es una pieza mucho más ligera de añadir — un `piece_kind` nuevo (p. ej.
   `'transition_drill'`), un único segmento, mismo patrón que Calentamientos.
   Dímelo y lo sumo sin rehacer nada de esto.
2. **¿Aplico el backfill del gap #1?** (§4, SQL ya escrito). Sin él, la carga
   de la 2ª disciplina de los 7 bricks sigue invisible para la foto y las
   horas — un bug preexistente que no causé yo, pero que ahora sé exactamente
   cómo cerrar.
3. **¿Quién ve los 7 bricks seed?** Hoy los muestro a cualquier coach (mismo
   trato que los calentamientos/cooldowns "del sistema"). Si prefieres que sean
   solo tuyos, es un `UPDATE` de una línea (asignar `owner_user_id`) — dímelo.
4. **Crear transiciones desde la UI** — extender `session-builder.tsx` con
   `segment_kind='transition'` y disciplina por segmento. Es el trabajo grande
   que queda; esta spec ya deja el terreno preparado para retomarlo.
