# Spec D4.3 — Task Breakdown

## Task A — Schemas Zod input/output + tipos compartidos

**ID**: A  
**Owner**: agent-1 (sonnet)  
**Dependencias**: ninguna  
**Estimación**: 45 min  
**Paralelizable con**: F

### Archivos a crear/tocar

- `lib/orchestrator/types.ts` — crear (nuevo)
- `lib/orchestrator/index.ts` — crear (barrel export)

### Qué contiene `types.ts`

```typescript
// Exporta:
// - OrchestrateInputSchema (discriminatedUnion de Macro/Meso/MicroInputSchema)
// - OrchestrateOutputSchema (discriminatedUnion de Macro/Meso/MicroOutputSchema)
// - OrchestrateInput, OrchestrateOutput (inferidos)
// - ExecutedWrite, WeekSlotResult, AssignmentResult (tipos helper)
// - QUALITY_THRESHOLD_DEFAULT = 60
// - MAX_SESSIONS_PER_WEEK = 7
```

Schemas completos según `02-spec.md` §"Request schema" y §"Response schema".

### Acceptance criteria

1. `import { OrchestrateInputSchema } from "@/lib/orchestrator/types"` compila sin error en TypeScript.
2. `OrchestrateInputSchema.safeParse({ mode: "macro", ...validPayload })` → `{ success: true }`.
3. `OrchestrateInputSchema.safeParse({ mode: "macro", athlete_id: "not-uuid" })` → `{ success: false }`.
4. `OrchestrateInputSchema.safeParse({ mode: "unknown" })` → `{ success: false }`.
5. El output schema acepta respuestas con `cascaded_meso: undefined` (campo opcional).
6. `quality_threshold` tiene default `60` sin necesidad de especificarlo.

### Tests requeridos

- `lib/orchestrator/types.test.ts` — crear
  - Caso: payload macro mínimo válido → success
  - Caso: payload meso sin `mesocycle_id` → error con mensaje claro
  - Caso: payload micro con `persist: false` → success, `dry_run: true` en output
  - Caso: mode no reconocido → fallo discriminatedUnion
  - Caso: `goal_events` vacío en macro → error (min(1))
  - Caso: `ctl_actual: -1` → error (min(0))

---

## Task B — Pipeline macro

**ID**: B  
**Owner**: agent-2 (sonnet)  
**Dependencias**: A  
**Estimación**: 75 min  
**Paralelizable con**: C, D, G

### Archivos a crear/tocar

- `lib/orchestrator/macro-pipeline.ts` — crear (nuevo)

### Responsabilidades

1. `fetchAthleteById` + `fetchMethodologyById` (nueva query inline o nueva función en `lib/periodization/queries.ts`).
2. `computeTssInverse` desde `lib/planning/tss-inverse.ts`.
3. Distribución de mesociclos (heurística determinista — ver diseño §"Pipeline macro paso 3").
4. `computePeakWeeks` por mesociclo.
5. Llamada LLM rationale (delegada a `lib/orchestrator/llm-caller.ts` Task G).
6. `scorePlanQuality` — quality gate.
7. Llamada a `supabase.rpc("orchestrate_macro_commit", ...)` si score >= threshold.
8. Construcción de `MacroOutput`.

Firma:
```typescript
export async function runMacroPipeline(
  input: MacroInput,
  supabase: SupabaseClient,
  coachId: string,
): Promise<MacroOutput>
// Throws: OrchestrateError con { httpStatus, code, detail }
```

### Acceptance criteria

1. Con input válido, `executed_writes` contiene filas para `periodizations` y `mesocycles`.
2. `quality_score` en el output coincide con la salida de `scorePlanQuality`.
3. Si `quality_score < quality_threshold` → lanza `OrchestrateError` con `httpStatus: 422`.
4. No escribe en DB si el quality gate falla (verificar que `rpc` no se invoca).
5. El número de mesociclos generados cubre el rango de fechas sin solapamientos ni gaps > 7 días.
6. Con `cascade: false`, `cascaded_meso` es `undefined` en el output.

### Tests requeridos

- `lib/orchestrator/macro-pipeline.test.ts` — crear
  - Fake supabase fluent (mismo patrón que `propose-progression` tests).
  - Caso: plan válido → output correcto + rpc llamado una vez.
  - Caso: quality_score < threshold → error 422, rpc no invocado.
  - Caso: athlete no encontrado → error 404.
  - Caso: `ctl_objetivo < ctl_actual` → warning en output, no error.
  - Caso: rango muy corto (< 4 semanas) → error 422.

