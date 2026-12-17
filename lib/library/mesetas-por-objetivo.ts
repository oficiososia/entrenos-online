/**
 * LAS MESETAS DE LA COLUMNA DE NIVELES (N1..N10), por objetivo — su ley medida.
 *
 * Qué es: cuántos escalones distintos tiene una columna de diez niveles y qué
 * niveles comparten el MISMO entreno tal cual. Medido el 2026-08-24 sobre las
 * 3 celdas completas de `ciclismo · Z6` (300 peldaños suyos, 270 escalones,
 * con el nivel y el peldaño etiquetados por él en TrainingPeaks). La meseta
 * depende del OBJETIVO, no de la zona: activar y habilidad comparten forma
 * (7 escalones); mantenimiento tiene 4.
 *
 * Sustituye al ejemplo «N1=N2=N3 · N4=N5 · N6=N7=N8 · N9=N10» que los prompts
 * daban como «válido» y que ninguna de sus celdas medidas sigue (decisión del
 * dueño, 17-dic-2026). Lo dictado por él se mantiene: «puede que dos niveles o
 * tres juntos tengan el mismo entreno tal cual» (metodologia-destilada.md
 * §4.bis N1). Por eso aquí NO se prohíben tres niveles iguales seguidos:
 * mantenimiento los tiene dos veces.
 *
 * Fuera de esos tres objetivos (y fuera de ciclismo Z6) no hay medida: el texto
 * lo dice y no inventa una forma.
 *
 * Quién lo usa: el texto (`TEXTO_MESETAS_POR_OBJETIVO`) lo importan el prompt
 * del copiloto de biblioteca (`lib/ai/library-agent-prompt.ts`), el de la
 * columna del catálogo (`COLUMN_SYSTEM`, `lib/ai/catalog-generators.ts`) y la
 * rúbrica del juez del banco (`scripts/eval/claude-copilot-rejuicio-doctrina.ts`).
 * `escalonesDeLaColumna` es la comprobación del banco
 * (`scripts/eval/claude-copilot-mesetas.ts`). El tope de textos distintos de
 * `verificarColumna` (`MAX_VALORES_DISTINTOS`, 7) es otra medida —la mediana
 * de sus escaleras— y no se deriva de aquí. Puro, sin E/S.
 */

/** Los niveles que comparten entreno, en orden. Cada grupo es UN escalón. */
export type MesetasDeColumna = readonly (readonly number[])[];

export interface MesetaMedida {
  /** Los `objective_code` del catálogo a los que se aplica. */
  objetivos: readonly string[];
  mesetas: MesetasDeColumna;
}

/** Procedencia de la medida, para citarla en los prompts. */
export const PROCEDENCIA_MESETAS = "medido en su histórico: ciclismo Z6, 3 celdas, 300 peldaños suyos";

export const MESETAS_MEDIDAS: readonly MesetaMedida[] = [
  {
    objetivos: ["desarrollo_activar", "desarrollo_habilidad"],
    mesetas: [[1, 2], [3, 4], [5], [6], [7, 8], [9], [10]],
  },
  {
    objetivos: ["mantenimiento"],
    mesetas: [[1, 2], [3, 4, 5], [6, 7, 8], [9, 10]],
  },
];

/** El mayor número de escalones medido en una columna de diez niveles. */
export const MAX_ESCALONES_MEDIDOS = Math.max(...MESETAS_MEDIDAS.map((m) => m.mesetas.length));

/** `[[1,2],[3,4,5]]` → `N1=N2 · N3=N4=N5`. */
export function formaDeMesetas(mesetas: MesetasDeColumna): string {
  return mesetas.map((g) => g.map((n) => `N${n}`).join("=")).join(" · ");
}

/** La forma medida para un objetivo, o `null` si ese objetivo no está medido. */
export function mesetaMedidaDe(objetivo: string | null | undefined): MesetaMedida | null {
  if (!objetivo) return null;
  return MESETAS_MEDIDAS.find((m) => m.objetivos.includes(objetivo)) ?? null;
}

/**
 * El bloque de doctrina del escalonado, UNO para los prompts y la rúbrica.
 * Sangrado con dos espacios para ir debajo de un guion.
 */
export const TEXTO_MESETAS_POR_OBJETIVO = [
  "- ESCALONADO, NO CONTINUO. Los 10 niveles son unos POCOS escalones repetidos, no 10 entrenos",
  "  distintos: niveles consecutivos (dos, o tres) llevan el MISMO entreno tal cual, sin cambiar",
  "  nada; el entreno solo cambia al saltar de escalón. Cuántos escalones hay y dónde caen las",
  "  mesetas DEPENDE DEL OBJETIVO. Su forma por objetivo",
  `  (${PROCEDENCIA_MESETAS}):`,
  ...MESETAS_MEDIDAS.map(
    (m) => `    ${m.objetivos.join(" y ")}: ${m.mesetas.length} escalones — ${formaDeMesetas(m.mesetas)}`,
  ),
  "  En los demás objetivos no hay medida: mantén el escalonado (dos o tres niveles juntos) sin",
  "  copiar una forma fija. No devuelvas una rampa con un valor distinto en cada nivel.",
].join("\n");

export interface EscalonesDeColumna {
  /** Escalones distintos (rachas de niveles consecutivos con el mismo texto). */
  escalones: number;
  /** Las mesetas leídas, p. ej. `N1=N2 · N3 · …`. */
  forma: string;
  /** Lo medido para su objetivo, o `null` si no hay medida. */
  esperado: { escalones: number; forma: string } | null;
  /** ¿Coincide el número de escalones con lo medido? `null` sin medida. */
  cuadraConLoMedido: boolean | null;
}

/**
 * Lee las mesetas de una columna: niveles CONSECUTIVOS con el mismo texto
 * (espacios y mayúsculas aparte) forman un escalón. Lo usa el banco del
 * copiloto para comprobar cada familia contra su objetivo.
 */
export function escalonesDeLaColumna(
  niveles: readonly { level_n: number; text: string }[],
  objetivo: string | null | undefined,
): EscalonesDeColumna {
  const normal = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
  const orden = [...niveles].sort((a, b) => a.level_n - b.level_n);
  const grupos: number[][] = [];
  let previo: string | null = null;
  for (const n of orden) {
    const t = normal(n.text);
    if (previo !== null && t === previo) grupos[grupos.length - 1]!.push(n.level_n);
    else grupos.push([n.level_n]);
    previo = t;
  }
  const medida = mesetaMedidaDe(objetivo);
  return {
    escalones: grupos.length,
    forma: formaDeMesetas(grupos),
    esperado: medida ? { escalones: medida.mesetas.length, forma: formaDeMesetas(medida.mesetas) } : null,
    cuadraConLoMedido: medida ? grupos.length === medida.mesetas.length : null,
  };
}
