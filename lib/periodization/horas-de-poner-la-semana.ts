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
 *   · `repartoDeLaSemana` (`reparto-de-la-semana.ts`, la cuenta única que también
 *     lee la celda «Horas» del mapa) → `repartirLasHoras`: reparte lo que queda, cede
 *     en el orden aprobado y dice cuánto se pasa (`excesoS`) o sobra
 *     (`holguraS`) respecto al mapa. Las duraciones que él fijó mandan; en una
 *     semana de descarga el factor las baja (decisión 6, a calibrar).
 *
 * El gimnasio no entra: «Poner la semana» no lo pone (lo siembra la fuerza) y
 * las horas del mapa son las de resistencia.
 *
 * La larga escala con la DISTANCIA de la carrera objetivo (`carreras`, las del
 * dueño: la referencia es la del mapa, `carreraDeReferencia`) y sube con su
 * paso dentro del ciclo (`SemanaMapa.factor_larga`, +7,5 % por semana de
 * carga), como la del motor. Las suaves sin duración NO crecen: duran lo de la
 * semana de carga media del bloque (`crecenConLaSemana`, mini-semana-horas.ts). LÍMITE CONOCIDO: sin carreras (o sin ninguna dentro del plan) el
 * reparto es el de la distancia olímpica (el neutro del motor). PURO: sin BD ni reloj. Fail-soft por contrato: lo que no
 * se pueda resolver devuelve `null` y quien llama deja la duración como estaba.
 */

import { planPhaseFromTrainingPhaseCode } from "./discipline-volume";
import { borradorDesdeGuardado, type EstructuraGuardada } from "./mapa-temporada/cambios-de-bloques";
import { mapaDelBorrador, SIN_MEZCLAS } from "./mapa-temporada/fuente";
import type { CarreraMapa } from "./mapa-temporada/tipos";
import type { RepartoDeHoras } from "./mini-semana-horas";
import type { SesionTipo } from "./mini-semana";
import { repartoDeLaSemana } from "./reparto-de-la-semana";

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
  /**
   * Las carreras de quien manda (del atleta; en el grupo, las del grupo) en la
   * forma del motor (`carrerasParaElMotor`). Ausente o vacío = sin carrera
   * leída: la distancia olímpica de siempre.
   */
  carreras?: readonly CarreraMapa[];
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
    carrerasDelGrupo: [...(e.carreras ?? [])],
    mezclasPorBanda: SIN_MEZCLAS,
  });
  const semana = mapa.semanas.find((s) => s.inicio === e.weekStart);
  if (!semana) return null;

  const bloque = e.guardado.semanas.find((s) => s.lunes === e.weekStart);
  const meso = bloque ? e.guardado.bloques.find((b) => b.id === bloque.mesocycle_id) : undefined;
  const reparto = repartoDeLaSemana({
    sesiones,
    semana,
    distancia: mapa.distancia_referencia ?? null,
    fase: planPhaseFromTrainingPhaseCode(meso?.phase_code),
    descarga: e.descarga,
    loadWeeksInBlock: e.loadWeeksInBlock,
    ajusteDeDescarga: meso?.deload_factor ?? null,
  });
  if (!reparto) return null;
  return {
    duracionPorSesion: new Map(reparto.sesiones.map((x) => [x.id, x.duracionS] as const)),
    excesoS: reparto.excesoS,
    holguraS: reparto.holguraS,
    reparto,
  };
}
