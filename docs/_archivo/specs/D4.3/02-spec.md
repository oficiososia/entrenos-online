# Spec D4.3 — API Surface y Contratos

## Ruta

```
POST /api/ai/orchestrate
```

- **Auth**: `requireUser()` — sesión activa obligatoria. RLS de Supabase verifica ownership vía `athletes.coach_id = auth.uid()`.
- **Rate limit**: 10 req/min por usuario (mismo límite que `/api/ai/propose-progression`). Gestionado por Vercel Edge middleware.
- **Content-Type**: `application/json`
- **Idempotencia**: cliente puede enviar header `Idempotency-Key: <uuid>`. Si la misma key llega dentro de los 5 minutos siguientes con el mismo body, el servidor devuelve la respuesta cacheada en memoria (Map en-proceso, no Redis — aceptable para V1). Si el body difiere, 422.

---

## Request schema (Zod completo)

```typescript
import { z } from "zod";

// ─── Shared primitives ────────────────────────────────────────────────────────

const AthleteIdSchema = z.string().uuid();
const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD");

const LoadingPatternSchema = z.enum(["4+1", "3+1", "2+1", "1+1", "custom"]);

const PhaseLabelSchema = z.enum(["base", "build", "peak", "race", "transition"]);

const EventDistanceSchema = z.enum([
  "sprint", "olympic", "70.3", "ironman",
  "half_marathon", "marathon", "5k", "10k", "ultra", "custom",
]);

const GoalEventSchema = z.object({
  id: z.string().uuid(),
  event_date: DateSchema,
  priority: z.enum(["A", "B", "C"]),
  distance: EventDistanceSchema,
});

// ─── Mode: macro ─────────────────────────────────────────────────────────────

const MacroInputSchema = z.object({
  mode: z.literal("macro"),

  // Identidad
  athlete_id: AthleteIdSchema,
  periodization_name: z.string().min(1).max(120),

  // Fechas
  start_date: DateSchema,
  end_date: DateSchema,

  // Motor
  ctl_actual: z.number().min(0).max(400),
  ctl_objetivo: z.number().min(0).max(400),

  // Eventos objetivo (se pasan para taper planning)
  goal_events: z.array(GoalEventSchema).min(1).max(20),

  // Metodología: id de `training_methodologies.id`
  methodology_id: z.string().uuid(),

  // Calidad
  quality_threshold: z.number().min(0).max(100).default(60),

  // Cascada: si true, genera también meso y micro dentro de la misma llamada
  cascade: z.boolean().default(false),
});

// ─── Mode: meso ──────────────────────────────────────────────────────────────

const MesoInputSchema = z.object({
  mode: z.literal("meso"),

  // El mesociclo ya existe en DB (creado en modo macro o manualmente)
  mesocycle_id: z.string().uuid(),
  athlete_id: AthleteIdSchema, // requerido para ownership check explícito en handler

  // Overrides opcionales (si se omiten, se leen de la DB)
  loading_pattern: LoadingPatternSchema.optional(),
  phase_label: PhaseLabelSchema.optional(),

  // Motor: si se omiten, el handler los infiere del atleta
  ctl_actual: z.number().min(0).max(400).optional(),
  ctl_objetivo: z.number().min(0).max(400).optional(),

  cascade: z.boolean().default(false),
});

// ─── Mode: micro ─────────────────────────────────────────────────────────────

const MicroInputSchema = z.object({
  mode: z.literal("micro"),

  // El microciclo ya existe en DB (creado en modo meso o manualmente)
  microcycle_id: z.string().uuid(),
  athlete_id: AthleteIdSchema,

  // Si false, solo propone sin persistir (dry-run)
  persist: z.boolean().default(true),
});

// ─── Discriminated union ──────────────────────────────────────────────────────

export const OrchestrateInputSchema = z.discriminatedUnion("mode", [
  MacroInputSchema,
  MesoInputSchema,
  MicroInputSchema,
]);

export type OrchestrateInput = z.infer<typeof OrchestrateInputSchema>;
```

---

## Response schema (Zod completo)

