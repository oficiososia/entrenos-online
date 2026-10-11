# F1 — Contrato de lectura del atleta (`athlete_prescription`)

> Revisado 2026-10-11: sigue siendo borrador — ninguna migración de este repo ni de
> `entrenos-atleta` crea `athlete_prescription`, y la app del atleta la sigue esperando
> (`lib/athlete/zones-queries.ts` de aquel repo). `AthleteAssignment` y `queries.ts:64-83`
> son de `entrenos-atleta`, no de aquí; `lib/workouts/effective-segments.ts` existe.

> **Estado: BORRADOR. Nada aquí se ha aplicado a la BD.** Son ficheros de autoría
> para revisar + verificar en vivo antes de convertirlos en migración.

## Qué es

Una **RPC en el repo COACH** (`athlete_prescription`) que, dado el atleta
autenticado y un rango de fechas, devuelve cada asignación **ya resuelta**:

- **Warmup / cooldown por precedencia** (override en la asignación > default del
  bloque > nada), espejando `lib/workouts/effective-segments.ts` — el hogar
  canónico TS que ya usan render, export TrainingPeaks, `.zwo` y periodización.
- **Segmentos efectivos** de la sesión (`session_segments`) con el warmup/cooldown
  ya substituido y `position` renumerada 0..n-1.
- **`planned_duration_s` y `planned_tss` YA PERSISTIDOS** — la RPC los devuelve
  tal cual (COALESCE solo para exponer null explícito). **Nunca recalcula.** Esto
  mata el P0 G06: hoy el atleta corre `computePlannedTotals` y da `duration = 0`
  en natación (mide en metros).
- **Nombre / objetivo / zona del bloque**, **disciplina**, y **`custom_description`**
  (el contenido de los entrenos de **fuerza**, que no tienen workout ni estructura).

El atleta pasa a ser un **lector puro**: fusiona esta prescripción (lado
TrainingPeaks) con lo ejecutado en Strava, sin lógica de dominio propia.

## Ficheros de este borrador

| Fichero | Qué es |
|---------|--------|
| `athlete_prescription.draft.sql` | La RPC + el helper `athlete_effective_segments` + la alternativa VIEW comentada + el análisis de RLS. Cabecera "NO APLICAR". |
| `parity-test-plan.md` | Cómo un test de vitest en el repo coach ata la salida SQL contra `effectiveSegments(...)` para 7 fixtures (nado en metros, sesión compuesta, override de warmup/cooldown, fuerza sin workout, override vaciado). |
| `README.md` | Este resumen. |

## Cómo espeja el hogar canónico TS

- La substitución warmup/cooldown replica `effective-segments.ts:65-97`: override
  **sustituye** (no añade) los segmentos de su `segment_kind`; sin override se
  conservan los del base; el medio (main/transition/free) siempre del base;
  `position` renumerada.
- El input del helper es el mismo que arma `assignment-segments.ts:50-60`
  (`base` = segmentos de la sesión asignada; `overrideWarmup`/`overrideCooldown`
  = segmentos de las piezas de override). El **test de paridad** compara contra
  `effectiveSegments(...)` en vivo, no contra literales — la vista no puede
  aprobar copiando al TS.

## Qué falta para aplicarlo

1. **Auth de Supabase.** Esta sesión no puede tocar la BD compartida de prod (ni
   MCP autenticado ni CLI). Aplicar exige autenticar o usar una branch de Supabase.
2. **Verificar en vivo** cada nombre de columna y la forma de `session_segments`
   (ver "Riesgos" abajo). El borrador se apoya en `database.types.ts`, pero varias
   piezas (la policy de SELECT del atleta sobre `workout_assignments`, la existencia
   de `objectives`/`zones`/`disciplines` con esos códigos) hay que confirmarlas.
3. **Cerrar el gap de RLS G16** con una migración aparte: hoy
   `fn_session_visible_to_athlete` solo cubre `wa.session_id`
   (`20260629110000_...:10-18`); las sesiones referenciadas por override y por
   `default_warmup/cooldown_session_id` del bloque quedan invisibles al atleta si
   son coach-owned. Sin esto, un override coach-owned se **pierde en silencio**.
4. **Decidir RPC vs VIEW** y confirmar que Postgres del proyecto soporta
   `security_invoker` (para la alternativa VIEW).
5. **Regenerar `database.types.ts` del atleta** (congelado ~66 migraciones detrás)
   para que la RPC tipe y los P0 salgan como errores de compilación.

## Plan de reescritura del lado atleta (tras aplicar)

- **`fetchMyAssignments`** (`entrenos-atleta/lib/athlete/queries.ts:184-208`):
  sustituir el `.from("workout_assignments").select(...)` recortado por
  `.rpc("athlete_prescription", { p_from, p_to })`. Mapear la fila resuelta a
  `AthleteAssignment` (`queries.ts:64-83`): `title` ← `block_name` (fallback
  disciplina), `discipline_code` ← `discipline_code`, `structure` ←
  `workout_structure`, y **borrar** la rama que llama a `computePlannedTotals`;
  `planned.duration_s` ← `planned_duration_s`, `planned.tss` ← `planned_tss`,
  con fallback a `—` cuando vengan null (nunca 0).
- **`RawAssignment`** (`queries.ts:105-123`): reemplazar por la forma que devuelve
  la RPC (segmentos + campos resueltos); la estructura embebida `workouts { ... }`
  / `workout_sessions { ... }` desaparece.
- **Calendario** (`entrenos-atleta/lib/athlete/calendar.ts:180-184` y `:305`,
  citados en plan-convergencia.md:115): misma reescritura para leer la RPC.
- El emparejamiento con Strava (`strava_activities.matched_assignment_id`) NO
  cambia: se sigue haciendo por `assignment_id` sobre las filas de la RPC.

## Riesgos — verificar en vivo antes de aplicar
Ver la lista completa en `athlete_prescription.draft.sql` (§3 RLS) y en el
`structured output` de esta tarea. Los tres que más pueden morder:
1. **RLS de piezas de override coach-owned** (G16) — override perdido en silencio.
2. **Semántica del override "vaciado"** (F7 del test) — el helper actual
   diverge del TS; hay que distinguir "id nulo" de "pieza vacía".
3. **Política de SELECT del atleta sobre `workout_assignments`** — funciona en
   prod pero su nombre/USING no están en las migraciones legibles; confirmar.
