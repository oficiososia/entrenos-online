# Esquemas de las columnas JSONB

> Cada sección: dónde vive, esquema, ejemplo REAL (tomado de fixtures de tests o de los tipos
> del código — nunca de datos de producción) e invariantes. Si un campo no está confirmado,
> se marca explícitamente.

## 1. `workouts.structure` · `workout_blocks.structure` · `workout_variations.structure` — el árbol de pasos

**EL dato central del catálogo.** Fuente de verdad del contrato:
`lib/workouts/structure.ts` (zod, validación estricta). Las tres columnas comparten el MISMO
esquema: en `workout_blocks` es la semilla de la celda, en `workouts` el peldaño concreto, en
`workout_variations` la variación resuelta (nivel × semana) cacheada.

```ts
// Contenedor versionado
interface WorkoutStructure {
  version: 1                 // literal; permite migrar el formato sin ambigüedad
  steps: Step[]              // pasos de primer nivel, ordenados
  pool_length_m?: number     // natación: 25 | 50 (metadato de sesión)
}

// Nodo del árbol
interface Step {
  type: "repeat" | "interval" | "rest" | "ramp"
  reps?: number              // solo repeat (>=1)
  children?: Step[]          // solo repeat (no vacío; anidable)
  distance_m?: number        // interval/rest: XOR con duration_s
  duration_s?: number        // interval/rest: XOR con distance_m
  target?: Target            // interval/rest/ramp
  send_off_s?: number        // natación "c/" (salida cada N s)
  stroke?: "crol"|"espalda"|"braza"|"mariposa"|"estilos"     // natación
  mode?: "nado"|"patada"|"brazada"|"tecnica"                 // natación
  equipment?: ("palas"|"pull_buoy"|"aletas"|"tabla"|"banda"|"snorkel"|"paracaidas")[]
  ramp_from?: Target         // solo ramp (obligatorio)
  ramp_to?: Target           // solo ramp (obligatorio)
  note?: string              // texto libre irreductible que el parser no descompuso
}

interface Target {
  zone?: string              // "Z1".."Z8"
  metric?: "power" | "hr" | "pace"   // sin especificar = "hr"
  pct_low?: number           // % del umbral (lo rellena progresión/zonas)
  pct_high?: number
  modifier?: string          // texto libre de ciclismo ("cuesta 5-7%", "de pie"…)
}
```

**Ejemplo real** (composición fiel de fixtures de `lib/workouts/parser.test.ts:56-75` —
`10x4'Z4` en carrera y descanso `r=1'30"`):

```json
{
  "version": 1,
  "steps": [
    {
      "type": "repeat",
      "reps": 10,
      "children": [
        { "type": "interval", "duration_s": 240, "target": { "zone": "Z4" } },
        { "type": "rest", "duration_s": 90 }
      ]
    }
  ]
}
```

Natación (`10x100z6`, fixture `parser.test.ts:46`): el interval lleva `distance_m: 100` y
`target: {"zone":"Z6"}`; con `c/1'50"` llevaría `send_off_s: 110`.

**Invariantes** (los aplica el zod `.strict()` — claves desconocidas RECHAZAN):
- `interval`/`rest`: exactamente UNO de `distance_m` | `duration_s` (XOR).
- `repeat`: `reps >= 1` y `children` no vacío. `ramp`: `ramp_from` y `ramp_to` obligatorios.
- `version` siempre `1`. Validar SIEMPRE con `isValidStructure()` al leer de BD (`unknown`).
- `workouts.structure_status` califica la columna: `parsed` (completo) | `partial` (quedan
  `note`) | `manual` (editor DnD) | `unparsed` (`structure IS NULL`).
- Las 9 columnas de dureza de `workouts` (`hardness`, `density`, `continuity`, `pieces`,
  `longest_bout`, `zone_amount`, `recovery_amount`, `measure_unit`, `metrics_computed_at`)
  son DERIVADAS de esta columna (`lib/workouts/hardness-metrics.ts`); si escribes `structure`
  sin recalcularlas, `scripts/verify-hardness-metrics.ts` lo detecta como desincronía.

## 2. `workout_blocks.progression_rules` · `workout_families.scaling_rule` — regla de escalado

Misma forma (`ProgressionRules`); la fuente CANÓNICA es hoy `workout_families.scaling_rule`
(`progression_rules` se conserva como legado). Contrato documentado en
`lib/library/block-resolver.ts:21-52`:

