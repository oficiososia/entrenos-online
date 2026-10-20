/**
 * LA MISMA SESIÓN EN DOS FILAS — dos filas hechas del mismo día y deporte con
 * la misma duración y la misma distancia son UNA sesión: entra una sola vez y
 * cuenta una sola vez en la carga.
 *
 * Medido en dos temporadas reales de un triatleta (20-oct-2026,
 * `docs/investigacion/competiciones-y-carga-desde-tp.md` §2): el día de un 10K
 * salen DOS filas hechas, una con el título de la prueba (planificada) y otra
 * «Running» sin planificar, con 31 min y 10,1 km las dos. Sus huellas son
 * distintas (otro título), así que `unirFicheros` no las junta: sin esto, ese
 * día entraría y cargaría doble.
 *
 * Lo llama `pasada-en-seco.ts` (cuenta lo que se descarta y no lo manda a
 * guardar). Puro.
 *
 * ## La regla
 *
 * Dos filas son la misma sesión si (todo a la vez):
 *   · mismo día y mismo `WorkoutType`;
 *   · las dos HECHAS, con al menos `DUPLICADO_DURACION_MINIMA_S` de duración;
 *   · duración y distancia a ±`DUPLICADO_TOLERANCIA` (las dos con distancia:
 *     sin distancia, la duración sola no basta);
 *   · NO las dos planificadas (dos sesiones planificadas son dos sesiones).
 *
 * Los dos parámetros son «a calibrar». La tolerancia es del 1 % y no del 3 %
 * que sugería el análisis porque en los mismos datos hay tres repeticiones de
 * 1 km del mismo día (3 min, 1.012-1.038 m) que el 3 % juntaría; el par
 * duplicado real difiere un 0,01 % en duración y un 0,16 % en distancia. La
 * duración mínima deja fuera esas repeticiones cortas aunque algún día casen
 * al 1 %.
 *
 * ## Cuál se queda
 *
 * La PLANIFICADA, entera (su título, su plan y su parte hecha, tal como la
 * trae TrainingPeaks); si ninguna lo está, la primera que llegó. La otra no
 * viaja. No se mezclan columnas de las dos: lo que entra es una fila tal cual
 * vino, y su huella es la de siempre (reimportar da lo mismo).
 */

import type { FilaTp } from "./filas";
import type { FilaUnica } from "./huella";

/** Diferencia relativa máxima de duración y de distancia (a calibrar). */
export const DUPLICADO_TOLERANCIA = 0.01;

/** Por debajo de esto no se busca duplicado: repeticiones cortas del mismo día (a calibrar). */
export const DUPLICADO_DURACION_MINIMA_S = 600;

type ParaDuplicado = Pick<FilaTp, "dia" | "tipo" | "hecho" | "planificado">;

export interface Duplicado<F> {
  /** La que se queda. */
  conservada: FilaUnica<F>;
  /** La que no entra. */
  descartada: FilaUnica<F>;
}

export interface SinDuplicados<F> {
  /** Las filas sin las descartadas, en el mismo orden. */
  unicas: FilaUnica<F>[];
  duplicados: Duplicado<F>[];
}

const parecido = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b) <= DUPLICADO_TOLERANCIA;

/** ¿Son la misma sesión? (la regla de la cabecera) */
export function sonLaMismaSesion(a: ParaDuplicado, b: ParaDuplicado): boolean {
  if (a.dia !== b.dia || a.tipo.trim().toLowerCase() !== b.tipo.trim().toLowerCase()) return false;
  if (!a.hecho || !b.hecho) return false;
  if (a.planificado && b.planificado) return false;
  const da = a.hecho.duracionH * 3600;
  const db = b.hecho.duracionH * 3600;
  if (da < DUPLICADO_DURACION_MINIMA_S || db < DUPLICADO_DURACION_MINIMA_S) return false;
  const ka = a.hecho.distanciaM ?? 0;
  const kb = b.hecho.distanciaM ?? 0;
  if (ka <= 0 || kb <= 0) return false;
  return parecido(da, db) && parecido(ka, kb);
}

/**
 * Quita de `unicas` (ya sin repetidas entre ZIP) las filas que son la misma
 * sesión que otra. Cada fila se empareja como mucho una vez.
 */
export function quitarDuplicados<F extends ParaDuplicado>(unicas: readonly FilaUnica<F>[]): SinDuplicados<F> {
  const porDia = new Map<string, number[]>();
  unicas.forEach((u, i) => {
    if (!u.fila.hecho) return;
    const k = `${u.fila.dia}|${u.fila.tipo.trim().toLowerCase()}`;
    porDia.set(k, [...(porDia.get(k) ?? []), i]);
  });

  const fuera = new Set<number>();
  const duplicados: Duplicado<F>[] = [];
  for (const indices of porDia.values()) {
    if (indices.length < 2) continue;
    const usadas = new Set<number>();
    for (let x = 0; x < indices.length; x++) {
      const i = indices[x];
      if (usadas.has(i)) continue;
      for (let y = x + 1; y < indices.length; y++) {
        const j = indices[y];
        if (usadas.has(j) || !sonLaMismaSesion(unicas[i].fila, unicas[j].fila)) continue;
        // Se queda la planificada; si ninguna, la primera.
        const [queda, va] = unicas[j].fila.planificado && !unicas[i].fila.planificado ? [j, i] : [i, j];
        usadas.add(i);
        usadas.add(j);
        fuera.add(va);
        duplicados.push({ conservada: unicas[queda], descartada: unicas[va] });
        break;
      }
    }
  }

  return { unicas: unicas.filter((_, i) => !fuera.has(i)), duplicados };
}
