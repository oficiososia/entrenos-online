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
import { planWeekStructure, type SlotProposal, type ZoneCode, type MethodologyCode, type PhaseCode, type DisciplineCode } from "@/lib/ai/week-planner"
import type { MotorPhase } from "@/lib/periodization/phase-map"
import type { MicrocycleZoneTargetRow } from "@/lib/methodologies/queries"
import { fetchFamilyContext, type FamilyContext } from "@/lib/planning/family-progress"
import { weeklyEcoLoad, type WeeklyEcoResult } from "@/lib/planning/eco-load"
import type { WorkoutStructure } from "@/lib/workouts/structure"
import {
  disciplinesForModality,
  modalidadDeFicha,
  MODALIDAD_ASUMIDA,
} from "@/lib/periodization/modalidad"

// ---------------------------------------------------------------------------
// Tipos de entrada/salida
// ---------------------------------------------------------------------------

export interface WorkoutSelectorInput {
  athleteId: string
  microcycleId: string
  /**
   * Meta-fase EN INGLES. OJO: training_phases.code viene en ESPANOL
   * (base/especifico/pico/descarga/transicion/mantenimiento) — traducelo con
   * motorPhaseFromTrainingPhaseCode (lib/periodization/phase-map.ts) antes de
   * pasarlo aqui. Castear el codigo espanol a este tipo hace que TODO se
   * planifique como fase base.
   */
  phase: MotorPhase
  /**
   * `null` = el plan no tiene metodología. Hoy este motor no lee el id (la
   * doctrina entra por `zoneTargets` y `methodologyCode`), pero el tipo dice la
   * verdad: antes los llamadores tenían que inventarse un `"none"` para
   * satisfacer un `string` que nadie usaba.
   */
  methodologyId: string | null
  /**
   * Código de la metodología para planWeekStructure, o `null` cuando el plan no
   * tiene ninguna. NO lo rellenes con una metodología cualquiera: un plan sin
   * escuela planificado como polarizado es una mentira que no deja rastro
   * (spec fase3 §5.1). Sin metodología el planner usa un andamio y lo dice.
   */
  methodologyCode: string | null
  availableDays: number[]
  weeklyHours: number
  zoneTargets: MicrocycleZoneTargetRow[]
  recentWorkoutIds?: Set<number>
  athleteLevelN: number      // nivel global del atleta (1-10) — fallback cuando no hay nivel por disciplina
  /** true si es semana de descarga (reduce el peldaño). Default: false */
  isDeloadWeek?: boolean
  /**
   * Horas semanales minimas del atleta (athletes.min_weekly_hours).
   * Cuando viene, las horas efectivas de planificacion no bajan de este valor.
   * Si es null/undefined, sin efecto.
   */
  weeklyHoursMin?: number | null
  /**
   * Horas semanales maximas del atleta (athletes.max_weekly_hours).
   * Cuando viene, las horas efectivas de planificacion no superan este valor.
   * Si es null/undefined, sin efecto.
   */
  weeklyHoursMax?: number | null
  /**
   * Modalidad del atleta (athletes.modality): triathlon | running_only |
   * cycling_only | swimming_only.
   * Cuando viene, restringe las disciplinas candidatas a las de esa modalidad
   * (interseccion: no anade disciplinas nuevas, solo filtra).
   * Si es null/undefined, comportamiento identico al actual.
   */
  athleteModality?: string | null
  /**
   * Si el atleta hace gimnasio (athletes.includes_gym).
   * Por ahora se anota en warnings/output; no genera sesiones de fuerza concretas.
   * Si es null/undefined, sin efecto.
   */
  includesGym?: boolean | null
}

/**
 * Una pata resuelta de un brick: la disciplina del tramo + el workout elegido
 * del catálogo para ella (con su zona/duración). El orden en `SelectedSlot.
 * brickLegs` es el orden de ejecución (bici→carrera por defecto).
 */
export interface BrickLegSelection {
  disciplineCode: string
  workoutId: number
  zoneCode: string
  plannedDurationSeconds: number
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
  /**
   * Slot 'brick': las DOS (o más) patas resueltas — bici + carrera, cada una
   * con su workout del catálogo. Presente SOLO cuando el slot es brick y se
   * resolvieron ≥2 patas; el caller (tools.ts) las pasa a
   * `createBrickSessionFromMains`. Si el brick degrada a una sola disciplina
   * (falta catálogo para una pata), `brickLegs` queda undefined y el slot se
   * trata como mono-disciplina normal vía `workoutId`.
   */
  brickLegs?: BrickLegSelection[]
}

