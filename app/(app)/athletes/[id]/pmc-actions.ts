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
import { sportToDiscipline } from "@/lib/strava/discipline"
import { CTL_WARMUP_DAYS } from "@/lib/strava/metrics"
import { resolveStartCtl } from "@/lib/periodization/coach-metrics"
import {
  computePmcByDiscipline,
  MIN_DIAS_CON_CARGA_PARA_VEREDICTO,
  PMC_DISCIPLINES,
  type DisciplineKey,
  type PmcDayInput,
} from "@/lib/planning/pmc"

/* -------------------------------------------------------------------------- */
/* Constantes                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Ventana default cuando no se especifica rango (90 días hacia atrás).
 *
 * Es la ventana que se PERSISTE y se pinta, no la que calienta la EWMA: el
 * arranque va aparte y vale `CTL_WARMUP_DAYS`. Ver la nota de `recomputePmc`.
 */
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
  /**
   * TSS real corregido a mano, o `null` para QUITAR la corrección.
   *
   * El `null` no es un adorno: sin él no había forma de deshacer nada. El
   * panel mandaba `Number("")` → `0`, así que vaciar el campo GUARDABA un
   * `actual_tss = 0` y además marcaba la sesión como completada — una
   * corrección que dice «esta sesión costó cero» y que solo se podía revertir
   * por SQL. Y un 0 no es inocente aguas abajo: entra en el PMC como un día
   * con carga 0 que DESCARTA la actividad de Strava emparejada (paso 2 de
   * `recomputePmc`), así que borra medición real.
   */
  actualTss: z.number().min(0).max(2000).nullable(),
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

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Tope duro de filas por respuesta de PostgREST. `.limit()` NO lo levanta. */
const PAGINA_POSTGREST = 1000

/**
 * Lee TODAS las filas de una consulta, no las primeras mil.
 *
 * PostgREST corta en 1.000 filas **sin avisar**: devuelve `error: null` y una
 * página corta. Aquí eso no daría un error, daría un CTL bajo — que es
 * justamente el defecto que el arranque largo viene a arreglar, reaparecido
 * por otra puerta. Con la ventana vieja (90 d) no llegaba a saltar; con el
 * arranque de `CTL_WARMUP_DAYS` la consulta abarca 270 días, y la de
 * assignments además NO filtra por atleta en el servidor (lo hace en JS más
 * abajo), así que barre los de todo el roster del coach.
 *
 * Se contrasta con el `count` exacto para que una lectura incompleta se vea en
 * los logs en vez de pasar por buena.
 */
