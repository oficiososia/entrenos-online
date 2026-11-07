/**
 * progresion-banco-v2.ts — EL REPARTO del banco v2 de la progresión semana a
 * semana (`progresion-semana-bucle.ts casos --banco v2`): todos los pares
 * (N, N+1) válidos del corpus, en dos montones con semilla fija.
 *
 *   · AJUSTE (~60 %): el que se mira para mejorar el motor.
 *   · PRUEBA (~40 %): el que NUNCA se mira para afinar; solo da la nota.
 *
 * Se reparte por UNIDADES (tramos de semanas de carga contiguas: lo que hay
 * entre dos descargas o semanas irregulares), no par a par, y después se
 * quitan del AJUSTE los pares de frontera: ningún par de un montón puede ver
 * (en su historia o en su N) la verdad (la N+1) de un par del otro, ni al
 * revés. La frontera la paga el AJUSTE, salvo con los pares YA VISTOS (los 12
 * del banco v1, sobre los que se ha afinado el motor ronda tras ronda): esos
 * van siempre al AJUSTE (su tramo entero) y, si chocan con uno de PRUEBA, el
 * que sale es el de PRUEBA (lo visto no se des-ve).
 *
 * Entre muchos repartos al azar (semilla fija → reproducible) se queda el que
 * mejor estratifica: los dos montones con CARGA, IMPACTO y bloque nuevo, las
 * dos temporadas y (si hay ≥ 2) semanas de test, cada estrato cerca del 40 %.
 *
 * PURO (sin E/S). Lo llama solo `scripts/eval/progresion-semana-bucle.ts`.
 */

import { prng } from "@/lib/periodization/evaluar-progresion-semana";

/** «tras descarga» = la N es la descarga y la N+1 la primera carga del bloque nuevo (D→C, el punto medio). */
export type TipoDeSemana = "CARGA" | "IMPACTO" | "bloque nuevo" | "tras descarga";
export const TIPOS_DE_SEMANA: readonly TipoDeSemana[] = ["CARGA", "IMPACTO", "bloque nuevo", "tras descarga"];
export type Monton = "ajuste" | "prueba";

export interface ParDelBanco {
  /** El lunes de la N (único). */
  id: string;
  /** La unidad de reparto (el tramo de semanas de carga contiguas de la N). */
  unidad: number;
  tipo: TipoDeSemana;
  temporada: number;
  test: boolean;
  /** Índices de las semanas que VE quien propone: la historia y la N. */
  vistas: readonly number[];
  /** Índice de la semana que es su verdad (la N+1). */
  verdad: number;
  /** Ya se ha mirado al afinar (banco v1): nunca va a PRUEBA ni deja ver nada a la PRUEBA. */
  yaVisto: boolean;
}

export interface Reparto {
  semilla: number;
  intento: number;
  puntuacion: number;
  fraccionPrueba: number;
  /** Unidad → montón. */
  unidades: Map<number, Monton>;
  /** Par → montón, o fuera (con su motivo). */
  monton: Map<string, Monton | "fuera">;
  motivoFuera: Map<string, string>;
}

/** Cuántos repartos al azar se prueban (con la semilla, siempre los mismos). */
const INTENTOS = 4000;

/** Se ven: la historia/N de uno contiene la verdad del otro (en cualquier sentido). */
const seVen = (p: ParDelBanco, q: ParDelBanco) => q.vistas.includes(p.verdad) || p.vistas.includes(q.verdad);

/** Qué pares se quitan por frontera: los de PRUEBA que tocan uno ya visto; después, los del AJUSTE que tocan la PRUEBA. */
function fronteras(pares: readonly ParDelBanco[], unidades: Map<number, Monton>): Map<string, string> {
  const fuera = new Map<string, string>();
  const vistos = pares.filter((q) => q.yaVisto);
  for (const p of pares) {
    if (unidades.get(p.unidad) !== "prueba") continue;
    const v = vistos.find((q) => seVen(p, q));
    if (v) fuera.set(p.id, `frontera con ${v.id}, ya visto (banco v1): se ven su historia/N y la verdad del otro`);
  }
  const prueba = pares.filter((p) => unidades.get(p.unidad) === "prueba" && !fuera.has(p.id));
  for (const q of pares) {
    if (unidades.get(q.unidad) !== "ajuste") continue;
    for (const p of prueba) {
      if (q.vistas.includes(p.verdad)) {
        fuera.set(q.id, `frontera: su historia/N contiene la verdad de ${p.id} (PRUEBA)`);
        break;
      }
      if (p.vistas.includes(q.verdad)) {
        fuera.set(q.id, `frontera: su verdad está en la historia/N de ${p.id} (PRUEBA)`);
        break;
      }
    }
  }
  return fuera;
}

function puntuarReparto(pares: readonly ParDelBanco[], unidades: Map<number, Monton>, fraccion: number): { puntuacion: number; fuera: Map<string, string> } {
  const fuera = fronteras(pares, unidades);
  const dentro = pares.filter((p) => !fuera.has(p.id));
  const enPrueba = (p: ParDelBanco) => unidades.get(p.unidad) === "prueba";
  const nP = dentro.filter(enPrueba).length;
  let s = Math.abs(nP / Math.max(1, dentro.length) - fraccion) * 20;
  const estrato = (filtro: (p: ParDelBanco) => boolean, obligatorio: boolean) => {
    const xs = dentro.filter(filtro);
    const enP = xs.filter(enPrueba).length;
    const enA = xs.length - enP;
    if (xs.length === 0) return;
    if (obligatorio && (enP === 0 || enA === 0)) s += 100;
    s += Math.abs(enP / xs.length - fraccion) * 3;
  };
  for (const t of TIPOS_DE_SEMANA) estrato((p) => p.tipo === t, true);
  const temporadas = [...new Set(pares.map((p) => p.temporada))];
  for (const t of temporadas) estrato((p) => p.temporada === t, true);
  for (const t of TIPOS_DE_SEMANA) for (const te of temporadas) estrato((p) => p.tipo === t && p.temporada === te, false);
  estrato((p) => p.test, pares.filter((p) => p.test).length >= 2);
  s += fuera.size * 0.6;
  return { puntuacion: s, fuera };
}

/** El reparto. PURO y reproducible con la semilla. */
export function repartirEnMontones(pares: readonly ParDelBanco[], semilla: number, fraccionPrueba = 0.4): Reparto {
  const ids = [...new Set(pares.map((p) => p.unidad))].sort((a, b) => a - b);
  const vetadas = new Set(pares.filter((p) => p.yaVisto).map((p) => p.unidad));
  let mejor: Reparto | null = null;
  for (let t = 0; t < INTENTOS; t++) {
    const r = prng(semilla * 1009 + t);
    const unidades = new Map<number, Monton>(ids.map((u) => [u, !vetadas.has(u) && r() < fraccionPrueba ? "prueba" : "ajuste"] as const));
    const { puntuacion, fuera } = puntuarReparto(pares, unidades, fraccionPrueba);
    if (mejor && puntuacion >= mejor.puntuacion) continue;
    const monton = new Map<string, Monton | "fuera">(pares.map((p) => [p.id, fuera.has(p.id) ? "fuera" : unidades.get(p.unidad)!] as const));
    mejor = { semilla, intento: t, puntuacion, fraccionPrueba, unidades, monton, motivoFuera: fuera };
  }
  if (!mejor) throw new Error("reparto: no hay pares");
  return mejor;
}
