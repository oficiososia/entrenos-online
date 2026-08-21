# Spec D4.3 — Diseño Técnico

## Diagrama ASCII — Pipeline orquestador completo

```
POST /api/ai/orchestrate
         │
         ▼
   ┌──────────────┐
   │ 1. Auth      │  requireUser() → 401 si sin sesión
   └──────┬───────┘
          │
          ▼
   ┌──────────────┐
   │ 2. Parse &   │  OrchestrateInputSchema.safeParse() → 400 si falla
   │    Validate  │
   └──────┬───────┘
          │
          ▼
   ┌──────────────┐
   │ 3. Ownership │  Verificar athlete_id vs coach_id en DB → 403/404
   │    check     │
   └──────┬───────┘
          │
    mode? │
   ┌──────┼───────────────────────┐
   ▼      ▼                       ▼
[macro] [meso]                 [micro]
   │      │                       │
   ▼      ▼                       ▼
Motor  computePeakWeeks       fetchSuggestedWorkouts
cálc.  + computeTssInverse    + LLM rationale
   │      │                       │
   ▼      ▼                       ▼
LLM   LLM rationale           Quality check
rationale                     (target_tss vs assignments)
   │      │                       │
   ▼      ▼                       ▼
Quality   DB write              DB write
gate D4.2 (microcycles)        (workout_assignments)
   │      │                       │
   ▼      ▼                       ▼
DB write  Response             Response
(perio+mesocy.)
   │
   ▼ (si cascade:true)
Llama pipeline meso × N
   └→ Llama pipeline micro × N
          │
          ▼
     Response anidado
```

---

## Pipeline modo macro — 8 pasos

**Precondición**: `mode === "macro"`, `athlete_id` válido, ownership confirmado.

### Paso 1 — Fetch athlete + methodology
```
fetchAthleteById(athlete_id)          → lib/athletes/queries.ts
fetchMethodology(methodology_id)      → supabase.from("training_methodologies").select(...)
```
Necesario para: `current_ctl` (si no viene en request), `zone_target_distribution` de la metodología, `age` del atleta.

### Paso 2 — Calcular TSS inverso
```
computeTssInverse({
  ctl_actual, ctl_objetivo,
  weeks_total: daysBetween(start_date, end_date) / 7,
})
→ lib/planning/tss-inverse.ts
```
Produce `tss_semanal_promedio`, `ramp_rate_diario`, `is_safe`, `warning?`.

### Paso 3 — Distribuir mesociclos
Heurística determinista (sin LLM):
- Clasifica el total de semanas en fases según metodología y eventos objetivo.
- Regla base: si hay evento A → última fase es `peak` (6-8 sem), penúltima es `build`, primeras son `base`.
- Para cada fase genera un `mesocycle` con `start_date`, `end_date`, `phase_id`, `order_index`.
- `loading_pattern` por defecto según fase: `base→4+1`, `build→3+1`, `peak→2+1`.

### Paso 4 — Calcular peak weeks por mesociclo
```
for each mesocycle:
  computePeakWeeks({ duration_weeks, loading_pattern })
  → lib/planning/peak-weeks.ts
```
Produce `WeekSlot[]` por mesociclo. Almacenado en memoria, se usa en el quality gate.

### Paso 5 — LLM rationale (solo texto)
```
generateObject({
  model: modelFor("mesocycle_refinement"),
  schema: MacroRationaleSchema,   // { rationale: string, phase_notes: { [mesoId]: string }[] }
  system: buildMacroSystemPrompt(),
  prompt: buildMacroUserPrompt(athlete, events, weekSlots, tssInverse),
  abortSignal: controller.signal,  // 30s
})
```
El LLM recibe el plan calculado y produce solo texto explicativo. No puede modificar fechas ni TSS.

### Paso 6 — Quality gate D4.2
```
scorePlanQuality({
  proposal: weekSlots.flatMap(s => mockAssignments(s)),
  context: { mesocycle, athlete, events, methodology_target_distribution },
  catalog_blocks_used: [],
})
→ lib/planning/plan-quality-score.ts
```
Si `total_score < quality_threshold` → return 422 (`QualityGateFailed`).

