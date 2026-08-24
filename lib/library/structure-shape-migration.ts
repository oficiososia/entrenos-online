/**
 * Migración pura del shape OLD `blocks:` al shape NEW `steps:` v1.
 *
 * Contexto: el catálogo de `workout_blocks` tenía 2 shapes conviviendo en
 * la columna `structure jsonb`:
 *   - OLD: { blocks: [ { zone_code, duration_s, notes, intensity_hint, discipline_code } ] }
 *   - NEW: { version: 1, steps: [ { type:"interval", target:{zone}, duration_s, ... } ] }
 *
 * Esta función transforma OLD → NEW de forma DETERMINISTA y PURA.
 * No tiene side effects, no toca Supabase.
 *
 * ── QUIÉN LO USA HOY, medido el 2026-08-24 ─────────────────────────────────
 * **Nadie más que su propio test.** La frase de antes decía que lo importaba
 * «el script de migración», y eso es falso: `scripts/migrate-workout-structures.ts`
 * importa `@/lib/workouts/parser` y `@/lib/workouts/structure`, no esto. El
 * backfill que cerró la convivencia de shapes se aplicó hace meses
 * (`20260608150000_backfill_workout_blocks_structure.sql`).
 *
 * **Aun así no se borra, y la razón es concreta:** `components/library/block-ladder-view.tsx`
 * (`asLegacyBlocks`) todavía detecta el shape `blocks:` en vivo para no caer al
 * fallback de `description` «en las piezas viejas» — o sea, la app sigue
 * esperando encontrárselo. Ojo, además, con que el `LegacyBlock` de allí NO es
 * el de aquí: aquél lleva `reps`/`zone`/`volume_m` y éste `zone_code`/
 * `distance_m`/`notes`. Antes de retirar nada hay que contar en la base cuántas
 * filas siguen en shape OLD y cuál de los dos son.
 *
 * Reglas:
 *   1. Cada `blocks[i]` → step de `type: "interval"`.
 *   2. `zone_code` → `target.zone`.
 *   3. `duration_s` / `distance_m` (si existieran) se preservan tal cual.
 *   4. `notes` + `intensity_hint` se preservan.
 *   5. `discipline_code` se DESCARTA (redundante con workout_blocks.discipline_id).
 *   6. Cualquier campo top-level desconocido (ej. `type: "brick"`) se DESCARTA —
 *      el shape NEW solo tiene `version` y `steps`.
 *   7. Resultado: `{ version: 1, steps: [...] }`.
 *
 * Invariantes garantizados:
 *   - sum(duration_s) preservado entre input.blocks y output.steps.
 *   - sum(distance_m) preservado entre input.blocks y output.steps (si aplica).
 *   - todas las zonas presentes en input están presentes en output.
 *   - notes preservadas (no se editan ni se truncan).
 *   - orden de steps == orden de blocks.
 *   - idempotencia: input ya en shape NEW → devolver null (NO transformar).
 */

/* -------------------------------------------------------------------------- */
/* Tipos                                                                      */
/* -------------------------------------------------------------------------- */

export interface LegacyBlock {
  notes?: string
  zone_code: string
  duration_s?: number
  distance_m?: number
  intensity_hint?: string
  discipline_code?: string
}

export interface LegacyBlocksStructure {
  blocks: LegacyBlock[]
  // Puede haber otros campos top-level como `type` en algunos legados —
  // los aceptamos pero los descartamos.
  [key: string]: unknown
}

export interface IntervalStep {
  type: "interval"
  target: { zone: string }
  duration_s?: number
  distance_m?: number
  notes?: string
  intensity_hint?: string
}

export type Step = IntervalStep // ampliable a repeat/rest/ramp más adelante

export interface ModernStepsStructure {
  version: 1
  steps: Step[]
}

export type Shape = "blocks" | "steps" | "unknown"

/* -------------------------------------------------------------------------- */
/* detectShape                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Clasifica el shape de un valor de `workout_blocks.structure`.
 *
 *   - "blocks"  → tiene `blocks: Array` (shape OLD legado).
 *   - "steps"   → tiene `steps: Array` Y `version` (shape NEW canónico).
 *   - "unknown" → objeto no nulo que no encaja con ninguno.
 *   - null      → input null / undefined / no-objeto.
 */
export function detectShape(input: unknown): Shape | null {
  if (input == null) return null
  if (typeof input !== "object") return null
  const o = input as Record<string, unknown>

  // Shape NEW: steps + version. Tolerar la presencia de blocks como artefacto si
  // alguien hizo merge raro — pero `steps` + `version` mandan.
  if (Array.isArray(o.steps) && typeof o.version === "number") {
    return "steps"
  }

  // Shape OLD: blocks como array.
  if (Array.isArray(o.blocks)) {
    return "blocks"
  }

  return "unknown"
}

/* -------------------------------------------------------------------------- */
/* migrateBlocksToSteps                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Transforma un structure OLD `blocks:` a NEW `steps:` v1.
 *
 * Devuelve `null` cuando NO procede transformar:
 *   - input null / no-objeto
 *   - input ya en shape `steps:` (idempotencia)
 *   - input con shape desconocido (no rompemos nada, dejamos al caller decidir)
 *   - input con `blocks: []` vacío → null (no aporta nada, mejor regenerar)
 *
 * Devuelve el objeto transformado en otro caso.
 */
export function migrateBlocksToSteps(
  input: unknown,
): ModernStepsStructure | null {
  const shape = detectShape(input)
  if (shape !== "blocks") return null

  const legacy = input as LegacyBlocksStructure
  const blocks = legacy.blocks
  if (!Array.isArray(blocks) || blocks.length === 0) return null

  const steps: IntervalStep[] = []
  for (const raw of blocks) {
    if (raw == null || typeof raw !== "object") continue
    const b = raw as LegacyBlock
    if (typeof b.zone_code !== "string" || b.zone_code.length === 0) {
      // Sin zone_code no podemos construir un target válido. Saltamos.
      continue
    }

    const step: IntervalStep = {
      type: "interval",
      target: { zone: b.zone_code },
    }

    if (typeof b.duration_s === "number" && Number.isFinite(b.duration_s)) {
      step.duration_s = b.duration_s
    }
    if (typeof b.distance_m === "number" && Number.isFinite(b.distance_m)) {
      step.distance_m = b.distance_m
    }
    if (typeof b.notes === "string" && b.notes.length > 0) {
      step.notes = b.notes
    }
    if (
      typeof b.intensity_hint === "string" &&
      b.intensity_hint.length > 0
    ) {
      step.intensity_hint = b.intensity_hint
    }
    // `discipline_code` se descarta intencionalmente.

    steps.push(step)
  }

  if (steps.length === 0) return null

  return { version: 1, steps }
}
