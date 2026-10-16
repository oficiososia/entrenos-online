/**
 * LA TEMPORADA DE UN DÍA — el corte del 1 de julio.
 *
 * Decisión B del dueño (14-oct-2026, `docs/specs/importador-tp-atletas/
 * propuesta.md` §6): las temporadas se cortan el **1 de julio**, la fecha de
 * sus propias descargas (1-jul → 1-jul). El día 1-jul ABRE la temporada nueva:
 * la 24/25 es 2024-07-01 → 2025-06-30. No se deduce por carrera A (que a veces
 * ni tiene fila).
 *
 * Es un parámetro y no una verdad: si un día el corte cambia, se cambia
 * `CORTE_DE_TEMPORADA` aquí y en ningún otro sitio.
 *
 * Lo llaman `pasada-en-seco.ts` (que cuenta las temporadas que salen de cada
 * atleta), `lib/corpus/temporadas-core.ts` (las `corpus_temporadas`) y
 * `lib/corpus/leer.ts` (la etiqueta «24/25»). Puro.
 */

/** Mes (1-12) y día en que empieza una temporada. */
export const CORTE_DE_TEMPORADA = { mes: 7, dia: 1 } as const;

export interface Temporada {
  /** Primer día, `AAAA-MM-DD`. */
  inicio: string;
  /** Último día (incluido), `AAAA-MM-DD`. */
  fin: string;
  /** `24/25`. */
  etiqueta: string;
}

const dos = (n: number) => String(n).padStart(2, "0");

/** La temporada a la que pertenece un día `AAAA-MM-DD`. */
export function temporadaDe(dia: string): Temporada {
  const anio = Number(dia.slice(0, 4));
  const mes = Number(dia.slice(5, 7));
  const diaDelMes = Number(dia.slice(8, 10));
  const { mes: mc, dia: dc } = CORTE_DE_TEMPORADA;
  const desdeElCorte = mes > mc || (mes === mc && diaDelMes >= dc);
  const a = desdeElCorte ? anio : anio - 1;
  // El último día de la temporada es el anterior al corte del año siguiente.
  const finDate = new Date(Date.UTC(a + 1, mc - 1, dc - 1));
  const fin = `${finDate.getUTCFullYear()}-${dos(finDate.getUTCMonth() + 1)}-${dos(finDate.getUTCDate())}`;
  return {
    inicio: `${a}-${dos(mc)}-${dos(dc)}`,
    fin,
    etiqueta: `${dos(a % 100)}/${dos((a + 1) % 100)}`,
  };
}
