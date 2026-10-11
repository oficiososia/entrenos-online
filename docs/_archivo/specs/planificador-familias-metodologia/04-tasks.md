# Spec PFM — Task Breakdown

## Dependencias entre tasks

```
Task A (migración DB)
      │
      ▼
Task B (family-progress.ts)
      │
      ├──────────────────────────────┐
      ▼                              ▼
Task C (ampliar CatalogWorkout     Task D (workout-selector.ts — motor)
        + findCatalogMatches)             │
      │                              │
      └──────────────┬───────────────┘
                     ▼
              Task E (generate-week-v2)
                     │
              Task F (tools.ts — propose_microcycle_plan)
```

Tasks A, B, C, D pueden arrancar en el orden indicado. E y F solo después de D.

---

## Task A — Migración `athlete_family_progress`

**ID**: A
**Dependencias**: ninguna
**Estimación**: 20 min
**Paralelizable con**: ninguna (es la base de todo)

### Archivos a crear/modificar

- `supabase/migrations/20260624130000_athlete_family_progress.sql` — crear

### Qué contiene

Tabla `athlete_family_progress` + RLS + función `upsert_athlete_family_progress` (SECURITY DEFINER). Definición completa en `03-design.md` sección "CREAR: migración".

### Acceptance criteria

1. La migración aplica sin errores (`supabase db push` o MCP `apply_migration`).
2. `SELECT * FROM athlete_family_progress` como rol `anon` → 0 filas (RLS bloquea).
3. `SELECT * FROM athlete_family_progress` como coach autenticado → solo filas de sus atletas.
4. `SELECT upsert_athlete_family_progress(athleteId, familyId, 5, false, null)` → inserta fila con `current_level = 5`.
5. Segunda llamada con `p_new_level = 6` → actualiza la misma fila (ON CONFLICT), no duplica.
6. `current_level = 11` → falla con check constraint.

### Cómo verificar

```sql
-- Verificar constraint
insert into athlete_family_progress (athlete_id, family_id, current_level)
values ('uuid1', 'uuid2', 11);
-- Debe lanzar: check constraint violation

-- Verificar upsert
select upsert_athlete_family_progress('uuid1', 'uuid2', 5::smallint, false);
select upsert_athlete_family_progress('uuid1', 'uuid2', 6::smallint, false);
select current_level from athlete_family_progress where athlete_id = 'uuid1';
-- Debe devolver: 6
```

---

## Task B — `lib/planning/family-progress.ts`

**ID**: B
**Dependencias**: A
**Estimación**: 45 min
**Paralelizable con**: C (si A está hecha)

### Archivos a crear/modificar

- `lib/planning/family-progress.ts` — crear (nuevo)

### Qué exporta

```typescript
export async function resolveCurrentPeldano(
  athleteId: string, familyId: string, supabase: SupabaseClient
): Promise<number>

export async function fetchFamilyContext(
  athleteId: string, familyIds: string[], supabase: SupabaseClient
): Promise<FamilyContext>

export async function updateFamilyProgress(
  athleteId: string,
  advances: Array<{ familyId: string; newLevel: number; microcycleId: string }>,
  supabase: SupabaseClient
): Promise<void>
```

Algoritmo de `resolveCurrentPeldano` documentado en `03-design.md` sección "CREAR: lib/planning/family-progress.ts".

### Acceptance criteria

1. Con registro existente `current_level = 4` en `athlete_family_progress` → retorna `4`.
2. Sin registro, con asignación reciente de workout de la familia con `variation_index = 3` → retorna `3` y persiste en `athlete_family_progress`.
3. Sin registro y sin asignaciones → retorna `athlete_discipline_levels.n` del atleta y persiste con `inferred: true`.
4. `fetchFamilyContext` con 3 familias → hace una sola query batch (no 3 queries individuales).
5. `updateFamilyProgress` con avances → llama a `upsert_athlete_family_progress` por cada familia con el nuevo nivel.

### Tests requeridos

- `lib/planning/family-progress.test.ts` — crear
  - Caso: registro DB existe → retorna nivel correcto sin inferir
  - Caso: sin registro, con asignaciones → infiere desde asignaciones
  - Caso: sin registro, sin asignaciones → usa nivel base del atleta
  - Caso: batch de 3 familias → una sola query (fake supabase)
  - Caso: nivel 10 → no permite `current_level = 11` (boundcheck)

---

## Task C — Ampliar `CatalogWorkout` y `findCatalogMatches`

**ID**: C
**Dependencias**: A (para el tipo FamilyContext)
**Estimación**: 50 min
**Paralelizable con**: B

### Archivos a crear/modificar

- `lib/ai/workout-matcher.ts` — modificar

### Cambios concretos