---

## Task C — Pipeline meso

**ID**: C  
**Owner**: agent-3 (sonnet)  
**Dependencias**: A  
**Estimación**: 60 min  
**Paralelizable con**: B, D, G

### Archivos a crear/tocar

- `lib/orchestrator/meso-pipeline.ts` — crear (nuevo)

### Responsabilidades

1. Fetch `mesocycles` por id + join `periodizations` + `athletes`.
2. `computeTssInverse` con override opcional de `ctl_objetivo`.
3. `computePeakWeeks` con `loading_pattern` (override o desde DB).
4. Derivar `target_tss` por semana = `tss_semanal_promedio × intensity_multiplier`.
5. Llamada LLM rationale (via `llm-caller.ts`).
6. Llamada a `supabase.rpc("orchestrate_meso_commit", ...)`.
7. Construcción de `MesoOutput`.

Firma:
```typescript
export async function runMesoPipeline(
  input: MesoInput,
  supabase: SupabaseClient,
  coachId: string,
): Promise<MesoOutput>
```

### Acceptance criteria

1. `week_slots` tiene exactamente `duration_weeks` entradas.
2. La semana IMPACTO tiene `intensity_multiplier: 1.0` y `target_tss` más alto del mesociclo.
3. La semana REC tiene `target_tss` ≈ `tss_semanal_promedio × 0.5`.
4. Con `loading_pattern: "custom"` → lanza `OrchestrateError` 422.
5. `executed_writes` contiene `{ table: "microcycles", ids: [...] }`.

### Tests requeridos

- `lib/orchestrator/meso-pipeline.test.ts` — crear
  - Caso: patrón 4+1, 8 semanas → 8 microciclos con tipos correctos.
  - Caso: patrón 2+1, 3 semanas → 3 microciclos (CARGA, IMPACTO, REC).
  - Caso: patrón `custom` → error 422.
  - Caso: mesociclo no pertenece al coach → error 403.
  - Caso: `target_tss` suma de semanas es coherente con `tss_semanal_promedio`.

---

## Task D — Pipeline micro

**ID**: D  
**Owner**: agent-4 (sonnet)  
**Dependencias**: A  
**Estimación**: 80 min  
**Paralelizable con**: B, C, G

### Archivos a crear/tocar

- `lib/orchestrator/micro-pipeline.ts` — crear (nuevo)

### Responsabilidades

1. Fetch `microcycles` por id + joins + `target_tss`.
2. `fetchSuggestedWorkouts` de `lib/periodization/queries.ts`.
3. Fallback: si < 3 candidatos para alguna disciplina → llamar `generateBlockStructureForOrchestrator` (extracción de `regenerate-block-structure/route.ts`).
4. Llamada LLM selección + rationale (via `llm-caller.ts` con `MicroPlanSchema`).
5. Validación post-LLM: todos los `workout_id` en lista candidatos, TSS ≤ `target_tss × 1.2`, no duplicar fecha.
6. Llamada a `supabase.rpc("orchestrate_micro_commit", ...)` si `persist: true`.
7. Construcción de `MicroOutput`.

Firma:
```typescript
export async function runMicroPipeline(
  input: MicroInput,
  supabase: SupabaseClient,
  coachId: string,
): Promise<MicroOutput>
```

### Acceptance criteria

1. Todos los `workout_id` en `assignments` existen en `fetchSuggestedWorkouts` result.
2. TSS acumulado no supera `target_tss × 1.2`.
3. No hay dos assignments con el mismo `scheduled_date`.
4. Con `persist: false` → `executed_writes = []` y `dry_run: true`.
5. Si LLM propone `workout_id` fuera de la lista de candidatos → 422 con `detail: "hallucination_detected"`.

### Tests requeridos

- `lib/orchestrator/micro-pipeline.test.ts` — crear
  - Caso: microciclo CARGA válido → 3-5 assignments, persist:true → rpc llamado.
  - Caso: `persist: false` → rpc NO llamado, `dry_run: true`.
  - Caso: LLM devuelve `workout_id` no candidato → error 422.
  - Caso: TSS acumulado supera 120% target → error 422.
  - Caso: microciclo ya tiene assignments → error 409.

---

## Task E — Route handler + integration tests

