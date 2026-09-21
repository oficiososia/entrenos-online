/**
 * PMC (Performance Management Chart) — función pura multi-zona.
 *
 * Calcula 4 series temporales independientes:
 *   - 3 por disciplina (natacion=1, ciclismo=2, carrera=3)
 *   - 1 global = suma de las 3 disciplinas (proxy de carga total aeróbica)
 *
 * Gimnasio (discipline_id=4) NO se incluye en PMC porque no contribuye a la
 * fitness aeróbica EWMA de la misma forma — quedaría fuera del modelo
 * Friel/Coggan.
 *
 * Fórmulas (Friel/Coggan):
 *   CTL[d] = CTL[d-1] + (TSS[d] - CTL[d-1]) * (1 - exp(-1/42))
 *   ATL[d] = ATL[d-1] + (TSS[d] - ATL[d-1]) * (1 - exp(-1/7))
 *   TSB[d] = CTL[d-1] - ATL[d-1]      ← OJO: usa valores del día PREVIO
 *   ramp_rate_7d[d] = CTL[d] - CTL[d-7]   (null si <7 días previos en el array)
 *
 * Determinista, sin DB, sin IA, sin efectos. Apta para tests unitarios.
 *
 * Convenciones:
 *   - Empty input → []
 *   - Días NO ordenados ASC → throw
 *   - Fechas duplicadas → throw
 *   - TSS negativo o NaN → throw (input malformado, mejor fallar pronto)
 *   - Initial state opcional por disciplina (atletas veteranos importados)
 */

import { ALPHA_ATL, ALPHA_CTL, pasoEwma } from "./doctrina-carga"

/* -------------------------------------------------------------------------- */
/* Tipos públicos                                                              */
/* -------------------------------------------------------------------------- */

export type DisciplineKey = 1 | 2 | 3 // 1=nat, 2=cic, 3=car

export const PMC_DISCIPLINES: readonly DisciplineKey[] = [1, 2, 3] as const

/**
 * DÍAS CON CARGA que una serie de PMC necesita para que su último punto
 * signifique algo. **Fuente única** del criterio: lo declaraba
 * `pmc-por-disciplina.tsx` en privado (`MIN_DIAS_PARA_VEREDICTO`) para decidir
 * si pintaba un veredicto de frescura, y el mismo número gobierna ahora si el
 * CTL de ese último día puede ANCLAR una proyección (`resolveStartCtl`,
 * lib/periodization/coach-metrics.ts) y si merece persistirse en
 * `athletes.current_ctl`.
 *
 * Por qué el criterio son los DÍAS y no el valor del CTL. El CTL es una media
 * exponencial de tau 42: su valor no dice de cuántos días sale. 91 días con
 * UNA sesión de 52 TSS dejan CTL 0,25 y 91 días de un atleta real dejan 15,8,
 * pero ninguna aritmética sobre el 0,25 distingue «un hilo» de «poco entreno»
 * — la diferencia está en la materia prima, no en el número. Medido en la base
 * el 2026-09-21: el atleta real tiene **33 días con carga de 91**; el atleta
 * de prueba con el que el tester abrió la compuerta tenía **1**.
 *
 * Por qué el mismo número sirve para las dos preguntas: proyectar 24 semanas
 * es una afirmación MÁS fuerte que decir si hoy está fresco. Si la curva no
 * sostiene lo segundo, no puede sostener lo primero — el suelo no puede ser
 * más bajo.
 *
 * `[heuristica]` el 7 en sí (una semana de entreno). Es un umbral de EVIDENCIA,
 * no un parámetro de doctrina: no describe cómo entrena el atleta, describe
 * cuánta medición hace falta para que un número no sea una anécdota.
 */
export const MIN_DIAS_CON_CARGA_PARA_VEREDICTO = 7

export interface PmcDayInput {
  /** YYYY-MM-DD ISO. */
  date: string
  /** TSS por disciplina ese día. Las omitidas valen 0. */
  tss_by_discipline: Partial<Record<DisciplineKey, number>>
}

export interface PmcSnapshot {
  date: string
  /** id de disciplina (1,2,3) o `null` para la serie global. */
  discipline_id: number | null
  daily_tss: number
  ctl: number
  atl: number
  tsb: number
  /** CTL[d] - CTL[d-7]. null si todavía no hay 7 días previos. */
  ramp_rate_7d: number | null
}

export interface ComputePmcInput {
  /** Días ordenados ASC por fecha. */
  days: PmcDayInput[]
  /** Estado inicial opcional por disciplina + global (atleta veterano). */
  initial_state?: {
    [K in DisciplineKey | "global"]?: { ctl: number; atl: number }
  }
}

