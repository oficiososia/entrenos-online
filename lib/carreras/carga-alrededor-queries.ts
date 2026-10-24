/**
 * LA CARGA ALREDEDOR DE CADA CARRERA — la lectura para el PMC del análisis.
 *
 * Las carreras que cuentan para el atleta (`leerObjetivosEfectivos`: las suyas
 * ∪ las de su grupo), solo las ya corridas (hasta hoy), y la serie del PMC
 * global que las cubre: la MISMA `pmcDesdeElArranque` sobre `cargaDiaria` de
 * todo el PMC. Si la carrera más vieja necesita más historia de la que el
 * arranque único calienta (`CTL_WARMUP_DAYS` antes de su semana −8), la serie
 * arranca antes (`pmcDesdeElArranque(…, desde)`); si no, se reutiliza el PMC ya
 * calculado de la página y no se lee nada más.
 *
 * Errores dichos: una carga o unas carreras que no se pudieron leer son
 * `ok: false`, nunca «sin carreras».
 *
 * Lo llama `app/(app)/athletes/[id]/analysis/page.tsx`.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { leerObjetivosEfectivos } from "@/lib/carreras/leer-carreras";
import { leerCargaDelAtleta, type PmcCompleto } from "@/lib/actividades/metrics-sql";
import {
  arranqueDelPmc,
  cargaDiaria,
  CTL_WARMUP_DAYS,
  pmcDesdeElArranque,
  type PmcPoint,
} from "@/lib/actividades/metrics";
import {
  periodoDeCarrera,
  primerDiaNecesario,
  type CarreraDelPmc,
  type PeriodoDeCarrera,
} from "./carga-alrededor";

export type LecturaCargaAlrededor =
  | { ok: true; puntos: PmcPoint[]; periodos: PeriodoDeCarrera[] }
  | { ok: false; error: string };

function sumarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export async function leerCargaAlrededorDeCarreras(
  supabase: SupabaseClient<Database>,
  athleteId: string,
  hoy: string,
  /** El PMC ya calculado de la página (`null` = no se pudo leer; ausente = no lo hay). */
  pmcDeLaPagina?: PmcCompleto | null,
): Promise<LecturaCargaAlrededor> {
  const objetivos = await leerObjetivosEfectivos<{ id: string; event_date: string; name: string | null; priority: string | null }>(
    supabase,
    athleteId,
    "id, event_date, name, priority",
  );
  if (objetivos.error) return { ok: false, error: objetivos.error.message };
  const carreras: CarreraDelPmc[] = (objetivos.data ?? [])
    .filter((c) => typeof c.event_date === "string" && c.event_date.slice(0, 10) <= hoy)
    .map((c) => ({ id: c.id, fecha: c.event_date.slice(0, 10), nombre: c.name ?? "Carrera", prioridad: c.priority ?? null }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (carreras.length === 0) return { ok: true, puntos: [], periodos: [] };

  const necesario = primerDiaNecesario(carreras)!;
  const arranque = arranqueDelPmc(hoy);
  const desdeSerie = sumarDias(necesario, -CTL_WARMUP_DAYS);

  let serie: PmcPoint[];
  if (desdeSerie >= arranque && pmcDeLaPagina) {
    serie = pmcDeLaPagina.global;
  } else {
    if (pmcDeLaPagina === null && desdeSerie >= arranque) return { ok: false, error: "No se pudo leer la carga del atleta." };
    const leida = await leerCargaDelAtleta(supabase, athleteId, desdeSerie < arranque ? desdeSerie : arranque);
    if (!leida) return { ok: false, error: "No se pudo leer la carga del atleta." };
    serie = pmcDesdeElArranque(cargaDiaria(leida.actividades, leida.correcciones), hoy, undefined, desdeSerie);
  }

  return {
    ok: true,
    puntos: serie.filter((p) => p.date >= necesario),
    periodos: carreras.map((c) => periodoDeCarrera(serie, c)),
  };
}