**ID**: E  
**Owner**: agent-5 (sonnet)  
**Dependencias**: A, B, C, D, F  
**Estimación**: 90 min  
**Paralelizable con**: ninguna (punto de integración)

### Archivos a crear/tocar

- `app/api/ai/orchestrate/route.ts` — crear (nuevo)
- `app/api/ai/orchestrate/route.test.ts` — crear (nuevo)

### Responsabilidades del handler

```typescript
// Pattern mirror de propose-progression/route.ts
export async function POST(req: Request) {
  await requireUser();                           // 401
  const body = await req.json();                 // 400 si falla
  const parsed = OrchestrateInputSchema.safeParse(body);  // 400
  // Idempotency-Key check
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // dispatch a runMacroPipeline | runMesoPipeline | runMicroPipeline
  // catch OrchestrateError → return Response con httpStatus correcto
  // catch AbortError → 504
  // catch generic → 502
  return Response.json(output);
}
```

`OrchestrateError` class:
```typescript
export class OrchestrateError extends Error {
  constructor(
    public httpStatus: number,
    public code: string,
    public detail?: string,
    public extra?: Record<string, unknown>,
  ) { super(detail ?? code); }
}
```

Idempotency-Key: Map en módulo (`const idempotencyCache = new Map<string, { body: string; response: unknown; ts: number }>()`). TTL 5 min. Purge de entradas antiguas en cada request.

### Acceptance criteria

1. `POST /api/ai/orchestrate` con body macro válido → 200 con `mode: "macro"` en respuesta.
2. Sin header `Authorization` (sin sesión) → 401.
3. `mode: "macro"` con `quality_score < threshold` → 422 con `{ error: "QualityGateFailed" }`.
4. AbortController dispara → 504.
5. `generateObject` error → 502.
6. La misma `Idempotency-Key` + body idéntico → 200 con respuesta cacheada (sin segunda llamada a DB).
7. La misma `Idempotency-Key` + body diferente → 409.
8. `cascade: false` → `cascaded_meso` ausente en respuesta.

### Tests requeridos

- `app/api/ai/orchestrate/route.test.ts`
  - Mismos patrones de fake supabase que en `propose-progression` tests.
  - Mock de `runMacroPipeline`, `runMesoPipeline`, `runMicroPipeline`.
  - Caso por cada código HTTP de la tabla de errores.
  - Caso idempotencia: mismo key → mismo response.
  - Caso idempotencia: misma key + body diferente → 409.

---

## Task F — Stored procs PL/pgSQL + migración

**ID**: F  
**Owner**: agent-1 (sonnet) — puede correr en paralelo con A  
**Dependencias**: ninguna  
**Estimación**: 50 min  
**Paralelizable con**: A

### Archivos a crear/tocar

- `supabase/migrations/20260611120000_orchestrate_procs.sql` — crear (nuevo)
  - Función `orchestrate_macro_commit` (firma completa en `03-design.md`)
  - Función `orchestrate_meso_commit`
  - Función `orchestrate_micro_commit`
  - `GRANT EXECUTE ON FUNCTION ... TO authenticated` para las 3
- `lib/orchestrator/db-helpers.ts` — crear (nuevo)
  - Wrappers tipados sobre `supabase.rpc()` para las 3 funciones
  - Mapear errores PL/pgSQL (`P0001` → `OrchestrateError(403, "Forbidden")`, `P0002` → `OrchestrateError(409, "AssignmentsExist")`)

### Acceptance criteria

1. La migración aplica sin errores en Supabase (`supabase db push` o MCP `apply_migration`).
2. Llamar `orchestrate_macro_commit` con `p_coach_id` diferente al owner → lanza excepción `P0001`.
3. Llamar `orchestrate_micro_commit` en microciclo con assignments existentes → lanza `P0002`.
4. Las 3 funciones son `SECURITY DEFINER` — verificar con `\df+ orchestrate_*` en psql.
5. `db-helpers.ts` exporta `callMacroCommit`, `callMesoCommit`, `callMicroCommit` con tipos TypeScript correctos.
6. El wrapper mapea `P0001` a `OrchestrateError(403)` sin leaking del error PL/pgSQL en la respuesta HTTP.

### Tests requeridos

- `lib/orchestrator/db-helpers.test.ts` — crear
  - Fake supabase que simula `rpc` con error `P0001` → `OrchestrateError(403)`.
  - Fake supabase que simula `rpc` con error `P0002` → `OrchestrateError(409)`.
  - Fake supabase que simula `rpc` success → devuelve IDs parseados.