### Paso 7 — Atomic DB write
```
supabase.rpc("orchestrate_macro_commit", {
  p_coach_id: auth.uid(),
  p_athlete_id, p_name, p_start_date, p_end_date,
  p_mesocycles: JSON[],   // array de {phase_id, start_date, end_date, order_index, loading_pattern}
})
→ devuelve { periodization_id, mesocycle_ids[] }
```
Stored proc verifica ownership internamente (ver sección Atomicidad).

### Paso 8 — Cascade opcional
Si `cascade: true`, para cada `mesocycle_id` generado:
```
await runMesoPipeline({ mesocycle_id, athlete_id, cascade: true })
  → para cada microcycle_id: await runMicroPipeline({ microcycle_id, athlete_id })
```
Secuencial (no paralelo) para respetar cuota AI. Timeout total: 30s × N llamadas LLM.

---

## Pipeline modo meso — 6 pasos

**Precondición**: `mode === "meso"`, `mesocycle_id` existe y pertenece al coach.

### Paso 1 — Fetch mesocycle + periodization + athlete
Leer `mesocycles` + join `periodizations` + `athletes`. Extrae `duration_weeks`, `loading_pattern`, `phase_id`, `ctl_actual` (del atleta si no viene en request).

### Paso 2 — Calcular TSS semanal base
```
computeTssInverse({ ctl_actual, ctl_objetivo, weeks_total: duration_weeks })
→ tss_semanal_promedio
```

### Paso 3 — Calcular peak weeks
```
computePeakWeeks({ duration_weeks, loading_pattern })
→ WeekSlot[]
```
Cada slot tiene `intensity_multiplier`. TSS por semana = `tss_semanal_promedio × intensity_multiplier`.

### Paso 4 — LLM rationale
```
generateObject({
  model: modelFor("mesocycle_refinement"),
  schema: MesoRationaleSchema,   // { rationale: string }
  ...
})
```

### Paso 5 — Atomic DB write
```
supabase.rpc("orchestrate_meso_commit", {
  p_coach_id: auth.uid(),
  p_mesocycle_id,
  p_microcycles: JSON[],  // { week_start, microcycle_type, target_tss, notes }[]
})
→ { microcycle_ids[] }
```

### Paso 6 — Cascade opcional
Si `cascade: true`, para cada `microcycle_id`:
```
await runMicroPipeline({ microcycle_id, athlete_id })
```

---

## Pipeline modo micro — 5 pasos

**Precondición**: `mode === "micro"`, `microcycle_id` existe y pertenece al coach, sin assignments previos (o `persist: false`).

### Paso 1 — Fetch microcycle + mesocycle + athlete
Lee `target_tss`, `microcycle_type` (CARGA/IMPACTO/REC), `week_start`. Lee metodología del atleta para `zone_target_distribution`.

### Paso 2 — Seleccionar workouts del catálogo
```
fetchSuggestedWorkouts({
  discipline_ids: [1, 2, 3],  // nat, bici, car (según metodología)
  zone_distribution: target,   // { Z1: 0.45, Z2: 0.30, ... }
  week_type: "CARGA" | "IMPACTO" | "REC",
  athlete_level_n: N,
})
→ lib/periodization/queries.ts::fetchSuggestedWorkouts
```
Devuelve 5-10 workouts candidatos por disciplina.

### Paso 3 — LLM selección + rationale
```
generateObject({
  model: modelFor("week_generation"),
  schema: MicroPlanSchema,  // ver sección Modelo IA
  system: buildMicroSystemPrompt(methodology, week_type),
  prompt: buildMicroUserPrompt(athlete, microcycle, candidate_workouts, target_tss),
  abortSignal: controller.signal,
})
```
El LLM escoge qué workouts del catálogo asignar a qué días y genera rationale. No inventa blocks nuevos.

