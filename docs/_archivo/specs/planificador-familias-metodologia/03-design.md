# Spec PFM — Diseño Técnico

## Diagrama ASCII — Pipeline unificado de selección

```
generate-week-v2/route.ts               lib/ai/tools.ts
     (UI, persist)                    (chat, propuesta)
           │                                 │
           │ athleteId, microcycleId         │ athleteId, microcycleId
           │ phase, methodologyId            │ phase, methodologyId
           │ availableDays, weeklyHours      │ availableDays, weeklyHours
           └──────────────┬─────────────────┘
                          │
                          ▼
           ┌──────────────────────────────────┐
           │  lib/planning/workout-selector.ts │
           │  selectWorkoutsForMicrocycle()    │
           │                                  │
           │  1. fetchMicrocycleZoneTargets()  │ ← queries.ts (ya existente)
           │  2. buildAllowedZones()           │ ← nuevo (de zone_targets)
           │  3. fetchFamilyContext()          │ ← nuevo (athlete_family_progress)
           │  4. buildCatalogWithFamilies()    │ ← query extendida
           │  5. planWeekStructure()           │ ← week-planner.ts (ya existente)
           │  6. findCatalogMatches() [extd.]  │ ← workout-matcher.ts (modificado)
           │     + allowedZones               │
           │     + familyContext              │
           │  7. Devuelve SelectedSlot[]       │
           └──────────────────────────────────┘
                          │
             ┌────────────┴────────────┐
             ▼                         ▼
    [UI: persist assignments]   [chat: construye microPlanSchema]
    updateFamilyProgress()      (no modifica athlete_family_progress)
```

---

## Estado actual del código (punto de partida)

### generate-week-v2/route.ts

- **Líneas 228-229**: llama a `fetchMicrocycleZoneTargets([microcycle_id])` — correcto, ya usa datos reales de DB.
- **Líneas 293-307**: query al catálogo de workouts. Solo selecciona `id, description, block_id` de `workouts` y `discipline_id, zone_id, target_duration_seconds, level_id` de `workout_blocks`. **No selecciona `family_id` ni `variation_index`** — brecha principal del problema B.
- **Líneas 389-396**: bucle de selección. Llama a `findCatalogMatches(slot, catalog, recentWorkoutIds, slotLevelN)` — firma actual de 4 parámetros, sin `allowedZones` ni `familyContext`.
- **Líneas 399-508**: bifurca en `kind: "existing"` (workout del catálogo) o `kind: "new_suggestion"` (genera con LLM). Esta bifurcación se mantiene: el motor devuelve `workoutId: null` cuando no hay candidato y el handler decide si genera nuevo.

### lib/ai/tools.ts — propose_microcycle_plan

- **Línea 1244**: ya conectado a `fetchMicrocycleZoneTargets([microcycle_id])` — correcto tras fix reciente.
- **Líneas 1293-1329**: usa RPC `filter_workouts` para obtener candidatos — lógica paralela a la de `route.ts`. Esta es la duplicación a eliminar.
- **Línea 1007-1026**: `intensityDistributionForPhase()` — fallback heurístico (3 buckets). Pasa a ser interno del motor compartido.

### lib/ai/workout-matcher.ts

- **Líneas 13-20**: `CatalogWorkout` — no incluye `family_id` ni `variation_index`. Ampliar.
- **Líneas 40-51**: TODO(Bug 4) — el fallback de zona no verifica `allowedZones`. Solución: nuevo parámetro.
- **Líneas 91-95**: firma actual `findCatalogMatches(slot, catalog, recentIds, athleteLevelN)` — añadir `allowedZones: Set<string>` y `familyContext?: FamilyContext`.
- **Líneas 108-144**: filtros internos por `discipline_code`, `zone_code`, `level_n`, `target_duration_seconds`. El filtro de zona se modifica para respetar `allowedZones` en el fallback.

### lib/methodologies/queries.ts

- **Líneas 70-74**: `MicrocycleZoneTargetRow` — `{ zone_code, target_pct, is_manual_override }`. Correcto, se reutiliza sin cambios.
- **Líneas 111-120**: `fetchMethodologyZoneTargets` — solo soporta Z1-Z5. NO se usa para construir `allowedZones`; se usa `fetchMicrocycleZoneTargets` (que soporta Z1-Z8) como fuente autoritativa.

### lib/ai/week-planner.ts

- Se reutiliza `planWeekStructure()` sin cambios. El motor compartido lo llama igual que lo hace actualmente `generate-week-v2`.

---

## Archivos a crear/modificar

### CREAR: `lib/planning/workout-selector.ts`

Motor compartido. Implementa `selectWorkoutsForMicrocycle()`.