```typescript
// ─── Shared ───────────────────────────────────────────────────────────────────

const ExecutedWriteSchema = z.object({
  table: z.string(),
  ids: z.array(z.string()), // UUIDs o ints según la tabla
});

// ─── Mode: macro ─────────────────────────────────────────────────────────────

const MacroOutputSchema = z.object({
  mode: z.literal("macro"),
  periodization_id: z.string().uuid(),
  mesocycle_ids: z.array(z.string().uuid()),
  quality_score: z.number().min(0).max(100),
  quality_breakdown: z.record(z.string(), z.number()), // sub_score → 0-100
  rationale: z.string(),
  warnings: z.array(z.string()),
  executed_writes: z.array(ExecutedWriteSchema),
  // Si cascade:true, incluye el output de meso y micro anidados
  cascaded_meso: z.array(z.lazy(() => MesoOutputSchema)).optional(),
});

// ─── Mode: meso ──────────────────────────────────────────────────────────────

const MesoOutputSchema = z.object({
  mode: z.literal("meso"),
  mesocycle_id: z.string().uuid(),
  microcycle_ids: z.array(z.string().uuid()),
  week_slots: z.array(z.object({
    week_number: z.number().int(),
    microcycle_id: z.string().uuid(),
    type: z.enum(["CARGA", "IMPACTO", "REC"]),
    target_tss: z.number(),
    intensity_multiplier: z.number(),
  })),
  rationale: z.string(),
  warnings: z.array(z.string()),
  executed_writes: z.array(ExecutedWriteSchema),
  cascaded_micro: z.array(z.lazy(() => MicroOutputSchema)).optional(),
});

// ─── Mode: micro ─────────────────────────────────────────────────────────────

const MicroOutputSchema = z.object({
  mode: z.literal("micro"),
  microcycle_id: z.string().uuid(),
  assignments: z.array(z.object({
    id: z.string().uuid(),
    scheduled_date: z.string(),
    workout_id: z.number().int().nullable(),
    planned_tss: z.number().nullable(),
    discipline_code: z.string().nullable(),
    zone_code: z.string().nullable(),
  })),
  rationale: z.string(),
  warnings: z.array(z.string()),
  executed_writes: z.array(ExecutedWriteSchema),
  dry_run: z.boolean(),
});

export const OrchestrateOutputSchema = z.discriminatedUnion("mode", [
  MacroOutputSchema,
  MesoOutputSchema,
  MicroOutputSchema,
]);

export type OrchestrateOutput = z.infer<typeof OrchestrateOutputSchema>;
```

---

## Tabla de errores

| HTTP | Condición | Payload |
|------|-----------|---------|
| `400` | JSON inválido o schema Zod falla | `{ error: "ValidationError", detail: "<mensaje zod>" }` |
| `401` | Sin sesión activa | `{ error: "Unauthorized" }` |
| `403` | El `athlete_id` o `mesocycle_id`/`microcycle_id` no pertenece al coach autenticado | `{ error: "Forbidden", detail: "..." }` |
| `404` | `athlete_id`, `mesocycle_id`, `microcycle_id`, o `methodology_id` no encontrado | `{ error: "NotFound", detail: "..." }` |
| `422` | `quality_score < quality_threshold` en modo macro (plan inseguro) | `{ error: "QualityGateFailed", quality_score: N, threshold: N, warnings: [...] }` |
| `422` | `cascade:true` + patrón `custom` — no determinable algorítmicamente | `{ error: "UnprocessableEntity", detail: "..." }` |
| `422` | `end_date <= start_date` en modo macro | `{ error: "UnprocessableEntity", detail: "..." }` |
| `422` | `ctl_objetivo < 0` o `ctl_actual < 0` | `{ error: "UnprocessableEntity", detail: "..." }` |
| `409` | La `Idempotency-Key` ya existe con un body diferente | `{ error: "IdempotencyConflict" }` |
| `429` | Rate limit superado | `{ error: "RateLimited", retry_after_s: 60 }` |
| `502` | `generateObject` lanzó error no-abort | `{ error: "AIError", detail: "..." }` |
| `504` | AbortController disparó a los 30s | `{ error: "AITimeout" }` |

---

## Validaciones de input

1. **Fechas coherentes (macro)**: `end_date > start_date`. Mínimo 4 semanas (`end_date - start_date >= 28 días`).
2. **Athlete consistente**: el `athlete_id` en todos los modos de una cascada debe ser el mismo — el handler lo verifica remontando la cadena `microcycle → mesocycle → periodization → athlete`.
3. **Methodology existe**: se hace `select id from training_methodologies where id = $1` antes de llegar al LLM.
4. **Rango CTL razonable**: `ctl_actual` y `ctl_objetivo` en `[0, 400]`. El motor acepta `ctl_objetivo < ctl_actual` (offseason/detraining) — se emite warning pero no error.
5. **goal_events fechas en rango**: todos los `event_date` deben caer dentro de `[start_date, end_date]` del macro. Fuera de rango → 422.
6. **loading_pattern + cascade**: si `cascade: true` y `loading_pattern = "custom"` → 422 (no se puede computar peak weeks algorítmicamente).
7. **microcycle sin assignments previos (micro)**: si el microciclo ya tiene assignments, el handler devuelve 409 con indicación de usar `overwrite: true` (flag para V1.1, no implementado en D4.3).

