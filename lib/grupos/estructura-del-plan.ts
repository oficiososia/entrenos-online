/**
 * estructura-del-plan.ts — los BLOQUES y SEMANAS del plan del grupo (y de la
 * copia que recibe un atleta que no tiene plan). Puro: sin BD, sin reloj.
 *
 * Los bloques los pone el entrenador en el mapa de temporada; el tipo de cada
 * semana (carga / impacto / descarga) sale de `resolveWeekPlansByMicrocycle`
 * con el CICLO del grupo — exactamente lo que hace el motor con el de un
 * atleta.
 *
 * Para el atleta que recibe el plan (D7): la MISMA estructura (mismos bloques
 * y semanas que el grupo), con el tipo de semana calculado con SU ciclo si
 * tiene excepción de ciclo; si no, el del grupo. Así su descarga cae en su
 * semana y el hueco se resuelve con ella (hueco.ts, `ajusteDeSemana`).
 *
 * Lo llama `plan-del-grupo-escritura.ts`.
 */

import { planPhaseFromTrainingPhaseCode } from "@/lib/periodization/discipline-volume";
import { resolveWeekPlansByMicrocycle } from "@/lib/periodization/mesocycle-progression";
import { isDeloadMicrocycleType } from "@/lib/periodization/microcycle-type-factors";
import { formatDate, getISOWeekStart, parseDate } from "@/lib/periodization/utils";

/** training_phases.id → code canónicos. */
const CODIGO_DE_FASE: Record<number, string> = { 1: "base", 2: "especifico", 3: "pico", 4: "descarga" };

export interface BloqueDelPlan {
  phase_id: number;
  start_date: string;
  end_date: string;
  order_index: number;
  loading_pattern: string | null;
}

export interface SemanaDelPlan {
  /** Índice del bloque en `bloques`. */
  bloque: number;
  week_start: string;
  microcycle_type: string | null;
}

export interface EstructuraDelPlan {
  start_date: string;
  end_date: string;
  bloques: BloqueDelPlan[];
  semanas: SemanaDelPlan[];
}

export const SEMANAS_MAX = 52;

/** El lunes de la semana de `iso`. PURA. */
export function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

/** Tipos de semana con un ciclo dado (N cargas + 1 descarga; null = por fase). PURA. */
export function tiposDeSemana(
  bloques: readonly Pick<BloqueDelPlan, "phase_id">[],
  semanas: readonly Pick<SemanaDelPlan, "bloque" | "week_start">[],
  ciclo: number | null,
): string[] {
  const mesos = bloques.map((b, i) => ({
    id: `b${i}`,
    phase: planPhaseFromTrainingPhaseCode(CODIGO_DE_FASE[b.phase_id] ?? "base"),
  }));
  const micros = semanas.map((s, i) => ({ id: `s${i}`, mesocycle_id: `b${s.bloque}`, week_start: s.week_start }));
  const plans = resolveWeekPlansByMicrocycle(mesos, micros, { cicloSemanasDeCarga: ciclo });
  return micros.map((m) => plans.get(m.id)?.type ?? "CARGA");
}

/**
 * El tipo de cada semana de un plan YA GUARDADO: el guardado manda; sin él, el
 * derivado con el ciclo (`tiposDeSemana`). `semanas` en orden de lunes. Lo
 * usan la semana que se pinta (`leerEstructura`) y «Duplicar semana» del grupo
 * (su descarga), así que los dos ven la misma. PURA.
 */
export function tiposDeLasSemanasGuardadas(
  bloques: readonly { id: string; phase_id: number; order_index: number }[],
  semanas: readonly { mesocycle_id: string; week_start: string; microcycle_type: string | null }[],
  ciclo: number | null,
): Array<string | null> {
  const ordenados = [...bloques].sort((a, b) => a.order_index - b.order_index);
  const indice = new Map(ordenados.map((b, i) => [b.id, i] as const));
  const derivados = tiposDeSemana(
    ordenados,
    semanas.map((s) => ({ bloque: indice.get(s.mesocycle_id) ?? 0, week_start: s.week_start })),
    ciclo,
  );
  return semanas.map((s, i) => s.microcycle_type ?? derivados[i] ?? null);
}

/**
 * La copia de la estructura del grupo para un atleta sin plan. Con
 * `cicloPropio` (excepción de ciclo, D7) el tipo de cada semana sale de su
 * ciclo; si no, se copia el del grupo tal cual. PURA.
 */
export function estructuraParaElAtleta(
  delGrupo: EstructuraDelPlan,
  cicloPropio: number | null | undefined,
): EstructuraDelPlan {
  if (cicloPropio == null) return { ...delGrupo, semanas: delGrupo.semanas.map((s) => ({ ...s })) };
  const tipos = tiposDeSemana(delGrupo.bloques, delGrupo.semanas, cicloPropio);
  return {
    ...delGrupo,
    bloques: delGrupo.bloques.map((b) => ({ ...b })),
    semanas: delGrupo.semanas.map((s, i) => ({ ...s, microcycle_type: tipos[i] ?? s.microcycle_type })),
  };
}

/** ¿Semana de descarga? (REC/RECU/AJUSTE — la misma lectura que el motor). */
export function esDescarga(tipo: string | null | undefined): boolean {
  return isDeloadMicrocycleType(tipo);
}