```ts
{
  weeks: number,             // semanas del mesociclo (normalmente 4)
  deload_week: number,       // semana de descarga (1-indexed, normalmente 4)
  deload_pct: number,        // factor en descarga (ej. 0.6; base*deload_pct, min 1)
  dimension: "reps" | "duration_s" | "distance_m",
  mode?: "absolute" | "relative",   // default "absolute"
  rest_progression?: { factor_per_week: number, min_s: number },  // densidad Z7/Z8
  by_level: {                // N1..N10
    "N1": { base: number, increment: number },
    // ...
    "N10": { base: number, increment: number }
  }
}
```

- `mode: "absolute"`: `base`/`increment` son el VALOR final (series, segundos o metros).
- `mode: "relative"`: son FACTORES (N10 = 1.00) que multiplican la medida de la SEMILLA
  (`structure` del block); dos semillas distintas → escaleras distintas. Es lo que emite
  `defaultScalingRule` desde el rediseño del motor.
- Gotcha histórico: un schema intermedio TIRABA `mode` y volvía inalcanzable el escalado
  relativo (memoria del proyecto); al validar/escribir esta columna, comprobar que `mode`
  sobrevive el round-trip.

## 3. `ai_plan_proposals` — `proposed_assignments`, `input_snapshot`, `score_breakdown`

> [!WARNING]
> **Esta tabla se ha quedado SIN ESCRITORES.** Los tres pipelines que la llenaban
> (`lib/orchestrator/{macro,meso,micro}-pipeline.ts`) se demolieron en `b4aa91a`
> junto con el wizard D4.3, y
> `supabase/migrations/20260820203000_revoke_orchestrate_rpcs_wizard_retirado.sql`
> revocó el EXECUTE de las RPC `orchestrate_*` a `authenticated`. No es una
> suposición: lo dice el propio código vivo en `lib/mcp/plan.ts` y en
> `lib/methodologies/compliance-gate.ts` («se ha quedado sin escritores»).
> **Lo de abajo describe filas HISTÓRICAS**, no lo que se escribe hoy.
>
> **Dónde vive hoy la forma:** aquí abajo. Los contratos sobrevivieron como esquemas zod
> en `lib/orchestrator/types.ts` (`MacroOutputSchema`, `MesoOutputSchema`,
> `MicroOutputSchema`) hasta el 2026-10-11, cuando se borró por no tener ya ningún
> lector; el fichero sigue en el historial (`git show ca957b7:lib/orchestrator/types.ts`).
> El único camino VIVO que
> materializa es `lib/periodization/materialize-composed-mesocycle.ts`, que usa
> `orchestrate_meso_commit` (la única RPC no revocada) desde `/objetivos`.

**La forma de `proposed_assignments` depende del MODO** (columna `input_snapshot.mode`):

### 3a. Modo macro (forma: `MacroOutputSchema`, histórico en `lib/orchestrator/types.ts`)
Objeto con la estructura de mesociclos propuesta (AÚN no materializada — la materializa la RPC
`orchestrate_macro_materialize` al aceptar):

```jsonc
{
  "periodization_name": "…", "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD",
  "ctl_actual": 55, "ctl_objetivo": 80, "tss_semanal_promedio": 420,
  "mesocycles": [            // ← lo que consume orchestrate_macro_materialize
    {
      "phase_id": 1,             // FK training_phases.id
      "phase_label": "base",
      "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD",
      "duration_weeks": 4,
      "loading_pattern": "3+1",  // "4+1"|"3+1"|"2+1"|"1+1"|"custom"
      "order_index": 1,
      "taper_strategy": "…"      // opcional, solo bloques de taper
    }
  ],
  "goal_events": [ { "id": "uuid", "event_date": "YYYY-MM-DD", "priority": "A", "distance": "ironman" } ],
  "methodology": "Cejuela", "rationale": "…",
  "ai_meta": { "model_used": "…", "escalated": false, "attempts": 1, "prompt_tokens": 0, "completion_tokens": 0, "latency_ms": 0, "estimated_cost_usd": 0 }
}
```