---

## Task G — Prompts + LLM caller

**ID**: G  
**Owner**: agent-2 (sonnet) — puede correr en paralelo con B  
**Dependencias**: A  
**Estimación**: 55 min  
**Paralelizable con**: B, C, D

### Archivos a crear/tocar

- `lib/orchestrator/llm-caller.ts` — crear (nuevo)
- `lib/orchestrator/prompts/macro.ts` — crear
- `lib/orchestrator/prompts/meso.ts` — crear
- `lib/orchestrator/prompts/micro.ts` — crear

### Responsabilidades de `llm-caller.ts`

```typescript
export async function callOrchestrateLLM<T extends z.ZodSchema>(opts: {
  task: AiTask;
  schema: T;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;   // default 30_000
}): Promise<z.infer<T>>
// Throws: OrchestrateError(504) si AbortError, OrchestrateError(502) si otro error
// Logs: tokens in/out sin PII
```

Cada archivo de prompts exporta:
```typescript
export function buildSystemPrompt(...args): string
export function buildUserPrompt(...args): string
export const OutputSchema: z.ZodSchema
```

Esqueletos de prompts según `03-design.md` §"Modelo IA y prompts".

### Acceptance criteria

1. `callOrchestrateLLM` con mock `generateObject` → devuelve objeto parseado por el schema.
2. `callOrchestrateLLM` cuando `generateObject` lanza `AbortError` → `OrchestrateError(504)`.
3. `callOrchestrateLLM` cuando `generateObject` lanza error genérico → `OrchestrateError(502)`.
4. `buildMicroUserPrompt` incluye todos los `workout_id` de los candidatos en el prompt (anti-hallucination).
5. `buildMacroSystemPrompt` no incluye PII del atleta (no acepta nombre como argumento).
6. El timeout por defecto es exactamente 30_000 ms.

### Tests requeridos

- `lib/orchestrator/llm-caller.test.ts` — crear
  - Mock de `generateObject` (vi.mock).
  - Caso: success → objeto parseado.
  - Caso: AbortError → OrchestrateError 504.
  - Caso: error genérico → OrchestrateError 502.
- `lib/orchestrator/prompts/micro.test.ts` — crear
  - Caso: `buildMicroUserPrompt` con 5 candidatos → prompt contiene los 5 workout_ids.
  - Caso: `buildMicroUserPrompt` con `week_type: "REC"` → prompt menciona "recuperación".

---

## Sección: Paralelismo

```
Tiempo →  [T+0]    [T+45m]   [T+90m]   [T+180m]
──────────────────────────────────────────────────
Task A:   ████
Task F:   ████
Task G:        ████████
Task B:        ████████████
Task C:        ████████████
Task D:        ████████████
Task E:                     ████████████████
```

**Descripción**:

- **Sprint 1** (~45 min, paralelo): A (schemas) + F (migrations). Sin dependencias entre sí.
- **Sprint 2** (~60-80 min, paralelo): B + C + D + G arrancan todos en cuanto A termina. G puede empezar junto con B dado que solo depende de A.
- **Sprint 3** (~90 min, secuencial): E espera a que B + C + D + F terminen (todos necesarios para el route handler y los integration tests).

**Total wall-clock con 5 agentes en paralelo**: ~3h 15min.

**Ruta crítica**: A → B → E (o A → D → E). Cualquier retraso en A retrasa todo el sprint 2.

---

## Checklist de integración (previo a merge)

- [ ] `pnpm tsc --noEmit` sin errores
- [ ] `pnpm vitest run lib/orchestrator` — todos los tests pasan
- [ ] `pnpm vitest run app/api/ai/orchestrate` — todos los tests pasan
- [ ] Migración aplicada en Supabase staging
- [ ] `POST /api/ai/orchestrate` modo macro → Postman/curl devuelve 200 con `quality_score`
- [ ] `POST /api/ai/orchestrate` modo meso → `week_slots` con tipos CARGA/IMPACTO/REC correctos
- [ ] `POST /api/ai/orchestrate` modo micro `persist:false` → 200, sin filas nuevas en `workout_assignments`
- [ ] `cascade: true` modo macro → `cascaded_meso` presente con microciclos populados
- [ ] Rate limit 10 req/min verificado (11ª petición devuelve 429)
