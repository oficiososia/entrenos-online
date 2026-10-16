/**
 * SU TABLA DE SALIDAS — la salida que él escribe para cada pieza en cada nivel.
 *
 * Qué hace: lee sus peldaños de una celda y apunta, por (distancia de la pieza,
 * zona, nivel, `variation_index`), las salidas `C/` que escribe. Es la tabla de
 * la que sale TODA salida que la derivación escribe: nunca una proporcional
 * (él: `75 C/1’30`; la proporción: `1’19"`). Diseño:
 * `docs/specs/rejilla-derivada/propuesta.md` §2.2 «Salida de una pieza nueva».
 *
 * Por qué por NIVEL y no por celda: sus 50 de natación·Z6·habilidad salen
 * `C/1’30` en N1-N3, `C/1’15` en N4-N6 y `C/1’` en N7-N10. Bajar un peldaño de
 * N4 a N3 le cambia la salida al 50 aunque nadie toque el 50: es el nivel, no
 * un operador (y así lo mide el oráculo).
 *
 * Dos salidas para la misma pieza en el mismo nivel son A PROPÓSITO (doctrina
 * del 25-ago): la tabla las guarda las dos y no elige una — `salidaParaPieza`
 * devuelve `null` y quien llama no ofrece nada (§8.5: nunca inventar).
 *
 * Quién lo llama: `oraculo.ts`, `lib/library/derivar-nivel.ts`.
 */

import { leerSesion } from "@/lib/workouts/sesion-leida";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import type { CeldaDerivable } from "./celda";

interface Entrada {
  distancia: number;
  zona: string;
  nivel: number;
  vi: number;
  salida: number;
}

export interface TablaDeSalidas {
  /** Sus salidas (s) para esa pieza en ese nivel (cualquier peldaño), de menor a mayor. */
  en(distancia: number, zona: string | null, nivel: number): number[];
  /** Todas las salidas suyas de esa pieza en la celda, de menor a mayor. */
  deLaPieza(distancia: number, zona: string | null): number[];
  /**
   * La salida para esa pieza en `nivel`, en el orden de §2.2: la suya en ese
   * nivel; si no la escribe ahí, la de su columna (mismo `variation_index`) en
   * el nivel más cercano; si no, la de la zona en el nivel más cercano. `null`
   * si en el primer sitio donde la escribe hay DOS (a propósito) o si no la
   * escribe en ninguno.
   */
  salidaParaPieza(distancia: number, zona: string | null, nivel: number, vi: number | null): number | null;
  /** La suya EN ese nivel si es una sola; `null` si no la escribe ahí o escribe dos. */
  unicaEnNivel(distancia: number, zona: string | null, nivel: number): number | null;
}

/**
 * EL RITMO DE UNA SALIDA (s por 100 m) que se cree: ni más rápido que `min` ni
 * más lento que `max`. Es un PARÁMETRO (`OpcionesDeDerivacion.ritmoDeSalida`).
 *
 * POR QUÉ (medido el 16-oct): su N8·#9 de natación·Z6·mantenimiento escribe
 * «2x25Z6 C/35’». En su notación `’` es el minuto, así que el lector lo lee
 * como 35 MINUTOS (2100 s, 8400 s/100) — casi seguro quería 35". Esa salida
 * entraba en su tabla y la −dens de cada 25 m de la celda («la siguiente salida
 * más lenta») la escribía: «6x25Z6 C/35’», 63 derivadas con una salida de 35
 * minutos para 25 m. No era la notación (35" se reescribe «35"» y 1’ ↔ 1’05):
 * era el número. Con este listón su `C/35’` no entra en la tabla, y la
 * derivación rechaza cualquier salida fuera de él.
 */
export const RITMO_DE_SALIDA = { min: 40, max: 360 } as const;

/** ¿Se cree una salida de `salida` s para `distancia` m? */
export function salidaPlausible(
  distancia: number,
  salida: number,
  ritmo: { min: number; max: number } = RITMO_DE_SALIDA,
): boolean {
  if (!(distancia > 0) || !(salida > 0)) return false;
  const porCien = (salida / distancia) * 100;
  return porCien >= ritmo.min && porCien <= ritmo.max;
}

/** La tabla de una celda, de SUS peldaños (`esDelEntrenador`). */
export function tablaDeSalidas(
  celda: CeldaDerivable,
  ritmo: { min: number; max: number } = RITMO_DE_SALIDA,
): TablaDeSalidas {
  const entradas: Entrada[] = [];
  const z = (zona: string | null) => (zona ?? celda.zona).toUpperCase();
  for (const p of celda.peldanos) {
    if (!esDelEntrenador(p.source)) continue;
    const s = leerSesion(p.texto, celda.disciplina, { zonaDeCelda: celda.zona });
    if (!s) continue;
    for (const pz of s.piezas) {
      if (pz.salidaValor == null || pz.unidad !== "m") continue;
      // Una salida que no se cree para su pieza (su «C/35’» en un 25) no es
      // doctrina: es un número mal leído. No se aprende de ella.
      if (!salidaPlausible(pz.valor, pz.salidaValor, ritmo)) continue;
      entradas.push({ distancia: pz.valor, zona: z(pz.zona), nivel: p.nivel, vi: p.variation_index, salida: pz.salidaValor });
    }
  }
  const unicos = (xs: number[]) => [...new Set(xs)].sort((a, b) => a - b);
  const filtra = (distancia: number, zona: string | null) =>
    entradas.filter((e) => e.distancia === distancia && e.zona === z(zona));

  /** Recorre los niveles de más cerca a más lejos y devuelve el primero con dato. */
  const masCercano = (es: Entrada[], nivel: number): number[] | null => {
    for (let d = 0; d <= 10; d++) {
      for (const n of d === 0 ? [nivel] : [nivel - d, nivel + d]) {
        const xs = unicos(es.filter((e) => e.nivel === n).map((e) => e.salida));
        if (xs.length > 0) return xs;
      }
    }
    return null;
  };
  const una = (xs: number[] | null) => (xs && xs.length === 1 ? xs[0]! : null);

  return {
    en: (distancia, zona, nivel) => unicos(filtra(distancia, zona).filter((e) => e.nivel === nivel).map((e) => e.salida)),
    deLaPieza: (distancia, zona) => unicos(filtra(distancia, zona).map((e) => e.salida)),
    unicaEnNivel: (distancia, zona, nivel) =>
      una(unicos(filtra(distancia, zona).filter((e) => e.nivel === nivel).map((e) => e.salida))),
    salidaParaPieza(distancia, zona, nivel, vi) {
      const es = filtra(distancia, zona);
      const enNivel = unicos(es.filter((e) => e.nivel === nivel).map((e) => e.salida));
      if (enNivel.length === 1) return enNivel[0]!;
      if (enNivel.length > 1) {
        // Dos salidas suyas en ese nivel (a propósito): la de SU columna, si la
        // escribe ahí; si no, ninguna — no se elige por él.
        const deSuColumna = vi == null ? [] : unicos(es.filter((e) => e.nivel === nivel && e.vi === vi).map((e) => e.salida));
        return una(deSuColumna);
      }
      if (vi != null) {
        const col = masCercano(es.filter((e) => e.vi === vi), nivel);
        if (col) return una(col);
      }
      return una(masCercano(es, nivel));
    },
  };
}
