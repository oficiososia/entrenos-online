/**
 * DE DÓNDE VIENE UNA PIEZA — leído de `workout_sessions.notes`.
 *
 * `workout_sessions` NO tiene columna de procedencia. Hoy la procedencia vive
 * como PROSA dentro de `notes`, escrita por las migraciones que sembraron el
 * catálogo de calentamientos:
 *
 *   · `[recompuesto-historico-20260812] Calentamiento REAL del entrenador,
 *      recompuesto entero desde su histórico: 3 series, 1800 m, …`   (46 piezas)
 *   · `[compuesto-de-sus-series-20260812] COMPUESTO — él NO escribió este
 *      calentamiento. Es una combinación de 2 series REALES suyas…`   (5 piezas)
 *   · `Escrito 5 veces en la temporada 2025-26. Literal del entrenador, sin
 *      normalizar.`                                                  (las sueltas)
 *
 * AÑADIR UNA COLUMNA `provenance` NO ES DECISIÓN DE ESTE MÓDULO (hay trabajo en
 * curso del entrenador sobre eso). Este fichero es el LECTOR: convierte esa
 * prosa en algo que la pantalla pueda pintar sin inventarse nada. Si algún día
 * llega la columna, el único cambio es de dónde sale `kind` — la forma que
 * consume la UI no se mueve.
 *
 * PURO (sin IO, sin "use server"): se importa igual desde el Server Component
 * de la ficha y desde componentes de cliente.
 */

/**
 * - `historico`  — SUYO ENTERO: el calentamiento tal cual lo escribió, sacado
 *                  de su histórico de TrainingPeaks.
 * - `compuesto`  — NO lo escribió él: series REALES suyas combinadas por una
 *                  migración. La distinción que el entrenador pidió que se vea.
 * - `escrito`    — serie suya literal, sembrada por frecuencia ("Escrito N veces").
 * - `copia`      — copia editable de otra pieza (la hace "Duplicar para editar").
 *                  Va PRIMERO en la clasificación a propósito: una copia arrastra
 *                  la prosa del original, y sin esta rama el original haría pasar
 *                  a la copia por "suyo entero" aunque él ya la haya reescrito.
 * - `app`        — creada desde la aplicación (o sin rastro de procedencia).
 */
export type PieceProvenanceKind =
  | "historico"
  | "compuesto"
  | "escrito"
  | "copia"
  | "app";

/**
 * Marcador que planta `duplicatePiece` (app/(app)/library/piece-actions.ts).
 * Formato: `copia-de-<8 hex del id original>-<yyyymmdd>`.
 */
export const COPY_MARKER_PREFIX = "copia-de";

export interface PieceProvenance {
  kind: PieceProvenanceKind;
  /** Etiqueta corta del distintivo. */
  label: string;
  /** Una línea que dice de dónde viene, en su idioma. */
  summary: string;
  /**
   * `true` cuando el entrenador NO escribió la pieza tal como está. Es la
   * distinción que importa: un compuesto lleva series suyas, pero el CONJUNTO
   * lo montó una máquina.
   */
  synthesized: boolean;
  /** La nota sin el marcador `[...]`, para enseñarla tal cual. `null` si no queda nada. */
  detail: string | null;
  /** Marcador crudo (`recompuesto-historico-20260812`), o `null`. */
  marker: string | null;
  /** Veces que lo escribió, si la nota lo dice ("Escrito 5 veces…"). */
  timesWritten: number | null;
}

const MARKER_RE = /\[([a-z0-9-]+)\]/i;
const TIMES_RE = /escrito\s+(\d+)\s+ve(?:z|ces)/i;

/**
 * Lee la procedencia de una pieza a partir de su `notes`.
 *
 * `historicalUses` (columna `workout_sessions.historical_uses`) se usa como
 * segunda fuente para "veces escrito": las compuestas la tienen a NULL a
 * propósito — él nunca escribió el conjunto — y ese NULL es información, no un
 * hueco.
 */
export function readPieceProvenance(
  notes: string | null | undefined,
  historicalUses?: number | null,
): PieceProvenance {
  const raw = (notes ?? "").trim();
  const marker = MARKER_RE.exec(raw)?.[1] ?? null;
  const detailRaw = marker ? raw.replace(MARKER_RE, "").trim() : raw;
  const detail = detailRaw.length > 0 ? detailRaw : null;

  const timesFromNotes = TIMES_RE.exec(raw);
  const timesWritten =
    timesFromNotes != null
      ? Number.parseInt(timesFromNotes[1]!, 10)
      : typeof historicalUses === "number" && historicalUses > 0
        ? historicalUses
        : null;

  const base = { detail, marker, timesWritten };

  // PRIMERO: una copia arrastra la nota del original (con su "Literal suyo",
  // su "Escrito 2 veces"…). Si se clasificara por esa prosa, la copia se
  // presentaría como la pieza original — justo lo contrario de lo que el
  // duplicado es.
  if (marker?.startsWith(COPY_MARKER_PREFIX)) {
    return {
      ...base,
      kind: "copia",
      // La copia no hereda el recuento del original: él no escribió la copia.
      timesWritten: null,
      label: "Copia editable",
      summary:
        "Copia de otra pieza, ya tuya y editable. El original sigue intacto.",
      synthesized: false,
    };
  }

  if (marker?.startsWith("compuesto-de-sus-series")) {
    return {
      ...base,
      kind: "compuesto",
      label: "Compuesto",
      summary:
        "Él NO escribió este conjunto: son series reales suyas, copiadas literales y combinadas.",
      synthesized: true,
    };
  }

  if (marker?.startsWith("recompuesto-historico")) {
    return {
      ...base,
      kind: "historico",
      label: "Suyo, entero",
      summary:
        "Calentamiento real del entrenador, recompuesto entero desde su histórico. Sin normalizar ni generar.",
      synthesized: false,
    };
  }

  // Sin marcador: si la nota cuenta cuántas veces lo escribió, viene de su
  // histórico igualmente (las series sueltas sembradas por frecuencia).
  if (timesFromNotes != null || /literal del entrenador/i.test(raw)) {
    return {
      ...base,
      kind: "escrito",
      label: "Suyo, literal",
      summary:
        timesWritten != null
          ? `Escrito por él ${timesWritten} ${timesWritten === 1 ? "vez" : "veces"}, sin normalizar.`
          : "Literal del entrenador, sin normalizar.",
      synthesized: false,
    };
  }

  return {
    ...base,
    kind: "app",
    label: "Creado en la app",
    summary:
      "Sin rastro de procedencia en la nota: se creó desde la aplicación (o se importó sin marcarla).",
    synthesized: false,
  };
}
