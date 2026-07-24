/**
 * Capa PURA: separa la ANOTACIÓN DE EJECUCIÓN de la ESTRUCTURA dentro de una
 * descripción de entreno (`workouts.description`).
 *
 * ── El problema ────────────────────────────────────────────────────────────
 * En `workouts.description` conviven hoy dos cosas de naturaleza distinta:
 *
 *   (a) ESTRUCTURA   — series, volúmenes, zonas y descansos. ESCALA por nivel.
 *                      `10x1' PZ6 r'=1' PZ2`  →  N6 hace `6x1'`, N10 hace `16x1'`.
 *   (b) ANOTACIÓN    — cómo/dónde ejecutarlo. NO es dosis y NO escala por nivel.
 *                      `cuesta 5-7%` vale igual para un N3 que para un N9.
 *
 * Medido sobre los 2.466 peldaños del catálogo: en las 263 celdas
 * (disciplina × zona × objetivo × peldaño) que existen en más de un nivel, la
 * anotación es IDÉNTICA en los 10 niveles — 0 casos de variación. La estructura
 * sí cambia. Ese es el fundamento empírico de separarlas: al regenerar un nivel
 * se reescribe (a) y (b) debe sobrevivir intacta.
 *
 * ── El contrato ────────────────────────────────────────────────────────────
 * `splitDescription(text) → { structureText, annotation }` cumple SIEMPRE:
 *
 *   1. Es una partición, no una reescritura: no inventa, no traduce, no
 *      normaliza el vocabulario del entrenador. La anotación sale literal.
 *   2. Es CONSERVADORA por diseño. Solo separa lo que reconoce en una lista
 *      blanca cerrada y verificada contra el corpus. Ante la duda deja TODO en
 *      `structureText` y devuelve `annotation: null`. Es peor mutilar un
 *      entreno que dejar una nota pegada al texto.
 *   3. Es idempotente: `split(split(x).structureText).annotation === null`.
 *
 * ── Qué NO separa (y por qué) ──────────────────────────────────────────────
 * Casos límite del corpus que se dejan deliberadamente en `structureText`
 * porque son —o pueden ser— estructura:
 *
 *   · `al 100%`                → es la INTENSIDAD del paso, no el terreno.
 *   · `r= bajada`, `r':la bajada` → la bajada ES el descanso; quitarla borra un paso.
 *   · `1' all out`             → intensidad del último paso.
 *   · `progresivo PZ5 a PZ6`   → una rampa: estructura pura.
 *   · `120' continuo Z2`       → un paso continuo: estructura pura.
 *   · `600 remadas/técnica/nado Z1` → un bloque de 600 m que escala 600→500→400.
 *   · `10" de pie + 30" sentado` → la posición es lo ÚNICO que distingue dos
 *                                 pasos consecutivos; separarla los fusiona.
 *   · `R':3' activo`           → califica la calidad del descanso.
 *   · `alcanzando 95%fcmax en el ultimo minuto` → instrucción posicional que
 *                                 referencia un tramo concreto de la estructura.
 *   · `Puerto 4km sensacion PZ4/Z5 …` → aquí `Puerto` es el sujeto de la frase
 *                                 y `4km` su distancia; no es una cláusula suelta.
 *   · `crol`                   → descripción degenerada (solo el estilo).
 *
 * NO tiene "server-only": es pura y la importan servidor y cliente.
 */

/* -------------------------------------------------------------------------- */
/* Tipos                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Familia de anotación reconocida.
 * - `gradient` — pendiente explícita: `cuesta 5-7%`, `cuesta 3-4%`, `cuesta 5%`.
 * - `terrain`  — terreno como cláusula completa: `en llano`, `subiendo puerto`.
 */
export type AnnotationKind = "gradient" | "terrain";

export interface DescriptionSplit {
  /** La descripción sin las cláusulas de anotación reconocidas. Nunca vacía. */
  structureText: string;
  /**
   * La anotación de ejecución, literal como la escribió el entrenador.
   * `null` cuando no se reconoce ninguna con confianza (el caso mayoritario).
   * Varias cláusulas se unen con `" · "` en el orden en que aparecían.
   */
  annotation: string | null;
  /** Familias reconocidas, sin repetir, en orden de aparición. Para auditar. */
  kinds: AnnotationKind[];
}

/* -------------------------------------------------------------------------- */
/* Lista blanca de patrones                                                   */
/* -------------------------------------------------------------------------- */

interface AnnotationPattern {
  kind: AnnotationKind;
  /** Debe ser global (`g`) e insensible a mayúsculas (`i`). */
  re: RegExp;
}

/**
 * Lista blanca CERRADA. Cada patrón está verificado contra el corpus real:
 * al quitarlo, lo que queda sigue siendo notación válida y completa.
 *
 * Añadir un patrón aquí exige haber comprobado esa propiedad sobre datos
 * reales. Ante la duda, NO se añade: el coste de no separar es cosmético;
 * el de separar mal es perder dosis del entreno.
 */