### 3b. Modo meso (forma: `MesoOutputSchema` → `week_slots`, histórico en `lib/orchestrator/types.ts`)
```jsonc
{
  "mesocycle_id": "uuid", "loading_pattern": "3+1", "duration_weeks": 4,
  "tss_semanal_promedio": 420, "methodology": "…",
  "week_slots": [            // ← lo que consume orchestrate_meso_commit al aceptar
    {
      "week_number": 1,
      "week_start": "YYYY-MM-DD",     // incluido para poder llamar a la RPC
      "type": "CARGA",                // CARGA | IMPACTO | REC
      "target_tss": 430,
      "intensity_multiplier": 1.02
    }
  ],
  "rationale": "…", "ai_meta": { /* como arriba */ }
}
```

### 3c. Modo micro (forma: `MicroOutputSchema` → `assignments`, histórico en `lib/orchestrator/types.ts`)
ARRAY de asignaciones resueltas (`ResolvedAssignment[]`):

```jsonc
[
  {
    "scheduled_date": "YYYY-MM-DD",
    "workout_id": 1234,          // FK workouts.id (siempre del catálogo)
    "planned_tss": 65,
    "discipline_code": "carrera",   // natacion|ciclismo|carrera|null
    "zone_code": "Z4"               // Z1..Z8|null
  }
]
```

### `input_snapshot` (por modo)
- macro: `{ mode:"macro", periodization_id, periodization_name, start_date, end_date, athlete_id }`
- meso: `{ mode:"meso", mesocycle_id, periodization_id }`
- micro: `{ microcycle_id, microcycle_type, target_tss, week_start, methodology_code }`

### `score_breakdown`
`Record<string, number>` — desglose por dimensión del `quality_score` (0-100). Claves según el
scorer del modo que la escribió (macro: `scoreResult.breakdown`; micro: `qualityBreakdown`).
Esos scorers murieron con los pipelines en `b4aa91a`: las claves solo se pueden leer de las
filas históricas ya guardadas. `score_warnings` es `text[]` (no JSONB) con prefijos tipo
`[quality:overall:warning]`.

## 4. `ai_workout_proposals.proposed_workout_structure` + `proposed_workout_meta`

**OJO: NO es el árbol de Steps de §1.** Es el formato PLANO de propuesta de workout nuevo del
copiloto (tipos en `lib/workouts/structure-to-description.ts:26-49`; emisor zod en
`app/api/ai/generate-week-v2/route.ts:49-72`; consumidor SQL: RPC `create_workout_and_assign`).

```ts
// proposed_workout_structure
{
  name?: string | null,
  description?: string | null,
  total_duration_s?: number | null,
  blocks?: [{
    duration_s: number,                 // obligatorio
    zone_code?: "Z1".."Z8" | null,
    discipline_code?: "natacion"|"ciclismo"|"carrera" | null,
    repeats?: number | null,
    notes?: string | null
  }] | null
}

// proposed_workout_meta
{
  discipline_code?: "natacion"|"ciclismo"|"carrera",
  primary_zone?: "Z1".."Z8",
  level_n?: 1..10,
  objective_code?: "mantenimiento"|"desarrollo_activar"|"desarrollo_habilidad"|"desarrollo_progresion"|"desarrollo_generico",
  tags?: string[],                      // codes de workout_tags
  total_duration_s?: number,
  name?: string | null
}
```

Invariantes que impone `create_workout_and_assign` al aceptar: `meta` y `structure` no nulos;
`meta.discipline_code` y `meta.primary_zone` deben resolver a filas de `disciplines`/`zones`
(si no → excepción); `objective_code` cae a `mantenimiento` y `level_n` a 5 si faltan. El
workout creado guarda ESTE json en `workouts.structure` con `structure_status='parsed'` —
es decir, conviven en `workouts.structure` DOS formatos (árbol §1 y este plano); valida con
`isValidStructure()` antes de asumir el árbol.

## 5. `ai_messages.citations` — citas RAG

`Citation[]` (`lib/knowledge/citation.ts:10-21`). NULL cuando la respuesta no usó biblioteca.

```ts
[{
  documentId: string,        // knowledge_documents.id
  documentTitle: string,
  heading: string | null,    // heading del chunk (ancla; en texto normativo, capítulo › artículo)
  quote: string,             // frase verbatim recortada (~280 chars)
  anchor: string,            // slug del deep-link (#...)
  similarity: number,        // 0..1 coseno
  documentEdition: string | null,      // knowledge_documents.edition ("Edición 2026"); NULL = sin dato
  documentEffectiveOn: string | null,  // knowledge_documents.effective_on (YYYY-MM-DD); NULL = sin dato
}]
```

