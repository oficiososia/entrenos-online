/**
 * forma-de-las-vecinas.ts — LAS HORAS (y el CTL REAL) de las semanas de las
 * temporadas vecinas, para las filas Horas · CTL · TSB del mapa (25-oct-2026).
 *
 * Las vecinas (`temporadas-vecinas.ts`) se pintan en solo lectura; hasta hoy
 * sus filas de forma salían «·». Aquí se calcula su mapa con la MISMA
 * composición que el abierto (`mapaDelBorrador`, `fuente.ts`) desde SUS
 * bloques guardados (`borradorDesdeGuardado`):
 *   · las HORAS de cada semana salen de sus bloques (y de sus horas a mano),
 *     sin lo puesto (`colocada`): es lo planificado en esa temporada;
 *   · CTL y TSB, SOLO si son la serie REAL (`origen_forma === "real"`, del PMC
 *     que ya trae el ancla en `pasado`). Lo previsto de otra temporada no se
 *     enseña: se proyectaría sin la carga de la temporada abierta de en medio,
 *     o sea, inventado. Sin dato real, «·».
 *
 * Puro. Lo llama `components/periodization/mapa-temporada/mapa-de-temporada.tsx`
 * y lo pinta `tabla-del-mapa.tsx`. Lo prueba `forma-de-las-vecinas.test.ts`.
 */

import { borradorDesdeGuardado } from "./cambios-de-bloques";
import { mapaDelBorrador } from "./fuente";
import type { TemporadaVecina } from "./temporadas-vecinas";

/** Lo que las filas de forma pintan de una semana de una vecina. */
export interface FormaDeSemanaVecina {
  horas_total: number;
  /** Solo el real (del PMC); `null` = no se sabe (o sería previsto). */
  ctl: number | null;
  tsb: number | null;
}

type ArgsDelMapa = Parameters<typeof mapaDelBorrador>[0];

/** Por lunes, las horas (y el CTL/TSB real) de las semanas de las vecinas. PURA. */
export function formaDeLasVecinas(args: {
  vecinas: readonly TemporadaVecina[];
  atleta: ArgsDelMapa["atleta"];
  grupo: ArgsDelMapa["grupo"];
  carrerasDelGrupo: ArgsDelMapa["carrerasDelGrupo"];
  mezclasPorBanda: ArgsDelMapa["mezclasPorBanda"];
  ciclo: number | null;
}): Map<string, FormaDeSemanaVecina> {
  const out = new Map<string, FormaDeSemanaVecina>();
  // Lo puesto es de la ventana del abierto: las horas de la vecina, de sus bloques.
  const atleta = args.atleta ? { ...args.atleta, colocada: null, estimacionPrevia: null } : null;
  const grupo = { ...args.grupo, colocada: null };
  for (const v of args.vecinas) {
    if (v.guardado.bloques.length === 0) continue;
    const suyas = new Set(v.guardado.semanas.map((s) => s.lunes));
    const mapa = mapaDelBorrador({
      borrador: borradorDesdeGuardado(v.guardado, args.ciclo),
      atleta,
      grupo,
      carrerasDelGrupo: args.carrerasDelGrupo,
      mezclasPorBanda: args.mezclasPorBanda,
    });
    for (const s of mapa.semanas) {
      if (s.bloque == null || !suyas.has(s.inicio) || out.has(s.inicio)) continue;
      const real = s.origen_forma === "real";
      out.set(s.inicio, { horas_total: s.horas_total, ctl: real ? s.ctl : null, tsb: real ? s.tsb : null });
    }
  }
  return out;
}