async function leerTodas<T>(
  etiqueta: string,
  consulta: (desde: number, hasta: number) => PromiseLike<{
    data: unknown[] | null
    error: { message: string } | null
    count?: number | null
  }>,
): Promise<{ filas: T[]; error: string | null }> {
  const filas: T[] = []
  let desde = 0
  let totalEsperado: number | null = null
  for (;;) {
    const { data, error, count } = await consulta(
      desde,
      desde + PAGINA_POSTGREST - 1,
    )
    if (error) return { filas, error: error.message }
    // Sólo se guarda si el servidor devolvió recuento de verdad: `null` o
    // ausente significa "no lo sé", y compararlo contra cero inventaría una
    // alarma.
    if (totalEsperado == null && typeof count === "number") totalEsperado = count
    filas.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGINA_POSTGREST) break
    desde += PAGINA_POSTGREST
  }
  if (totalEsperado != null && filas.length !== totalEsperado) {
    console.error(
      `[recomputePmc] ${etiqueta}: lectura incompleta, ${filas.length} de ${totalEsperado} filas`,
    )
  }
  return { filas, error: null }
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z")
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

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
/* recomputePmc                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Recalcula el PMC del atleta entre `fromDate` y `toDate` (default: últimos
 * 90 días hasta hoy).
 *
 * DOS FUENTES de TSS, no una:
 *   A. `strava_activities.tss` — lo MEDIDO por el reloj. Es la fuente que hoy
 *      tiene datos: el `actual_tss` de los assignments está vacío en todo el
 *      producto porque nadie ha marcado nunca una sesión como completada.
 *      Cablear solo la fuente B daría cuatro curvas planas a cero.
 *   B. `workout_assignments.actual_tss` con `actual_tss_source = 'coach'`
 *      (completados) — la CORRECCIÓN A MANO del entrenador vía
 *      `upsertActualTss`. Manda sobre A: si un assignment corregido tiene una
 *      actividad de Strava emparejada, esa actividad se descarta para no contar
 *      la misma sesión dos veces. El `actual_tss` que pone el EMPAREJADO
 *      (`actual_tss_source = 'strava'`, migración 20261011110100) NO es una
 *      corrección: es la copia del TSS de sus actividades, que ya cuentan por A
 *      en su fecha real.
 *
 * Pasos: leer B → leer A (descartando las emparejadas con B) → agrupar por
 * (fecha, discipline_id) solo nat/cic/car → `computePmcByDiscipline` →
 * persistir en `athlete_performance_history`.
 *
 * ── EL ARRANQUE NO ES LA VENTANA (2026-09-11) ───────────────────────────────
 * `computePmcByDiscipline` empieza sus cuatro EWMA en `ctl = 0` en el primer
 * día que se le pase. Como el CTL tiene tau = 42 d, ese cero tarda en
 * olvidarse: el primer día del rango sale frío y arrastra a todos los demás.
 * **El 42 del CTL es su tau, no su ventana** — el CTL no es «la carga de las
 * últimas seis semanas», es un promedio exponencial de TODO lo hecho.
 *
 * Esto calculaba y persistía el MISMO rango, y con el default de 90 días eso
 * dejaba el CTL en el **88,7%** de lo que vale. Medido con el `computePMC`
 * real (`scripts/_tmp-verif-ctl.ts`): con carga constante de 30 TSS/día sale
 * 19,1 pidiendo 42 días, 22,9 con 60, 26,6 con 90 y 29,6 con 180 — o sea el
 * `1 − e^(−n/42)` de libro, clavado.
 *
 * Y no era cosmético: el último día de la serie global se escribe en
 * `athletes.current_ctl`, que es **lo que lee el motor** para calcular la
 * rampa hasta la carrera. Un CTL un 11% bajo pide más rampa de la que toca.
 *
 * Ahora son DOS rangos, porque son dos preguntas:
 *   · `[calientaDesde, toDate]` — lo que se CALCULA. Arranca `CTL_WARMUP_DAYS`
 *     antes, para que al llegar a `fromDate` la EWMA ya esté convergida (1,3%
 *     de residuo a 180 d; ver la nota de `CTL_WARMUP_DAYS`).
 *   · `[fromDate, toDate]` — lo que se PERSISTE y se pinta. No cambia, y por
 *     eso `days_computed` sigue contando los días del rango PEDIDO.
 *
 * De propina, el `ramp_rate_7d` del primer día del rango deja de medir el
 * calentamiento de la EWMA y pasa a medir al atleta.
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

  /** Desde dónde se CALCULA — no desde dónde se persiste. Ver el docblock. */
  const calientaDesde = addDays(fromDate, -CTL_WARMUP_DAYS)

  const user = await requireUser()
  const supabase = await createClient()

  const own = await assertCoachOwnsAthlete(supabase, athleteId, user.id)
  if (!own.ok) return { ok: false, error: own.error }

  // 1. Assignments completed con actual_tss en rango, joined con workouts +
  //    workout_blocks para obtener discipline_id. También necesitamos validar
  //    que el assignment pertenece al atleta vía microcycle → mesocycle →
  //    periodization → athlete_id.
  const { filas: assignments, error: assignErr } = await leerTodas<unknown>(
    "assignments",
    (desde, hasta) =>
      supabase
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
          { count: "exact" },
        )
        .gte("scheduled_date", calientaDesde)
        .lte("scheduled_date", toDate)
        .not("actual_tss", "is", null)
        .not("completed_at", "is", null)
        .eq("actual_tss_source", "coach")
        .range(desde, hasta),
  )

  if (assignErr) {
    console.error("[recomputePmc] assignments error:", assignErr)
    return { ok: false, error: assignErr }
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
  /** Assignments con TSS corregido a mano — su Strava emparejado se descarta. */
  const correctedAssignmentIds = new Set<string>()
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
    correctedAssignmentIds.add(r.id)
  }

  // 3-bis. Fuente A: TSS medido por Strava. Se sabe la disciplina por
  //        `sport_type`, y se descartan las actividades ya emparejadas con un
  //        assignment corregido a mano (la corrección del entrenador manda).
  const { filas: activities, error: actErr } = await leerTodas<unknown>(
    "strava",
    (desde, hasta) =>
      supabase
        .from("strava_activities")
        .select("start_date_local, sport_type, tss, matched_assignment_id", {
          count: "exact",
        })
        .eq("athlete_id", athleteId)
        .gte("start_date_local", `${calientaDesde}T00:00:00Z`)
        .lte("start_date_local", `${toDate}T23:59:59.999Z`)
        .not("tss", "is", null)
        .range(desde, hasta),
  )

  if (actErr) {
    console.error("[recomputePmc] strava error:", actErr)
    return { ok: false, error: actErr }
  }

  type ActRow = {
    start_date_local: string
    sport_type: string | null
    tss: number | null
    matched_assignment_id: string | null
  }
  const DISCIPLINE_ID: Record<string, DisciplineKey> = {
    natacion: 1,
    ciclismo: 2,
    carrera: 3,
  }
  for (const act of (activities ?? []) as ActRow[]) {
    if (
      act.matched_assignment_id &&
      correctedAssignmentIds.has(act.matched_assignment_id)
    ) {
      continue
    }
    const tss = Number(act.tss)
    if (!Number.isFinite(tss) || tss <= 0) continue
    const code = sportToDiscipline(act.sport_type)
    if (!code) continue
    const did = DISCIPLINE_ID[code]
    if (!did) continue
    const date = act.start_date_local.slice(0, 10)
    let bag = tssByDay.get(date)
    if (!bag) {
      bag = {}
      tssByDay.set(date, bag)
    }
    bag[did] = (bag[did] ?? 0) + tss
  }

  // 4. Generar TODOS los días (incluso sin actividad — necesario para que
  //    CTL/ATL decaigan correctamente). Si tssByDay no tiene la fecha, se usan
  //    {} (TSS=0). Arranca en `calientaDesde`, no en `fromDate`: los días de
  //    más son el calentamiento de la EWMA y NO se persisten.
  const days: PmcDayInput[] = []
  let cursor = calientaDesde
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

  // 5. Cálculo PMC (4 series) sobre TODO, calentamiento incluido…
  const calculados = computePmcByDiscipline({ days })

  // …y a partir de aquí sólo cuenta el rango pedido: los días anteriores a
  // `fromDate` existían para que la EWMA llegase caliente, no para pintarse.
  const snapshots = calculados.filter((s) => s.date >= fromDate)
  /** Días del rango PEDIDO — lo que el llamante cree haber recalculado. */
  const diasPersistidos = days.filter((d) => d.date >= fromDate).length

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

  // El UNIQUE de la tabla es `btree (athlete_id, snapshot_date, discipline_id)`
  // —índice estándar sobre una columna NULLABLE—. En Postgres NULL nunca
  // colisiona con NULL, así que un `upsert` con ese `onConflict` NO deduplica
  // la serie global (discipline_id IS NULL): cada recálculo insertaría un
  // duplicado más y la lectura devolvería la serie global repetida N veces.
  // Comprobado contra la base real: no existe ningún índice con
  // `coalesce(discipline_id, -1)` ni parcial que lo arregle.
  // Por eso borramos el rango y reinsertamos, que es correcto para las cuatro
  // series y no depende de un índice que no está.
  const { error: delErr } = await supabase
    .from("athlete_performance_history")
    .delete()
    .eq("athlete_id", athleteId)
    .gte("snapshot_date", fromDate)
    .lte("snapshot_date", toDate)
  if (delErr) {
    console.error("[recomputePmc] delete error:", delErr)
    return { ok: false, error: delErr.message }
  }

  const { error: insertErr } = await supabase
    .from("athlete_performance_history")
    .insert(rowsToUpsert)
  if (insertErr) {
    console.error("[recomputePmc] insert error:", insertErr)
    return { ok: false, error: insertErr.message }
  }

  // 7. EL CTL DE PARTIDA DEL PLAN, cerrado aquí y no en otro sitio.
  //
  //    El aviso «CTL de partida desconocido» se lee en las SEIS pestañas de
  //    cada plan (`ctlUnknownWarning`, lib/periodization/plan-warnings.ts) y
  //    manda al coach a ESTA pantalla. Pero el motor lee `athletes.current_ctl`,
  //    no esta serie: sin este paso el coach podía recalcular el PMC entero y
  //    el plan seguiría diciéndole que no hay CTL, que es un callejón sin
  //    salida peor que el anterior porque parece que sí hiciste algo.
  //
  //    Solo la serie GLOBAL (`discipline_id === null`) y solo su último día:
  //    es la definición de "CTL actual".
  //
  //    ── POR QUÉ NO BASTA CON «> 0» (2026-09-21) ────────────────────────────
  //    Esto escribía cualquier número positivo, por la MISMA razón que
  //    `resolveAthleteCtl` se niega a persistir un cero: un 0 es
  //    indistinguible de "no hay dato". Correcto e insuficiente. Un tester
  //    corrigió UNA sesión (TSS 52) de un atleta sin historial y aquí se
  //    persistió **0,254174**: igual de falso que el cero, pero además APAGA
  //    el aviso `ctl_desconocido` y ABRE la compuerta de la proyección. La
  //    Foto pasó de 24 semanas vacías a publicar `TSB −81,6 · −116,5 · −134,2`
  //    y `RAMP +27,7 · +29,4 · +26,1` — literalmente los números que el aviso
  //    dice estar evitando. El itinerario del aviso producía lo que el aviso
  //    prometía evitar.
  //
  //    La compuerta es la MISMA función que leen los consumidores
  //    (`resolveStartCtl`), y el criterio el MISMO que ya usa la tarjeta del
  //    PMC por disciplina para negarse a dar un veredicto de frescura:
  //    `MIN_DIAS_CON_CARGA_PARA_VEREDICTO` días con carga. No hay un cuarto
  //    umbral, ni un suelo sobre el valor (el valor no dice de cuántos días
  //    sale: 0,25 puede ser un hilo o un atleta que apenas entrena).
  //
  //    Los días se cuentan sobre la serie CALCULADA (calentamiento incluido),
  //    no sobre la persistida: el calentamiento también alimentó la EWMA, así
  //    que es la evidencia real detrás del número — y así un recálculo de
  //    rango estrecho no puede borrar el CTL de un atleta que sí entrena.
  //
  //    Y cuando NO llega, se escribe NULL en vez de dejar lo que hubiera: la
  //    columna es la invariante de la que se fían todos los lectores («o NULL,
  //    o un ancla respaldada»), y dejar ahí un valor viejo la rompería igual.
  //
  //    No es fatal: si el UPDATE falla, el PMC ya está escrito y la pantalla de
  //    carga es correcta; se registra y se sigue.
  const globales = calculados.filter((s) => s.discipline_id == null)
  const diasConCarga = globales.filter((s) => s.daily_tss > 0).length
  const ultimoGlobal = snapshots
    .filter((s) => s.discipline_id == null)
    .reduce<(typeof snapshots)[number] | null>(
      (acc, s) => (acc == null || s.date > acc.date ? s : acc),
      null,
    )
  if (ultimoGlobal != null) {
    const ancla = resolveStartCtl(ultimoGlobal.ctl, { diasConCarga })
    if (!ancla.known) {
      console.warn(
        `[recomputePmc] atleta ${athleteId}: CTL ${ultimoGlobal.ctl} con ${diasConCarga} días de carga (mínimo ${MIN_DIAS_CON_CARGA_PARA_VEREDICTO}) — no ancla ninguna proyección, se deja current_ctl en NULL (${ancla.reason})`,
      )
    }
    const { error: ctlErr } = await supabase
      .from("athletes")
      .update({ current_ctl: ancla.known ? ancla.ctl : null })
      .eq("id", athleteId)
    if (ctlErr) {
      console.error("[recomputePmc] no se pudo refrescar athletes.current_ctl:", ctlErr)
    }
  }

  revalidatePath(`/athletes/${athleteId}`, "page")
  revalidatePath(`/athletes/${athleteId}/analysis`, "page")

  return { ok: true, days_computed: diasPersistidos }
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
    daily_tss: Number(r.daily_tss ?? 0),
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
  // Touching PMC_DISCIPLINES to silence unused-export warnings in case the
  // module shrinks. Defensive.
  void PMC_DISCIPLINES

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
  /** De dónde sale `actual_tss`: corrección del entrenador o copia de Strava. */
  actual_tss_source: "coach" | "strava" | null
  completed: boolean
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
      actual_tss_source:
        r.actual_tss_source === "coach" || r.actual_tss_source === "strava"
          ? r.actual_tss_source
          : null,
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
 * `workout_assignments_hecho_coherente`, migración 20261011110100). Después
 * dispara `recomputePmc` desde la fecha de ese assignment hasta hoy.
 *
 * «Hecho» es UNA cosa: status y completed_at van juntos. Antes esto ponía solo
 * `completed_at` y la app del atleta solo `status`: el PMC no veía lo que el
 * atleta marcaba y el cumplimiento no veía lo que corregía el entrenador.
 *
 * ── Y LA DESHACE: `actualTss: null` QUITA la corrección (2026-09-21) ────────
 * Quitar devuelve el TSS a lo que diga Strava (si la sesión tiene una
 * actividad emparejada, el trigger vuelve a poner su TSS; si no, queda
 * vacío). El «hecho» solo se deshace si lo había puesto el ENTRENADOR
 * (`completed_by = 'coach'`): si lo marcó el atleta o lo emparejó Strava, la
 * sesión sigue hecha —quitar una corrección de carga no dice que no se
 * entrenara—. Y SIEMPRE recalcula el PMC.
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

  // 4. Recompute desde la fecha del assignment hasta hoy (con lookback 90d
  //    para tener historia EWMA suficiente). Al QUITAR se recalcula siempre:
  //    dejar la serie con la corrección retirada sería peor que no quitarla.
  let pmcRecomputed = false
  if (markCompleted || quitar) {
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