---

## Casos de uso — ejemplos request/response

### Modo macro (sin cascade)

**Request**:
```json
{
  "mode": "macro",
  "athlete_id": "d1e2f3a4-...",
  "periodization_name": "Temporada 2026-2027",
  "start_date": "2026-09-01",
  "end_date": "2027-05-31",
  "ctl_actual": 42,
  "ctl_objetivo": 75,
  "goal_events": [
    { "id": "aaa...", "event_date": "2027-05-15", "priority": "A", "distance": "ironman" }
  ],
  "methodology_id": "b2c3d4e5-...",
  "quality_threshold": 65,
  "cascade": false
}
```

**Response (200)**:
```json
{
  "mode": "macro",
  "periodization_id": "new-uuid-...",
  "mesocycle_ids": ["m1-uuid", "m2-uuid", "m3-uuid"],
  "quality_score": 78,
  "quality_breakdown": { "ramp_rate": 90, "taper_compliance": 85, "loading_pattern": 75, "zone_distribution": 70, "event_proximity": 100, "catalog_match": 60 },
  "rationale": "Se proponen 3 mesociclos (base 12s, build 10s, peak 6s) con rampa de 1.1 TSS/día/sem dentro del umbral seguro (≤7). El taper de 14 días ante el Ironman A produce TSB estimado +18.",
  "warnings": ["Zona Z4 subrrepresentada respecto al target polarizado (8% real vs 15% objetivo)"],
  "executed_writes": [
    { "table": "periodizations", "ids": ["new-uuid-..."] },
    { "table": "mesocycles", "ids": ["m1-uuid", "m2-uuid", "m3-uuid"] }
  ]
}
```

**Response (422) — quality gate**:
```json
{
  "error": "QualityGateFailed",
  "quality_score": 48,
  "threshold": 65,
  "warnings": [
    "Semana 3: ramp 12.4 TSS/día/sem, riesgo overreaching.",
    "Evento ironman A: reducción real 5% vs esperada 50% — taper insuficiente."
  ]
}
```

### Modo meso

**Request**:
```json
{
  "mode": "meso",
  "mesocycle_id": "m1-uuid",
  "athlete_id": "d1e2f3a4-...",
  "loading_pattern": "3+1",
  "cascade": false
}
```

**Response (200)**:
```json
{
  "mode": "meso",
  "mesocycle_id": "m1-uuid",
  "microcycle_ids": ["w1", "w2", "w3", "w4"],
  "week_slots": [
    { "week_number": 1, "microcycle_id": "w1", "type": "CARGA", "target_tss": 312, "intensity_multiplier": 0.7 },
    { "week_number": 2, "microcycle_id": "w2", "type": "CARGA", "target_tss": 374, "intensity_multiplier": 0.85 },
    { "week_number": 3, "microcycle_id": "w3", "type": "IMPACTO", "target_tss": 440, "intensity_multiplier": 1.0 },
    { "week_number": 4, "microcycle_id": "w4", "type": "REC", "target_tss": 220, "intensity_multiplier": 0.5 }
  ],
  "rationale": "Patrón 3+1 con TSS base 440 para semana pico (CTL objetivo 62.9). Deload al 50%.",
  "warnings": [],
  "executed_writes": [
    { "table": "microcycles", "ids": ["w1", "w2", "w3", "w4"] }
  ]
}
```

### Modo micro

**Request**:
```json
{
  "mode": "micro",
  "microcycle_id": "w1",
  "athlete_id": "d1e2f3a4-...",
  "persist": true
}
```

**Response (200)**:
```json
{
  "mode": "micro",
  "microcycle_id": "w1",
  "assignments": [
    { "id": "a1", "scheduled_date": "2026-09-07", "workout_id": 42, "planned_tss": 65, "discipline_code": "natacion", "zone_code": "Z2" },
    { "id": "a2", "scheduled_date": "2026-09-08", "workout_id": 87, "planned_tss": 80, "discipline_code": "ciclismo", "zone_code": "Z2" },
    { "id": "a3", "scheduled_date": "2026-09-10", "workout_id": 103, "planned_tss": 90, "discipline_code": "carrera", "zone_code": "Z3" }
  ],
  "rationale": "3 sesiones (nat+bici+car) con distribución polarizada 70/30. TSS acumulado 235, dentro del target semanal 312±20%.",
  "warnings": [],
  "executed_writes": [
    { "table": "workout_assignments", "ids": ["a1", "a2", "a3"] }
  ],
  "dry_run": false
}
```
