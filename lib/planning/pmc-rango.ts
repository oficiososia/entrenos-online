/**
 * pmc-rango.ts — LAS CUATRO SERIES DEL PMC en un rango (global, natación,
 * ciclismo y carrera), con el estado del último día y la cobertura, a partir
 * del PMC ENTERO ya calculado (`getAthletePmcCompleto`, lib/actividades/metrics-sql.ts).
 *
 * Pura: la usan la server action `fetchPmcRange`
 * (`app/(app)/athletes/[id]/pmc-actions.ts`, que lee el PMC) y la página del
 * análisis, que ya tiene el PMC calculado una vez para todos sus paneles y no
 * lo vuelve a pedir.
 *
 * `ramp_rate_7d` = CTL del día − CTL de siete días antes, sobre la serie
 * entera (el arranque está muy por detrás de cualquier rango de un año).
 * `tsb` = CTL − ATL del mismo día, la convención de `computePMC`: la misma
 * cifra que ve el atleta en su app.
 */
import type { PmcPoint } from "@/lib/actividades/metrics"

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

/** Las cuatro series del PMC entre `fromDate` y `toDate` (ambos incluidos). PURA. */
export function pmcRangoDelCompleto(
  pmc: { global: PmcPoint[]; porDisciplina: Record<1 | 2 | 3, PmcPoint[]> },
  fromDate: string,
  toDate: string,
): PmcRangeOutput {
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
