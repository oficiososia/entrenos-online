import "server-only"

import { createClient } from "@/lib/supabase/server"

/**
 * Lee el PMC persistido del atleta autenticado (lectura directa de
 * `athlete_performance_history` con RLS — el atleta puede leer su propia
 * historia sin pasar por `fetchPmcRange`, que está atado a coach ownership).
 *
 * Devuelve el "estado actual" por serie (global + nat/cic/car) tomando el
 * último snapshot de cada una en el rango pedido. Si no hay datos, las series
 * vienen en ceros.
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
  /** Número de filas de history que se leyeron (para distinguir "sin datos"). */
  rows: number
  current: SelfPmcCurrent
}

function emptySeries(): SelfPmcSeries {
  return { ctl: 0, atl: 0, tsb: 0, ramp_rate_7d: null }
}

export async function fetchSelfPmcCurrent(
  athleteId: string,
  fromDate: string,
  toDate: string,
): Promise<SelfPmcOutput> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("athlete_performance_history")
    .select("snapshot_date, discipline_id, ctl, atl, tsb, ramp_rate_7d")
    .eq("athlete_id", athleteId)
    .gte("snapshot_date", fromDate)
    .lte("snapshot_date", toDate)
    .order("snapshot_date", { ascending: true })

  if (error) {
    console.error("[fetchSelfPmcCurrent]", error)
    return { rows: 0, current: emptyCurrent() }
  }

  type Row = {
    snapshot_date: string
    discipline_id: number | null
    ctl: number
    atl: number
    tsb: number
    ramp_rate_7d: number | null
  }
  const rows = (data ?? []) as Row[]

  const current = emptyCurrent()
  const keyMap: Record<number, keyof SelfPmcCurrent> = {
    1: "nat",
    2: "cic",
    3: "car",
  }
  for (const r of rows) {
    const key =
      r.discipline_id === null
        ? ("global" as const)
        : keyMap[r.discipline_id]
    if (!key) continue
    current[key] = {
      ctl: Number(r.ctl),
      atl: Number(r.atl),
      tsb: Number(r.tsb),
      ramp_rate_7d:
        r.ramp_rate_7d !== null ? Number(r.ramp_rate_7d) : null,
    }
  }

  return { rows: rows.length, current }
}

function emptyCurrent(): SelfPmcCurrent {
  return {
    global: emptySeries(),
    nat: emptySeries(),
    cic: emptySeries(),
    car: emptySeries(),
  }
}
