# Spec PFM — API Surface, Contratos de Datos y Criterios de Aceptación

## Contrato del motor de selección

Este es el contrato central del feature. Cualquier código que seleccione workouts para un microciclo DEBE pasar por esta función.

```typescript
// lib/planning/workout-selector.ts

export interface WorkoutSelectorInput {
  athleteId: string;                     // UUID atleta
  microcycleId: string;                  // UUID microciclo
  phase: "base" | "build" | "peak" | "race" | "taper" | "recovery";
  methodologyId: string;                 // UUID metodología activa
  availableDays: number[];               // [1..7] días de la semana disponibles (1=lunes)
  weeklyHours: number;                   // horas totales disponibles en la semana
  zoneTargets: MicrocycleZoneTargetRow[]; // de fetchMicrocycleZoneTargets — pueden estar vacíos
  recentWorkoutIds?: Set<number>;        // IDs asignados en los últimos 14 días (anti-repetición)
}

export interface WorkoutSelectorOutput {
  slots: SelectedSlot[];
  warnings: string[];
  debugInfo?: SelectorDebugInfo;         // solo en desarrollo
}

export interface SelectedSlot {
  scheduledDate: string;                 // YYYY-MM-DD
  workoutId: number;                     // ID del workout elegido del catálogo
  familyId: string | null;              // UUID familia, null si workout no pertenece a familia
  peldanoLevel: number | null;          // 1-10, null si no hay familia
  zoneCode: string;                     // Z1..Z8
  disciplineCode: string;
  plannedDurationSeconds: number;
  selectionReason: "exact_match" | "peldano_advance" | "zone_fallback" | "no_family";
}

export async function selectWorkoutsForMicrocycle(
  input: WorkoutSelectorInput,
  supabase: SupabaseClient,
): Promise<WorkoutSelectorOutput>
```

**Contrato de comportamiento**:
1. Si hay `zoneTargets` de DB, los usa como distribución autoritativa. Si no hay, aplica `intensityDistributionForPhase(phase)` como fallback.
2. Para cada slot, consulta `resolveCurrentPeldano(athleteId, familyId)` y propone el peldaño actual o el siguiente (nunca más de un nivel de avance).
3. Solo propone workouts de zonas presentes en el set `allowedZones` derivado de la metodología. El fallback fisiológico de zona no puede cruzar a zonas prohibidas.
4. Devuelve `warnings` descriptivos cuando no hay match exacto y se aplica fallback.

---

## Requisitos funcionales

### RF-1 — Consulta del peldaño actual por atleta/familia

Dado un `athleteId` y un `familyId`, el motor consulta `athlete_family_progress` para obtener el `current_level` (1-10). Si no existe registro, aplica la estrategia de inferencia:

1. Busca en `workout_assignments` (últimas 4 semanas) workouts de esa familia. Toma el nivel más alto asignado como `current_level`.
2. Si no hay asignaciones históricas, usa `athlete_discipline_levels.n` del atleta como nivel inicial.
3. Persiste el resultado inferido en `athlete_family_progress` con `inferred: true`.

**CA-1.1**: Dado atleta con `athlete_family_progress.current_level = 4` en familia X-Z3, el motor propone workouts de nivel 4 o 5 de esa familia. Nunca propone nivel 1, 2, 3, 7, 8, 9 ni 10.

**CA-1.2**: Dado atleta sin registro previo en una familia, el motor infiere el nivel desde asignaciones históricas y persiste el resultado antes de proponer.

**CA-1.3**: Dado atleta con nivel 10 en una familia, el motor propone nivel 10 (no avanza más allá del techo).

### RF-2 — Avance controlado de peldaño

El motor puede proponer el peldaño actual (`current_level`) o el siguiente (`current_level + 1`). La decisión depende del `weeklyHoursRatio`: si `weeklyHours >= familyProgressThreshold` (configurable, default: 80% de las horas de la semana IMPACTO anterior), se propone avance. En caso de duda, se propone el nivel actual.

**CA-2.1**: El motor NUNCA propone un salto de más de 1 nivel por microciclo (P3→P5 está prohibido).

