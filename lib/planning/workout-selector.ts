/**
 * workout-selector.ts
 *
 * Motor compartido de selección de workouts para microciclos.
 * Resuelve los 3 déficits del spec PFM:
 *   1. Conciencia de familias/peldaños (via selectPeldano)
 *   2. Filtrado de zonas por metodología (via allowedZones)
 *   3. Motor único (para generate-week-v2 y propose_microcycle_plan)
 *
 * No modifica athlete_family_progress — eso lo hace el caller (generate-week-v2)
 * cuando persist=true. propose_microcycle_plan no persiste.
 */

import type { SupabaseClient } from "@supabase/supabase-js"
import {
  selectPeldano,
  type PeldanoCandidate,
  type SelectionCriteria,
  type Continuity,
} from "@/lib/orchestrator/peldano-selection"
import {
  findCatalogMatches,
  type CatalogWorkout,
} from "@/lib/ai/workout-matcher"
import { planWeekStructure, type SlotProposal, type ZoneCode, type MethodologyCode } from "@/lib/ai/week-planner"
import type { MicrocycleZoneTargetRow } from "@/lib/methodologies/queries"
import { fetchFamilyContext, type FamilyContext } from "@/lib/planning/family-progress"
import { weeklyEcoLoad, type WeeklyEcoResult } from "@/lib/planning/eco-load"
import type { WorkoutStructure } from "@/lib/workouts/structure"

// ---------------------------------------------------------------------------
// Tipos de entrada/salida
// ---------------------------------------------------------------------------

export interface WorkoutSelectorInput {
  athleteId: string
  microcycleId: string
  phase: "base" | "build" | "peak" | "race" | "taper" | "recovery"
  methodologyId: string
  methodologyCode: string   // para planWeekStructure
  availableDays: number[]
  weeklyHours: number
  zoneTargets: MicrocycleZoneTargetRow[]
  recentWorkoutIds?: Set<number>
  athleteLevelN: number      // nivel global del atleta (1-10) — fallback cuando no hay nivel por disciplina
  /** true si es semana de descarga (reduce el peldaño). Default: false */
  isDeloadWeek?: boolean
}

export interface SelectedSlot {
  scheduledDate: string         // YYYY-MM-DD (derivado del day_of_week + week_start)
  dayOfWeek: number             // 1..7
  workoutId: number | null      // null si no hay candidato en catálogo
  familyId: string | null
  peldanoLevel: number | null   // variation_index elegido, null si no hay familia
  zoneCode: string
  disciplineCode: string | null
  plannedDurationSeconds: number
  selectionReason: "exact_match" | "peldano_advance" | "zone_fallback" | "no_family" | "no_match"
}

export interface WorkoutSelectorOutput {
  slots: SelectedSlot[]
  warnings: string[]
  /**
   * Carga ECO (Cejuela) de la semana: moneda de carga multidisciplina que pondera
   * la disciplina (carrera 1.0 / natación 0.75 / ciclismo 0.5) — el reparto de
   * carga real NO es el reparto de horas. total + por disciplina + por zona.
   */
  eco: WeeklyEcoResult
}

// ---------------------------------------------------------------------------
// Distribución heurística de intensidad por fase
// (fallback cuando no hay zone_targets en DB — no depende de tools.ts)
// ---------------------------------------------------------------------------

function intensityDistributionForPhase(
  phase: "base" | "build" | "peak" | "race" | "taper" | "recovery",
): Array<{ zone_code: string; pct: number }> {
  const distributions: Record<string, Array<{ zone_code: string; pct: number }>> = {
    base:     [{ zone_code: "Z2", pct: 80 }, { zone_code: "Z1", pct: 10 }, { zone_code: "Z4", pct: 10 }],
    build:    [{ zone_code: "Z2", pct: 65 }, { zone_code: "Z4", pct: 20 }, { zone_code: "Z6", pct: 15 }],
    peak:     [{ zone_code: "Z2", pct: 60 }, { zone_code: "Z4", pct: 20 }, { zone_code: "Z6", pct: 20 }],
    race:     [{ zone_code: "Z2", pct: 70 }, { zone_code: "Z4", pct: 20 }, { zone_code: "Z6", pct: 10 }],
    taper:    [{ zone_code: "Z2", pct: 70 }, { zone_code: "Z4", pct: 20 }, { zone_code: "Z6", pct: 10 }],
    recovery: [{ zone_code: "Z1", pct: 60 }, { zone_code: "Z2", pct: 40 }],
  }
  return distributions[phase] ?? distributions["base"]
}

// ---------------------------------------------------------------------------
// Función principal
// ---------------------------------------------------------------------------

