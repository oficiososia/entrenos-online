"use server"

/**
 * Server actions del Performance Management Chart (PMC) por atleta.
 *
 *   - fetchPmcRange(athleteId, fromDate, toDate) → las cuatro series del PMC
 *     (global + natación, ciclismo, carrera) en el rango, CALCULADAS AL VUELO.
 *   - fetchAssignmentsParaTss(...) → las sesiones del rango con su TSS.
 *   - upsertActualTss(assignmentId, actualTss, markCompleted?) → corrige a
 *     mano el TSS real de una sesión.
 *
 * ── EL PMC YA NO SE GUARDA (2026-10-11) ─────────────────────────────────────
 * El CTL es un DERIVADO de la carga, y guardarlo lo congeló: `recomputePmc`
 * persistía la serie en `athlete_performance_history` y el CTL del último día
 * en `athletes.current_ctl`, solo cuando alguien pulsaba «Recalcular PMC». La
 * última vez fue el 29-ago; seis semanas después el motor seguía leyendo ese
 * número como «el CTL de hoy», y la app del atleta calculaba otro al vuelo.
 * Ahora las cuatro series salen de `getAthletePmcCompleto`
 * (`lib/strava/metrics-sql.ts`, el MISMO fichero en las dos apps): misma
 * carga, misma EWMA, mismo arranque. No hay nada que recalcular a mano.
 *
 * Seguridad: RLS de Supabase ya limita lecturas/escrituras al coach dueño,
 * pero las actions verifican ownership defensivamente antes de tocar nada.
 *
 * V1: gimnasio (discipline_id=4) NO entra en el PMC.
 */

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { requireUser } from "@/lib/auth"
import { createClient } from "@/lib/supabase/server"
import { getAthletePmcCompleto } from "@/lib/strava/metrics-sql"
import type { PmcPoint } from "@/lib/strava/metrics"

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/* -------------------------------------------------------------------------- */
/* Schemas Zod                                                                 */
/* -------------------------------------------------------------------------- */

const FetchInput = z.object({
  athleteId: z.string().uuid(),
  fromDate: z.string().regex(ISO_DATE),
  toDate: z.string().regex(ISO_DATE),
})

const UpsertActualInput = z.object({
  assignmentId: z.string().uuid(),
  /**
   * TSS real corregido a mano, o `null` para QUITAR la corrección.
   *
   * El `null` no es un adorno: sin él no había forma de deshacer nada. El
   * panel mandaba `Number("")` → `0`, así que vaciar el campo GUARDABA un
   * `actual_tss = 0` y además marcaba la sesión como completada — una
   * corrección que dice «esta sesión costó cero» y que solo se podía revertir
   * por SQL. Y un 0 no es inocente aguas abajo: entra en el PMC como un día
   * con carga 0 que DESCARTA la actividad de Strava emparejada (la corrección
   * manda, `cargaDiaria`), así que borra medición real.
   */
  actualTss: z.number().min(0).max(2000).nullable(),
  markCompleted: z.boolean().optional().default(true),
})

export type UpsertActualTssInput = z.input<typeof UpsertActualInput>

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export type UpsertActualResult =
  | { ok: true }
  | { ok: false; error: string }

export interface PmcDayRow {
  date: string
  discipline_id: number | null
  /** TSS de ese día en esa serie. El `select` ya lo traía y se descartaba. */
  daily_tss: number
  ctl: number
  atl: number
  tsb: number
  ramp_rate_7d: number | null
}

/**
 * Cobertura real de una serie en el rango. Sin esto la pantalla no puede
 * distinguir «descansado» de «no hay datos»: ambas cosas dan TSB≈0 y una
 * línea plana. Una disciplina sin sesiones NO está fresca, está sin medir.
 */
export interface PmcCoverage {
  /** Días del rango con TSS > 0 en esa serie. */
  dias_con_carga: number
  /** Suma de TSS del rango en esa serie. */
  tss_total: number
  /** Días que abarca el rango consultado. */
  dias_rango: number
  /** Fecha del último día con carga, o null si nunca hubo. */
  ultimo_dia_con_carga: string | null
}

export interface PmcCurrentSeries {
  ctl: number
  atl: number
  tsb: number
  ramp_rate_7d: number | null
}

export type PmcSeriesKey = "global" | "nat" | "cic" | "car"

export interface PmcRangeOutput {
  days: PmcDayRow[]
  current: Record<PmcSeriesKey, PmcCurrentSeries>
  /** Cuánta materia prima real hay detrás de cada serie. */
  coverage: Record<PmcSeriesKey, PmcCoverage>
}