Algoritmo interno:
```
1. fetchMicrocycleZoneTargets([microcycleId])
   → Si vacío, fallback a intensityDistributionForPhase(phase)
   → buildAllowedZones(zoneTargets): Set<string> — zonas con target_pct > 0

2. fetchFamilyContext(athleteId, familyIds, supabase)
   → Lee athlete_family_progress para las familias del catálogo filtrado
   → Devuelve FamilyContext { progressByFamily: Map<family_id, level> }

3. buildCatalogWithFamilies(microcycleId, methodologyId, supabase)
   → Query extendida: workouts JOIN workout_blocks (selecciona family_id, variation_index)
   → Devuelve CatalogWorkout[] con todos los campos

4. planWeekStructure(availableDays, weeklyHours, zoneTargets)
   → Devuelve SlotProposal[] (ya existente en week-planner.ts)

5. Para cada slot:
   a. findCatalogMatches(slot, catalog, recentIds, athleteLevelN, allowedZones, familyContext)
   b. Selecciona best = matches[0] (mayor score)
   c. Si best === null: slot con workoutId: null, emite warning

6. Devuelve WorkoutSelectorOutput { slots, warnings }
```

### CREAR: `lib/planning/family-progress.ts`

Funciones de consulta y actualización de `athlete_family_progress`.

```typescript
// Consulta con inferencia automática (no lanza)
export async function resolveCurrentPeldano(
  athleteId: string, familyId: string, supabase: SupabaseClient
): Promise<number>

// Carga batch para múltiples familias
export async function fetchFamilyContext(
  athleteId: string, familyIds: string[], supabase: SupabaseClient
): Promise<FamilyContext>

// Actualiza tras persistir assignments (solo llamado desde generate-week-v2)
export async function updateFamilyProgress(
  athleteId: string,
  advances: Array<{ familyId: string; newLevel: number; microcycleId: string }>,
  supabase: SupabaseClient
): Promise<void>
```

`resolveCurrentPeldano` — estrategia de inferencia (en orden):
1. `SELECT current_level FROM athlete_family_progress WHERE athlete_id = $1 AND family_id = $2`
2. Si no existe: busca en `workout_assignments` JOIN `workout_blocks` de los últimos 28 días donde `workout_blocks.family_id = $2`. Toma el máximo `variation_index` encontrado.
3. Si no hay asignaciones: lee `athlete_discipline_levels.n` de la disciplina de la familia.
4. Persiste el resultado inferido con `inferred: true`.

### MODIFICAR: `lib/ai/workout-matcher.ts`

**Cambio 1**: ampliar `CatalogWorkout` (línea 13):
```typescript
export interface CatalogWorkout {
  // ... campos existentes ...
  family_id: string | null;        // añadir
  variation_index: number | null;  // añadir (equivale al level dentro de la familia)
}
```

**Cambio 2**: ampliar firma de `findCatalogMatches` (línea 91):
```typescript
export function findCatalogMatches(
  slot: SlotProposal,
  catalog: CatalogWorkout[],
  recentIds: Set<number>,
  athleteLevelN: number,
  allowedZones: Set<string>,          // NUEVO
  familyContext?: FamilyContext,       // NUEVO
): MatchResult[]
```

**Cambio 3**: modificar el fallback de zona (líneas 40-51). Lógica actual: elige zona adyacente del mismo grupo fisiológico. Lógica nueva:
```
zonasFisiológicasAdyacentes = getPhysiologicalGroup(slot.zone_code)
zonasFallbackPermitidas = zonasFisiológicasAdyacentes.filter(z => allowedZones.has(z))
Si zonasFallbackPermitidas vacío: zonasFallback = zonasFisiológicasAdyacentes (sin restricción)
  + emit warning "methodology_fallback_zone_not_in_allowed"
```

**Cambio 4**: en el scoring, priorizar workouts de la misma familia en el peldaño correcto:
```
if (workout.family_id && familyContext) {
  const currentLevel = familyContext.progressByFamily.get(workout.family_id) ?? athleteLevelN;
  const delta = Math.abs(workout.variation_index - currentLevel);
  scorePenalty += delta * PELDANO_MISMATCH_WEIGHT;  // delta > 1 penaliza fuerte
}
```

### MODIFICAR: `app/api/ai/generate-week-v2/route.ts`

**Cambio 1**: ampliar la query del catálogo (líneas 293-307) para incluir `family_id` y `variation_index`:
```typescript
.from("workouts")
.select(`
  id, description, block_id,
  workout_blocks!inner (
    discipline_id, zone_id, target_duration_seconds, level_id,
    family_id,                  // AÑADIR
    variation_index,            // AÑADIR
    disciplines!inner ( code ),
    zones!inner ( code ),
    athlete_levels!inner ( n )
  )
`)
```

