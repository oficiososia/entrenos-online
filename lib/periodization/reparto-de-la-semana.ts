/**
 * reparto-de-la-semana.ts — LA CUENTA ÚNICA del reparto de horas de una semana
 * del mapa entre las sesiones de su mini semana: presupuesto por deporte del
 * mapa + larga del motor + factor de descarga → `repartirLasHoras`
 * (`mini-semana-horas.ts`), que da `excesoS` / `holguraS`.
 *
 * Quién lo llama: `horas-de-poner-la-semana.ts` («Poner la semana», con las
 * horas del mapa recalculado desde BD) y la celda «Horas» de la tabla del mapa
 * (`tabla-del-mapa.tsx`, con la semana del mapa que ya tiene en pantalla).
 * La larga es la del motor (`resolveLongSessionDuration`, la misma función que
 * usa el sembrador de volumen): escala con la DISTANCIA de la carrera objetivo
 * (`distancia`; sin ella, `custom` = el neutro olímpico) y sube con la rampa
 * intra-bloque de la semana (`semana.factor_horas`; sin él, 1).
 * PURO: sin BD ni reloj; usable desde cliente.
 */

import type { EventDistance } from "@/lib/planning/event-windows";
import { resolveLongSessionDuration, type Discipline, type PlanPhase } from "./discipline-volume";
import { factorDeDescarga } from "./factor-de-descarga";
import type { DisciplinaDeLaMiniSemana, SesionTipo } from "./mini-semana";
import { repartirLasHoras, type RepartoDeHoras } from "./mini-semana-horas";
import { resolveModality } from "./modalidad";

const DEPORTES: readonly Discipline[] = ["natacion", "ciclismo", "carrera"];

export interface EntradaRepartoDeLaSemana {
  /** Las sesiones tipo del bloque (sin gimnasio). */
  sesiones: readonly SesionTipo[];
  /** La semana del mapa: horas por deporte y total (lo que ya juntó `mapaDelBorrador`). */
  semana: {
    horas: Record<Discipline, number>;
    horas_total: number;
    /** Rampa intra-bloque por deporte (`SemanaMapa.factor_horas`); ausente = 1. */
    factor_horas?: Partial<Record<Discipline, number>>;
  };
  /**
   * Distancia de la carrera objetivo (`MapaTemporada.distancia_referencia`);
   * ausente/`null`/`custom` = sin carrera leída: el neutro olímpico de siempre.
   */
  distancia?: EventDistance | null;
  fase: PlanPhase;
  descarga: boolean;
  loadWeeksInBlock: number;
  /** `deload_factor` del bloque (el ajuste del entrenador), o `null`. */
  ajusteDeDescarga: number | null;
}

/**
 * EL REPARTO de las horas de una semana del mapa entre las sesiones de la mini
 * semana (la cuenta única: la usan «Poner la semana» y la celda «Horas» del
 * mapa). `null` si no hay sesiones o el mapa no da horas.
 */
export function repartoDeLaSemana(e: EntradaRepartoDeLaSemana): RepartoDeHoras | null {
  const sesiones = e.sesiones.filter((s) => s.disciplina !== "gimnasio" && s.tipo !== "gym");
  if (sesiones.length === 0) return null;
  const distance: EventDistance = e.distancia ?? "custom";
  // Una carrera a pie (10k, maratón…) dimensiona su larga con la tabla de carrera pura.
  const modality = resolveModality(null, distance);
  const presupuestoPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> = {};
  const largaPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> = {};
  for (const d of DEPORTES) {
    const h = e.semana.horas[d];
    if (!(h > 0)) continue;
    presupuestoPorDeporteS[d] = Math.round(h * 3600);
    const delDeporte = sesiones.filter((s) => s.disciplina === d);
    if (!delDeporte.some((s) => s.tipo === "larga" && s.duracionS == null)) continue;
    const larga = resolveLongSessionDuration({
      modality,
      distance,
      discipline: d,
      phase: e.fase,
      weekly_discipline_hours: h,
      weekly_sessions: delDeporte.length,
      micro_type_factor: e.semana.factor_horas?.[d] ?? null,
    });
    if (larga > 0) largaPorDeporteS[d] = larga;
  }
  const presupuestoTotalS = Math.round(e.semana.horas_total * 3600);
  if (!(presupuestoTotalS > 0)) return null;
  return repartirLasHoras({
    sesiones,
    presupuestoTotalS,
    presupuestoPorDeporteS,
    largaPorDeporteS,
    descarga: e.descarga ? { factor: factorDeDescarga(e.loadWeeksInBlock, e.ajusteDeDescarga) } : null,
  });
}