const PATTERNS: readonly AnnotationPattern[] = [
  // `cuesta 5-7%`, `cuesta 3-4%`, `cuesta 5%`, `cuesta 5 - 7 %`, `cuesta5-7%`.
  // Exige el literal "cuesta" + número + "%", así que nunca captura `95%fcmax`
  // ni `al 100%`.
  { kind: "gradient", re: /cuesta\s*\d+(?:\s*[-–]\s*\d+)?\s*%/gi },
  // Cláusulas de terreno completas e inequívocas.
  { kind: "terrain", re: /\ben\s+llano\b/gi },
  { kind: "terrain", re: /\bsubiendo\s+puerto\b/gi },
];

interface Hit {
  start: number;
  end: number;
  literal: string;
  kind: AnnotationKind;
}

/* -------------------------------------------------------------------------- */
/* API                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Separa estructura y anotación de ejecución.
 *
 * @example
 * splitDescription("10x1' cuesta 5-7% PZ6 r'=1' PZ2")
 * // → { structureText: "10x1' PZ6 r'=1' PZ2", annotation: "cuesta 5-7%", kinds: ["gradient"] }
 *
 * @example  Conservadora: no reconoce nada → no toca el texto.
 * splitDescription("4x(3x 40\"Z7 - 10\" de pie + 30\" sentado r':2') R':4' Z1")
 * // → { structureText: <igual que la entrada>, annotation: null, kinds: [] }
 */
export function splitDescription(
  text: string | null | undefined,
): DescriptionSplit {
  const original = text ?? "";
  if (original.trim() === "") return intact(original);

  // 1. Recolectar todos los aciertos de la lista blanca, con su posición.
  const hits: Hit[] = [];
  for (const { kind, re } of PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(original)) !== null) {
      hits.push({
        start: m.index,
        end: m.index + m[0].length,
        literal: m[0],
        kind,
      });
      // Guardarraíl contra un patrón que pudiera casar vacío.
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  if (hits.length === 0) return intact(original);

  hits.sort((a, b) => a.start - b.start);

  // 2. Recortar cada cláusula, dejando fuera los solapes (no deberían darse,
  //    pero un solape corrompería los índices).
  const parts: string[] = [];
  const kept: Hit[] = [];
  let cursor = 0;
  for (const hit of hits) {
    if (hit.start < cursor) continue;
    // La coma que INTRODUCÍA la cláusula se va con ella: `PZ4, subiendo puerto`.
    parts.push(original.slice(cursor, hit.start).replace(/,[\s,]*$/u, " "));
    cursor = hit.end;
    kept.push(hit);
  }
  parts.push(original.slice(cursor));

  const structureText = tidy(parts.join(" "));

  // 3. Guardarraíl final: si al quitar la anotación lo que queda ya no parece un
  //    entreno (vacío o sin ninguna cifra), la separación era errónea → intacto.
  if (structureText === "" || !/\d/.test(structureText)) return intact(original);

  const annotation = dedupe(kept.map((h) => collapseSpaces(h.literal))).join(" · ");

  return { structureText, annotation, kinds: dedupe(kept.map((h) => h.kind)) };
}

/**
 * Reensambla las dos mitades. Inverso de `splitDescription` a efectos de
 * mostrar la descripción completa donde todavía se espera una sola cadena.
 */
export function joinDescription(
  structureText: string,
  annotation: string | null | undefined,
): string {
  const s = (structureText ?? "").trim();
  const a = (annotation ?? "").trim();
  if (a === "") return s;
  if (s === "") return a;
  return `${s} — ${a}`;
}

/* -------------------------------------------------------------------------- */
/* Internos                                                                   */
/* -------------------------------------------------------------------------- */

/** El texto se devuelve sin tocar y sin anotación. */
function intact(original: string): DescriptionSplit {
  return { structureText: original, annotation: null, kinds: [] };
}

/**
 * Cierra el hueco que dejó una cláusula extraída sin alterar la notación que
 * queda: colapsa los espacios sobrantes y vuelve a pegar los signos de
 * puntuación que se quedaron huérfanos.
 */
function tidy(carved: string): string {
  return collapseSpaces(carved)
    // `PZ5 . R'` → `PZ5. R'`
    .replace(/\s+([.,;:])/g, "$1")
    // `( 3x` → `(3x` ; `2' )` → `2')`
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    // Puntuación colgando al final del todo.
    .replace(/[\s,;.]+$/u, "")
    .trim();
}

function collapseSpaces(s: string): string {
  return s.replace(/[^\S\r\n]+/g, " ").trim();
}

function dedupe<T>(items: T[]): T[] {
  return [...new Set(items)];
}