**CA-2.2**: En microciclos de tipo REC (`weeklyHoursRatio < 0.55`), el motor propone el nivel actual, nunca avance.

**CA-2.3**: El campo `selectionReason: "peldano_advance"` está presente cuando se propone un nivel mayor al actual.

### RF-3 — Filtrado de zonas por metodología

Antes de ejecutar `findCatalogMatches()`, el motor construye `allowedZones: Set<string>` a partir de los `zoneTargets` de la metodología:

- Solo se incluyen en `allowedZones` las zonas con `target_pct > 0` en el microciclo actual.
- El fallback fisiológico de zona (Bug 4) solo puede proponer zonas que estén en `allowedZones`.

**CA-3.1**: Con metodología `polarized_80_20` (zones con target_pct > 0: Z1, Z2, Z4), el motor no propone workouts de Z3 ni Z5, aunque Z3 esté en el mismo grupo fisiológico que Z4.

**CA-3.2**: Si `allowedZones` está vacío (metodología sin configurar), el motor usa todas las zonas sin restricción y emite `warnings: ["methodology_zones_unconfigured"]`.

**CA-3.3**: El campo `selectionReason: "zone_fallback"` está presente cuando se usó una zona diferente a la solicitada originalmente.

### RF-4 — Firma extendida de findCatalogMatches

La función existente recibe un nuevo parámetro:

```typescript
export function findCatalogMatches(
  slot: SlotProposal,
  catalog: CatalogWorkout[],         // debe incluir family_id, variation_index, level_n
  recentIds: Set<number>,
  athleteLevelN: number,
  allowedZones: Set<string>,         // NUEVO — set de zonas permitidas por metodología
  familyContext?: FamilyContext,     // NUEVO — peldaño actual del atleta por familia
): MatchResult[]
```

**CA-4.1**: Con `allowedZones = new Set(["Z1","Z2","Z4"])` y slot en Z3, el fallback elige Z4 (más cercana en el grupo permitido) en lugar de Z3.

**CA-4.2**: Con `familyContext` presente, los matches de la misma familia se ordenan por proximidad al `currentLevel` (mismo nivel primero, siguiente nivel segundo, otros al final).

**CA-4.3**: `CatalogWorkout` incluye `family_id: string | null` y `variation_index: number | null`. Las queries en `generate-week-v2/route.ts:293-307` se actualizan para seleccionar estos campos.

### RF-5 — Unificación de pipelines (generate-week-v2 y propose_microcycle_plan)

Ambos pipelines pasan por `selectWorkoutsForMicrocycle()` para la selección de workouts. Sus diferencias de presentación se mantienen:

- `generate-week-v2`: sigue generando `assignments` persistibles en DB y puede generar workouts nuevos si no hay candidatos.
- `propose_microcycle_plan`: sigue devolviendo propuesta narrativa con `rationale`. Cuando el motor retorna `SelectedSlot[]`, el handler construye el `microPlanSchema` existente.

**CA-5.1**: Dado el mismo `(athleteId, microcycleId)`, llamar al endpoint UI y al copiloto chat devuelve workouts del mismo rango de peldaño (mismo nivel o adyacente). No tienen que ser idénticos si hay múltiples candidatos válidos, pero no pueden diferir en más de 1 nivel.

**CA-5.2**: `propose_microcycle_plan` en tools.ts elimina su lógica de selección propia (RPC `filter_workouts` directo) y delega a `selectWorkoutsForMicrocycle()`. El fallback heurístico `intensityDistributionForPhase` pasa a ser interno al motor compartido.

### RF-6 — Actualización del estado de progresión

Cuando el planificador genera assignments finales (solo en `persist: true` o en `generate-week-v2`), actualiza `athlete_family_progress`:

- Si se propuso avance (`selectionReason: "peldano_advance"`): incrementa `current_level` en 1.
- Si se propuso nivel actual: mantiene `current_level`.
- Actualiza `last_assigned_at` y `microcycle_id` de referencia.

**CA-6.1**: Después de `generate-week-v2` con avance aceptado, `athlete_family_progress.current_level` es `previous_level + 1`.

**CA-6.2**: En `propose_microcycle_plan` (modo propuesta, no persiste), `athlete_family_progress` NO se modifica.

