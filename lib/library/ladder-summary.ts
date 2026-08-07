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

/* -------------------------------------------------------------------------- */
/* Reparto negrita / gris de un peldaño (Boceto B)                             */
/* -------------------------------------------------------------------------- */

/**
 * Un peldaño repartido en tres trozos para pintarlo como el coach lo lee:
 * **negrita lo que cambia, gris lo que no**.
 *
 * El corte NO es semántico ni sale de la IA: es el prefijo y el sufijo que este
 * peldaño COMPARTE con su vecino en la escalera. Por eso es honesto — si dos
 * peldaños consecutivos no comparten nada, no hay nada que atenuar y se dice.
 */
export interface LadderRungSplit {
  /** Prefijo común con el vecino — se pinta gris. */
  prefix: string;
  /** Lo que cambia respecto al vecino — se pinta en negrita. */
  changed: string;
  /** Sufijo común con el vecino — se pinta gris. */
  suffix: string;
  /** El texto es IDÉNTICO al del vecino → chip "= repite" y todo en gris. */
  repeats: boolean;
  /**
   * No hay nada común con el vecino (todo el texto es `changed`). La celda
   * cambia de arquitectura entre peldaños; se pinta en peso normal, porque una
   * línea entera en negrita no destaca nada — solo grita.
   */
  wholeLine: boolean;
}

/**
 * Trocea en unidades que NO se pueden partir por la mitad. El separador se
 * conserva como token propio (grupo de captura en el `split`), así que
 * reensamblar es un `join("")` exacto.
 *
 * Deliberadamente distinto de `TOKEN_BOUNDARY`: aquel recorta un prefijo
 * carácter a carácter y necesita una lista corta; aquí el diff se hace TOKEN a
 * token, así que puede ser más generoso (`;` `,` `)` separan de verdad en la
 * notación del coach) sin riesgo de cortar dentro de `18x500Z3` ni de `1'50"`.
 */
const RUNG_TOKENS = /(\s+|[;,()+·:/=])/;

function tokenize(text: string): string[] {
  return text.split(RUNG_TOKENS).filter((t) => t.length > 0);
}

/** Cuántos tokens iniciales comparten dos listas. */
function commonHead(a: readonly string[], b: readonly string[]): number {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a[i] === b[i]) i++;
  return i;
}

/** Cuántos tokens finales comparten dos listas, sin invadir `skip` iniciales. */
function commonTail(a: readonly string[], b: readonly string[], skip: number): number {
  const max = Math.min(a.length, b.length) - skip;
  let i = 0;
  while (i < max && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

function splitAgainst(text: string, ref: string): LadderRungSplit {
  if (text === ref) {
    return { prefix: text, changed: "", suffix: "", repeats: true, wholeLine: false };
  }
  const a = tokenize(text);
  const b = tokenize(ref);
  const head = commonHead(a, b);
  const tail = commonTail(a, b, head);
  const prefix = a.slice(0, head).join("");
  const suffix = tail > 0 ? a.slice(a.length - tail).join("") : "";
  const changed = a.slice(head, a.length - tail).join("");
  return {
    prefix,
    changed,
    suffix,
    repeats: false,
    wholeLine: prefix === "" && suffix === "",
  };
}

/**
 * Reparte cada peldaño contra su VECINO en la escalera: el anterior, o el
 * siguiente cuando es el primero (el peldaño 1 también tiene algo que enseñar).
 *
 * Con un solo peldaño no hay contra qué comparar: todo es `changed` y
 * `wholeLine`, que la UI pinta en peso normal. Los textos vacíos se conservan
 * en su posición (el llamante ya decide si los filtra) para que el índice de
 * cada split siga cuadrando con el del peldaño.
 */
export function splitLadderRungs(texts: readonly string[]): LadderRungSplit[] {
  return texts.map((text, i) => {
    const ref = i > 0 ? texts[i - 1] : texts[1];
    if (ref == null) {
      return { prefix: "", changed: text, suffix: "", repeats: false, wholeLine: true };
    }
    return splitAgainst(text, ref);
  });
}

/** Texto completo para el `title` del hover: un peldaño por línea. */
export function ladderTooltip(steps: readonly LadderStepText[]): string {
  return steps
    .map((s) => (s.text ?? "").trim())
    .filter((t) => t.length > 0)
    .map((t, i) => `${i + 1}. ${t}`)
    .join("\n");
}