**Cambio 2**: reemplazar el bucle de selección (líneas 389-396) por llamada al motor compartido:
```typescript
const selectorOutput = await selectWorkoutsForMicrocycle({
  athleteId, microcycleId, phase, methodologyId,
  availableDays, weeklyHours, zoneTargets,
  recentWorkoutIds,
}, supabase);
```

**Cambio 3**: después de persistir assignments (`persist: true`), llamar a `updateFamilyProgress()` con los slots que tuvieron `selectionReason: "peldano_advance"`.

### MODIFICAR: `lib/ai/tools.ts` — propose_microcycle_plan

**Cambio**: reemplazar el bloque de RPC `filter_workouts` (líneas 1293-1329) por llamada al motor compartido. El handler sigue construyendo `microPlanSchema` con los `SelectedSlot[]` devueltos. NO llama a `updateFamilyProgress()` (es propuesta, no persiste).

---

## CREAR: migración `supabase/migrations/20260624130000_athlete_family_progress.sql`

```sql
create table public.athlete_family_progress (
  id                  uuid primary key default gen_random_uuid(),
  athlete_id          uuid not null references public.athletes(id) on delete cascade,
  family_id           uuid not null references public.workout_families(id) on delete cascade,
  current_level       smallint not null check (current_level between 1 and 10),
  inferred            boolean not null default false,
  last_assigned_at    timestamptz,
  last_microcycle_id  uuid references public.microcycles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (athlete_id, family_id)
);

-- RLS
alter table public.athlete_family_progress enable row level security;

-- Coach puede ver el progreso de sus atletas
create policy "coach_select_family_progress"
  on public.athlete_family_progress for select
  using (
    exists (
      select 1 from public.athletes a
      where a.id = athlete_id and a.coach_id = auth.uid()
    )
  );

-- Solo funciones SECURITY DEFINER pueden escribir
-- (se llaman desde el motor compartido, no directamente desde el cliente)
create policy "service_upsert_family_progress"
  on public.athlete_family_progress for all
  using (auth.role() = 'service_role');

-- Helper: upsert atómico desde el motor
create or replace function public.upsert_athlete_family_progress(
  p_athlete_id   uuid,
  p_family_id    uuid,
  p_new_level    smallint,
  p_inferred     boolean,
  p_microcycle_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.athlete_family_progress
    (athlete_id, family_id, current_level, inferred, last_assigned_at, last_microcycle_id)
  values
    (p_athlete_id, p_family_id, p_new_level, p_inferred, now(), p_microcycle_id)
  on conflict (athlete_id, family_id)
  do update set
    current_level      = p_new_level,
    inferred           = p_inferred,
    last_assigned_at   = now(),
    last_microcycle_id = p_microcycle_id,
    updated_at         = now();
end;
$$;

grant execute on function public.upsert_athlete_family_progress to authenticated;
```

---

## Algoritmo: `buildAllowedZones`

```typescript
function buildAllowedZones(zoneTargets: MicrocycleZoneTargetRow[]): Set<string> {
  if (zoneTargets.length === 0) return new Set(); // vacío = sin restricción
  return new Set(
    zoneTargets
      .filter(t => t.target_pct > 0)
      .map(t => t.zone_code)
  );
}
```

Si el set resultante está vacío (hay targets pero todos con `target_pct = 0`, situación anómala), se trata igual que set vacío: sin restricción + warning.

---

## Algoritmo: selección de peldaño — reutilización de `selectPeldano`

El diseño original proponía un "scoring penalty" con `PELDANO_MISMATCH_WEIGHT` dentro de `findCatalogMatches`. **Esta sección sustituye ese enfoque.** El dueño del producto decidió reutilizar el motor determinista ya existente y testeado.

### Motor: `lib/orchestrator/peldano-selection.ts`

Exporta `selectPeldano(candidates: PeldanoCandidate[], criteria: SelectionCriteria)`. Es puro, sin I/O, completamente testeado (56 tests).

`SelectionCriteria.previousVariationIndex` = el peldaño actual del atleta en la familia (guardado en `athlete_family_progress.current_level`).

### Integración en `workout-selector.ts`

Para cada slot que tenga candidatos con `family_id`:

1. `findCatalogMatches()` sigue haciendo el filtrado inicial (disciplina, zona permitida, duración, nivel atleta). Devuelve candidatos brutos **SIN penalización de peldaño** (el campo `familyContext` se elimina del diseño de `findCatalogMatches`).