export interface WorkoutSelectorOutput {
  slots: SelectedSlot[]
  warnings: string[]
  /**
   * Carga ECO (Cejuela) de la semana: moneda de carga multidisciplina que pondera
   * la disciplina (carrera 1.0 / natacion 0.75 / ciclismo 0.5) — el reparto de
   * carga real NO es el reparto de horas. total + por disciplina + por zona.
   */
  eco: WeeklyEcoResult
  /**
   * Si el atleta tiene includes_gym=true, indica cuantas sesiones de fuerza
   * adicionales propone el plan (v2, pendiente de catalogo de fuerza).
   * undefined cuando includes_gym es false/undefined.
   */
  gymSessionsHint?: number
}

// ---------------------------------------------------------------------------
// Distribución heurística de intensidad por fase
// (fallback cuando no hay zone_targets en DB — no depende de tools.ts)
// ---------------------------------------------------------------------------

// Record EXHAUSTIVO sobre MotorPhase: si manana se anade una meta-fase, esto
// deja de compilar en vez de colapsar en silencio a "base".
const INTENSITY_DISTRIBUTION_BY_PHASE: Record<
  MotorPhase,
  Array<{ zone_code: string; pct: number }>
> = {
  // El tiempo fácil va en Z1 (decisión del entrenador, 21-oct-2026: en Cejuela
  // el rodaje es Z1 y Z2 es el umbral aeróbico). Misma regla que la migración
  // 20261021130000 aplica a `methodology_zone_templates`: donde Z2 > Z1, se
  // intercambian. `recovery` ya tenía Z1 > Z2 y no cambia.
  base:     [{ zone_code: "Z1", pct: 80 }, { zone_code: "Z2", pct: 10 }, { zone_code: "Z4", pct: 10 }],
  build:    [{ zone_code: "Z1", pct: 65 }, { zone_code: "Z4", pct: 20 }, { zone_code: "Z6", pct: 15 }],
  peak:     [{ zone_code: "Z1", pct: 60 }, { zone_code: "Z4", pct: 20 }, { zone_code: "Z6", pct: 20 }],
  race:     [{ zone_code: "Z1", pct: 70 }, { zone_code: "Z4", pct: 20 }, { zone_code: "Z6", pct: 10 }],
  taper:    [{ zone_code: "Z1", pct: 70 }, { zone_code: "Z4", pct: 20 }, { zone_code: "Z6", pct: 10 }],
  recovery: [{ zone_code: "Z1", pct: 60 }, { zone_code: "Z2", pct: 40 }],
}

function intensityDistributionForPhase(
  phase: MotorPhase,
): Array<{ zone_code: string; pct: number }> {
  return INTENSITY_DISTRIBUTION_BY_PHASE[phase]
}

// ---------------------------------------------------------------------------
// Función principal
// ---------------------------------------------------------------------------