1. Ampliar `CatalogWorkout` (línea 13): añadir `family_id: string | null` y `variation_index: number | null`.
2. Añadir tipo `FamilyContext` (nuevo, puede vivir en `lib/planning/types.ts` o en el mismo archivo).
3. Modificar firma de `findCatalogMatches` (línea 91): añadir `allowedZones: Set<string>` y `familyContext?: FamilyContext`.
4. Modificar fallback de zona (líneas 40-51): filtrar `zonasFallback` por `allowedZones` antes de elegir la zona alternativa. Si el set filtrado está vacío, usar el fallback fisiológico sin restricción + warning.
5. Modificar scoring: añadir penalización por delta de peldaño cuando `familyContext` presente (ver `03-design.md` sección "Algoritmo: selección de peldaño").
6. Eliminar comentario `TODO(Bug 4)` al cierre del cambio.

### Acceptance criteria

1. `findCatalogMatches` compila con los 6 parámetros. Los 2 nuevos son opcionales con defaults `new Set()` y `undefined`.
2. Con `allowedZones = new Set(["Z1","Z2","Z4"])` y catálogo con workouts en Z3 y Z4: el resultado no incluye Z3. Si el slot pedía Z3, el fallback elige Z4.
3. Con `familyContext = { progressByFamily: Map { "fam-1" => 4 } }` y catálogo con workouts de fam-1 en nivel 3, 4 y 5: el match de nivel 4 aparece primero, nivel 5 segundo, nivel 3 y extremos al final.
4. Con `allowedZones = new Set()` (vacío): comportamiento idéntico al actual (sin restricción de zona). Tests existentes siguen pasando sin modificación.
5. El comentario `TODO(Bug 4)` ya no existe en el archivo.

### Tests requeridos

- `lib/ai/workout-matcher.test.ts` — modificar (añadir casos nuevos, no romper existentes)
  - Caso: `allowedZones` bloquea Z3, slot en Z3 → fallback a Z4 (si Z4 en allowedZones)
  - Caso: `allowedZones` bloquea todas las zonas del fallback fisiológico → usa fallback sin restricción + warning (verificar return de matchResult con campo warning o verificar que match tiene zona no prohibida)
  - Caso: `familyContext` presente, delta = 0 → primer en el ranking
  - Caso: `familyContext` presente, delta = 2 → penalizado (aparece después de delta=0 y delta=1)
  - Caso: `allowedZones = new Set()` → comportamiento igual al de los tests existentes (no romper)

---

## Task D — `lib/planning/workout-selector.ts` (motor compartido)

**ID**: D
**Dependencias**: B (family-progress), C (CatalogWorkout extendido)
**Estimación**: 90 min
**Paralelizable con**: ninguna — es el núcleo

### Archivos a crear/modificar

- `lib/planning/workout-selector.ts` — crear (nuevo)

### Qué exporta

```typescript
export async function selectWorkoutsForMicrocycle(
  input: WorkoutSelectorInput,
  supabase: SupabaseClient,
): Promise<WorkoutSelectorOutput>
```

Tipos e interfaces definidos en `02-spec.md` sección "Contrato del motor de selección".

### Algoritmo (6 pasos)

Ver `03-design.md` sección "CREAR: lib/planning/workout-selector.ts".

### Acceptance criteria

1. Dado `athleteId` + `microcycleId` válidos con `zoneTargets` de DB: devuelve `SelectedSlot[]` con `zoneCode` dentro de `allowedZones`.
2. Dado atleta con `athlete_family_progress.current_level = 4` en familia fam-X: todos los slots de fam-X tienen `peldanoLevel` en {4, 5}.
3. Dado microciclo tipo REC (`weeklyHours < 55%` threshold): slots tienen `peldanoLevel = currentLevel`. No hay slots con `selectionReason: "peldano_advance"`.
4. Con `zoneTargets = []`: devuelve `warnings` que incluye `"zone_targets_missing_using_heuristic"`.
5. Con catálogo vacío para una disciplina: devuelve slot con `workoutId: null` y `warnings` que incluye `"catalog_miss_for_slot"`.
6. No modifica `athlete_family_progress` (eso lo hace el caller en el caso de persistencia).

### Tests requeridos

- `lib/planning/workout-selector.test.ts` — crear
  - Caso: atleta nivel 4, familia con peldaños 1-10, semana CARGA → propone 4 o 5
  - Caso: atleta nivel 10 → propone 10 (no 11)
  - Caso: semana REC → propone nivel actual
  - Caso: `zoneTargets = []` → warning presente en output
  - Caso: catálogo sin workouts para una disciplina → slot `workoutId: null` + warning
  - Caso: misma familia, mismo nivel → mismo workout (determinismo con la misma seed)

---

## Task E — Actualizar `generate-week-v2/route.ts`

**ID**: E
**Dependencias**: D
**Estimación**: 60 min
**Paralelizable con**: F (si D está hecho)

### Archivos a crear/modificar

- `app/api/ai/generate-week-v2/route.ts` — modificar

### Cambios concretos