/* -------------------------------------------------------------------------- */
/* Constantes EWMA                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Alphas del EWMA: `@/lib/planning/doctrina-carga` (FUENTE ÚNICA, ver el
 * `import` de cabecera). Aquí ya eran las correctas (exponenciales); ahora las
 * comparte con el juez (`plan-quality-score.ts`), que usaba la aproximación
 * lineal `1/42` y por eso puntuaba con una fórmula que ningún motor ejecuta.
 */

/** Ventana para ramp rate. */
const RAMP_WINDOW_DAYS = 7

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function validateInput(input: ComputePmcInput): void {
  const seen = new Set<string>()
  let prev: string | null = null
  for (const day of input.days) {
    if (!day.date || !/^\d{4}-\d{2}-\d{2}$/.test(day.date)) {
      throw new Error(`pmc: invalid date "${day.date}"`)
    }
    if (seen.has(day.date)) {
      throw new Error(`pmc: duplicate date "${day.date}"`)
    }
    if (prev !== null && day.date < prev) {
      throw new Error(
        `pmc: days must be sorted ASC by date (${prev} > ${day.date})`,
      )
    }
    seen.add(day.date)
    prev = day.date

    for (const [k, v] of Object.entries(day.tss_by_discipline)) {
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
        throw new Error(
          `pmc: invalid TSS for discipline ${k} on ${day.date}: ${String(v)}`,
        )
      }
    }
  }
}

/** Aplica un paso EWMA: prev + (tss - prev) * alpha. Ver `doctrina-carga.ts`. */
const ewmaStep = pasoEwma

/* -------------------------------------------------------------------------- */
/* Implementación                                                              */
/* -------------------------------------------------------------------------- */

/**
 * Calcula 4 series PMC (1 por disciplina + global = suma).
 *
 * Devuelve `days.length * 4` snapshots, ordenadas por (date ASC, discipline_id
 * ASC con NULL last — global al final de cada día).
 *
 * Si `days` está vacío, devuelve `[]`.
 */
export function computePmcByDiscipline(
  input: ComputePmcInput,
): PmcSnapshot[] {
  if (input.days.length === 0) return []
  validateInput(input)

  type SeriesKey = DisciplineKey | "global"
  const SERIES: readonly SeriesKey[] = [1, 2, 3, "global"] as const

  // Estado actual de cada serie.
  const state: Record<SeriesKey, { ctl: number; atl: number }> = {
    1: { ctl: 0, atl: 0 },
    2: { ctl: 0, atl: 0 },
    3: { ctl: 0, atl: 0 },
    global: { ctl: 0, atl: 0 },
  }
  if (input.initial_state) {
    for (const k of SERIES) {
      const init = input.initial_state[k]
      if (init) {
        state[k] = { ctl: init.ctl, atl: init.atl }
      }
    }
  }

  // Histórico de CTL por serie (para ramp rate).
  const ctlHistory: Record<SeriesKey, number[]> = {
    1: [],
    2: [],
    3: [],
    global: [],
  }

  const out: PmcSnapshot[] = []

  for (const day of input.days) {
    // TSS por serie ese día.
    const tssBySeries: Record<SeriesKey, number> = {
      1: day.tss_by_discipline[1] ?? 0,
      2: day.tss_by_discipline[2] ?? 0,
      3: day.tss_by_discipline[3] ?? 0,
      global: 0,
    }
    tssBySeries.global =
      tssBySeries[1] + tssBySeries[2] + tssBySeries[3]

    // Snapshot para cada serie.
    for (const k of SERIES) {
      const prev = state[k]
      const tss = tssBySeries[k]

      // TSB usa CTL/ATL del DÍA PREVIO (estado antes de aplicar el paso).
      const tsb = prev.ctl - prev.atl

      // Avanzar EWMA.
      const ctl = ewmaStep(prev.ctl, tss, ALPHA_CTL)
      const atl = ewmaStep(prev.atl, tss, ALPHA_ATL)

      state[k] = { ctl, atl }
      ctlHistory[k].push(ctl)

      // Ramp rate 7d.
      let rampRate: number | null = null
      const hist = ctlHistory[k]
      if (hist.length > RAMP_WINDOW_DAYS) {
        const prior = hist[hist.length - 1 - RAMP_WINDOW_DAYS]
        rampRate = ctl - prior
      }

      out.push({
        date: day.date,
        discipline_id: k === "global" ? null : (k as number),
        daily_tss: tss,
        ctl,
        atl,
        tsb,
        ramp_rate_7d: rampRate,
      })
    }
  }

  // Orden: por (date ASC, discipline_id ASC NULLS LAST).
  out.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    // NULLS LAST: null va después.
    if (a.discipline_id === null && b.discipline_id === null) return 0
    if (a.discipline_id === null) return 1
    if (b.discipline_id === null) return -1
    return a.discipline_id - b.discipline_id
  })

  return out
}