export async function selectWorkoutsForMicrocycle(
  input: WorkoutSelectorInput,
  supabase: SupabaseClient,
): Promise<WorkoutSelectorOutput> {
  const warnings: string[] = []

  // ── 0a. Clampear horas al rango [min, max] del atleta ────────────────────
  // Si el atleta tiene un rango min/max configurado, las horas efectivas no
  // salen de ese rango. El reparto por fase no cambia — solo el total de entrada.
  const effectiveHours = clampWeeklyHours(
    input.weeklyHours,
    input.weeklyHoursMin ?? null,
    input.weeklyHoursMax ?? null,
    warnings,
  )

  // ── 0b. Conjunto de disciplinas permitidas por modalidad ─────────────────
  // Si el atleta tiene modalidad configurada, se calculan las disciplinas que
  // corresponden. Se usara despues para filtrar el catalogo (interseccion).
  const modalityDisciplines = resolveModalityDisciplines(input.athleteModality ?? null)

  // ── 0b-bis. Disciplinas ORDENADAS para planWeekStructure ─────────────────
  // planWeekStructure necesita el conjunto de disciplinas para asignar una
  // disciplina real a cada slot (assignDisciplines). Sin esto, cada slot llega
  // con discipline=null y el factor de disciplina del ECO colapsa a 1.0 para
  // TODO (natacion y ciclismo dejan de ponderarse). Se derivan de la modalidad
  // del atleta; sin modalidad, triatlon completo (las tres).
  const plannerDisciplines = resolvePlannerDisciplines(input.athleteModality ?? null)

  // ── 0c. Anotar gym si aplica ──────────────────────────────────────────────
  // includes_gym=true: se anota en warnings; sesiones de fuerza concretas son v2.
  if (input.includesGym === true) {
    warnings.push("includes_gym:true:gym_sessions_not_yet_generated_v2_pending")
  }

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
  // Sin metodología NO se sustituye por otra: se propaga el null y el planner
  // arma la semana sobre un andamio declarado. Se anota aquí además de en las
  // `notes` del planner porque estos warnings son los que llegan al chat y a la
  // telemetría del llamador — que el plan no tiene juez tiene que verse desde
  // fuera, no solo dentro del planner.
  if (input.methodologyCode == null) {
    warnings.push("sin_metodologia:semana_sin_juez")
  }
  const weekPlan = planWeekStructure({
    methodology_code: (input.methodologyCode ?? null) as MethodologyCode | null,
    phase_code: phaseCode,
    target_tss: null,
    tss_min: 0,
    tss_max: 999,
    zone_targets: weekZoneTargets.map((zt) => ({
      zone_code: zt.zone_code as ZoneCode,
      target_pct: zt.target_pct,
    })),
    available_days: input.availableDays,
    athlete_weekly_hours: effectiveHours,
    // BUG 1 fix: propaga la disciplina real de cada slot para que el factor de
    // disciplina del ECO (natacion ×0.75, ciclismo ×0.5) se aplique. Sin esto,
    // discipline llega null y ECO_DISCIPLINE_FACTOR[null] ?? 1.0 uniformiza todo.
    disciplines: plannerDisciplines,
  })

  const activeSlots = weekPlan.slots.filter((s) => s.session_type !== "rest")

  // ── 4. Cargar catálogo con familias ───────────────────────────────────────
  const rawCatalog = await buildCatalogWithFamilies(supabase)

  // Filtrar por disciplinas de la modalidad (interseccion: no anade disciplinas
  // nuevas, solo excluye las que no corresponden a la modalidad del atleta).
  const catalog = modalityDisciplines !== null
    ? rawCatalog.filter((w) => modalityDisciplines.has(w.discipline_code))
    : rawCatalog

  if (modalityDisciplines !== null && catalog.length < rawCatalog.length) {
    warnings.push(
      `modality_filter:${input.athleteModality}:catalog_${rawCatalog.length}_to_${catalog.length}`,
    )
  }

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

  const gymSessionsHint = input.includesGym === true
    ? computeGymSessionsHint(input.availableDays.length)
    : undefined

  return { slots, warnings, eco, gymSessionsHint }
}

// ---------------------------------------------------------------------------
// Helpers nuevos: clamp de horas, filtro de modalidad, hint de gym
// ---------------------------------------------------------------------------

/**
 * Aota las horas semanales al rango [min, max] configurado en el atleta.
 * Si min o max son null/undefined no se aplica ese extremo.
 * Si no se aplica ninguno, retorna las horas originales sin cambio.
 */
function clampWeeklyHours(
  hours: number,
  min: number | null,
  max: number | null,
  warnings: string[],
): number {
  let clamped = hours
  if (min !== null && clamped < min) {
    warnings.push(`hours_clamped_to_min:${hours.toFixed(1)}_to_${min}`)
    clamped = min
  }
  if (max !== null && clamped > max) {
    warnings.push(`hours_clamped_to_max:${hours.toFixed(1)}_to_${max}`)
    clamped = max
  }
  return clamped
}

/**
 * Disciplinas que el atleta entrena segun su modalidad de ficha. Retorna null
 * cuando la ficha no lo dice o dice algo que no reconocemos (sin restriccion).
 *
 * Traducia ficha -> codigo de deporte con un diccionario propio, ESCRITO DOS
 * VECES en este mismo fichero (aqui y en resolvePlannerDisciplines, 36 lineas
 * mas abajo) y a un salto de distancia del de verdad. Ahora pasa por el
 * traductor unico (lib/periodization/modalidad.ts).
 */
function resolveModalityDisciplines(modality: string | null): Set<string> | null {
  const resuelta = modalidadDeFicha(modality)
  if (!resuelta) return null
  return new Set(disciplinesForModality(resuelta))
}

/**
 * Heuristica provisional: propone 1 sesion de gym por cada 3 dias disponibles
 * (minimo 1). Es un hint informativo hasta que exista el catalogo de fuerza (v2).
 */