export async function selectWorkoutsForMicrocycle(
  input: WorkoutSelectorInput,
  supabase: SupabaseClient,
): Promise<WorkoutSelectorOutput> {
  const warnings: string[] = []

  // ── 1. Construir allowedZones ──────────────────────────────────────────────
  const allowedZones = buildAllowedZones(input.zoneTargets)
  if (allowedZones.size === 0 && input.zoneTargets.length === 0) {
    warnings.push("zone_targets_missing_using_heuristic")
  }

  // ── 2. Determinar zoneTargets para planWeekStructure ──────────────────────
  let weekZoneTargets = input.zoneTargets
  if (weekZoneTargets.length === 0) {
    // Fallback heurístico: intensityDistributionForPhase
    const distribution = intensityDistributionForPhase(input.phase)
    weekZoneTargets = distribution.map(({ zone_code, pct }) => ({
      zone_code,
      target_pct: pct,
      is_manual_override: false,
    }))
  }

  // ── 3. planWeekStructure ───────────────────────────────────────────────────
  // Mapear phase a PhaseCode (week-planner solo acepta base/build/peak/race)
  const phaseCode = mapToWeekPlannerPhase(input.phase)
  const weekPlan = planWeekStructure({
    methodology_code: input.methodologyCode as MethodologyCode,
    phase_code: phaseCode,
    target_tss: null,
    tss_min: 0,
    tss_max: 999,
    zone_targets: weekZoneTargets.map((zt) => ({
      zone_code: zt.zone_code as ZoneCode,
      target_pct: zt.target_pct,
    })),
    available_days: input.availableDays,
    athlete_weekly_hours: input.weeklyHours,
  })

  const activeSlots = weekPlan.slots.filter((s) => s.session_type !== "rest")

  // ── 4. Cargar catálogo con familias ───────────────────────────────────────
  const catalog = await buildCatalogWithFamilies(supabase)

  // ── 5. Extraer familyIds del catálogo para batch-fetch del contexto ───────
  const familyIds = [...new Set(catalog.map((w) => w.family_id).filter(Boolean) as string[])]
  const familyContext = await fetchFamilyContext(input.athleteId, familyIds, supabase)

  // ── 6. Resolver niveles por disciplina (BUG 5/9 fix) ─────────────────────
  // Carga los niveles del atleta por disciplina de la DB. Si no hay dato para una
  // disciplina, selectSlot cae de vuelta a input.athleteLevelN (backward-compatible).
  const disciplineLevels = await resolveAthleteDisciplineLevels(input.athleteId, supabase)

  // ── 7. Seleccionar workout para cada slot ─────────────────────────────────
  const recentIds = input.recentWorkoutIds ?? new Set<number>()
  const isDeload = input.isDeloadWeek ?? false
  const slots: SelectedSlot[] = []

  for (const slot of activeSlots) {
    const result = await selectSlot(
      slot,
      catalog,
      recentIds,
      input.athleteLevelN,
      disciplineLevels,
      allowedZones,
      familyContext,
      isDeload,
      warnings,
    )
    slots.push(result)
  }

  // ── 8. Carga ECO de la semana (moneda de carga multidisciplina) ───────────
  //     Reparte la duración real de cada slot por sus zonas (corrige natación,
  //     modelada por metros) y la pondera por zona × factor de disciplina.
  const structByWorkoutId = new Map(catalog.map((w) => [w.id, w.structure]))
  const eco = weeklyEcoLoad(
    slots
      .filter((s) => s.workoutId !== null)
      .map((s) => ({
        structure: structByWorkoutId.get(s.workoutId as number) as WorkoutStructure | null,
        disciplineCode: s.disciplineCode,
        fallbackZone: s.zoneCode,
        plannedDurationSeconds: s.plannedDurationSeconds,
      })),
  )

  return { slots, warnings, eco }
}

// ---------------------------------------------------------------------------
// Resolver niveles por disciplina (BUG 5/9)
// ---------------------------------------------------------------------------

/**
 * Consulta athlete_discipline_levels para el atleta y retorna un mapa
 * discipline_code → nivel_n.
 *
 * Relación: athlete_discipline_levels.level_id → athlete_levels.n
 * (tabla verificada en migration 20260524180000_athletes_and_levels.sql)
 *
 * Retorna mapa vacío si el atleta no tiene niveles por disciplina configurados.
 * El caller usa input.athleteLevelN como fallback.
 */
async function resolveAthleteDisciplineLevels(
  athleteId: string,
  supabase: SupabaseClient,
): Promise<Map<string, number>> {
  const { data } = await supabase
    .from("athlete_discipline_levels")
    .select(`
      discipline_id,
      athlete_levels!inner ( n ),
      disciplines!inner ( code )
    `)
    .eq("athlete_id", athleteId)

  const map = new Map<string, number>()
  if (!data) return map

  for (const row of data) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = row as any
    const code: string | undefined = r.disciplines?.code
    const n: number | undefined = r.athlete_levels?.n
    if (code && typeof n === "number") {
      map.set(code, n)
    }
  }

  return map
}

