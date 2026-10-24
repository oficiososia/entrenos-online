import "server-only"

import { createClient } from "@/lib/supabase/server"
import { getAthletePmcCompleto } from "@/lib/actividades/metrics-sql"
import type { PmcPoint } from "@/lib/actividades/metrics"

/**
 * El PMC del atleta autenticado: el estado del último día del rango por serie
 * (global + nat/cic/car), calculado AL VUELO con la misma función que la
 * ficha del entrenador, su motor y la app del atleta (`getAthletePmcCompleto`).
 * Antes se leía de `athlete_performance_history`, que solo se escribía al
 * pulsar «Recalcular PMC» y se quedó congelada el 29-ago. Si no hay carga, las
 * series vienen en ceros y `rows` es 0.
 */

export interface SelfPmcSeries {
  ctl: number
  atl: number
  tsb: number
  ramp_rate_7d: number | null
}

export interface SelfPmcCurrent {
  global: SelfPmcSeries
  nat: SelfPmcSeries
  cic: SelfPmcSeries
  car: SelfPmcSeries
}

export interface SelfPmcOutput {
  /** Días con carga en el rango (0 = «sin datos», no «descansado»). */
  rows: number
  current: SelfPmcCurrent
}

function emptySeries(): SelfPmcSeries {
  return { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null }
}

/** Estado del último día ≤ `toDate` de una serie, con su rampa de 7 días. */
function estadoAl(puntos: PmcPoint[], toDate: string): SelfPmcSeries {
  let i = puntos.length - 1
  while (i >= 0 && puntos[i].date > toDate) i--
  if (i < 0) return emptySeries()
  const p = puntos[i]
  return {
    ctl: p.ctl,
    atl: p.atl,
    tsb: p.tsb,
    ramp_rate_7d: i >= 7 ? Math.round((p.ctl - puntos[i - 7].ctl) * 10) / 10 : null,
  }
}

export async function fetchSelfPmcCurrent(
  athleteId: string,
  fromDate: string,
  toDate: string,
): Promise<SelfPmcOutput> {
  const supabase = await createClient()
  const pmc = await getAthletePmcCompleto(supabase, athleteId)
  if (!pmc) return { rows: 0, current: emptyCurrent() }

  const rows = pmc.global.filter(
    (p) => p.date >= fromDate && p.date <= toDate && p.tss > 0,
  ).length
  if (rows === 0) return { rows: 0, current: emptyCurrent() }

  return {
    rows,
    current: {
      global: estadoAl(pmc.global, toDate),
      nat: estadoAl(pmc.porDisciplina[1], toDate),
      cic: estadoAl(pmc.porDisciplina[2], toDate),
      car: estadoAl(pmc.porDisciplina[3], toDate),
    },
  }
}

function emptyCurrent(): SelfPmcCurrent {
  return {
    global: emptySeries(),
    nat: emptySeries(),
    cic: emptySeries(),
    car: emptySeries(),
  }
}
