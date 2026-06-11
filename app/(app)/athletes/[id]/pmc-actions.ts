"use server"

/**
 * Server actions del Performance Management Chart (PMC) por atleta.
 *
 * Tres acciones:
 *   - recomputePmc(athleteId, [fromDate, toDate]) → recalcula y persiste
 *     snapshots en `athlete_performance_history`.
 *   - fetchPmcRange(athleteId, fromDate, toDate) → lee la serie del histórico.
 *   - upsertActualTss(assignmentId, actualTss, markCompleted?) → setea TSS
 *     real del entrenamiento y dispara recompute.
 *
 * Seguridad: RLS de Supabase ya limita lecturas/escrituras al coach dueño,
 * pero las actions verifican ownership defensivamente antes de tocar nada.
 *
 * V1: gimnasio (discipline_id=4) NO entra en el PMC. Las 3 series son
 * natacion=1, ciclismo=2, carrera=3 + global = suma de las 3.
 */

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { requireUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import {
  computePmcByDiscipline,
  PMC_DISCIPLINES,
  type DisciplineKey,
  type PmcDayInput,
} from "@/lib/planning/pmc"

/* -------------------------------------------------------------------------- */
/* Constantes                                                                  */
/* -------------------------------------------------------------------------- */

/** Ventana default cuando no se especifica rango (90 días hacia atrás). */
const DEFAULT_LOOKBACK_DAYS = 90

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/* -------------------------------------------------------------------------- */
/* Schemas Zod                                                                 */
/* -------------------------------------------------------------------------- */

const RecomputeInput = z.object({
  athleteId: z.string().uuid(),
  fromDate: z.string().regex(ISO_DATE).optional(),
  toDate: z.string().regex(ISO_DATE).optional(),
})

const FetchInput = z.object({
  athleteId: z.string().uuid(),
  fromDate: z.string().regex(ISO_DATE),
  toDate: z.string().regex(ISO_DATE),
})

const UpsertActualInput = z.object({
  assignmentId: z.string().uuid(),
  actualTss: z.number().min(0).max(2000),
  markCompleted: z.boolean().optional().default(true),
})

export type UpsertActualTssInput = z.input<typeof UpsertActualInput>

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export type RecomputeResult =
  | { ok: true; days_computed: number }
  | { ok: false; error: string }

export type UpsertActualResult =
  | { ok: true; pmc_recomputed: boolean }
  | { ok: false; error: string }

export interface PmcDayRow {
  date: string
  discipline_id: number | null
  ctl: number
  atl: number
  tsb: number
  ramp_rate_7d: number | null
}

export interface PmcCurrentSeries {
  ctl: number
  atl: number
  tsb: number
  ramp_rate_7d: number | null
}

export interface PmcRangeOutput {
  days: PmcDayRow[]
  current: {
    global: PmcCurrentSeries
    nat: PmcCurrentSeries
    cic: PmcCurrentSeries
    car: PmcCurrentSeries
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers internos                                                            */
/* -------------------------------------------------------------------------- */

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function emptySeries(): PmcCurrentSeries {
  return { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null }
}

/**
 * Verifica que el atleta pertenece al coach autenticado. Devuelve `null` si
 * el atleta no existe o el coach no es dueño (RLS también lo bloquearía, pero
 * defendemos a nivel de aplicación para mensajes claros).
 */
async function assertCoachOwnsAthlete(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  athleteId: string,
  coachId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from("athletes")
    .select("id, coach_id")
    .eq("id", athleteId)
    .maybeSingle()
  if (error) return { ok: false, error: error.message }
  if (!data) return { ok: false, error: "Atleta no encontrado." }
  if ((data as { coach_id: string }).coach_id !== coachId) {
    return { ok: false, error: "Sin permiso para este atleta." }
  }
  return { ok: true }
}

/* -------------------------------------------------------------------------- */
/* recomputePmc                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Recalcula el PMC del atleta entre `fromDate` y `toDate` (default: últimos
 * 90 días hasta hoy). Pasos:
 *   1. Lee workout_assignments completados con `actual_tss` no nulo en rango.
 *   2. Resuelve la disciplina de cada uno (via workouts.block_id →
 *      workout_blocks.discipline_id).
 *   3. Agrupa por (fecha, discipline_id) — solo nat/cic/car (1,2,3).
 *   4. Llama a `computePmcByDiscipline` (función pura).
 *   5. Upsert en `athlete_performance_history`.
 */
export async function recomputePmc(
  input: z.infer<typeof RecomputeInput>,
): Promise<RecomputeResult> {
  const parsed = RecomputeInput.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Input inválido.",
    }
  }
  const { athleteId } = parsed.data
  const toDate = parsed.data.toDate ?? today()
  const fromDate =
    parsed.data.fromDate ?? addDays(toDate, -DEFAULT_LOOKBACK_DAYS)

  if (fromDate > toDate) {
    return { ok: false, error: "Rango inválido: fromDate > toDate." }
  }

  const user = await requireUser()
  const supabase = await createClient()

  const own = await assertCoachOwnsAthlete(supabase, athleteId, user.id)
  if (!own.ok) return { ok: false, error: own.error }

  // 1. Assignments completed con actual_tss en rango, joined con workouts +
  //    workout_blocks para obtener discipline_id. También necesitamos validar
  //    que el assignment pertenece al atleta vía microcycle → mesocycle →
  //    periodization → athlete_id.
  const { data: assignments, error: assignErr } = await supabase
    .from("workout_assignments")
    .select(
      `id,
       scheduled_date,
       actual_tss,
       completed_at,
       workouts!inner(
         block_id,
         workout_blocks!inner(discipline_id)
       ),
       microcycles!inner(
         mesocycles!inner(
           periodizations!inner(athlete_id)
         )
       )`,
    )
    .gte("scheduled_date", fromDate)
    .lte("scheduled_date", toDate)
    .not("actual_tss", "is", null)
    .not("completed_at", "is", null)

  if (assignErr) {
    console.error("[recomputePmc] assignments error:", assignErr)
    return { ok: false, error: assignErr.message }
  }

  // 2. Filtrar por athlete_id (validación defensiva — RLS también lo hace).
  type AssignRow = {
    id: string
    scheduled_date: string
    actual_tss: number
    workouts:
      | { block_id: number; workout_blocks: { discipline_id: number } }
      | { block_id: number; workout_blocks: { discipline_id: number } }[]
      | null
    microcycles:
      | { mesocycles: { periodizations: { athlete_id: string } } }
      | { mesocycles: { periodizations: { athlete_id: string } } }[]
      | null
  }
  const rows = (assignments ?? []) as unknown as AssignRow[]

  // 3. Construir mapa (fecha → { discipline_id → tss }). Solo nat/cic/car.
  const tssByDay = new Map<
    string,
    Partial<Record<DisciplineKey, number>>
  >()
  for (const r of rows) {
    // PostgREST puede devolver objeto o array según cardinalidad.
    const microWrap = Array.isArray(r.microcycles)
      ? r.microcycles[0]
      : r.microcycles
    const periodWrap = microWrap?.mesocycles
    const periodization = Array.isArray(periodWrap)
      ? periodWrap[0]
      : periodWrap
    const periodEntity = Array.isArray(periodization?.periodizations)
      ? periodization?.periodizations[0]
      : periodization?.periodizations
    if (!periodEntity || periodEntity.athlete_id !== athleteId) continue

    const workout = Array.isArray(r.workouts) ? r.workouts[0] : r.workouts
    if (!workout) continue
    const blockWrap = Array.isArray(workout.workout_blocks)
      ? workout.workout_blocks[0]
      : workout.workout_blocks
    if (!blockWrap) continue
    const did = blockWrap.discipline_id
    // V1: solo nat/cic/car.
    if (did !== 1 && did !== 2 && did !== 3) continue
    const date = r.scheduled_date
    let bag = tssByDay.get(date)
    if (!bag) {
      bag = {}
      tssByDay.set(date, bag)
    }
    bag[did as DisciplineKey] =
      (bag[did as DisciplineKey] ?? 0) + Number(r.actual_tss)
  }

  // 4. Generar TODOS los días del rango (incluso sin actividad — necesario
  //    para que CTL/ATL decaigan correctamente). Si tssByDay no tiene la
  //    fecha, se usan {} (TSS=0).
  const days: PmcDayInput[] = []
  let cursor = fromDate
  while (cursor <= toDate) {
    days.push({
      date: cursor,
      tss_by_discipline: tssByDay.get(cursor) ?? {},
    })
    cursor = addDays(cursor, 1)
  }

  // Si el rango está vacío (caso defensivo), no hay nada que hacer.
  if (days.length === 0) {
    return { ok: true, days_computed: 0 }
  }

  // 5. Cálculo PMC (4 series).
  const snapshots = computePmcByDiscipline({ days })

  // 6. Upsert en athlete_performance_history.
  //    UNIQUE (athlete_id, snapshot_date, discipline_id) — discipline_id
  //    puede ser null para global.
  if (snapshots.length === 0) {
    return { ok: true, days_computed: 0 }
  }

  const rowsToUpsert = snapshots.map((s) => ({
    athlete_id: athleteId,
    snapshot_date: s.date,
    discipline_id: s.discipline_id,
    daily_tss: s.daily_tss,
    ctl: s.ctl,
    atl: s.atl,
    tsb: s.tsb,
    ramp_rate_7d: s.ramp_rate_7d,
    source: "computed",
  }))

  // Importante: el UNIQUE incluye discipline_id NULL. En Postgres, NULL no
  // colisiona con NULL en un UNIQUE estándar; la migración debe usar el
  // pattern `coalesce(discipline_id, -1)` o un parcial. Asumimos eso ya está
  // resuelto en la migración aplicada.
  const { error: upsertErr } = await supabase
    .from("athlete_performance_history")
    .upsert(rowsToUpsert, {
      onConflict: "athlete_id,snapshot_date,discipline_id",
    })
  if (upsertErr) {
    console.error("[recomputePmc] upsert error:", upsertErr)
    return { ok: false, error: upsertErr.message }
  }

  revalidatePath(`/athletes/${athleteId}`, "page")
  revalidatePath(`/athletes/${athleteId}/analysis`, "page")

  return { ok: true, days_computed: days.length }
}

/* -------------------------------------------------------------------------- */
/* fetchPmcRange                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Lee el PMC persistido del atleta entre `fromDate` y `toDate`. Devuelve
 * todos los snapshots + el estado "actual" (último snapshot por serie).
 *
 * Si no hay datos, `current.*` queda en ceros y `days` es [].
 */
export async function fetchPmcRange(
  input: z.infer<typeof FetchInput>,
): Promise<PmcRangeOutput | null> {
  const parsed = FetchInput.safeParse(input)
  if (!parsed.success) return null
  const { athleteId, fromDate, toDate } = parsed.data
  if (fromDate > toDate) return null

  const user = await requireUser()
  const supabase = await createClient()

  const own = await assertCoachOwnsAthlete(supabase, athleteId, user.id)
  if (!own.ok) return null

  const { data, error } = await supabase
    .from("athlete_performance_history")
    .select(
      "snapshot_date, discipline_id, daily_tss, ctl, atl, tsb, ramp_rate_7d",
    )
    .eq("athlete_id", athleteId)
    .gte("snapshot_date", fromDate)
    .lte("snapshot_date", toDate)
    .order("snapshot_date", { ascending: true })

  if (error) {
    console.error("[fetchPmcRange] error:", error)
    return null
  }

  type Row = {
    snapshot_date: string
    discipline_id: number | null
    daily_tss: number
    ctl: number
    atl: number
    tsb: number
    ramp_rate_7d: number | null
  }
  const rows = (data ?? []) as Row[]

  const days: PmcDayRow[] = rows.map((r) => ({
    date: r.snapshot_date,
    discipline_id: r.discipline_id,
    ctl: Number(r.ctl),
    atl: Number(r.atl),
    tsb: Number(r.tsb),
    ramp_rate_7d:
      r.ramp_rate_7d !== null ? Number(r.ramp_rate_7d) : null,
  }))

  // Último snapshot por serie = "current".
  const current: PmcRangeOutput["current"] = {
    global: emptySeries(),
    nat: emptySeries(),
    cic: emptySeries(),
    car: emptySeries(),
  }
  const keyMap: Record<number, keyof PmcRangeOutput["current"]> = {
    1: "nat",
    2: "cic",
    3: "car",
  }
  for (const r of days) {
    const key =
      r.discipline_id === null
        ? ("global" as const)
        : keyMap[r.discipline_id]
    if (!key) continue
    current[key] = {
      ctl: r.ctl,
      atl: r.atl,
      tsb: r.tsb,
      ramp_rate_7d: r.ramp_rate_7d,
    }
  }
  // Touching PMC_DISCIPLINES to silence unused-export warnings in case the
  // module shrinks. Defensive.
  void PMC_DISCIPLINES

  return { days, current }
}

/* -------------------------------------------------------------------------- */
/* upsertActualTss                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Setea `actual_tss` (y opcionalmente `completed_at = now()`) en un
 * workout_assignment. Después dispara `recomputePmc` desde la fecha de ese
 * assignment hasta hoy (mínimo 90 días hacia atrás para tener contexto EWMA).
 */
export async function upsertActualTss(
  input: UpsertActualTssInput,
): Promise<UpsertActualResult> {
  const parsed = UpsertActualInput.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Input inválido.",
    }
  }
  const { assignmentId, actualTss, markCompleted } = parsed.data

  const user = await requireUser()
  const supabase = await createClient()

  // 1. Cargar assignment + atleta a través de los joins.
  const { data: assign, error: assignErr } = await supabase
    .from("workout_assignments")
    .select(
      `id,
       scheduled_date,
       microcycles!inner(
         mesocycles!inner(
           periodizations!inner(athlete_id)
         )
       )`,
    )
    .eq("id", assignmentId)
    .maybeSingle()

  if (assignErr) return { ok: false, error: assignErr.message }
  if (!assign) return { ok: false, error: "Assignment no encontrado." }

  type AssignRow = {
    id: string
    scheduled_date: string
    microcycles:
      | { mesocycles: { periodizations: { athlete_id: string } } }
      | { mesocycles: { periodizations: { athlete_id: string } } }[]
      | null
  }
  const a = assign as unknown as AssignRow
  const microWrap = Array.isArray(a.microcycles)
    ? a.microcycles[0]
    : a.microcycles
  const mesoWrap = microWrap?.mesocycles
  const meso = Array.isArray(mesoWrap) ? mesoWrap[0] : mesoWrap
  const periodWrap = meso?.periodizations
  const period = Array.isArray(periodWrap) ? periodWrap[0] : periodWrap
  const athleteId = period?.athlete_id
  if (!athleteId) {
    return { ok: false, error: "No se pudo resolver el atleta." }
  }

  // 2. Verificar coach ownership.
  const own = await assertCoachOwnsAthlete(supabase, athleteId, user.id)
  if (!own.ok) return { ok: false, error: own.error }

  // 3. Update actual_tss + (opcional) completed_at.
  const update: { actual_tss: number; completed_at?: string } = {
    actual_tss: actualTss,
  }
  if (markCompleted) {
    update.completed_at = new Date().toISOString()
  }

  const { error: updErr } = await supabase
    .from("workout_assignments")
    .update(update)
    .eq("id", assignmentId)

  if (updErr) {
    console.error("[upsertActualTss] update error:", updErr)
    return { ok: false, error: updErr.message }
  }

  // 4. Recompute desde la fecha del assignment hasta hoy (con lookback 90d
  //    para tener historia EWMA suficiente).
  let pmcRecomputed = false
  if (markCompleted) {
    const todayIso = today()
    const fromDate = addDays(a.scheduled_date, -DEFAULT_LOOKBACK_DAYS)
    const res = await recomputePmc({
      athleteId,
      fromDate,
      toDate: todayIso,
    })
    pmcRecomputed = res.ok
  }

  revalidatePath(`/athletes/${athleteId}`, "page")
  revalidatePath(`/athletes/${athleteId}/analysis`, "page")

  return { ok: true, pmc_recomputed: pmcRecomputed }
}
