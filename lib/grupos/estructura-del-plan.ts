/**
 * estructura-del-plan.ts — los BLOQUES y SEMANAS del plan del grupo (y de la
 * copia que recibe un atleta que no tiene plan). Puro: sin BD, sin reloj.
 *
 * No hay un constructor nuevo: la estructura sale de `buildDefaultMacro`
 * (build-default-macro.ts, la misma doctrina base → específico → pico →
 * descarga, con el taper por la prioridad y la distancia de la carrera) y el
 * tipo de cada semana (carga / impacto / descarga) de
 * `resolveWeekPlansByMicrocycle` con el CICLO del grupo — exactamente lo que
 * hace el motor con el de un atleta.
 *
 * Para el atleta que recibe el plan (D7): la MISMA estructura (mismos bloques
 * y semanas que el grupo), con el tipo de semana calculado con SU ciclo si
 * tiene excepción de ciclo; si no, el del grupo. Así su descarga cae en su
 * semana y el hueco se resuelve con ella (hueco.ts, `ajusteDeSemana`).
 *
 * Lo llama `plan-del-grupo-escritura.ts`.
 */

import { buildDefaultMacro, type EventTier } from "@/lib/periodization/build-default-macro";
import { planPhaseFromTrainingPhaseCode } from "@/lib/periodization/discipline-volume";
import { resolveWeekPlansByMicrocycle } from "@/lib/periodization/mesocycle-progression";
import { isDeloadMicrocycleType } from "@/lib/periodization/microcycle-type-factors";
import { formatDate, getISOWeekStart, parseDate, shiftIso } from "@/lib/periodization/utils";

/** training_phases.id → code canónicos (los mismos que `buildDefaultMacro`). */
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

export const SEMANAS_MIN = 2;
export const SEMANAS_MAX = 52;

/** El lunes de la semana de `iso`. PURA. */
export function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

/**
 * Cuántas semanas van desde el lunes de inicio hasta la semana de la carrera
 * (incluida). `null` si la carrera es anterior o la ventana se sale de rango.
 */
export function semanasHastaLaCarrera(inicioLunes: string, fechaCarrera: string): number | null {
  const fin = lunesDe(fechaCarrera);
  const dias = (Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${inicioLunes}T00:00:00Z`)) / 86_400_000;
  const semanas = Math.round(dias / 7) + 1;
  return semanas >= SEMANAS_MIN && semanas <= SEMANAS_MAX ? semanas : null;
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
 * La estructura del plan del grupo: `semanas` semanas desde `inicioLunes`, con
 * la carrera (distancia y prioridad) si la hay, y el ciclo del grupo. PURA.
 */
export function estructuraDelPlanDelGrupo(args: {
  inicioLunes: string;
  semanas: number;
  distancia?: string | null;
  prioridad?: EventTier;
  ciclo?: number | null;
  /** Días de afinamiento fijados en la carrera (null = por prioridad y distancia). */
  diasAfinamiento?: number | null;
}): EstructuraDelPlan {
  const n = Math.min(SEMANAS_MAX, Math.max(SEMANAS_MIN, Math.floor(args.semanas)));
  const bloques = buildDefaultMacro({
    startMonday: args.inicioLunes,
    weeks: n,
    distance: args.distancia ?? null,
    tier: args.prioridad ?? "A",
    recoveryCycleWeeks: args.ciclo ?? null,
    taperDays: args.diasAfinamiento ?? null,
  });
  const semanas: SemanaDelPlan[] = [];
  bloques.forEach((b, i) => {
    for (let ws = b.start_date; ws <= b.end_date; ws = shiftIso(ws, 7)) {
      semanas.push({ bloque: i, week_start: ws, microcycle_type: null });
    }
  });
  const tipos = tiposDeSemana(bloques, semanas, args.ciclo ?? null);
  semanas.forEach((s, i) => {
    s.microcycle_type = tipos[i] ?? null;
  });
  return {
    start_date: args.inicioLunes,
    end_date: shiftIso(args.inicioLunes, n * 7 - 1),
    bloques,
    semanas,
  };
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