2. El motor agrupa los candidatos por `family_id`. Para cada familia con candidatos:
   - Construye `PeldanoCandidate[]` a partir de los candidatos (mapeando `workout.id → workout_id`, `variation_index`, `level_n`, `zone_volume_seconds`, `zone_volume_meters`, `structure`).
   - Construye `SelectionCriteria` con:
     - `levelN` = nivel global del atleta
     - `continuityTarget` = derivado del slot (heurística: slots Z6+ → "fragmentado", Z3-Z5 → "mixto", Z1-Z2 → "continuo")
     - `targetZoneVolumeSeconds` / `targetZoneVolumeMeters` = de los `zone_volume_*` de los candidatos (o null)
     - `deloadVolumeTier` = true si la semana es de descarga (weeklyHoursRatio < 0.55)
     - `previousVariationIndex` = `familyContext.progressByFamily.get(family_id) ?? null`
   - Llama a `selectPeldano(candidates, criteria)` → devuelve el `workout_id` y `variation_index` elegido.

3. El slot usa el workout elegido por `selectPeldano`. El `selectionReason` se infiere:
   - Si `variation_index > previousVariationIndex` → `"peldano_advance"`
   - Si `variation_index == previousVariationIndex` → `"exact_match"`
   - Si `family_id === null` → `"no_family"`
   - Si se usó zona de fallback → `"zone_fallback"` (tiene prioridad sobre los anteriores)

### Por qué esta arquitectura

- `selectPeldano` ya implementa el stateful climb (previousVariationIndex+1), el unparsed fallback, deload, y el wrap al techo (nivel 10). Reinventarlo en `findCatalogMatches` habría duplicado 275 líneas de lógica testeada.
- `findCatalogMatches` sigue siendo responsable solo de filtrado + scoring de zona/duración. La dimensión de peldaño queda en `selectPeldano`.
- El parámetro `familyContext?: FamilyContext` se elimina de la firma de `findCatalogMatches` (no es necesario si el scoring de peldaño está en `selectPeldano`).

---

## Decisiones técnicas y alternativas descartadas

### D1 — Motor como función vs servicio HTTP

Elegido: función TypeScript pura. Alternativa descartada: nuevo endpoint HTTP `/api/planning/select-workouts`.

Razón: no hay razón para una round-trip HTTP interna cuando ambos callers son Server Components/Route Handlers. Añade latencia y complejidad de autenticación sin beneficio.

### D2 — `allowedZones` como Set vs array

Elegido: `Set<string>`. Alternativa: `string[]`.

Razón: `findCatalogMatches` itera el catálogo (hasta 300 workouts) y hace `allowedZones.has(zone_code)` por cada uno. `Set.has()` es O(1). Con array sería O(n) por lookup innecesariamente.

### D3 — Inferencia de peldaño vs requerir estado explícito

Elegido: inferencia automática con persistencia.

Alternativa descartada: requerir que `athlete_family_progress` esté pre-poblado antes de usar el motor. Razón: el motor se usa para atletas existentes que nunca han tenido registro de progresión. Bloquear la selección en ese caso degrada la experiencia sin aportar seguridad.

### D4 — Actualizar el progreso antes o después de persistir assignments

Elegido: después (post-persistencia).

Razón: si falla la persistencia de assignments, el peldaño no avanza. El estado queda coherente. Actualizar antes y que falle la persistencia dejaría el peldaño avanzado sin assignments reales.

### D5 — Soporte de `variation_index` como alias de `level_n` en la familia

`variation_index` en `workout_blocks` es el nivel del bloque dentro de su familia (1-10). `level_n` en `athlete_levels` es el nivel global del atleta (1-10). Son compatibles numéricamente pero semánticamente distintos. El diseño usa `variation_index` para buscar el peldaño dentro de la familia, y `athlete_discipline_levels.n` solo como fallback inicial cuando no hay historial.

---

## Limitaciones conocidas

1. **Catálogo parcialmente mapeado con familias**: no todos los workouts del catálogo pertenecen a una familia (`family_id IS NULL`). Para esos workouts el motor opera con el comportamiento anterior (solo nivel global del atleta). Cuando `family_id = NULL`, `selectionReason = "no_family"` — no es un error, es el estado esperado del catálogo en V1.

2. **`variation_index` vs `level_locked`**: la migración de familias introduce `level_locked: boolean` en `workout_blocks`. El motor ignora este flag en la selección — `level_locked: true` indica que el bloque derivado no se borrará en una re-propagación, pero no afecta a qué peldaño se propone al atleta.

3. **RPC `filter_workouts` en tools.ts**: la función RPC puede tener lógica de filtrado específica. Al eliminarla y reemplazar por `buildCatalogWithFamilies()`, verificar que el resultado es equivalente o superior en cobertura.

4. **Timeout en `propose_microcycle_plan`**: el motor compartido hace consultas adicionales (family_progress). En el worst case: 1 query `athlete_family_progress` + 1 query `workout_assignments` (inferencia). Estimación: +80ms por microciclo. Aceptable dado el AbortController de 30s.