/* -------------------------------------------------------------------------- */
/* Helpers internos                                                            */
/* -------------------------------------------------------------------------- */

function emptySeries(): PmcCurrentSeries {
  return { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null }
}

function emptyCoverage(): PmcCoverage {
  return {
    dias_con_carga: 0,
    tss_total: 0,
    dias_rango: 0,
    ultimo_dia_con_carga: null,
  }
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
/* fetchPmcRange                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Las cuatro series del PMC del atleta entre `fromDate` y `toDate`,
 * calculadas al vuelo (ver la cabecera), más el estado "actual" (último día
 * del rango por serie) y la cobertura. `null` si no se ha podido leer la carga.
 *
 * `ramp_rate_7d` = CTL del día − CTL de siete días antes, sobre la serie
 * entera (el arranque está muy por detrás de cualquier rango de un año).
 * `tsb` = CTL − ATL del mismo día, la convención de `computePMC`: la misma
 * cifra que ve el atleta en su app.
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

  const pmc = await getAthletePmcCompleto(supabase, athleteId)
  if (!pmc) return null

  const series: Array<[number | null, PmcPoint[]]> = [
    [null, pmc.global],
    [1, pmc.porDisciplina[1]],
    [2, pmc.porDisciplina[2]],
    [3, pmc.porDisciplina[3]],
  ]
  const days: PmcDayRow[] = []
  for (const [disciplineId, puntos] of series) {
    puntos.forEach((p, i) => {
      if (p.date < fromDate || p.date > toDate) return
      days.push({
        date: p.date,
        discipline_id: disciplineId,
        daily_tss: p.tss,
        ctl: p.ctl,
        atl: p.atl,
        tsb: p.tsb,
        ramp_rate_7d:
          i >= 7 ? Math.round((p.ctl - puntos[i - 7].ctl) * 10) / 10 : null,
      })
    })
  }
  days.sort((a, b) => a.date.localeCompare(b.date))

  // Último snapshot por serie = "current".
  const current: PmcRangeOutput["current"] = {
    global: emptySeries(),
    nat: emptySeries(),
    cic: emptySeries(),
    car: emptySeries(),
  }
  const coverage: PmcRangeOutput["coverage"] = {
    global: emptyCoverage(),
    nat: emptyCoverage(),
    cic: emptyCoverage(),
    car: emptyCoverage(),
  }
  const keyMap: Record<number, PmcSeriesKey> = {
    1: "nat",
    2: "cic",
    3: "car",
  }
  const diasRango = new Set(days.map((d) => d.date)).size
  for (const k of ["global", "nat", "cic", "car"] as const) {
    coverage[k].dias_rango = diasRango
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
    if (r.daily_tss > 0) {
      coverage[key].dias_con_carga += 1
      coverage[key].tss_total += r.daily_tss
      coverage[key].ultimo_dia_con_carga = r.date
    }
  }
  for (const k of ["global", "nat", "cic", "car"] as const) {
    coverage[k].tss_total = Math.round(coverage[k].tss_total)
  }

  return { days, current, coverage }
}

/* -------------------------------------------------------------------------- */
/* fetchAssignmentsParaTss                                                     */
/* -------------------------------------------------------------------------- */

export interface AssignmentTssRow {
  id: string
  scheduled_date: string
  discipline_id: number | null
  planned_tss: number | null
  actual_tss: number | null
  /**
   * De dónde sale `actual_tss`: corrección del entrenador, o la suma de sus
   * actividades emparejadas (de Strava o de intervals.icu).
   */
  actual_tss_source: "coach" | "actividad" | null
  completed: boolean
}

/**
 * El origen del TSS real en el vocabulario del código. La base lo guardaba
 * como 'strava' hasta la migración 20261013100100, que lo renombra a
 * 'actividad' (puede venir de intervals.icu): se aceptan los dos.
 */
function origenDelTss(v: string | null): AssignmentTssRow["actual_tss_source"] {
  if (v === "coach") return "coach"
  if (v === "actividad" || v === "strava") return "actividad"
  return null
}

/**
 * Sesiones planificadas del atleta en el rango, con su TSS planificado y el
 * real (si el entrenador ya lo corrigió). Alimenta la entrada de
 * `upsertActualTss`: sin esta lista el entrenador no tiene desde dónde
 * corregir nada.
 */
export async function fetchAssignmentsParaTss(
  input: z.infer<typeof FetchInput>,
): Promise<AssignmentTssRow[]> {
  const parsed = FetchInput.safeParse(input)
  if (!parsed.success) return []
  const { athleteId, fromDate, toDate } = parsed.data

  const user = await requireUser()
  const supabase = await createClient()

  const own = await assertCoachOwnsAthlete(supabase, athleteId, user.id)
  if (!own.ok) return []

  const { data, error } = await supabase
    .from("workout_assignments")
    .select(
      `id, scheduled_date, planned_tss, actual_tss, actual_tss_source, completed_at,
       workouts(workout_blocks(discipline_id)),
       microcycles!inner(
         mesocycles!inner(periodizations!inner(athlete_id))
       )`,
    )
    .eq("microcycles.mesocycles.periodizations.athlete_id", athleteId)
    .gte("scheduled_date", fromDate)
    .lte("scheduled_date", toDate)
    .order("scheduled_date", { ascending: false })
    .limit(60)

  if (error) {
    console.error("[fetchAssignmentsParaTss] error:", error)
    return []
  }

  type Row = {
    id: string
    scheduled_date: string
    planned_tss: number | null
    actual_tss: number | null
    actual_tss_source: string | null
    completed_at: string | null
    workouts:
      | { workout_blocks: { discipline_id: number } | { discipline_id: number }[] | null }
      | { workout_blocks: { discipline_id: number } | { discipline_id: number }[] | null }[]
      | null
  }

  return ((data ?? []) as unknown as Row[]).map((r) => {
    const w = Array.isArray(r.workouts) ? r.workouts[0] : r.workouts
    const blockWrap = w?.workout_blocks
    const block = Array.isArray(blockWrap) ? blockWrap[0] : blockWrap
    return {
      id: r.id,
      scheduled_date: r.scheduled_date,
      discipline_id: block?.discipline_id ?? null,
      planned_tss: r.planned_tss !== null ? Number(r.planned_tss) : null,
      actual_tss: r.actual_tss !== null ? Number(r.actual_tss) : null,
      actual_tss_source: origenDelTss(r.actual_tss_source),
      completed: r.completed_at !== null,
    }
  })
}

/* -------------------------------------------------------------------------- */
/* upsertActualTss                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Corrige a mano el TSS real de un workout_assignment (`actual_tss`, con
 * `actual_tss_source = 'coach'`) y, si se pide, lo da por HECHO
 * (`status = 'completed'`; `completed_at` lo pone el trigger
 * `workout_assignments_hecho_coherente`, migración 20261011110100). El PMC
 * lo recoge solo: se calcula al vuelo en cada lectura.
 *
 * «Hecho» es UNA cosa: status y completed_at van juntos. Antes esto ponía solo
 * `completed_at` y la app del atleta solo `status`: el PMC no veía lo que el
 * atleta marcaba y el cumplimiento no veía lo que corregía el entrenador.
 *
 * ── Y LA DESHACE: `actualTss: null` QUITA la corrección (2026-09-21) ────────
 * Quitar devuelve el TSS al de sus actividades (si la sesión tiene alguna
 * emparejada, de Strava o de intervals.icu, el trigger vuelve a poner su TSS;
 * si no, queda vacío). El «hecho» solo se deshace si lo había puesto el
 * ENTRENADOR (`completed_by = 'coach'`): si lo marcó el atleta o lo emparejó una actividad, la
 * sesión sigue hecha —quitar una corrección de carga no dice que no se
 * entrenara—.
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
       status,
       completed_by,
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
    status: string
    completed_by: string | null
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

  // 3. Update actual_tss (+ su origen) y, si toca, el «hecho».
  const quitar = actualTss === null
  const update: {
    actual_tss: number | null
    actual_tss_source: "coach" | null
    status?: "completed" | "planned"
  } = {
    actual_tss: actualTss,
    actual_tss_source: quitar ? null : "coach",
  }
  if (quitar) {
    if (a.status === "completed" && a.completed_by === "coach") {
      update.status = "planned"
    }
  } else if (markCompleted && a.status !== "completed") {
    update.status = "completed"
  }

  const { error: updErr } = await supabase
    .from("workout_assignments")
    .update(update)
    .eq("id", assignmentId)

  if (updErr) {
    console.error("[upsertActualTss] update error:", updErr)
    return { ok: false, error: updErr.message }
  }

  revalidatePath(`/athletes/${athleteId}`, "page")
  revalidatePath(`/athletes/${athleteId}/analysis`, "page")

  return { ok: true }
}
