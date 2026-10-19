/**
 * horas-de-poner-la-semana.ts — LAS HORAS DE «PONER LA SEMANA»: de la
 * estructura guardada del plan y la mini semana del bloque, la duración de cada
 * sesión tipo SIN duración propia (F5 → F3, propuesta §5.8; el enganche
 * `EntradaDePoner.duracionDe` de `poner-la-semana.ts`).
 *
 * No hay una cuenta de horas nueva. Las horas de la semana y su reparto por
 * deporte son las del MAPA, que ya junta lo que el entrenador pidió:
 *   · las horas del bloque (`horasDelBloque`: las suyas o las del atleta/grupo,
 *     resueltas por quien llama), la fase de cada deporte y su reparto de
 *     tiempo (`timeShareFor`), el factor carga/descarga de la semana
 *     (`mesocycleWeekPlan` + `deload_factor`) y las horas puestas a mano en esa
 *     semana (`planned_hours_override`) — todo dentro de `mapaDelBorrador`, la
 *     MISMA composición del mapa de temporada y de la tabla del equipo;
 * y sobre ellas, lo propio de la mini semana:
 *   · la larga sin duración de un deporte, la del motor
 *     (`resolveLongSessionDuration`, capada por las horas del deporte);
 *   · `repartirLasHoras` (`mini-semana-horas.ts`): reparte lo que queda, cede
 *     en el orden aprobado y dice cuánto se pasa (`excesoS`) o sobra
 *     (`holguraS`) respecto al mapa. Las duraciones que él fijó mandan; en una
 *     semana de descarga el factor las baja (decisión 6, a calibrar).
 *
 * El gimnasio no entra: «Poner la semana» no lo pone (lo siembra la fuerza) y
 * las horas del mapa son las de resistencia.
 *
 * LÍMITES CONOCIDOS: sin las carreras del dueño el reparto de tiempo es el de
 * la distancia olímpica (el neutro del motor), y la larga no lleva el factor de
 * rampa intra-bloque. PURO: sin BD ni reloj. Fail-soft por contrato: lo que no
 * se pueda resolver devuelve `null` y quien llama deja la duración como estaba.
 */

import { planPhaseFromTrainingPhaseCode, resolveLongSessionDuration, type Discipline } from "./discipline-volume";
import { factorDeDescarga } from "./factor-de-descarga";
import { borradorDesdeGuardado, type EstructuraGuardada } from "./mapa-temporada/cambios-de-bloques";
import { mapaDelBorrador, SIN_MEZCLAS } from "./mapa-temporada/fuente";
import { repartirLasHoras, type RepartoDeHoras } from "./mini-semana-horas";
import type { DisciplinaDeLaMiniSemana, SesionTipo } from "./mini-semana";

const DEPORTES: readonly Discipline[] = ["natacion", "ciclismo", "carrera"];

export interface EntradaHorasDePoner {
  /** La mini semana del bloque. */
  sesiones: readonly SesionTipo[];
  /** Los bloques y semanas guardados del plan (`leerEstructuraGuardada`). */
  guardado: EstructuraGuardada;
  /** Lunes de la semana elegida. */
  weekStart: string;
  /** Las horas por defecto de quien manda (atleta o grupo): `horasDelAtleta(...).horas`. */
  horasDeReferencia: number | null;
  /** Ciclo de recuperación (semanas de carga) de quien manda; `null` = el de la doctrina. */
  ciclo: number | null;
  /** ¿Es una semana de descarga? (`SemanaDestino.deload`). */
  descarga: boolean;
  /** Semanas de carga del bloque (para el factor de descarga que baja sus duraciones). */
  loadWeeksInBlock: number;
}

export interface HorasDeLaSemana {
  /** La duración de cada sesión tipo, por su id (solo las que salen del reparto). */
  duracionPorSesion: ReadonlyMap<string, number>;
  /** Lo que se pasa del mapa (s); 0 si cabe. */
  excesoS: number;
  /** Lo que sobra bajo el mapa (s); 0 si se pasa. */
  holguraS: number;
  reparto: RepartoDeHoras;
}

/** La duración de cada sesión tipo en la semana elegida, o `null` si no se puede resolver. */
export function horasDeLaSemana(e: EntradaHorasDePoner): HorasDeLaSemana | null {
  // Sin gimnasio: no se pone aquí y sus horas no son del presupuesto de resistencia.
  const sesiones = e.sesiones.filter((s) => s.disciplina !== "gimnasio" && s.tipo !== "gym");
  if (sesiones.length === 0) return null;

  const mapa = mapaDelBorrador({
    borrador: borradorDesdeGuardado(e.guardado, e.ciclo),
    atleta: null,
    grupo: { horas: e.horasDeReferencia, ciclo: e.ciclo },
    carrerasDelGrupo: [],
    mezclasPorBanda: SIN_MEZCLAS,
  });
  const semana = mapa.semanas.find((s) => s.inicio === e.weekStart);
  if (!semana) return null;

  const bloque = e.guardado.semanas.find((s) => s.lunes === e.weekStart);
  const meso = bloque ? e.guardado.bloques.find((b) => b.id === bloque.mesocycle_id) : undefined;
  const fase = planPhaseFromTrainingPhaseCode(meso?.phase_code);

  const presupuestoPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> = {};
  const largaPorDeporteS: Partial<Record<DisciplinaDeLaMiniSemana, number>> = {};
  for (const d of DEPORTES) {
    const h = semana.horas[d];
    if (!(h > 0)) continue;
    presupuestoPorDeporteS[d] = Math.round(h * 3600);
    const delDeporte = sesiones.filter((s) => s.disciplina === d);
    if (!delDeporte.some((s) => s.tipo === "larga" && s.duracionS == null)) continue;
    const larga = resolveLongSessionDuration({
      modality: "triathlon",
      distance: "custom",
      discipline: d,
      phase: fase,
      weekly_discipline_hours: h,
      weekly_sessions: delDeporte.length,
    });
    if (larga > 0) largaPorDeporteS[d] = larga;
  }

  const presupuestoTotalS = Math.round(semana.horas_total * 3600);
  if (!(presupuestoTotalS > 0)) return null;

  const reparto = repartirLasHoras({
    sesiones,
    presupuestoTotalS,
    presupuestoPorDeporteS,
    largaPorDeporteS,
    descarga: e.descarga ? { factor: factorDeDescarga(e.loadWeeksInBlock, meso?.deload_factor ?? null) } : null,
  });
  return {
    duracionPorSesion: new Map(reparto.sesiones.map((x) => [x.id, x.duracionS] as const)),
    excesoS: reparto.excesoS,
    holguraS: reparto.holguraS,
    reparto,
  };
}