### Paso 4 — Validación post-LLM
Verificar que:
- Todos los `workout_id` propuestos están en la lista de candidatos (anti-hallucination).
- TSS acumulado ≤ `target_tss × 1.2` (no más de 20% de sobrecarga).
- No hay dos sesiones en el mismo día.
Si falla → 422 con detalle.

### Paso 5 — Atomic DB write (si `persist: true`)
```
supabase.rpc("orchestrate_micro_commit", {
  p_coach_id: auth.uid(),
  p_microcycle_id,
  p_assignments: JSON[],  // { scheduled_date, workout_id, planned_tss }[]
})
→ { assignment_ids[] }
```

---

## Composición con propose-progression y regenerate-block-structure

Estos endpoints NO se llaman vía HTTP desde el orquestador. Se invocan como funciones internas cuando el catálogo no tiene workouts suficientes para el microciclo.

**Cuándo**: en el paso 2 del pipeline micro, si `fetchSuggestedWorkouts` devuelve < 3 candidatos para alguna disciplina.

**Cómo**:
```typescript
// lib/orchestrator/micro-pipeline.ts
import { generateBlockStructureForOrchestrator } from "@/lib/library/block-generator";
// Esta función extrae la lógica de buildUserPrompt / generateObject de
// regenerate-block-structure/route.ts como función pura (sin HTTP).
// El route.ts existente queda como thin wrapper de esta función.
```

Razón para no usar HTTP: evitar round-trip de autenticación, AbortController propio, y parsing de Response — la lógica ya está extraída, basta llamarla directo.

---

## Modelo IA y prompts

### Modelo
```typescript
modelFor("week_generation")  // gpt-5-mini — modo micro
modelFor("mesocycle_refinement")  // gpt-5-mini — modos macro y meso
```

### System prompt esqueleto (modo micro)
```
Eres un entrenador de triatlón experto en metodología polarizada/umbral/piramidal.
Tu tarea: seleccionar de la lista de workouts candidatos los que mejor componen
la semana de tipo {week_type} para este atleta.

REGLAS:
- Solo puedes escoger workouts de la lista `candidate_workouts`. No inventes IDs.
- El TSS total de los workouts seleccionados debe quedar entre target_tss×0.85 y target_tss×1.10.
- Máximo 2 sesiones de alta intensidad (Z4+) en una semana CARGA, 3 en IMPACTO, 0 en REC.
- Distribuye las disciplinas según zone_distribution de la metodología.
- No asignes dos sesiones el mismo día de la semana.
- Responde en español en el campo rationale (2-3 frases).
```

### User prompt template (modo micro)
```
## Atleta
- Nivel: N{level_n}, CTL actual: {ctl_actual}
- Metodología: {methodology_name} — distribución objetivo: {zone_distribution}

## Microciclo
- Semana del {week_start} al {week_end}
- Tipo: {week_type} (multiplicador intensidad: {intensity_multiplier})
- Target TSS: {target_tss}

## Workouts candidatos ({count} opciones)
{candidate_workouts_json}

## Tarea
Selecciona 3-6 sesiones de la lista. Devuelve assignments[] con:
  scheduled_date (YYYY-MM-DD), workout_id (int), planned_tss (number)
```

### Output schema (modo micro)
```typescript
const MicroPlanSchema = z.object({
  assignments: z.array(z.object({
    scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    workout_id: z.number().int().positive(),
    planned_tss: z.number().min(1).max(500),
  })).min(1).max(7),
  rationale: z.string().min(10).max(600),
});
```

---

## Atomicidad — Stored Procedures PL/pgSQL

### `orchestrate_macro_commit`