`ai_messages.tool_calls`: serialización de las llamadas a tools del runtime del copiloto
(convención del proveedor OpenAI). (Forma interna no re-validada — revisar
`lib/ai/*-conversation.ts` antes de consumirla programáticamente.)

## 6. Metodologías y plan

- `methodology_phase_guidance.continuity_target_by_zone` — mapa zona → objetivo de continuidad
  de ESA fase. Valores: `"fragmentado"` (intervalos cortos) | `"mixto"` | `"continuo"`.
  Ejemplo (del COMMENT de la migración `20260620200000`):
  `{"Z3":"continuo","Z4":"mixto","Z5":"fragmentado","Z6":"fragmentado","Z7":"fragmentado","Z8":"fragmentado"}`
  (Z1-Z2 no se usan aquí).
- `period_objectives.zone_weight_delta` — delta de peso por zona propuesto por el modelo a
  partir de `free_text`, **normalizado a suma 0** (ej.: `{"Z2": -0.05, "Z4": 0.05}`); solo se
  aplica si `status='accepted'`.
- `workout_families.scaling_rule` — ver §2.
- `knowledge_chunks.metadata` — hoy SIEMPRE `{}` (default; la ingesta no escribe nada).
  Reservado.
- `athlete_field_history.old_value/new_value` — el valor del campo tal cual (escalar o string
  JSON); la clave semántica es `field_name`.
- `injury_stages.politica` (gestión de lesiones, 20261022120000) — sus excepciones a la matriz
  de sustitución de `lib/athletes/lesiones/matriz.ts` en ESA etapa:
  `{"excepciones": [{"restriccion": "sin:carrera", "tipo": "series", "fase": "pico"|null, "opcion": "quitar"}]}`.
  `restriccion` ∈ `sin:carrera` · `tope_zona:carrera` · `sin:natacion` · `sin:ciclismo` · `tope_zona:otra`;
  `tipo` ∈ suave·larga·series·tecnica·gym; `fase` null = cualquiera; `opcion` = el `id` de una
  opción de esa celda. Validado con zod (`politicaSchema`, `lib/athletes/lesiones/etapas.ts`);
  lo que no valga se ignora. Default `{}`.
- `injury_race_decisions.antes` — lo que tenía SU participación antes de la decisión:
  `{"creada": false, "priority": "A", "participa": true}` o `{"creada": true}` (se le creó la fila).
- `injury_adjustments.antes/despues` — la foto del entreno (`FotoDeEntreno`,
  `lib/grupos/cambios-del-atleta.ts`): `{fecha, titulo, workoutId, disciplina?, zona?}`; `despues` null = se quitó.

## 7. Strava (payloads crudos de la API)

`strava_activity_details.{laps, splits_metric, streams, best_efforts, hr_zone_buckets,
power_zone_buckets}` y `strava_athlete_meta.{hr_zones, power_zones, stats}` guardan el JSON de
la API de Strava tal cual lo sube la app del atleta vía `strava_upsert_activity_details` /
`strava_upsert_athlete_meta` (ver RPC_REFERENCE §7). Claves útiles conocidas: `laps[]` con
`moving_time`/`distance`/`average_speed` por vuelta; `streams` por tipo (`watts`, `heartrate`,
`time`…). (Esquema completo no re-validado en este repo — los consumidores principales viven
en `entrenos-atleta`; contrastar con la doc oficial de la API de Strava antes de parsear.)

## 8. Columnas que NO existen (evitar alucinarlas)

- `session_segments.drill_config` — citada en specs; NO existe. Un segmento es
  `workout_id` XOR `custom_description` + `segment_kind` + duración/volumen.
- `zone_definitions.thresholds` — NO existe; la tabla define `pct_low/pct_high` del umbral y
  el umbral del atleta vive en `athlete_thresholds` / `athlete_physiology`.
- ~~`ai_messages.agent_id/agent_name` y `workouts.execution_notes`~~ — **CADUCADO**: comprobado
  2026-08-29 contra `information_schema.columns`, las tres columnas **SÍ existen en remoto** y sus
  migraciones están aplicadas. No pertenecen a esta lista; el código que las selecciona
  (`lib/ai/library-conversation.ts:67-68`) funciona.