1. Ampliar la query del catálogo (líneas 293-307) para incluir `family_id` y `variation_index` de `workout_blocks`. Ver `03-design.md` sección "MODIFICAR: generate-week-v2/route.ts".
2. Reemplazar el bucle de selección (líneas 389-396) por llamada a `selectWorkoutsForMicrocycle()`.
3. El handler sigue bifurcando en `kind: "existing"` (cuando `slot.workoutId != null`) o `kind: "new_suggestion"` (cuando `slot.workoutId === null` y `generateObject` genera un nuevo workout).
4. Después de persistir assignments con `kind: "existing"` que tuvieron `selectionReason: "peldano_advance"`, llamar a `updateFamilyProgress()`.

### Acceptance criteria

1. El endpoint responde igual que antes para atletas sin familias en el catálogo (no rompe comportamiento existente).
2. Con atleta que tiene `athlete_family_progress.current_level = 3` en familia fam-X: los assignments generados usan workouts de fam-X en nivel 3 o 4.
3. Con metodología polarized (Z3 prohibida): ningún assignment generado tiene `zone_code = "Z3"`.
4. Después de una llamada exitosa con `persist: true`, `athlete_family_progress.current_level` se actualiza para las familias en las que hubo avance.
5. Los assignments generados para workouts sin familia (`family_id = null`) no cambian respecto al comportamiento previo.

### Tests requeridos

- `app/api/ai/generate-week-v2/route.test.ts` — modificar (añadir casos, no romper existentes)
  - Caso: atleta con progresión nivel 3 en familia → assignments en nivel 3 o 4
  - Caso: metodología polarized → ningún assignment en Z3
  - Caso: `persist: true` con avance → `athlete_family_progress` actualizado (verificar llamada a `updateFamilyProgress`)
  - Caso: catálogo sin familia → comportamiento idéntico al actual

---

## Task F — Actualizar `propose_microcycle_plan` en `lib/ai/tools.ts`

**ID**: F
**Dependencias**: D
**Estimación**: 40 min
**Paralelizable con**: E (si D está hecho)

### Archivos a crear/modificar

- `lib/ai/tools.ts` — modificar (solo la función `propose_microcycle_plan`)

### Cambios concretos

1. Eliminar el bloque de RPC `filter_workouts` (líneas 1293-1329) que construye los candidatos.
2. Reemplazar por llamada a `selectWorkoutsForMicrocycle()` con `recentWorkoutIds` y sin actualizar `athlete_family_progress` al final.
3. Mapear `WorkoutSelectorOutput.slots` al schema `microPlanSchema` existente.
4. Preservar la lógica de `rationale` (sigue siendo generada por el LLM).

### Acceptance criteria

1. El tool `propose_microcycle_plan` sigue respondiendo con el mismo schema (`microPlanSchema`).
2. Los workouts propuestos respetan las familias/peldaños igual que el motor.
3. Con metodología polarized: ningún workout propuesto en Z3.
4. `athlete_family_progress` NO se modifica al llamar al tool (es propuesta).
5. La función `intensityDistributionForPhase` sigue existiendo en tools.ts pero ya no se llama desde `propose_microcycle_plan` (puede quedar como utilidad interna para otros usos del archivo).

### Tests requeridos

- `lib/ai/tools.test.ts` — modificar (añadir casos, no romper existentes)
  - Caso: atleta nivel 4, familia fam-X → propuesta incluye workouts de fam-X nivel 4 o 5
  - Caso: metodología polarized → workouts propuestos no en Z3
  - Caso: `athlete_family_progress` no modificado (verificar mock no fue llamado)

---

## Checklist de integración (previo a merge)

- [ ] `pnpm tsc --noEmit` sin errores
- [ ] `pnpm vitest run lib/planning` — todos los tests pasan
- [ ] `pnpm vitest run lib/ai/workout-matcher` — todos los tests pasan (incluyendo los existentes)
- [ ] `pnpm vitest run app/api/ai/generate-week-v2` — todos los tests pasan
- [ ] Migración aplicada en Supabase staging (`supabase db push`)
- [ ] Llamada a `POST /api/ai/generate-week-v2` con atleta que tiene familia + metodología polarized → ningún assignment en Z3 en los logs
- [ ] Llamada al mismo atleta+microciclo vía UI y vía chat → niveles de peldaño difieren ≤ 1
- [ ] Verificar en `athlete_family_progress` que el nivel se actualizó tras generar la semana con avance
- [ ] `TODO(Bug 4)` eliminado de `workout-matcher.ts`

## Paralelismo

```
[T+0]      [T+20min]   [T+65min]   [T+155min]  [T+215min]
──────────────────────────────────────────────────────────
Task A: ████
Task B:      ████████████
Task C:      ████████████
Task D:                  ████████████████████
Task E:                                      ████████████
Task F:                                      ████████
```

**Sprint 1** (~20 min): A sola (migración DB — bloquea todo lo demás).
**Sprint 2** (~45 min, paralelo): B + C arrancan en cuanto A termina.
**Sprint 3** (~90 min, secuencial): D espera a B + C.
**Sprint 4** (~60 min, paralelo): E + F arrancan cuando D termina.

**Total wall-clock con paralelismo**: ~3h 35min. Ruta crítica: A → B → D → E.