```sql
create or replace function public.orchestrate_macro_commit(
  p_coach_id        uuid,
  p_athlete_id      uuid,
  p_name            text,
  p_start_date      date,
  p_end_date        date,
  p_mesocycles      jsonb   -- [{phase_id, start_date, end_date, order_index, loading_pattern}]
)
returns jsonb                -- {periodization_id, mesocycle_ids}
language plpgsql
security definer
set search_path = public
as $$
declare
  v_athlete_owner bool;
  v_perio_id      uuid;
  v_meso_ids      uuid[] := '{}';
  v_meso          jsonb;
  v_meso_id       uuid;
begin
  -- Ownership check
  select exists (
    select 1 from public.athletes
    where id = p_athlete_id and coach_id = p_coach_id
  ) into v_athlete_owner;

  if not v_athlete_owner then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- Insert periodization
  insert into public.periodizations (athlete_id, name, start_date, end_date)
  values (p_athlete_id, p_name, p_start_date, p_end_date)
  returning id into v_perio_id;

  -- Insert mesocycles
  for v_meso in select * from jsonb_array_elements(p_mesocycles)
  loop
    insert into public.mesocycles (
      periodization_id, phase_id, start_date, end_date, order_index
    )
    values (
      v_perio_id,
      (v_meso->>'phase_id')::smallint,
      (v_meso->>'start_date')::date,
      (v_meso->>'end_date')::date,
      (v_meso->>'order_index')::smallint
    )
    returning id into v_meso_id;
    v_meso_ids := v_meso_ids || v_meso_id;
  end loop;

  return jsonb_build_object(
    'periodization_id', v_perio_id,
    'mesocycle_ids',    to_jsonb(v_meso_ids)
  );
end;
$$;
```

### `orchestrate_micro_commit`

```sql
create or replace function public.orchestrate_micro_commit(
  p_coach_id       uuid,
  p_microcycle_id  uuid,
  p_assignments    jsonb   -- [{scheduled_date, workout_id, planned_tss}]
)
returns jsonb               -- {assignment_ids}
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner       bool;
  v_a_ids       uuid[] := '{}';
  v_assignment  jsonb;
  v_a_id        uuid;
begin
  -- Ownership check: microcycle → mesocycle → periodization → athlete → coach
  select exists (
    select 1
    from public.microcycles mc
    join public.mesocycles m  on m.id  = mc.mesocycle_id
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a   on a.id  = p.athlete_id
    where mc.id = p_microcycle_id and a.coach_id = p_coach_id
  ) into v_owner;

  if not v_owner then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- Guard: no hay assignments previos
  if exists (
    select 1 from public.workout_assignments
    where microcycle_id = p_microcycle_id
  ) then
    raise exception 'assignments_exist' using errcode = 'P0002';
  end if;

  -- Insert assignments
  for v_assignment in select * from jsonb_array_elements(p_assignments)
  loop
    insert into public.workout_assignments (
      microcycle_id, scheduled_date, workout_id, status
    )
    values (
      p_microcycle_id,
      (v_assignment->>'scheduled_date')::date,
      (v_assignment->>'workout_id')::int,
      'planned'
    )
    returning id into v_a_id;
    v_a_ids := v_a_ids || v_a_id;
  end loop;

  return jsonb_build_object('assignment_ids', to_jsonb(v_a_ids));
end;
$$;
```

> Nota: `orchestrate_meso_commit` sigue el mismo patrón que `orchestrate_macro_commit` pero opera sobre `microcycles` (inserta filas con `week_start`, `microcycle_type`, `target_tss`). La firma es `(p_coach_id, p_mesocycle_id, p_microcycles jsonb) → jsonb`.

---

## Cascada `cascade: true` — pseudocódigo

```typescript
async function runCascade(input: MacroInputSchema): Promise<MacroOutput> {
  // 1. Ejecutar macro
  const macroOut = await runMacroPipeline(input);

  const cascadedMeso: MesoOutput[] = [];

  // 2. Para cada mesociclo generado (secuencial — no saturar cuota AI)
  for (const mesoId of macroOut.mesocycle_ids) {
    const mesoOut = await runMesoPipeline({
      mode: "meso",
      mesocycle_id: mesoId,
      athlete_id: input.athlete_id,
      cascade: false,  // evitar re-recursión
    });

    const cascadedMicro: MicroOutput[] = [];

    // 3. Para cada microciclo generado
    for (const microId of mesoOut.microcycle_ids) {
      const microOut = await runMicroPipeline({
        mode: "micro",
        microcycle_id: microId,
        athlete_id: input.athlete_id,
        persist: true,
      });
      cascadedMicro.push(microOut);
    }

    cascadedMeso.push({ ...mesoOut, cascaded_micro: cascadedMicro });
  }

  return { ...macroOut, cascaded_meso: cascadedMeso };
}
```