---

## Contratos de datos

### Nueva tabla: `athlete_family_progress`

```sql
create table public.athlete_family_progress (
  id                uuid primary key default gen_random_uuid(),
  athlete_id        uuid not null references public.athletes(id) on delete cascade,
  family_id         uuid not null references public.workout_families(id) on delete cascade,
  current_level     smallint not null check (current_level between 1 and 10),
  inferred          boolean not null default false,
  last_assigned_at  timestamptz,
  last_microcycle_id uuid references public.microcycles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (athlete_id, family_id)
);
```

RLS: `select` — coach ve registros de sus atletas; `insert/update` — solo a través de función `security definer` llamada desde el motor.

### Extensión de `CatalogWorkout` (workout-matcher.ts:13-20)

```typescript
export interface CatalogWorkout {
  id: number;
  description: string;
  block_id: number;
  discipline_code: string;
  zone_code: string;
  target_duration_seconds: number | null;
  level_n: number;
  family_id: string | null;          // NUEVO
  variation_index: number | null;    // NUEVO (= level_n dentro de la familia, 1-10)
}
```

### Tipo `FamilyContext`

```typescript
export interface FamilyContext {
  // Map de family_id → current_level para el atleta
  progressByFamily: Map<string, number>;
}
```

### Función `resolveCurrentPeldano`

```typescript
// lib/planning/family-progress.ts

export async function resolveCurrentPeldano(
  athleteId: string,
  familyId: string,
  supabase: SupabaseClient,
): Promise<number>
// Retorna 1-10
// Algoritmo: DB lookup → inferencia desde asignaciones → nivel base del atleta
// Nunca lanza: si todo falla, retorna el nivel base del atleta (athlete_discipline_levels.n)
```

---

## Tabla de errores del motor

| Condición | Comportamiento | Warning emitido |
|-----------|---------------|-----------------|
| `zoneTargets` vacíos | Usa `intensityDistributionForPhase` como fallback | `"zone_targets_missing_using_heuristic"` |
| `allowedZones` vacío | Todas las zonas permitidas | `"methodology_zones_unconfigured"` |
| Sin workouts en catálogo para familia+zona+nivel | Amplía búsqueda a ±1 nivel y zona adyacente permitida | `"catalog_exhausted_using_adjacent"` |
| Sin workouts en catálogo tras ampliación | Devuelve slot sin `workoutId` (null); handler decide si genera nuevo | `"catalog_miss_for_slot"` |
| `athlete_family_progress` sin registro | Infiere y persiste | `"family_progress_inferred"` |

---

## Criterios de aceptación verificables (tabla resumen)

| ID | Escenario | Condición | Resultado esperado |
|----|-----------|-----------|-------------------|
| CA-1.1 | Atleta nivel 6, último peldaño P4 en familia X-Z3 | Motor selecciona | Propone P4 o P5. Nunca P1-P3 ni P6-P10 |
| CA-1.3 | Atleta en nivel 10 de una familia | Motor selecciona | Propone P10. `selectionReason: "exact_match"` |
| CA-2.1 | Cualquier atleta, cualquier familia | Motor con avance | `peldanoLevel <= currentLevel + 1` siempre |
| CA-2.2 | Microciclo tipo REC | Motor selecciona | `peldanoLevel == currentLevel`. No avanza |
| CA-3.1 | Metodología polar, slot en Z3 | `allowedZones = {Z1,Z2,Z4}` | Workout propuesto en Z4. No en Z3 ni Z5 |
| CA-3.2 | Metodología sin zonas configuradas | `zoneTargets = []` | Warning emitido, todas las zonas permitidas |
| CA-4.1 | `allowedZones={Z1,Z2,Z4}`, slot Z3 | Fallback zona | Elige Z4. `selectionReason: "zone_fallback"` |
| CA-5.1 | Mismo atleta+microciclo | UI y chat | Peldaño propuesto difiere ≤ 1 nivel entre flujos |
| CA-5.2 | Chat copiloto propone semana | No persiste | `athlete_family_progress` no modificado |
| CA-6.1 | UI genera semana con avance | `persist:true` | `current_level` aumenta en 1 post-generación |