// ---------------------------------------------------------------------------
// Selección de un slot
// ---------------------------------------------------------------------------

async function selectSlot(
  slot: SlotProposal,
  catalog: CatalogWorkout[],
  recentIds: Set<number>,
  athleteLevelNFallback: number,
  disciplineLevels: Map<string, number>,
  allowedZones: Set<string>,
  familyContext: FamilyContext,
  isDeload: boolean,
  warnings: string[],
): Promise<SelectedSlot> {
  const plannedDurationSeconds =
    ((slot.duration_min.min + slot.duration_min.max) / 2) * 60

  // Nivel efectivo: usa el nivel de la disciplina del slot; fallback al nivel global.
  // Esto hace que UI y chat generen planes idénticos para el mismo atleta (BUG 5/9 fix).
  const athleteLevelN =
    (slot.discipline && disciplineLevels.get(slot.discipline)) ??
    athleteLevelNFallback

  // Base del slot
  const base: Omit<SelectedSlot, "workoutId" | "familyId" | "peldanoLevel" | "selectionReason"> = {
    scheduledDate: "",        // el caller asigna fechas reales
    dayOfWeek: slot.day_of_week,
    zoneCode: slot.primary_zone ?? "Z2",
    disciplineCode: slot.discipline,
    plannedDurationSeconds,
  }

  // Filtrar candidatos por zona/disciplina/duración/nivel
  const matches = findCatalogMatches(slot, catalog, recentIds, athleteLevelN, allowedZones)

  if (matches.length === 0) {
    warnings.push(`catalog_miss_for_slot:${slot.primary_zone}:${slot.discipline}`)
    return {
      ...base,
      workoutId: null,
      familyId: null,
      peldanoLevel: null,
      selectionReason: "no_match",
    }
  }

  // Detectar si se usó fallback de zona
  const usedZoneFallback =
    slot.primary_zone != null &&
    matches[0].workout.zone_code !== slot.primary_zone

  if (usedZoneFallback) {
    warnings.push(`zone_fallback:${slot.primary_zone}->${matches[0].workout.zone_code}`)
  }

  // Agrupar candidatos por familia
  const withFamily = matches.filter((m) => m.workout.family_id !== null)
  const withoutFamily = matches.filter((m) => m.workout.family_id === null)

  if (withFamily.length > 0) {
    // Elegir la familia con más candidatos (la mejor representada en el catálogo)
    const familyGroups = groupByFamily(withFamily.map((m) => m.workout))
    const bestFamilyId = pickBestFamily(familyGroups, familyContext, athleteLevelN)

    if (bestFamilyId) {
      const familyCandidates = familyGroups.get(bestFamilyId)!
      const previousVariationIndex =
        familyContext.progressByFamily.get(bestFamilyId) ?? null

      // BUG 8 fix: pass real structure and zone volumes from the catalog row.
      // structure/structure_status come from workouts.structure / workouts.structure_status.
      // zone_volume_seconds/zone_volume_meters come from workout_blocks.zone_volume_seconds/meters.
      // If zone_volume_seconds is null it means the block hasn't been backfilled yet
      // (migration 20260620160000_zone_volume_backfill.sql only covers a subset of disciplines);
      // in that case we fall back to target_duration_seconds as a proxy.
      const peldanoCandidates: PeldanoCandidate[] = familyCandidates.map((w) => ({
        workout_id: w.id,
        block_id: w.block_id,
        variation_index: w.variation_index ?? 1,
        level_n: w.level_n,
        zone_volume_seconds: w.zone_volume_seconds ?? w.target_duration_seconds,
        zone_volume_meters: w.zone_volume_meters,
        structure: w.structure,
        structure_status: w.structure_status,
      }))

      const continuityTarget = deriveContinuityFromZone(slot.primary_zone)

      const criteria: SelectionCriteria = {
        levelN: athleteLevelN,
        continuityTarget,
        targetZoneVolumeSeconds: plannedDurationSeconds,
        targetZoneVolumeMeters: null,
        deloadVolumeTier: isDeload,
        previousVariationIndex,
      }

      const chosen = selectPeldano(peldanoCandidates, criteria)

      if (chosen) {
        const selectionReason = determineReason(
          chosen.variation_index,
          previousVariationIndex,
          usedZoneFallback,
        )
        return {
          ...base,
          workoutId: chosen.workout_id,
          familyId: bestFamilyId,
          peldanoLevel: chosen.variation_index,
          selectionReason,
        }
      }
    }
  }

  // Sin familia o selectPeldano no eligió → usar el mejor candidato sin familia
  const best = withFamily[0] ?? withoutFamily[0]
  if (!best) {
    return {
      ...base,
      workoutId: null,
      familyId: null,
      peldanoLevel: null,
      selectionReason: "no_match",
    }
  }

  return {
    ...base,
    workoutId: best.workout.id,
    familyId: best.workout.family_id,
    peldanoLevel: best.workout.variation_index,
    selectionReason: usedZoneFallback ? "zone_fallback" : "no_family",
  }
}