Tiempo estimado con `cascade: true`: 3 mesociclos × 4 microciclos × 1 LLM call = ~12 llamadas × avg 5s = ~60s. El AbortController de 30s se aplica **por llamada LLM**, no al total. El endpoint puede exceder el timeout de Vercel Functions (60s por defecto) — en ese caso usar `maxDuration = 300` en la configuración de ruta.

---

## Quality gate D4.2

- Se evalúa **solo en modo macro**, al final del paso 6, sobre el plan de mesociclos+semanas generado.
- Umbral default: `quality_threshold = 60` (configurable por request).
- Input al scorer: se construyen `ProposedAssignment[]` mockados — una sesión por semana con `planned_tss = tss_semanal × intensity_multiplier / days_with_training`.
- Si `total_score < quality_threshold` → 422, NO se escribe en DB (la stored proc no se llama).
- Si `quality_threshold = 0` → el gate siempre pasa (útil para debug/tests).

---

## Manejo de errores — tabla mapping interno → HTTP

| Error interno | HTTP | Notas |
|---|---|---|
| Zod safeParse fallo | 400 | Incluir `detail: error.message` |
| `requireUser()` throws | 401 | |
| RLS check / ownership fallo en handler | 403 | Antes de llamar al proc |
| `select` devuelve null | 404 | athlete, meso, micro, methodology |
| `quality_score < threshold` | 422 | Body incluye score + warnings |
| `assignments_exist` (P0002 del proc) | 409 | "Microcycle already has assignments" |
| `forbidden` (P0001 del proc) | 403 | Doble check — no debería llegar aquí |
| `AbortError` de AbortController | 504 | |
| `generateObject` error no-abort | 502 | Log con `console.error` (sin PII) |
| Supabase `rpc` error inesperado | 500 | Log + respuesta genérica |

---

## Observabilidad

### Qué se loguea (sin PII)

```typescript
console.info("[orchestrate] mode=%s athlete_id_hash=%s", mode, hashId(athlete_id));
console.info("[orchestrate] macro quality_score=%d threshold=%d", score, threshold);
console.info("[orchestrate] llm tokens_in=%d tokens_out=%d latency_ms=%d", in, out, ms);
console.error("[orchestrate] error step=%s err=%s", step, err.message);
```

No se loguea: `athlete_id` en claro, nombres de atleta, fechas de eventos personales.

### Métricas (para D4.5)

Cada respuesta incluye header `X-Orchestrate-Meta`:
```json
{
  "quality_score": 78,
  "llm_calls": 1,
  "llm_tokens_total": 2340,
  "latency_ms": 4200,
  "cascade_depth": 0
}
```

---

## Limitaciones conocidas

1. **Timeout cascada**: con >20 microciclos (plan anual) la cascada supera los 300s. Resolver en D5 con workflow durable.
2. **Sin overwrite**: el orquestador no puede re-generar sobre una periodización existente. Si el coach quiere regenerar, debe borrar y volver a llamar. Flag `overwrite: true` en D4.3+1.
3. **Catalog dependency**: el modo micro requiere workouts en el catálogo con `structure != null` y `progression_rules != null`. Si el catálogo está vacío para alguna disciplina, el LLM no puede seleccionar nada → 422 con mensaje claro.
4. **Metodología → zone_distribution**: si la metodología no tiene `zone_target_distribution` configurada, el sub-score `zone_distribution` de D4.2 devuelve 70 (neutral). No bloquea el plan pero reduce precisión.
5. **`cascade + custom loading_pattern`**: bloqueado con 422 — `computePeakWeeks` lanza error con `custom`. El coach debe elegir uno de los 4 patrones algorítmicos o usar `cascade: false`.
