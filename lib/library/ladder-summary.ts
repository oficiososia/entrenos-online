/**
 * Resumen legible de la escalera de una celda del catálogo.
 *
 * Problema que resuelve: en la rejilla, una celda solo decía "10 peldaños" y
 * había que abrirla para ver la progresión. Pero los 10 textos suelen
 * compartir casi todo — p.ej. `8x3'Z4 r=2'Z1`, `8x3'Z4 r=1'50"Z1`, …
 * `8x3'Z4 r=30"Z1`: lo único que progresa es el descanso. Mostrar los 10
 * textos enteros es ilegible; mostrar el PREFIJO COMÚN una vez y solo las
 * colas que cambian hace que la progresión se lea de un vistazo:
 *
 *     8x3'Z4 r=   ·   2'Z1 · 1'50"Z1 · … · 30"Z1
 *
 * Cuando no hay prefijo común (carrera Z3: `18x500Z3 r=20"Z1`, `15x600Z3
 * r=25"Z1`…) el prefijo sale vacío y las colas son los textos completos, que
 * también se leen bien.
 */

/** Un peldaño tal y como lo sirve la rejilla (ver CatalogSheetRow.peldanos). */
export interface LadderStepText {
  idx: number;
  text: string;
}

export interface LadderSummary {
  /** Parte común a TODOS los peldaños, cortada en frontera de token. "" si no la hay. */
  prefix: string;
  /** Cola variable de cada peldaño, en el orden recibido. */
  parts: string[];
  /**
   * true cuando la celda NO progresa: un único peldaño, o todos los textos
   * idénticos. Es la señal de "escalera de mentira" que el coach quiere ver
   * de un vistazo (hay ~106 bloques así, muchos de ellos relleno).
   */
  isDegenerate: boolean;
  /** Nº de peldaños con texto real. */
  count: number;
}

/**
 * Caracteres donde es seguro cortar el prefijo común. Cortar a mitad de un
 * número produce basura ("8x3'Z4 r=1" + "'50\"" vs "'"), así que el prefijo
 * se recorta hasta el último separador — nunca parte un valor por la mitad.
 */
const TOKEN_BOUNDARY = /[\s=+·:/(-]/;

/** Prefijo común carácter a carácter de todos los textos. */
function rawCommonPrefix(texts: readonly string[]): string {
  if (texts.length === 0) return "";
  let prefix = texts[0]!;
  for (const t of texts.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < t.length && prefix[i] === t[i]) i++;
    prefix = prefix.slice(0, i);
    if (prefix === "") break;
  }
  return prefix;
}

/**
 * Recorta el prefijo hasta la última frontera de token (incluida), para que
 * la cola empiece en un valor completo. Si no hay ninguna frontera, no hay
 * prefijo utilizable (devuelve "") — mejor enseñar los textos enteros que un
 * prefijo que corta un número.
 */
function trimToTokenBoundary(prefix: string): string {
  for (let i = prefix.length - 1; i >= 0; i--) {
    if (TOKEN_BOUNDARY.test(prefix[i]!)) return prefix.slice(0, i + 1);
  }
  return "";
}

/**
 * Resume una escalera. Ignora peldaños con texto vacío (celdas a medio
 * rellenar) para que no falseen ni el prefijo ni el conteo.
 */
export function summarizeLadder(steps: readonly LadderStepText[]): LadderSummary {
  const texts = steps.map((s) => (s.text ?? "").trim()).filter((t) => t.length > 0);

  if (texts.length === 0) {
    return { prefix: "", parts: [], isDegenerate: true, count: 0 };
  }

  const allIdentical = texts.every((t) => t === texts[0]);
  if (texts.length === 1 || allIdentical) {
    // Degenerada: no hay progresión que enseñar, solo el texto (una vez).
    return { prefix: "", parts: [texts[0]!], isDegenerate: true, count: texts.length };
  }

  const prefix = trimToTokenBoundary(rawCommonPrefix(texts));
  return {
    prefix,
    parts: texts.map((t) => t.slice(prefix.length)),
    isDegenerate: false,
    count: texts.length,
  };
}

/**
 * Línea de una sola fila para el modo COMPACTO: el arco de la escalera
 * (primera → última cola). En una celda estrecha es lo que más informa: de
 * dónde parte y a dónde llega.
 */
export function ladderArcLine(summary: LadderSummary): string {
  if (summary.count === 0) return "";
  if (summary.isDegenerate) return summary.parts[0] ?? "";
  const first = summary.parts[0] ?? "";
  const last = summary.parts[summary.parts.length - 1] ?? "";
  return `${first} → ${last}`;
}

/** Texto completo para el `title` del hover: un peldaño por línea. */
export function ladderTooltip(steps: readonly LadderStepText[]): string {
  return steps
    .map((s) => (s.text ?? "").trim())
    .filter((t) => t.length > 0)
    .map((t, i) => `${i + 1}. ${t}`)
    .join("\n");
}