// ---------------------------------------------------------------------------
// buildCatalogWithFamilies — query extendida
// ---------------------------------------------------------------------------

async function buildCatalogWithFamilies(supabase: SupabaseClient): Promise<CatalogWorkout[]> {
  const { data } = await supabase
    .from("workouts")
    .select(`
      id,
      description,
      block_id,
      variation_index,
      structure,
      structure_status,
      workout_blocks!inner (
        family_id,
        target_duration_seconds,
        zone_volume_seconds,
        zone_volume_meters,
        discipline_id,
        zone_id,
        level_id,
        disciplines!inner ( code ),
        zones!inner ( code ),
        athlete_levels!inner ( n )
      )
    `)
    .not("block_id", "is", null)

  if (!data) return []

  // Supabase nested-join rows are awkward to type precisely; the shape is
  // validated field-by-field below with safe fallbacks.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return data.map((w: any) => ({
    id: w.id as number,
    description: (w.description ?? "") as string,
    block_id: w.block_id as number,
    discipline_code: w.workout_blocks?.disciplines?.code ?? "",
    zone_code: w.workout_blocks?.zones?.code ?? "Z2",
    target_duration_seconds: w.workout_blocks?.target_duration_seconds ?? null,
    level_n: w.workout_blocks?.athlete_levels?.n ?? 1,
    family_id: w.workout_blocks?.family_id ?? null,
    variation_index: w.variation_index ?? null,
    structure: w.structure ?? null,
    structure_status: w.structure_status ?? "unparsed",
    zone_volume_seconds: w.workout_blocks?.zone_volume_seconds ?? null,
    zone_volume_meters: w.workout_blocks?.zone_volume_meters ?? null,
  })) satisfies CatalogWorkout[]
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildAllowedZones(zoneTargets: MicrocycleZoneTargetRow[]): Set<string> {
  if (zoneTargets.length === 0) return new Set()
  const allowed = new Set(zoneTargets.filter((t) => t.target_pct > 0).map((t) => t.zone_code))
  return allowed
}

function mapToWeekPlannerPhase(phase: string): "base" | "build" | "peak" | "race" {
  const map: Record<string, "base" | "build" | "peak" | "race"> = {
    base: "base",
    build: "build",
    peak: "peak",
    race: "race",
    taper: "peak",     // taper se mapea a peak (semana reducida)
    recovery: "base",  // recovery se mapea a base (volumen bajo)
  }
  return map[phase] ?? "base"
}

function groupByFamily(workouts: CatalogWorkout[]): Map<string, CatalogWorkout[]> {
  const groups = new Map<string, CatalogWorkout[]>()
  for (const w of workouts) {
    if (!w.family_id) continue
    const group = groups.get(w.family_id) ?? []
    group.push(w)
    groups.set(w.family_id, group)
  }
  return groups
}

/**
 * Elige la familia con más candidatos cercanos al nivel del atleta.
 * Preferencia: familia que tiene un candidato en el nivel exacto del atleta.
 */
function pickBestFamily(
  familyGroups: Map<string, CatalogWorkout[]>,
  familyContext: FamilyContext,
  athleteLevelN: number,
): string | null {
  let bestId: string | null = null
  let bestScore = -1

  for (const [familyId, candidates] of familyGroups) {
    const currentLevel = familyContext.progressByFamily.get(familyId) ?? athleteLevelN
    // Score: cuántos candidatos están en el nivel actual o siguiente
    const inRange = candidates.filter(
      (c) => c.variation_index !== null && Math.abs((c.variation_index ?? 0) - currentLevel) <= 1,
    ).length
    if (inRange > bestScore) {
      bestScore = inRange
      bestId = familyId
    }
  }

  return bestId
}

function determineReason(
  chosenVariationIndex: number,
  previousVariationIndex: number | null,
  usedZoneFallback: boolean,
): SelectedSlot["selectionReason"] {
  if (usedZoneFallback) return "zone_fallback"
  if (previousVariationIndex === null) return "exact_match"
  if (chosenVariationIndex > previousVariationIndex) return "peldano_advance"
  return "exact_match"
}

/** Deriva un continuityTarget aproximado a partir del código de zona */
function deriveContinuityFromZone(zone: ZoneCode | null): Continuity {
  if (!zone) return "continuo"
  if (zone === "Z6" || zone === "Z7" || zone === "Z8") return "fragmentado"
  if (zone === "Z3" || zone === "Z4" || zone === "Z5") return "mixto"
  return "continuo" // Z1, Z2
}
