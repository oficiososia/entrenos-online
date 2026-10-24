// ESPEJO de entrenos-atleta/lib/importacion-tp/temporada.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA TEMPORADA DE UN DÍA — el corte de temporada, en UN sitio.
 *
 * Una temporada es un año que empieza el día del corte y acaba la víspera del
 * corte siguiente. El corte es un PARÁMETRO con nombre, `CORTE_DE_TEMPORADA`,
 * y no una verdad: el entrenador dice que las fechas de corte son arbitrarias
 * y que su temporada real suele ir de **noviembre a octubre** (20-oct-2026).
 * Por eso el corte por defecto es el **1 de noviembre**: la 24/25 es
 * 2024-11-01 → 2025-10-31. (Hasta el 20-oct era el 1-jul, decisión B del
 * 14-oct, `docs/specs/importador-tp-atletas/propuesta.md` §6, la fecha de sus
 * primeras descargas. Las temporadas que se guardaron con aquel corte NO se
 * recalculan: el histórico es una línea continua y la temporada una ventana;
 * `lib/corpus/temporadas-core.ts` cuelga cada día de la guardada que lo
 * contiene y recorta las nuevas para no pisarlas.)
 *
 * Todo el código que agrupa por temporada pasa por `temporadaDe`; quien
 * necesite otro corte (un atleta con otra temporada, un informe) lo pasa como
 * segundo argumento en vez de recalcularlo a mano. Si un día cambia el corte
 * de todos, se cambia `CORTE_DE_TEMPORADA` aquí y en ningún otro sitio.
 *
 * La ETIQUETA de una temporada ya guardada sale de sus propias fechas
 * (`etiquetaDeTemporada(desde, hasta)`), nunca de volver a cortar su `desde`:
 * una fila guardada con otro corte seguiría diciendo bien de qué años es.
 *
 * Lo llaman `pasada-en-seco.ts` (las temporadas que salen de cada atleta),
 * `planificadas-core.ts` (las temporadas que reciben días, antes de saber
 * las guardadas), `lib/corpus/temporadas-core.ts` (las `corpus_temporadas`
 * que faltan, recortadas),
 * `lib/corpus/leer.ts` y `scripts/eval/resumen-temporada-ab.ts` (la
 * etiqueta «24/25», con `etiquetaDeTemporada`) y `lib/carga/periodo-curva.ts`
 * (los periodos «Temporada actual/anterior» de la curva de potencia). Puro.
 */

/** Mes (1-12) y día en que empieza una temporada. */
export interface CorteDeTemporada {
  mes: number;
  /** 1-28: un corte el 29, 30 o 31 no existe todos los meses (ni todos los años). */
  dia: number;
}

/** El corte de temporada por defecto: el 1 de noviembre (la temporada va de noviembre a octubre). */
export const CORTE_DE_TEMPORADA: Readonly<CorteDeTemporada> = Object.freeze({ mes: 11, dia: 1 });

export interface Temporada {
  /** Primer día, `AAAA-MM-DD`. */
  inicio: string;
  /** Último día (incluido), `AAAA-MM-DD`. */
  fin: string;
  /** `24/25`. */
  etiqueta: string;
}

const dos = (n: number) => String(n).padStart(2, "0");

/** ¿Es un corte que existe todos los años? Lanza si no: un corte imposible es un error de código. */
export function comprobarCorte(corte: CorteDeTemporada): CorteDeTemporada {
  if (!Number.isInteger(corte.mes) || corte.mes < 1 || corte.mes > 12 || !Number.isInteger(corte.dia) || corte.dia < 1 || corte.dia > 28) {
    throw new RangeError(`Corte de temporada imposible: mes ${corte.mes}, día ${corte.dia} (mes 1-12, día 1-28).`);
  }
  return corte;
}

/**
 * La etiqueta de una temporada por sus fechas: el año de su primer día y el
 * de su último, con dos cifras (`2024-11-01 → 2025-10-31` = «24/25»). Si una
 * temporada empezase y acabase el mismo año (corte el 1-ene), sale «2025».
 */
export function etiquetaDeTemporada(desde: string, hasta: string): string {
  const a = Number(desde.slice(0, 4));
  const b = Number(hasta.slice(0, 4));
  return a === b ? String(a) : `${dos(a % 100)}/${dos(b % 100)}`;
}

/** La temporada a la que pertenece un día `AAAA-MM-DD`, con el corte `corte` (por defecto, el de todos). */
export function temporadaDe(dia: string, corte: CorteDeTemporada = CORTE_DE_TEMPORADA): Temporada {
  const { mes: mc, dia: dc } = comprobarCorte(corte);
  const anio = Number(dia.slice(0, 4));
  const mes = Number(dia.slice(5, 7));
  const diaDelMes = Number(dia.slice(8, 10));
  const desdeElCorte = mes > mc || (mes === mc && diaDelMes >= dc);
  const a = desdeElCorte ? anio : anio - 1;
  // El último día de la temporada es el anterior al corte del año siguiente.
  const finDate = new Date(Date.UTC(a + 1, mc - 1, dc - 1));
  const fin = `${finDate.getUTCFullYear()}-${dos(finDate.getUTCMonth() + 1)}-${dos(finDate.getUTCDate())}`;
  const inicio = `${a}-${dos(mc)}-${dos(dc)}`;
  return { inicio, fin, etiqueta: etiquetaDeTemporada(inicio, fin) };
}