function computeGymSessionsHint(availableDays: number): number {
  return Math.max(1, Math.floor(availableDays / 3))
}

/** Las tres disciplinas de resistencia como DisciplineCode (fuente de verdad). */
const ENDURANCE_DISCIPLINE_CODES: readonly DisciplineCode[] = [
  "natacion",
  "ciclismo",
  "carrera",
]

/**
 * Disciplinas ORDENADAS que planWeekStructure usa para asignar una disciplina a
 * cada slot. Deriva de la modalidad del atleta por el traductor unico
 * (misma fuente que el filtro de catalogo), y las estrecha al tipo DisciplineCode
 * que exige el week-planner. Sin modalidad → triatlon completo (las tres).
 *
 * BUG 1: es esta lista la que, via assignDisciplines, hace que cada SelectedSlot
 * lleve su disciplina real y el ECO aplique el factor correcto por disciplina.
 */
function resolvePlannerDisciplines(modality: string | null): DisciplineCode[] {
  const codes = disciplinesForModality(modalidadDeFicha(modality) ?? MODALIDAD_ASUMIDA)
  const set = new Set(codes)
  // Preserva el orden canonico (natacion, ciclismo, carrera) filtrando por el set.
  return ENDURANCE_DISCIPLINE_CODES.filter((d) => set.has(d))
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

/**
 * Exported for tests only: it is a pure function (no supabase) that is one
 * layer closer to the real caller than selectPeldano — it does the actual
 * `deloadVolumeTier: isDeload` wiring that selectWorkoutsForMicrocycle's
 * `input.isDeloadWeek` ends up driving. See workout-selector.test.ts
 * "el flag isDeload llega desde el caller".
 */
export async function selectSlot(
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

  // Base del slot: para un brick, la disciplina/zona de la CABECERA es la de la
  // pata LÍDER (la del slot, bici por defecto). Las dos patas reales viven en
  // `brickLegs` (se resuelven abajo).
  const base: Omit<SelectedSlot, "workoutId" | "familyId" | "peldanoLevel" | "selectionReason"> = {
    scheduledDate: "",        // el caller asigna fechas reales
    dayOfWeek: slot.day_of_week,
    zoneCode: slot.primary_zone ?? "Z2",
    disciplineCode: slot.discipline,
    plannedDurationSeconds,
  }

  // Resolver el workout de la pata LÍDER (la disciplina del propio slot).
  const lead = resolveWorkoutForSlot(
    slot,
    catalog,
    recentIds,
    athleteLevelN,
    allowedZones,
    familyContext,
    isDeload,
    warnings,
  )

  const leadSlot: SelectedSlot = {
    ...base,
    workoutId: lead.workoutId,
    familyId: lead.familyId,
    peldanoLevel: lead.peldanoLevel,
    selectionReason: lead.selectionReason,
  }

  // ── Último tramo del brick: resolver la SEGUNDA pata (carrera por defecto) ─
  // Un slot 'brick' es bici→carrera: además del líder (bici) hay que elegir un
  // main de carrera con la misma zona. Si ambas patas resuelven, poblamos
  // `brickLegs` para que el caller construya la sesión brick real. Si falta
  // catálogo para cualquiera de las dos, degradamos con gracia a mono-disciplina
  // (el slot queda como un slot normal vía `workoutId`), con un warning claro.
  if (slot.session_type === "brick") {
    const secondCode = brickSecondDiscipline(slot.discipline)
    // El líder debe haber resuelto Y la segunda disciplina debe ser distinta.
    if (lead.workoutId != null && secondCode && secondCode !== slot.discipline) {
      const secondLevelN = disciplineLevels.get(secondCode) ?? athleteLevelNFallback
      const secondSlot: SlotProposal = { ...slot, discipline: secondCode }
      const second = resolveWorkoutForSlot(
        secondSlot,
        catalog,
        recentIds,
        secondLevelN,
        allowedZones,
        familyContext,
        isDeload,
        warnings,
      )

      if (second.workoutId != null) {
        leadSlot.brickLegs = [
          {
            disciplineCode: slot.discipline!,
            workoutId: lead.workoutId,
            zoneCode: base.zoneCode,
            plannedDurationSeconds,
          },
          {
            disciplineCode: secondCode,
            workoutId: second.workoutId,
            zoneCode: base.zoneCode,
            plannedDurationSeconds,
          },
        ]
      } else {
        // Falta catálogo para la 2ª pata: el brick degrada a mono-disciplina
        // (solo el líder). No es un fallo — es un aviso.
        warnings.push(
          `brick_degraded_mono:missing_second_leg:${secondCode}:${slot.primary_zone}`,
        )
      }
    } else if (lead.workoutId == null) {
      // El líder tampoco resolvió: ya hay un warning de catalog_miss; el brick
      // simplemente no sale.
      warnings.push(`brick_degraded_mono:missing_lead:${slot.discipline}:${slot.primary_zone}`)
    }
  }

  return leadSlot
}

/**
 * Segunda disciplina de un brick a partir de la líder. Por doctrina del coach,
 * el brick por defecto es bici→carrera; si el líder ya es carrera (config
 * atípica) el segundo es bici. Para cualquier otro líder (p.ej. natación) no
 * hay 2ª pata canónica → null (el brick degrada a mono-disciplina).
 */
function brickSecondDiscipline(lead: DisciplineCode | null): DisciplineCode | null {
  if (lead === "ciclismo") return "carrera"
  if (lead === "carrera") return "ciclismo"
  return null
}

/**
 * Núcleo de selección de UN workout para un slot de UNA disciplina: filtra el
 * catálogo, escala peldaño dentro de la mejor familia (o cae al mejor candidato
 * sin familia). Es la lógica que antes vivía inline en `selectSlot`; extraída
 * para poder resolver las DOS patas de un brick con el mismo criterio.
 *
 * `athleteLevelN` ya viene resuelto por el caller (nivel de la disciplina del
 * slot, con fallback al global).
 */
function resolveWorkoutForSlot(
  slot: SlotProposal,
  catalog: CatalogWorkout[],
  recentIds: Set<number>,
  athleteLevelN: number,
  allowedZones: Set<string>,
  familyContext: FamilyContext,
  isDeload: boolean,
  warnings: string[],
): {
  workoutId: number | null
  familyId: string | null
  peldanoLevel: number | null
  selectionReason: SelectedSlot["selectionReason"]
} {
  const plannedDurationSeconds =
    ((slot.duration_min.min + slot.duration_min.max) / 2) * 60

  // Filtrar candidatos por zona/disciplina/duración/nivel
  const matches = findCatalogMatches(slot, catalog, recentIds, athleteLevelN, allowedZones)

  if (matches.length === 0) {
    warnings.push(`catalog_miss_for_slot:${slot.primary_zone}:${slot.discipline}`)
    return { workoutId: null, familyId: null, peldanoLevel: null, selectionReason: "no_match" }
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
    return { workoutId: null, familyId: null, peldanoLevel: null, selectionReason: "no_match" }
  }

  return {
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
    // Solo la ESPINA del catalogo: las alternativas colgadas (variation_index
    // NULL, migracion 20260804193000) no son candidatas del plan hasta que el
    // coach las promociona. Sin este filtro una colgada entraria disfrazada
    // de peldano 1 por el `?? 1` del mapper de peldanoCandidates.
    .not("variation_index", "is", null)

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

/**
 * Colapsa la meta-fase del motor (6 valores) a la que acepta week-planner (4).
 *
 * ENTRADA EN INGLES: recibe MotorPhase, NO un training_phases.code espanol.
 * Traduce antes con motorPhaseFromTrainingPhaseCode (lib/periodization/phase-map.ts).
 *
 * Record exhaustivo a proposito: anadir una meta-fase debe romper la compilacion,
 * no caer en silencio a "base" (ese fallback silencioso era el bug que hacia que
 * todo mesociclo no-base se planificara como base).
 *
 * taper -> peak aqui (semana reducida de pico: es el PATRON semanal lo que se
 * decide) y no -> race como en fourPhaseFromMotorPhase (que decide el REPARTO
 * de zonas). Son dos doctrinas distintas, no una divergencia.
 *
 * Exportada para poder testear la cadena espanol -> motor -> week-planner.
 */
const WEEK_PLANNER_PHASE_BY_MOTOR_PHASE: Record<MotorPhase, PhaseCode> = {
  base: "base",
  build: "build",
  peak: "peak",
  race: "race",
  taper: "peak",     // taper se mapea a peak (semana reducida)
  recovery: "base",  // recovery se mapea a base (volumen bajo)
}

export function mapToWeekPlannerPhase(phase: MotorPhase): PhaseCode {
  return WEEK_PLANNER_PHASE_BY_MOTOR_PHASE[phase]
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
