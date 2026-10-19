/**
 * horas-de-la-mini-semana.ts — LO QUE LA CELDA «HORAS» DEL MAPA DICE de una
 * semana cuyo bloque tiene mini semana propia: cuánto se pasa (`excesoS`) o
 * sobra (`holguraS`) el reparto de sus sesiones respecto a las horas del mapa.
 *
 * No hay cuenta nueva: es `repartoDeLaSemana` (`../reparto-de-la-semana.ts`, la
 * misma que «Poner la semana»), alimentada con la semana que el mapa ya trae y con la distancia de su carrera
 * objetivo (`mapa.distancia_referencia`).
 * Lo llama la tabla del mapa (`components/periodization/mapa-temporada/
 * tabla-del-mapa.tsx`). PURO.
 *
 * LÍMITE: las semanas de carga del bloque para el factor de descarga se cuentan
 * sobre el mapa (las que no son descarga); «Poner la semana» las toma del
 * destino guardado. Coinciden salvo semanas fuera del mapa.
 */

import { planPhaseFromTrainingPhaseCode } from "../discipline-volume";
import type { SesionTipo } from "../mini-semana";
import { repartoDeLaSemana } from "../reparto-de-la-semana";
import type { BorradorDelMapa } from "./borrador";
import { esSemanaDeDescarga, tipoDeSemanaDelMapa } from "./descargas";
import type { MapaTemporada } from "./tipos";

export interface HorasFrenteAlMapa {
  /** Lo que se pasa del mapa (s); 0 si cabe. */
  excesoS: number;
  /** Lo que sobra bajo el mapa (s); 0 si se pasa. */
  holguraS: number;
}

/**
 * Por lunes, el exceso o la holgura de las semanas cuyo bloque tiene mini
 * semana propia. Las semanas sin ella, o sin nada que enseñar (cuadra justo),
 * no salen.
 */
export function horasFrenteAlMapa(
  mapa: MapaTemporada,
  borrador: BorradorDelMapa,
  /** Las sesiones de la mini semana PROPIA del bloque con ese id, o null. */
  sesionesDe: (mesocicloId: string | null) => readonly SesionTipo[] | null,
): Map<string, HorasFrenteAlMapa> {
  const out = new Map<string, HorasFrenteAlMapa>();
  for (const sem of mapa.semanas) {
    if (sem.bloque == null) continue;
    const bloque = borrador.bloques[sem.bloque];
    const sesiones = bloque ? sesionesDe(bloque.id) : null;
    if (!bloque || !sesiones) continue;
    const descarga = esSemanaDeDescarga(tipoDeSemanaDelMapa(sem));
    const cargas = mapa.semanas.filter((s) => s.bloque === sem.bloque && !esSemanaDeDescarga(tipoDeSemanaDelMapa(s))).length;
    const reparto = repartoDeLaSemana({
      sesiones,
      semana: sem,
      distancia: mapa.distancia_referencia ?? null,
      fase: planPhaseFromTrainingPhaseCode(bloque.fase_sugerida),
      descarga,
      loadWeeksInBlock: Math.max(1, cargas),
      ajusteDeDescarga: bloque.factor_descarga ?? null,
    });
    if (reparto && (reparto.excesoS > 0 || reparto.holguraS > 0)) out.set(sem.inicio, { excesoS: reparto.excesoS, holguraS: reparto.holguraS });
  }
  return out;
}
