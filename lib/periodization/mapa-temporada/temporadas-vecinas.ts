/**
 * temporadas-vecinas.ts — LA TEMPORADA SIN COSTURA (23-oct-2026,
 * docs/specs/temporada-continua/propuesta.md §5.3). Por debajo hay un
 * contenedor (plan) por dueño y temporada (corte 1-nov), y el mapa edita UNO.
 * Para que al cruzar el 1-nov no se note, la pantalla enseña también, en
 * solo lectura, las temporadas VECINAS del abierto:
 *   · `contenedoresVecinos`: el contenedor que acaba justo antes del abierto y
 *     el que empieza justo después (los que la tabla pinta a continuación);
 *   · `contenedoresQueTocanElMes`: los que tienen alguna semana en el mes
 *     abierto debajo de la tabla (sus semanas se leen y se pintan con su plan);
 *   · `columnasVecinas`: por lunes, de qué vecina y de qué bloque es la
 *     semana, para los tramos de solo lectura de la tabla;
 *   · `nombreDeBloqueVecino`: el mismo nombre que `nombreDeBloque`.
 * Los bloques no cruzan de una temporada a otra: cada uno se edita en la suya.
 *
 * Puro. La lectura de su estructura está en `temporadas-vecinas-queries.ts`;
 * lo pintan `tabla-del-mapa.tsx` y `mapa-del-atleta.tsx`. Lo prueba
 * `temporadas-vecinas.test.ts`.
 */

import type { EstructuraGuardada } from "./cambios-de-bloques";
import { lunesDe, lunesDelMes } from "./temporada";

/** Un contenedor vecino del abierto, con sus bloques y semanas guardados. */
export interface TemporadaVecina {
  id: string;
  inicio: string;
  fin: string;
  guardado: EstructuraGuardada;
}

interface ConFechas {
  id: string;
  inicio: string;
  fin: string;
}

/** El contenedor que acaba justo antes del abierto y el que empieza justo después (los que haya). */
export function contenedoresVecinos<T extends ConFechas>(abierto: ConFechas, otros: readonly T[]): T[] {
  const resto = otros.filter((c) => c.id !== abierto.id);
  const antes = resto.filter((c) => c.fin < abierto.inicio).sort((a, b) => b.fin.localeCompare(a.fin))[0];
  const despues = resto.filter((c) => c.inicio > abierto.fin).sort((a, b) => a.inicio.localeCompare(b.inicio))[0];
  return [antes, despues].filter((c): c is T => c != null);
}

/** Los contenedores con alguna semana en el mes `YYYY-MM` (`lunesDelMes`: también las partidas). */
export function contenedoresQueTocanElMes<T extends Omit<ConFechas, "id">>(contenedores: readonly T[], mes: string): T[] {
  const lunes = lunesDelMes(mes);
  return contenedores.filter((c) => lunes.some((l) => lunesDe(c.inicio) <= l && l <= c.fin));
}

export interface ColumnaVecina {
  /** Índice en la lista de vecinas. */
  vecina: number;
  /** Índice del bloque en su `guardado.bloques`. */
  bloque: number;
  /** `microcycles.microcycle_type` de la semana (null = sin poner). */
  tipo: string | null;
}

/** Por lunes, de qué vecina y de qué bloque es cada semana guardada de las vecinas. */
export function columnasVecinas(vecinas: readonly TemporadaVecina[]): Map<string, ColumnaVecina> {
  const out = new Map<string, ColumnaVecina>();
  vecinas.forEach((v, vecina) => {
    const bloquePorId = new Map(v.guardado.bloques.map((b, i) => [b.id, i] as const));
    for (const s of v.guardado.semanas) {
      const bloque = bloquePorId.get(s.mesocycle_id);
      if (bloque == null || out.has(s.lunes)) continue;
      out.set(s.lunes, { vecina, bloque, tipo: s.microcycle_type });
    }
  });
  return out;
}

/** Los lunes de todas las semanas de las vecinas (lo que la tabla tiene que abarcar). */
export function lunesDeLasVecinas(vecinas: readonly TemporadaVecina[]): string[] {
  return vecinas.flatMap((v) => v.guardado.semanas.map((s) => s.lunes)).sort();
}

/** El nombre del bloque `i` de una vecina: su objetivo o «Bloque N», como `nombreDeBloque`. */
export function nombreDeBloqueVecino(v: TemporadaVecina, i: number): string {
  const o = v.guardado.bloques[i]?.objetivo?.trim();
  return o ? o : `Bloque ${i + 1}`;
}
