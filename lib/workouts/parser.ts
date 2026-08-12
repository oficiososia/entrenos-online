/**
 * Parser PURO de descripciones de entreno (texto de Borja) → `WorkoutStructure`.
 *
 * Fase E2 (determinista, ~70% cobertura). Lo que no encaje cae a `partial` o
 * `unparsed` para que la fase E3 (LLM gpt-5-mini) lo complete. NUNCA lanza:
 * cualquier error interno se captura y se devuelve como `unparsed`.
 *
 * Este módulo NO tiene "server-only": lo usan parser de migración (servidor) y
 * potencialmente el editor (cliente). NO importes nada server-only aquí.
 *
 * Gramática soportada (de 2374 descripciones reales):
 * - Reps:      `N x DIST/TIEMPO + ZONA pegada`  → `4x2500Z4`, `10x4'Z4`.
 * - Tiempo:    `'`=min `"`=seg                   → `1'30"`=90s, `30"`=30s.
 * - Recup intra: `r=`                            → `r=2'`, `r=100Z1`.
 * - Recup serie: `R=` / `R'=` / `R':`            → `R=200Z1`, `R':3'`.
 * - Anidado:   paréntesis recursivos             → `2x(3x200Z6 r=100Z1)200Z1`.
 * - Concat:    `+`.
 * - Natación salida cada: `c/` / `C/`            → send_off_s. Sub-series `;`.
 * - Alternativas ` o `, ciclismo libre (cuesta/de pie/progresivo PZ5…) →
 *   `partial`/`unparsed` con texto crudo en `note`.
 *
 * Ambigüedad metros vs segundos: por disciplina (`disciplineCode`).
 * - natacion/carrera: nº sin `'`/`"` = metros; con `'`/`"` = tiempo.
 * - ciclismo: número desnudo = tiempo (minutos) o texto libre.
 */

import {
  isValidStructure,
  type Step,
  type Target,
  type WorkoutStructure,
} from "@/lib/workouts/structure"

export type DisciplineCode = "natacion" | "ciclismo" | "carrera"

/**
 * Una FORMA que el parser no supo representar y guardó como algo más simple.
 *
 * No es lo mismo que `partial`/`unparsed`. Aquélla es la declaración de "me
 * dejé texto sin medir"; ésta es la de "medí, pero la FORMA que devuelvo no es
 * la que él escribió". El caso de libro es `2x60" prog a Z8`: sale medido y
 * con `status:"parsed"`, pero lo que era una progresión se guarda como un
 * intervalo plano con la zona de llegada. Aguas arriba eso se lee como verdad
 * completa, y no lo es.
 *
 * Se declara aquí en vez de degradar el `status` porque el `status` de esos
 * casos está FIJADO por decisión previa (P0-1, revisión 2026-08-05: subirlos a
 * `parsed` arregló que la BD midiera las repes soldadas). Cambiarlo ahora
 * volvería a romper eso. Y `structure_status` no tiene un valor para "aplané":
 * sus cuatro valores (`parsed|partial|manual|unparsed`) hablan de CUÁNTO se
 * midió, no de si la forma es fiel. Añadir un quinto es una decisión de
 * esquema (constraint en BD + consumidores) que no se toma desde aquí.
 */
export interface FlattenedNote {
  /** Identificador estable de la forma aplanada (para agrupar y medir). */
  kind: "progresion-sin-origen" | "rampa-sin-medida"
  /** El texto del entrenador que provocó el aplanado. */
  text: string
  /** Qué se perdió, en una frase. */
  reason: string
}

export interface ParseResult {
  ok: boolean
  structure: WorkoutStructure | null
  /** Estado de parseo, alineado con `workouts.structure_status`. */
  status: "parsed" | "partial" | "unparsed"
  /** Trozo de texto que no se pudo descomponer (si lo hay). */
  unparsedRemainder?: string
  /**
   * La OTRA capa: los trozos que no son ejecutables sino instrucciones para el
   * atleta ("subiendo puerto", "remadas/técnica/nado", "95%RZ6"). Es la misma
   * separación que hace TrainingPeaks entre el entreno estructurado que se
   * manda al reloj y la descripción que lee el atleta.
   *
   * Antes esto no existía y cada trozo así se convertía en un paso falso de
   * 1 metro que se sumaba al total: entrenos de 2700 m que medían 1 m. Ahora
   * el esqueleto medible sobrevive intacto y la prosa sale por aquí, para
   * guardarse en `workouts.execution_notes`.
   */
  executionNotes?: string
  /**
   * Formas que se APLANARON (ver `FlattenedNote`). Vacío/ausente = lo que se
   * devuelve tiene la misma forma que él escribió. Presente con
   * `status:"parsed"` = se midió todo, pero la forma NO es fiel: quien se fíe
   * de esta estructura para razonar sobre la INTENCIÓN (progresión, rampa)
   * está leyendo algo que el entrenador no escribió.
   */
  flattened?: FlattenedNote[]
  warnings: string[]
}

/* -------------------------------------------------------------------------- */
/* Normalización de notación tipográfica                                       */
/* -------------------------------------------------------------------------- */

/**
 * El Excel de Borja mezcla comillas RECTAS y TIPOGRÁFICAS para minutos/segundos:
 *   minutos: `'` U+0027, `’` U+2019, `‘` U+2018, `′` U+2032 (prima)
 *   segundos: `"` U+0022, `”` U+201D, `“` U+201C, `″` U+2033 (doble prima)
 * Aquí TODAS se colapsan a las rectas (`'` y `"`) para que el resto del parser
 * (que solo conoce las rectas) funcione. También normaliza el separador de reps
 * `×` U+00D7 → `x` y espacios no-rompibles.
 *
 * Y una ERRATA DE TECLEO medida en el catálogo: `R';3'` / `r';200Z1`, con punto
 * y coma donde va el dos puntos (`;` y `:` son teclas contiguas en el teclado
 * español; 20 filas, TODAS con prima y ninguna sin ella, de ahí que el patrón
 * exija la prima). Se arregla AQUÍ y no más abajo porque `;` es separador de
 * sub-series: sin esta normalización el `;` PARTE la sesión en dos y lo que era
 * recuperación (`200Z1`) pasa a contarse como TRABAJO en Z1.
 */
export function normalizeNotation(raw: string): string {
  return raw
    .replace(/[’‘′]/g, "'") // ’ ‘ ′ → '
    .replace(/[”“″]/g, '"') // ” “ ″ → "
    .replace(/([rR]')\s*;/g, "$1:") // R';3' → R':3'  (ver nota de cabecera)
    .replace(/ /g, " ") // NBSP → espacio normal
}

/* -------------------------------------------------------------------------- */
/* Detección de "texto libre" (ciclismo / alternativas) → no determinista     */
/* -------------------------------------------------------------------------- */

/**
 * Palabras / patrones que delatan texto libre irreductible: se prefiere caer a
 * `partial`/`unparsed` antes que inventar una estructura.
 */
const FREE_TEXT_HINTS: RegExp[] = [
  /\bregresiv/i,
  /\bcalentamiento\b/i,
  /\bvuelta a la calma\b/i,
]

/* `técnica`, `remadas` y `nado` estaban aquí y cortaban el texto ENTERO antes
   de intentar nada: `2x(2x(75/2' + 25 Z8/1')) + 500 remadas/técnica/nado Z1` no
   llegaba ni a parsearse, y son 12 celdas del catálogo. Ya no hacen falta: esas
   palabras son prosa de ejecución y las aparta `extractModifiers`, que es
   justamente lo que este atajo intentaba evitar a lo bruto — que el parser se
   inventara una estructura con ellas dentro. El esqueleto medible sobrevive y
   las palabras salen por `executionNotes`. */

function looksLikeFreeText(text: string): boolean {
  return FREE_TEXT_HINTS.some((re) => re.test(text))
}

/* -------------------------------------------------------------------------- */
/* Helpers de zona / tiempo                                                   */
/* -------------------------------------------------------------------------- */

/** Normaliza `z4`/`Z4` → `Z4`. Devuelve undefined si no es zona válida. */
function normalizeZone(raw: string): string | undefined {
  const m = raw.match(/^z\s*([1-8])$/i)
  if (!m) return undefined
  return `Z${m[1]}`
}

/**
 * Convierte un literal de tiempo (`1'30"`, `2'`, `30"`, `1'30`) a segundos.
 * Devuelve undefined si no contiene marcadores de tiempo.
 */
function parseTimeToken(raw: string): number | undefined {
  // min con prima opcional seguida de segundos: 1'30" / 1'30 / 2'
  const minSec = raw.match(/^(\d+)\s*'\s*(\d+)?\s*"?$/)
  if (minSec) {
    const min = Number(minSec[1])
    const sec = minSec[2] !== undefined ? Number(minSec[2]) : 0
    return min * 60 + sec
  }
  // solo segundos: 30"
  const secOnly = raw.match(/^(\d+)\s*"$/)
  if (secOnly) return Number(secOnly[1])
  // formato con dos puntos M:SS (natación c/2:45, c/1:30) → minutos:segundos
  const colon = raw.match(/^(\d+)\s*:\s*(\d{1,2})$/)
  if (colon) return Number(colon[1]) * 60 + Number(colon[2])
  return undefined
}

/** ¿El token contiene marcadores de tiempo (`'` o `"`)? */
function hasTimeMarker(raw: string): boolean {
  return raw.includes("'") || raw.includes('"')
}

/**
 * Separa una zona pegada al final, soportando potencia (`PZ6`) además de FC
 * (`Z4`). Devuelve la zona normalizada, la métrica ("power" si llevaba `P`) y
 * el cuerpo restante.
 */
function parseZoneSuffix(text: string): {
  zone?: string
  metric?: "power"
  body: string
} {
  const m = text.match(/(p?)\s*z\s*([1-8])\s*$/i)
  if (!m) return { body: text }
  const metric = m[1].toLowerCase() === "p" ? ("power" as const) : undefined
  return { zone: `Z${m[2]}`, metric, body: text.slice(0, m.index).trim() }
}

/**
 * Extrae los modificadores de ciclismo de un fragmento (cuesta, de pie/sentado,
 * en llano, al X%) y la rampa de progresión (`progresivo PZ5 a PZ6`).
 * Devuelve el texto restante (la medida/zona) y los datos estructurados.
 */
interface Modifiers {
  modifier?: string
  pctLow?: number
  pctHigh?: number
  ramp?: { fromZone: string; toZone: string; metric?: "power" }
  /**
   * Progresión SOLO-DESTINO (`prog a Z8` sin zona de origen): no hay rampa
   * medible, pero la zona de LLEGADA es la zona del esfuerzo si este no trae
   * otra. Ver la nota en `extractModifiers`.
   */
  toZone?: string
  toMetric?: "power"
  /**
   * Trozos que NO son ejecutables: instrucciones para el atleta que iban
   * pegadas al esfuerzo ("subiendo puerto", "95%RZ6", "suaves"). Se separan
   * para que el esqueleto medible sobreviva, y el llamante los manda a
   * `executionNotes` marcando el entreno como `partial`: la medida es buena,
   * pero hay contenido que no supe expresar como estructura.
   */
  prose?: string[]
  remainder: string
}

function extractModifiers(text: string): Modifiers {
  let remainder = text
  const mods: string[] = []
  let pctLow: number | undefined
  let pctHigh: number | undefined
  let ramp: Modifiers["ramp"]

  const cut = (m: RegExpMatchArray) => {
    remainder = (remainder.slice(0, m.index) + remainder.slice(m.index! + m[0].length)).trim()
  }

  // progresivo/prog (P)Zx a (P)Zy → rampa
  // El entrenador escribe la rampa de las dos formas: `progresivo PZ5 a PZ6` y
  // `prog PZ4-PZ5`. Solo se admitía la primera, así que la segunda tumbaba el
  // tramo entero (las escaleras de bici van todas con guion).
  const rampM = remainder.match(
    /prog(?:resiv\w*)?\s*(p?)\s*z\s*([1-8])\s*(?:a|[-–—])\s*(p?)\s*z\s*([1-8])/i,
  )
  if (rampM) {
    ramp = {
      fromZone: `Z${rampM[2]}`,
      toZone: `Z${rampM[4]}`,
      metric: rampM[1] || rampM[3] ? "power" : undefined,
    }
    mods.push(rampM[0].trim())
    cut(rampM)
  }

  // prog/progresivo A una zona SIN zona de origen: `2x60" prog a Z8 R=3'`
  // (carrera Z8, bloques 295-302). No es una rampa medible — falta el origen —
  // sino un esfuerzo que TERMINA en la zona de llegada; el coach lo archiva
  // entero en esa zona (la celda vive ahí). El texto se conserva como
  // modificador y `parseSegment` aplica la zona al esfuerzo si no traía otra.
  // Antes esto caía a `partial` y la espina vieja de BD medía las repes
  // SOLDADAS (P0-1 de la revisión 2026-08-05). Se intenta DESPUÉS de la rampa
  // completa: si hay `Zx a Zy`, la rampa ya lo consumió.
  let toZone: string | undefined
  let toMetric: "power" | undefined
  const progToM = remainder.match(/prog(?:resiv\w*)?\s*a\s*(p?)\s*z\s*([1-8])/i)
  if (progToM) {
    toZone = `Z${progToM[2]}`
    if (progToM[1]) toMetric = "power"
    mods.push(progToM[0].replace(/\s+/g, " ").trim())
    cut(progToM)
  }

  // cuesta 5-7% / cuesta 3-4% / cuesta
  const cuestaM = remainder.match(/cuesta\s*\d+\s*-\s*\d+\s*%|cuesta\s*\d+\s*%|cuesta/i)
  if (cuestaM) {
    mods.push(cuestaM[0].replace(/\s+/g, " ").trim())
    cut(cuestaM)
  }

  // en llano
  const llanoM = remainder.match(/en\s+llano/i)
  if (llanoM) {
    mods.push("en llano")
    cut(llanoM)
  }

  // continuo / continua / continuos: el esfuerzo NO se trocea, es un solo
  // bloque en esa zona. Es la prosa del entrenador en 90 celdas del catálogo
  // ("1500m continuo Z1", "105' continuo Z2") y se sembraron a mano con
  // `structure_status='manual'` PRECISAMENTE porque el parser no las entendía.
  // Sin esta línea, volver a guardar una de esas celdas desde la UI re-parsea
  // el mismo texto y machaca los 1500 m con 1 m — destrucción silenciosa de un
  // dato bueno, a un clic de distancia.
  const continuoM = remainder.match(/\bcontinu[oa]s?\b/i)
  if (continuoM) {
    mods.push("continuo")
    cut(continuoM)
  }

  // de pie / sentado
  const posM = remainder.match(/de\s+pie|sentad[oa]/i)
  if (posM) {
    mods.push(posM[0].replace(/\s+/g, " ").trim())
    cut(posM)
  }

  /* Coletilla FINAL entre paréntesis que es intensidad descrita, no un grupo:
     `9x300/100Z1 (95%RZ6)` = "a 95% del ritmo de Z6". Sin separarla, el
     paréntesis se leía como grupo de repeticiones y tumbaba el segmento entero
     (2700 m medidos como 1). Exige `%` y prohíbe marcadores de tiempo para no
     confundirla NUNCA con un grupo de verdad — `2x(60"PZ6/20"; 40"PZ6/20")`
     lleva comillas y no entra aquí. */
  const prose: string[] = []
  const colaPctM = remainder.match(/\(\s*([^()'"]*%[^()'"]*)\s*\)\s*$/)
  if (colaPctM) {
    prose.push(colaPctM[1]!.trim())
    cut(colaPctM)
  }

  /* Coletilla tras la ÚLTIMA coma sin ningún número: `6x8' PZ4, subiendo
     puerto`. Es contexto de ejecución, no un paso. Con números no se toca:
     `cuesta 5-7%` o una medida detrás de una coma sí son parte del entreno. */
  const colaComaM = remainder.match(/,\s*([^,\d()]+)$/)
  if (colaComaM) {
    prose.push(colaComaM[1]!.trim())
    cut(colaComaM)
  }

  /* Adjetivos de ejecución sueltos (carrera): `10' suaves + 4x40" progresivos`.
     Describen CÓMO se corre, no cuánto. `progresivos` va aquí y no en la rampa
     porque no declara zonas: no hay rampa medible que construir. */
  /* Grupo de palabras unidas por barras: `remadas/técnica/nado`. En natación
     eso es CÓMO se hace el bloque — tres modos alternándose dentro de los
     mismos 500 m. Un `Step` solo admite un `mode`, así que elegir uno sería
     inventar: va entero a la nota del atleta y el bloque conserva su medida.
     Exige que no haya un solo dígito, para no tocar NUNCA un `50/1'45` ni un
     `PZ4/Z5`. */
  const modosM = remainder.match(/\b([a-záéíóúñü]+(?:\s*\/\s*[a-záéíóúñü]+)+)/i)
  if (modosM) {
    prose.push(modosM[1]!.replace(/\s*\/\s*/g, "/").trim())
    cut(modosM)
  }

  const adjM = remainder.match(/\b(suaves?|progresivos?|fuertes?|c[oó]modos?)\b/i)
  if (adjM) {
    mods.push(adjM[1]!.trim())
    cut(adjM)
  }

  // al X% (intensidad)
  const alM = remainder.match(/al\s*(\d+)\s*%/i)
  if (alM) {
    pctLow = Number(alM[1])
    pctHigh = Number(alM[1])
    mods.push(alM[0].replace(/\s+/g, " ").trim())
    cut(alM)
  }

  /* Y la regla general, la última: lo que quede colgando al final sin un solo
     dígito es prosa. `parseLeaf` solo admite un número (con unidad opcional) y
     una zona pegada, así que cualquier palabra suelta que sobreviva hasta aquí
     iba a tumbar el fragmento entero de todos modos — apartarla no puede
     perder nada y salva el esqueleto: `4x2' PZ5 activacion torso` pasa de no
     medir nada a medir 480 s. */
  const COLA_PALABRAS = /\s+([a-záéíóúñü.]{2,}(?:\s+[a-záéíóúñü.]+)*)\s*$/i
  const COLA_PCT = /\s+([^\s()]*%[^\s()]*)\s*$/
  /* En BUCLE: la prosa real alterna palabras y trozos con `%`
     ("alcanzando 95%fcmax en el ultimo minuto"), y una sola pasada dejaba el
     `95%fcmax` en medio tumbando el fragmento igual. Se para en cuanto una
     vuelta no quita nada. */
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    const m = remainder.match(COLA_PALABRAS) ?? remainder.match(COLA_PCT)
    if (!m) break
    prose.push(m[1]!.trim())
    cut(m)
  }

  return {
    modifier: mods.length ? mods.join(" ") : undefined,
    prose: prose.length ? prose : undefined,
    pctLow,
    pctHigh,
    ramp,
    toZone,
    toMetric,
    remainder: remainder.replace(/\s+/g, " ").trim(),
  }
}

/**
 * Aplica una salida (`send_off_s`) y/o una zona del GRUPO a sus intervals hoja
 * (recursivo). La salida y la zona del grupo solo rellenan lo que la hoja no
 * tenga ya (un `c/` o zona propios del interval tienen prioridad). Los `rest`
 * intra se dejan intactos. Soporta la notación `Nx(A+B)Zn c/T` de natación.
 */
function applyToGroupLeaves(
  steps: Step[],
  group: { sendOff?: number; zone?: string },
): void {
  for (const step of steps) {
    if (step.type === "repeat" && step.children) {
      applyToGroupLeaves(step.children, group)
    } else if (step.type === "interval") {
      if (group.sendOff !== undefined && step.send_off_s === undefined) {
        step.send_off_s = group.sendOff
      }
      if (group.zone && !step.target) {
        step.target = { zone: group.zone }
      }
    }
  }
}

/** Envuelve `inner` en una cadena de `repeat` (de dentro hacia fuera). */
function wrapReps(chain: number[], inner: Step[]): Step[] {
  let steps = inner
  for (let i = chain.length - 1; i >= 0; i--) {
    steps = [{ type: "repeat", reps: chain[i], children: steps }]
  }
  return steps
}

/**
 * EL DESCANSO ENTRE SERIES OCURRE UNA VEZ POR SERIE, NO UNA SOLA VEZ.
 *
 * `10x(1'10"Z6 +50"Z7)R'=3'Z1` se parseaba como
 * `[repeat×10 [Z6,Z7]], [rest 180]`: el `R'` quedaba de HERMANO del repeat y
 * por tanto se ejecutaba UNA vez, al final de las diez series, en vez de entre
 * cada una. Medido en el catálogo: 1.040 filas con grupo y 317 sin él.
 *
 * Dos efectos, los dos en la dirección de hacer el entreno más duro de lo que
 * es (`lib/workouts/hardness.ts`):
 *  1. La recuperación queda infravalorada (10 descansos contados como 1) y la
 *     DENSIDAD sale inflada.
 *  2. Si además la unidad repetida no tiene descanso propio, las repeticiones
 *     quedan PEGADAS y se funden en un solo tramo continuo: `3x40"Z7 R':3'Z1`
 *     se medía como 120" seguidos a Z7 — CONTINUIDAD 1,00 y, de paso, una
 *     violación del tope de tramo continuo de la propia doctrina del coach
 *     (bici Z7 = 50", doctrina-escalera.md §2.1).
 *
 * DÓNDE VA EL DESCANSO: dentro del repeat, como último hijo. Es la misma
 * colocación que ya tenía la recuperación intra (`r=`), así que
 * `10x(A+B)R'=3'` y `10xA r=3'` — el mismo entreno escrito de dos formas — se
 * miden igual.
 *
 * CUÁNTAS RECUPERACIONES PARA N SERIES: N, no N-1. La última cae después de la
 * última serie y, en rigor, ya no se hace. Se cuenta igualmente porque el
 * convenio "N descansos para N repeticiones" YA es el de la recuperación intra
 * (`8x3'Z4 r=2'` → densidad 0,60 = 1440/(1440+8×120), el número calibrado en
 * hardness.ts y fijado en sus tests). Contar N-1 aquí y N allí haría que el
 * mismo entreno midiera distinto según con qué letra lo escribiera el coach.
 * Pasar TODO a N-1 es una decisión aparte: cambia la densidad de cada fila del
 * catálogo y obliga a revalidar la calibración 0,3/0,7 — no es parte de
 * arreglar una aritmética mal hecha.
 */
function attachRecoveryInsideRepeat(
  repsChain: number[],
  body: Step[],
  recovery: Step[],
): Step[] {
  if (repsChain.length === 0 || recovery.length === 0) {
    return [...wrapReps(repsChain, body), ...recovery]
  }
  return wrapReps(repsChain, [...body, ...recovery])
}

/* -------------------------------------------------------------------------- */
/* Tokenizer top-level por `+` y `;` respetando paréntesis                    */
/* -------------------------------------------------------------------------- */

/**
 * Divide `text` por separadores de primer nivel (`+`, `;`) sin romper grupos
 * entre paréntesis. Devuelve los segmentos ya recortados (no vacíos).
 */
function splitTopLevel(text: string, separators: string[]): string[] {
  const out: string[] = []
  let depth = 0
  let buf = ""
  for (const ch of text) {
    if (ch === "(") depth++
    else if (ch === ")") depth = Math.max(0, depth - 1)
    if (depth === 0 && separators.includes(ch)) {
      if (buf.trim()) out.push(buf.trim())
      buf = ""
      continue
    }
    buf += ch
  }
  if (buf.trim()) out.push(buf.trim())
  return out
}

/* -------------------------------------------------------------------------- */
/* Estado del parser (acumula warnings y "se rindió" para marcar partial)     */
/* -------------------------------------------------------------------------- */

interface Ctx {
  discipline: DisciplineCode
  warnings: string[]
  /** Se vuelve true si algún trozo cayó a `note` sin descomponer. */
  degraded: boolean
  /**
   * Trozos NO ejecutables: prosa para el atleta, no pasos para el reloj.
   * Salen en `ParseResult.executionNotes` y de ahí a `execution_notes`.
   */
  notes: string[]
  /** Formas aplanadas (ver `FlattenedNote`). Salen en `ParseResult.flattened`. */
  flattened: FlattenedNote[]
}

/* -------------------------------------------------------------------------- */
/* Parseo de recuperación (r= / R= / R'= / R':)                               */
/* -------------------------------------------------------------------------- */

/**
 * Extrae TODAS las cláusulas de recuperación de un fragmento.
 *
 * Reconoce: `r=2'`, `r=100Z1`, `r=2' Z1` (zona separada por espacio),
 * `R=200Z1`, `R'=3'`, `R':3'`, `r:1'30"`, y `r=` pegado a un dígito (`Z6r=1'`).
 * La ZONA del descanso es opcional: `R=3'` sin zona es un descanso igual de
 * válido (corta la racha en la medida aunque no declare dónde se pasa).
 *
 * Distingue por mayúscula/minúscula del marcador (convención de Borja):
 *  - `r=` minúscula → recuperación INTRA (entre repeticiones de una serie).
 *  - `R=` mayúscula → recuperación de SERIE (entre series / tras el grupo).
 *
 * El valor admite una zona pegada (`1'30"Z1`) o separada por espacio (`2' Z1`),
 * pero NO cruza separadores (`+`, `;`) ni paréntesis. La coletilla `activo` /
 * `activa` pegada al valor (`R':2' activo`, bloque 83 del catálogo) describe
 * el CARÁCTER del descanso y se guarda como nota del `rest`; sin capturarla
 * aquí quedaba colgando del esfuerzo y tumbaba el parseo entero a `partial`
 * (P0-1 de la revisión 2026-08-05). El `\b` evita tragar `activación` y
 * compañía: solo la palabra exacta pertenece al descanso.
 */
const RECOVERY_RE =
  /([rR])['’]?\s*[=:]\s*([^\s+;()]+(?:\s+p?\s*z\s*[1-8])?)(?:\s+(activ[oa])\b)?/gi

interface RecoverySplit {
  intra: Step[]
  series: Step[]
  remainder: string
}

function extractAllRecoveries(fragment: string, ctx: Ctx): RecoverySplit {
  const intra: Step[] = []
  const series: Step[] = []
  const ranges: Array<[number, number]> = []

  RECOVERY_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = RECOVERY_RE.exec(fragment)) !== null) {
    const rest = parseRecoveryValue(m[2], ctx)
    // Coletilla `activo`/`activa`: carácter del descanso, a la nota del rest.
    if (m[3]) rest.note = rest.note ? `${rest.note} ${m[3]}` : m[3]
    if (m[1] === "R") series.push(rest)
    else intra.push(rest)
    ranges.push([m.index, m.index + m[0].length])
  }

  if (ranges.length === 0) return { intra, series, remainder: fragment }

  let remainder = ""
  let last = 0
  for (const [s, e] of ranges) {
    remainder += fragment.slice(last, s)
    last = e
  }
  remainder += fragment.slice(last)
  return { intra, series, remainder: remainder.replace(/\s+/g, " ").trim() }
}

/** `100Z1`, `2'`, `1'30"`, `90"`, `2' PZ2` → `rest` step. */
function parseRecoveryValue(value: string, ctx: Ctx): Step {
  /* Puntuación colgante al final no es parte de la medida — mismo criterio
     que `parseLeaf` con la coma/punto final de un leaf normal:
     `R=100Z1. (95%RZ6)` capturaba "100Z1." con el punto pegado, que tapaba
     la zona (el sufijo exige la zona AL FINAL) y tumbaba el descanso entero
     a "sin medida" cuando en realidad estaba completo. */
  const clean = value.replace(/[.,]+$/, "").trim()
  // separar zona pegada al final (FC `Z1` o potencia `PZ2`)
  const { zone, metric, body: core } = parseZoneSuffix(clean)
  const rest: Step = { type: "rest" }
  const time = parseTimeToken(core)
  if (time !== undefined) {
    rest.duration_s = time
  } else {
    const num = core.match(/^(\d+(?:\.\d+)?)$/)
    if (num) {
      // recuperación numérica desnuda: metros en nat/carrera, tiempo (min) ciclismo
      if (ctx.discipline === "ciclismo") rest.duration_s = Number(num[1]) * 60
      else rest.distance_m = Number(num[1])
    } else {
      /* DESCANSO ABIERTO. Antes se metía `distance_m = 1` porque el modelo
         exigía una medida, y ese 1 se sumaba al total: un entreno de 2700 m
         acababa midiendo 1 m. Una recuperación que el entrenador describe en
         palabras ("la bajada") no es un fallo de escritura, es un descanso sin
         duración fijada — ahora se guarda como tal, con el texto en la nota.

         Sigue marcando `degraded` a propósito: `partial` no significa "el
         parser no se enteró", significa "hay algo aquí que no puedo medir", y
         eso es exactamente el caso. Quitarlo ascendería a `parsed` cientos de
         entrenos y cambiaría lo que se fía de ellos aguas abajo, que es una
         decisión mucho más gorda que arreglar el fantasma del metro. */
      ctx.degraded = true
      ctx.warnings.push(`Recuperación sin medida: "${clean}" (descanso abierto)`)
      rest.note = clean
    }
  }
  if (zone) {
    rest.target = { zone }
    if (metric) rest.target.metric = metric
  }
  return rest
}

/* -------------------------------------------------------------------------- */
/* Parseo de "send_off" natación (c/ , C/)                                    */
/* -------------------------------------------------------------------------- */

const SENDOFF_RE = /[cC]\/\s*([0-9][0-9'’":]*)/

function extractSendOff(
  fragment: string,
): { sendOff: number | undefined; remainder: string } {
  const m = fragment.match(SENDOFF_RE)
  if (!m) return { sendOff: undefined, remainder: fragment }
  const norm = m[1].replace(/’/g, "'")
  const secs = parseTimeToken(norm) ?? parseTimeToken(norm + "'")
  const remainder = (fragment.slice(0, m.index) + fragment.slice(m.index! + m[0].length)).trim()
  return { sendOff: secs, remainder }
}

/* -------------------------------------------------------------------------- */
/* Parseo de "/rest" natación (NxDIST/REST): 8x50/30" Z6, 6x200/90"Z6         */
/* -------------------------------------------------------------------------- */

/**
 * Notación de natación `NxDIST/REST`: el valor tras `/` (pegado a un número) es
 * el DESCANSO entre reps. `50/30"` = 50m con r=30"; `200/90"` = 200m con r=90".
 *
 * IMPORTANTE: se invoca DESPUÉS de `extractSendOff`, que ya quitó `c/…`. Por
 * tanto cualquier `/` que quede pegado tras un número es rest, no send_off.
 *
 * Reglas del valor tras `/`:
 *  - con `"` o `'` → tiempo (`30"`, `1'30"`, `2'`).
 *  - número desnudo → metros de recuperación (rest por distancia, p.ej. `/50`).
 *
 * El esfuerzo de la izquierda no tiene por qué acabar en dígito: en su
 * histórico real la misma notación se usa con medidas de TIEMPO y con la zona
 * ya puesta — `5x6'/2' Z2`, `6x2'Z4/2' Z1`, `4x1' Z5 /2'` (78 prescripciones
 * únicas de 2 años). Por eso la izquierda admite marcador de tiempo y zona,
 * pegados o separados por espacios.
 *
 * Devuelve el `rest` resultante (o null) y el fragmento sin la cláusula `/REST`.
 */
/*
 * El valor tras `/` admite además una PALABRA — `10'PZ4/bajada`, `/la bajada`:
 * la recuperación descrita, no medida (descanso abierto). Va detrás de las
 * alternativas numéricas para que un número siempre gane, y lleva un lookahead
 * que excluye las zonas: en `PZ4/Z5` (que es una sensación, no un descanso) el
 * `Z5` no debe convertirse en recuperación. El mínimo de 3 letras evita cazar
 * restos sueltos de una palabra ya troceada.
 */
const SLASH_REST_RE =
  /(\d\s*['"]?\s*(?:p?\s*z\s*[1-8])?)\s*\/\s*(\d+(?:'\d*)?"?|\d+'|\d+|(?!p?\s*z\s*[1-8]\b)(?:la\s+)?[a-záéíóúñ]{3,})(p?z\s*[1-8])?(\s+p?\s*z\s*[1-8])?/i

function extractSlashRest(
  fragment: string,
  ctx: Ctx,
): { rest: Step | null; remainder: string } {
  const m = fragment.match(SLASH_REST_RE)
  if (!m) return { rest: null, remainder: fragment }
  // Una zona detrás del descanso es del DESCANSO solo cuando el esfuerzo ya
  // lleva la suya (`2'Z4/2' Z1`). Si el esfuerzo no la lleva (`6'/2' Z2`), esa
  // zona es la DEL ESFUERZO y hay que devolverla al remanente.
  //
  // La zona puede venir PEGADA al valor (`200Z5/100Z1`, m[3]) o separada por un
  // espacio (`2'Z4/2' Z1`, m[4]). Solo se contemplaba la separada: en la pegada
  // el `Z1` se quedaba en el remanente y el fragmento entero dejaba de parsear
  // — `200Z5/100Z1` acababa en el paso fantasma de 1 metro. Las dos pasan ahora
  // por la MISMA decisión; lo que no puede hacer la pegada es saltársela, o le
  // roba al esfuerzo su zona en `6x200/90"Z6`.
  const effortHasZone = /p?\s*z\s*[1-8]\s*$/i.test(m[1]!)
  const trailingZone = m[3] ?? m[4] ?? ""
  const zoneBelongsToRest = effortHasZone && trailingZone !== ""
  const rest = parseRecoveryValue(zoneBelongsToRest ? `${m[2]}${trailingZone}` : m[2]!, ctx)
  // conservamos el esfuerzo previo (m[1]) y eliminamos solo "/VALOR".
  const cut = m.index! + m[0].indexOf("/")
  const end = m.index! + m[0].length - (zoneBelongsToRest ? 0 : trailingZone.length)
  const remainder = (fragment.slice(0, cut) + fragment.slice(end)).trim()
  return { rest, remainder }
}

/* -------------------------------------------------------------------------- */
/* Prosa de natación INTERMEDIA (entre la medida y la zona)                   */
/* -------------------------------------------------------------------------- */

/**
 * Aparta las palabras que el entrenador mete ENTRE la medida y la zona en
 * natación: `800/20" AL PA Z1`, `4x100 tubo pa Z1`, `200 AL ESP`, `100 Z1 BR`.
 *
 * `extractModifiers` ya aparta la prosa que va al FINAL (`COLA_PALABRAS`) y el
 * vocabulario de ciclismo, pero no la que queda EN MEDIO: ahí `parseLeaf` exige
 * que el cuerpo sea `^\d+$` tras quitar la zona, y cualquier palabra sobrante
 * tumba el fragmento entero. El resultado medido sobre su corpus real: de los
 * 670.768 m que él declara en natación, el parser solo recuperaba 207.543 (31%).
 * La palabra no cuesta metros — cuesta el bloque entero.
 *
 * NO SE INTERPRETA NADA. No se mapea `AL`→aletas ni `PN`→patada: eso es
 * vocabulario suyo que nadie ha traducido aún, y adivinarlo sería peor que no
 * entenderlo (se guardaría como si fuera correcto). Aquí solo se reconoce que
 * ESO NO ES UNA MEDIDA, se salva el esqueleto medible y el texto sale íntegro
 * por `executionNotes`. El entreno queda `partial`, que es la verdad: medí los
 * metros, no entendí las palabras.
 *
 * DOS CANDADOS, para no cambiar un cero declarado por un número inventado:
 *  1. Lo apartado no puede contener NI UN DÍGITO. Si hay dígitos son casi
 *     siempre más medidas (`50Z1-25 DESC-50Z1-25ESP`) y quedarse solo con la
 *     primera sería medir de menos EN SILENCIO — el fallo exacto que este
 *     trabajo viene a cerrar. Esos siguen cayendo a prosa.
 *
 *     EXCEPCIÓN, y es la que más metros recupera: cuando el fragmento venía con
 *     CADENA DE REPS (`conReps`), la dosis ya está completa antes de la prosa.
 *     `4x50 PROG 1-4` son 4×50 = 200 m diga lo que diga `PROG 1-4`; `2x200
 *     5CLPROG-5CLZ1` son 2×200 = 400 m, y los "5 largos" de la coletilla son el
 *     DESGLOSE de esos 200, no metros de más.
 *
 *     Pero la excepción tiene su propio tope, y el motivo es concreto. Cuando la
 *     coletilla trae un tramo con barra (`1- 25 SUB/50Z1`), `extractSlashRest`
 *     ya ha convertido ese `/50Z1` en un DESCANSO DE 50 METROS antes de llegar
 *     aquí, y `summarizeWorkload` multiplica los descansos por las reps: 8 repes
 *     × 50 m = 400 m que nadie nada. Hoy eso no se ve porque `parseLeaf` falla y
 *     el segmento entero se descarta —descansos fantasma incluidos—; en cuanto
 *     se rescata la medida, el fantasma sobrevive con ella. Medido: 9 sesiones
 *     de nado pasaban a medir POR ENCIMA de lo que él declara (una, 4.800 sobre
 *     3.600). Medir de más es tan mentira como medir de menos, así que el
 *     rescate con dígitos exige que no haya ningún descanso en metros colgando
 *     (`sinDescansosEnMetros`): los descansos de verdad de sus series de nado
 *     son de TIEMPO (`/10"`, `/20"`).
 *  2. La medida que sobrevive debe ser de dos dígitos o llevar marcador de
 *     tiempo: en una piscina no hay tramos de 4 m, y así un `4 POS tabla` nunca
 *     se convierte en "4 metros".
 */
function extractSwimMidProse(
  text: string,
  conReps: boolean,
  sinDescansosEnMetros: boolean,
): { text: string; prose?: string } {
  const { zone, metric, body } = parseZoneSuffix(text)
  const m = body.match(/^(\d+(?:[.,]\d+)?\s*(?:'\s*\d*\s*"?|"|m|km)?)\s+(.+)$/i)
  if (!m) return { text }
  const medida = m[1]!.trim()
  const resto = m[2]!.trim()
  // Candado 1: ni un dígito en lo que se aparta (salvo que la dosis ya venga
  // cerrada por una cadena de reps — ver nota de cabecera).
  if (conReps && sinDescansosEnMetros) {
    /* Dosis ya cerrada por las reps y sin descansos fantasma en metros. Aun así
       los dígitos que queden deben ser de CUALIFICADOR (`PROG 1-4`, `C3-C5`,
       `4 POS`, `5CL`), nunca de tramo: un número de 10 o más ahí dentro es una
       medida, y una medida en la coletilla acaba contándose dos veces por
       alguna de las vías de arriba. En una piscina no hay tramos de menos de
       10 m, así que el umbral separa cualificador de tramo sin ambigüedad. Los
       dos candados juntos dejan la sobre-medida EXACTAMENTE donde ya estaba
       antes de este cambio: 5 sesiones, ninguna nueva. */
    const sinZonas = resto.replace(/p?\s*z\s*[1-8]/gi, " ")
    const numeros = sinZonas.match(/\d+/g) ?? []
    if (numeros.some((n) => Number(n) >= 10)) return { text }
  } else if (/\d/.test(resto)) {
    return { text }
  }
  // …y que sea de verdad prosa (al menos una letra), no puntuación suelta.
  if (!/[a-záéíóúñü]/i.test(resto)) return { text }
  // Candado 2: medida de 2+ dígitos o con marcador de tiempo.
  if (!/\d{2}/.test(medida) && !hasTimeMarker(medida)) return { text }
  const zoneSuffix = zone ? ` ${metric === "power" ? "P" : ""}${zone}` : ""
  return { text: `${medida}${zoneSuffix}`, prose: resto }
}

/* -------------------------------------------------------------------------- */
/* Parseo de un leaf "interval": DIST/TIEMPO + ZONA pegada                    */
/* -------------------------------------------------------------------------- */

/**
 * Parsea un fragmento sin reps ni grupos: `2500Z4`, `4'Z4`, `1'30"Z4`, `100`.
 * Devuelve el `interval` o null si no encaja con la gramática determinista.
 */
function parseLeaf(fragment: string, ctx: Ctx): Step | null {
  // Puntuación COLGANTE al final no es medida: `10x2' PZ5 cuesta 5%. R':2'`
  // deja `2' PZ5 .` tras extraer recuperación y modificadores, y ese punto
  // tapaba la zona (el sufijo exige la zona AL FINAL) — el fragmento entero
  // caía a `partial`. Los decimales no acaban en punto, así que es seguro.
  const text = fragment.trim().replace(/[.,]+$/, "").trim()
  if (!text) return null

  // zona pegada al final (FC `Z4` o potencia `PZ6`)
  const { zone, metric, body } = parseZoneSuffix(text)

  const step: Step = { type: "interval" }
  const time = parseTimeToken(body)
  if (time !== undefined) {
    step.duration_s = time
  } else if (hasTimeMarker(body)) {
    return null // parecía tiempo pero no parseó limpio
  } else {
    // Distancia con unidad EXPLÍCITA: `1500m`, `2km`, `2,5 km`. Manda sobre la
    // convención de la disciplina — si el entrenador escribe la unidad, es una
    // distancia aunque en bici un número desnudo signifique minutos (`Puerto
    // 4km`, `últimos 1000m PZ6`). Sin esta rama, `1500m Z1` no parseaba y el
    // fragmento caía al placeholder de 1 m: el catálogo tiene 30 celdas así.
    const dist = body.match(/^(\d+(?:[.,]\d+)?)\s*(m|metros?|km|kms?)$/i)
    if (dist) {
      const value = Number(dist[1]!.replace(",", "."))
      const isKm = /^k/i.test(dist[2]!)
      step.distance_m = isKm ? value * 1000 : value
      if (zone) {
        const target: Target = { zone }
        if (metric) target.metric = metric
        step.target = target
      }
      return step
    }

    const num = body.match(/^(\d+(?:\.\d+)?)$/)
    if (!num) return null
    if (ctx.discipline === "ciclismo") {
      // número desnudo en ciclismo = minutos
      step.duration_s = Number(num[1]) * 60
    } else {
      step.distance_m = Number(num[1])
    }
  }

  if (zone) {
    const target: Target = { zone }
    if (metric) target.metric = metric
    step.target = target
  }
  return step
}

/* -------------------------------------------------------------------------- */
/* Parseo de un segmento (puede ser grupo `(...)` con reps, o leaf)           */
/* -------------------------------------------------------------------------- */

/**
 * Parsea un segmento completo de primer nivel. Forma general:
 *   [Nx] ( <bloque> ) [<recup detrás del grupo>]
 *   [Nx] <leaf> [c/<sendoff>] [r=<recup>]
 *
 * Devuelve los steps generados (normalmente uno, pero recup añade un `rest`).
 */
function parseSegment(segment: string, ctx: Ctx): Step[] {
  let text = segment.trim()
  if (!text) return []

  // Cadena de reps al inicio: "3x", "10 x", "4×", y reps anidadas "2x4x30"".
  const repsChain: number[] = []
  while (true) {
    const m = text.match(/^(\d+)\s*[x×]\s*/i)
    if (!m) break
    repsChain.push(Number(m[1]))
    text = text.slice(m[0].length).trim()
    if (text.startsWith("(")) break // el resto es un grupo → su última rep lo envuelve
  }

  // ¿empieza por grupo "(...)"?
  if (text.startsWith("(")) {
    const close = findMatchingParen(text, 0)
    if (close === -1) {
      ctx.degraded = true
      ctx.warnings.push(`Paréntesis sin cerrar: "${segment}"`)
      ctx.notes.push(segment.trim())
      return []
    }
    const inner = text.slice(1, close)
    let tail = text.slice(close + 1).trim() // cola detrás del grupo (R=…, c/…, zona)

    // `4x(3x25/5"Z8)/10'` — recuperación de SERIE escrita con barra pegada al
    // cierre del grupo en vez de `R=`. Pegada a un `)` la barra no puede ser
    // otra cosa (el `c/` de salida lleva su `c` delante), así que se quita y la
    // cola sigue el camino normal de recuperación tras grupo.
    if (tail.startsWith("/")) tail = tail.slice(1).trim()

    const childSteps = parseSequence(inner, ctx)

    // Notación de natación: una salida `c/…` y/o una zona pegadas a la cola del
    // grupo aplican a TODAS las repes del grupo, no son una recuperación de
    // serie. Ej.: `4x(25+25)Z1 c/1'10` = 4×(25+25), todo en Z1, salida c/1'10".
    // (El LLM emite esta forma de forma natural; sin esto caía a `partial`.)
    const { sendOff: groupSendOff, remainder: afterGroupSendoff } = extractSendOff(tail)
    tail = afterGroupSendoff.trim()
    let groupZone: string | undefined
    // Zona DESNUDA en la cola (solo `Z1`, sin distancia/tiempo): es la zona del
    // grupo. Una zona pegada a una medida (`200Z1`) sigue siendo recuperación.
    const bareZoneM = tail.match(/^p?\s*z\s*[1-8]$/i)
    if (bareZoneM) {
      groupZone = parseZoneSuffix(tail).zone
      tail = ""
    }
    if (groupSendOff !== undefined || groupZone) {
      applyToGroupLeaves(childSteps, { sendOff: groupSendOff, zone: groupZone })
    }

    // recuperación tras el grupo (entre series): R=200Z1, R':3'
    const tailSteps: Step[] = []
    if (tail) {
      const { intra, series, remainder } = extractAllRecoveries(tail, ctx)
      tailSteps.push(...intra, ...series)
      if (remainder) {
        // posible leaf colgando tras el grupo (ej. "…)200Z1" sin R=)
        const leaf = parseLeaf(remainder, ctx)
        if (leaf) {
          leaf.type = "rest" // un valor pegado tras grupo suele ser recuperación
          tailSteps.push(leaf)
        } else {
          ctx.degraded = true
          ctx.warnings.push(`Cola de grupo no parseable: "${tail}"`)
        }
      }
    }

    // El descanso escrito TRAS el grupo va DENTRO del repeat (ver
    // `attachRecoveryInsideRepeat`): es la recuperación ENTRE series y ocurre
    // una vez por serie, no una sola vez al final de todas.
    return attachRecoveryInsideRepeat(repsChain, childSteps, tailSteps)
  }

  // leaf (send_off, recuperación intra `r=`, serie `R=`, `/REST` natación,
  // modificadores de ciclismo y rampa de progresión).
  const { sendOff, remainder: afterSendoff } = extractSendOff(text)
  const { intra, series, remainder: afterRec } = extractAllRecoveries(afterSendoff, ctx)

  const intraRests: Step[] = [...intra]
  /* Puede haber MÁS de un tramo `/REST` en el mismo leaf. Dos casos reales:
     (a) natación `75/2' Z8/1'` son DOS recuperaciones seguidas del mismo
     esfuerzo (75 con r=2', y detrás otra r=1'); (b) una sub-serie `;` con
     `r'=` DENTRO del último paréntesis (`20"PZ6/20" r'=5'`) tiene su PROPIO
     `/20"` además del `r'=5'` que ya sacó `extractAllRecoveries`. Antes esto
     se saltaba en cuanto YA había una recuperación `r=` en el fragmento (para
     no reprocesar el mismo token dos veces), y perdía el fragmento ENTERO
     (parseLeaf ve el `/` colgando y se rinde) — que es justo lo que pasaba
     con la lista `;` de bici con `r'=` antes del cierre.

     Reactivarlo a ciegas siempre que YA hay un `r=` es peligroso: `1500/1000/
     500 r=4'/3'` (carrera, SIN zona) tiene la misma forma superficial y ahí
     el resultado correcto es rendirse (unparsed) — no hay señal para saber si
     "1000"/"500" son más esfuerzos de una escalera o descansos encadenados,
     la misma ambigüedad por la que `tryParseSlashSeries` exige zona pegada al
     último término y aquí toca respetar la misma cautela. La señal que sí
     distingue los casos reales (zona o marcador de tiempo YA presentes en lo
     que queda) de la escalera desnuda es EXACTAMENTE esa: sin ninguna de las
     dos, no se arriesga y se deja el comportamiento de siempre. */
  const seguroReintentar =
    intra.length === 0 || hasTimeMarker(afterRec) || /p?\s*z\s*[1-8]/i.test(afterRec)
  let afterSlash = afterRec
  if (seguroReintentar) {
    // En BUCLE, como la cola de prosa de `extractModifiers`: cada vuelta
    // quita como mucho un `/REST` y para en cuanto una vuelta no quita nada.
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const { rest: slashRest, remainder: next } = extractSlashRest(afterSlash, ctx)
      if (!slashRest) break
      intraRests.push(slashRest)
      afterSlash = next
    }
  }

  // Modificadores de ciclismo (cuesta / de pie / al % / en llano) y rampa.
  const mods = extractModifiers(afterSlash)
  let leafText = mods.remainder

  /* Prosa de natación entre la medida y la zona (ver `extractSwimMidProse`).
     Solo natación: en bici un número desnudo es tiempo y el vocabulario suelto
     ya lo cubre `extractModifiers`; tocarlo ahí cambiaría lo que hoy mide bien. */
  if (ctx.discipline === "natacion") {
    const swim = extractSwimMidProse(
      leafText,
      repsChain.length > 0,
      intraRests.every((r) => r.distance_m === undefined),
    )
    if (swim.prose) {
      leafText = swim.text
      ctx.degraded = true
      ctx.notes.push(swim.prose)
    }
  }

  /* La prosa apartada no es gratis: el entreno queda `partial`. La medida es
     correcta (ése era el fallo gordo), pero decir `parsed` sería afirmar que
     entendí TODO lo que el entrenador escribió, y no es verdad — "alcanzando
     95%fcmax en el último minuto" es entrenamiento, no adorno. */
  if (mods.prose) {
    ctx.degraded = true
    for (const p of mods.prose) ctx.notes.push(p)
  }

  // Segmento que es SOLO recuperación (ej. "R=200Z1"): sin medida, sin reps.
  if (
    !leafText &&
    repsChain.length === 0 &&
    sendOff === undefined &&
    !mods.ramp &&
    (intraRests.length > 0 || series.length > 0)
  ) {
    return [...intraRests, ...series]
  }

  // Rampa de progresión (`progresivo PZ5 a PZ6`): construir un step `ramp`.
  let main: Step | null = null
  if (mods.ramp) {
    const measure = parseLeaf(leafText || "0", ctx) // para extraer duración/distancia
    const from: Target = { zone: mods.ramp.fromZone }
    const to: Target = { zone: mods.ramp.toZone }
    if (mods.ramp.metric) {
      from.metric = mods.ramp.metric
      to.metric = mods.ramp.metric
    }
    main = { type: "ramp", ramp_from: from, ramp_to: to }
    if (measure?.duration_s) main.duration_s = measure.duration_s
    else if (measure?.distance_m && measure.distance_m > 1) main.distance_m = measure.distance_m
    if (mods.modifier) main.note = mods.modifier
    /* Una rampa SIN medida es una rampa que pesa CERO: `summarizeWorkload` la
       suma por `duration_s`/`distance_m` y, si no tiene ninguna de las dos,
       el tramo desaparece del volumen y de la dureza. La rama de abajo (la de
       los esfuerzos normales) marca `degraded` cuando `parseLeaf` falla; ésta
       no lo hacía, así que el entreno salía `parsed` — declarando fidelidad
       total — con un tramo que no medía nada. Medido en producción: 10 celdas
       de "N' puerto progresivos PZ3 a PZ6" (workouts 691…1324) guardadas con
       `structure_status='parsed'` y `duration_s` nulo. Esa asimetría es el
       fallo: aquí se cierra. */
    if (main.duration_s === undefined && main.distance_m === undefined) {
      ctx.degraded = true
      ctx.warnings.push(`Rampa sin medida (pesa 0 en el volumen): "${segment.trim()}"`)
      ctx.flattened.push({
        kind: "rampa-sin-medida",
        text: segment.trim(),
        reason: "La rampa no trae duración ni distancia: no suma nada al volumen ni a la dureza.",
      })
    }
  } else {
    main = parseLeaf(leafText, ctx)
    if (!main) {
      /* No es un paso: es prosa. Antes se devolvía un intervalo falso de 1 m
         "para no perder el texto", y ese metro se sumaba al total del entreno
         — el fantasma que hacía que 2700 m midieran 1. El texto no se pierde:
         sale por `executionNotes` a la capa que lee el atleta. */
      ctx.degraded = true
      ctx.warnings.push(`No ejecutable, va a notas: "${segment}"`)
      ctx.notes.push(segment.trim())
      return []
    }
    if (sendOff !== undefined) main.send_off_s = sendOff
    // Adjuntar modificadores / intensidad al target del esfuerzo.
    if (mods.modifier || mods.pctLow !== undefined) {
      const target: Target = { ...(main.target ?? {}) }
      if (mods.modifier) target.modifier = mods.modifier
      if (mods.pctLow !== undefined) target.pct_low = mods.pctLow
      if (mods.pctHigh !== undefined) target.pct_high = mods.pctHigh
      // Progresión solo-destino: la zona de llegada es la del esfuerzo, pero
      // SOLO si el texto no le puso otra (`2x60" Z7 prog a Z8` conserva Z7).
      if (!target.zone && mods.toZone) {
        target.zone = mods.toZone
        if (mods.toMetric) target.metric = mods.toMetric
      }
      main.target = target
    }
    /* APLANADO DECLARADO (ver `FlattenedNote`). `prog a Zx` sin origen sale
       como un intervalo PLANO en la zona de llegada: la medida es correcta y
       por eso el status sigue siendo `parsed` (P0-1), pero la progresión —que
       es la intención del entrenador— ya no está en la estructura, solo en el
       texto de `target.modifier`. Es el 60% de sus progresiones en BD. Quien
       lea esta estructura para razonar sobre progresión interna debe mirar
       este campo antes de creerse el `parsed`. */
    if (mods.toZone) {
      ctx.flattened.push({
        kind: "progresion-sin-origen",
        text: segment.trim(),
        reason:
          "Progresión sin zona de origen: se guarda como intervalo plano en la zona de llegada; la forma de progresión se pierde.",
      })
    }
  }

  // Sin grupo, la recuperación de serie (`R=`) se queda FUERA del repeat: la
  // "serie" es el `Nx…` entero y ese descanso va detrás de ella, una vez
  // (`3x300Z6 r=1'Z1 R=5'Z1`, o el `R=200Z1` que separa dos series de una
  // sesión de natación `4x50Z6 C/1' R=200Z1 + 3x100Z6 C/1'50`).
  //
  // SALVO que las repeticiones no tengan NINGUNA separación propia — ni `r=`
  // intra, ni `/REST`, ni salida `c/`. Entonces dejarlo fuera las funde en un
  // continuo imposible (`3x40"Z7 R':3'Z1` medido como 120" seguidos a Z7) y el
  // único descanso escrito solo puede ser el que va ENTRE ellas.
  const repsWouldFuse =
    repsChain.length > 0 && intraRests.length === 0 && sendOff === undefined
  const body: Step[] = [main, ...intraRests]
  return repsWouldFuse
    ? attachRecoveryInsideRepeat(repsChain, body, series)
    : [...wrapReps(repsChain, body), ...series]
}

/** Índice del `)` que cierra el `(` en `open`. -1 si no hay. */
function findMatchingParen(text: string, open: number): number {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++
    else if (text[i] === ")") {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

/* -------------------------------------------------------------------------- */
/* Parseo de una secuencia (separada por + y ;)                               */
/* -------------------------------------------------------------------------- */

/** Un término que es SOLO un número, sin marcador de unidad ni zona (`10`, `1500`). */
const BARE_NUMBER_RE = /^\d+(?:\.\d+)?$/

/* -------------------------------------------------------------------------- */
/* Bloques de sesión pegados solo con espacios (sin `+`)                      */
/* -------------------------------------------------------------------------- */

/**
 * Un token que solo puede ABRIR un bloque nuevo: una cabecera de repeticiones
 * (`6x3'`), una medida de tiempo (`10'`, `30"`) o una distancia con zona
 * pegada (`400Z1`). Un token que empieza por letra (` Z4`, ` r=2'`, ` c/1'30`,
 * ` cuesta 5-7%`, ` PZ6`) NUNCA abre bloque: es cola del anterior.
 */
const BLOCK_START_RE = /^(?:\d+\s*[x×]\s*\d|\d+\s*['"]|\d+\s*p?\s*z\s*[1-8])/i

/**
 * El texto de la izquierda NO cierra un bloque si termina colgando de un
 * operador que todavía espera su valor: `3x` (reps con espacio: `3x 10x100`),
 * `r=`, `c/`, `+`, `-`, `(`… En esos casos el espacio es interno, no frontera.
 */
const DANGLING_TAIL_RE = /[x×+\-(=:/;,]\s*$/i

/**
 * Parte un segmento en los BLOQUES de sesión que el coach pegó solo con
 * espacios, sin `+`: `15'Z1 6x3' Z4/2' 5'Z1` = calentamiento, serie y vuelta a
 * la calma. Es el patrón dominante de su histórico real de 2 años (226 de 486
 * prescripciones únicas, el 53% de las que fallan) y hoy hace que el segmento
 * entero caiga a `partial` con el texto crudo en `note`.
 *
 * La frontera pide DOS condiciones a la vez, para no partir notación legítima
 * que lleva espacios (`75 Z7`, `10x5'Z4 r=2' Z1`, `8x1' cuesta 5-7% PZ6`,
 * `3x 10x100` con reps anidadas separadas):
 *   1. lo que viene detrás del espacio ABRE bloque (`BLOCK_START_RE`), y
 *   2. lo que queda delante no está colgando de un operador (`DANGLING_TAIL_RE`)
 *      y ya contiene alguna medida.
 * Respeta los paréntesis: dentro de un grupo no hay frontera de bloque.
 */
function splitSpaceGluedBlocks(segment: string): string[] {
  const out: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i]!
    if (ch === "(") depth++
    else if (ch === ")") depth = Math.max(0, depth - 1)
    if (depth !== 0 || !/\s/.test(ch)) continue

    let j = i
    while (j < segment.length && /\s/.test(segment[j]!)) j++
    if (j >= segment.length) break
    if (!BLOCK_START_RE.test(segment.slice(j))) continue

    const left = segment.slice(start, i)
    if (!/\d/.test(left) || DANGLING_TAIL_RE.test(left)) continue

    out.push(left.trim())
    start = j
    i = j - 1
  }
  const tail = segment.slice(start).trim()
  if (tail) out.push(tail)
  return out.length > 0 ? out : [segment]
}

/**
 * Lista de recuperaciones repartidas entre esfuerzos: `3'/2'`, `5'/4'/3'`,
 * `7'/5'/3'Z1` (la zona final, si la hay, vale para toda la lista). Un valor
 * único (`2'Z1`) es una lista de uno.
 */
function parseRecoveryList(recValue: string | null, ctx: Ctx): Step[] {
  if (!recValue) return []
  let value = recValue
  let restZone: string | undefined
  const rz = value.match(/(z\s*[1-8])\s*$/i)
  if (rz) {
    restZone = normalizeZone(rz[1].replace(/\s+/g, ""))
    value = value.slice(0, rz.index).trim()
  }
  const out: Step[] = []
  for (const part of value.split("/").map((p) => p.trim()).filter(Boolean)) {
    const r = parseRecoveryValue(part, ctx)
    if (restZone && !r.target) r.target = { zone: restZone }
    out.push(r)
  }
  return out
}

/**
 * Copia de un `rest` reutilizado en varios huecos (nunca compartir la
 * referencia entre pasos: mutar uno mutaría todos).
 *
 * OJO con la clave `target`: NO se crea cuando no hay zona. Un `target:
 * undefined` explícito desaparece al serializar a JSON pero SÍ existe como
 * clave del objeto, y eso rompe cualquier comparación estructural contra lo
 * que vuelve de la base de datos (el aplicador idempotente
 * scripts/reparse-workout-structures.ts veía cambio en cada pasada).
 */
function cloneRest(r: Step): Step {
  const copy: Step = { ...r }
  if (r.target) copy.target = { ...r.target }
  else delete copy.target
  return copy
}

/**
 * Detecta y parsea una "pirámide" / secuencia de esfuerzos unidos por `+` donde
 * la ZONA aparece solo en el último término (aplica a todos) y la recuperación
 * es un valor único o una LISTA `R=r1/r2/...` repartida ENTRE los esfuerzos.
 *
 * Ej: `1'+2'+3'+2'+1'Z5 R=1'/1'30/2'/2'/1'30/1'`, `2000+1500+1000Z4 r=3'/2'`,
 *     `5'+4'+3'Z4 r=2'Z1`, `400+300+200+100 R=7'/5'/3'`.
 *
 * UNIDAD COMPARTIDA (`10+8+6+4+2'Z3` = todos MINUTOS): igual que la zona, el
 * coach escribe el marcador de unidad UNA sola vez, en el último término. Sin
 * esto los términos desnudos se guardaban como METROS en carrera/natación —
 * corrupción silenciosa, no un fallo visible: la fila salía `parsed` y
 * `measureHardness` la medía igual, pero con `10 m` de trabajo en vez de
 * `10 min`. Medido en producción: los peldaños 5 de los bloques 10 y 20
 * (carrera/Z3) daban dureza 1,00 — el máximo, empatados con el continuo de
 * `80'Z3` — y `zone_amount` 120 s en vez de 1800 s.
 *
 * La herencia solo se aplica cuando TODOS los términos previos son números
 * desnudos y el último lleva marcador: así `400+300+200+100 R=7'/5'/3'` (todo
 * metros, ningún marcador) y `5'+4'+3'Z4` (todos marcados) siguen igual.
 *
 * Devuelve null si no encaja (entonces se usa el camino normal).
 */
function tryParsePyramid(plusSegs: string[], ctx: Ctx): Step[] | null {
  // Solo esfuerzos simples: sin sub-series `;`, sin grupos, sin reps, sin c/.
  for (const s of plusSegs) {
    if (/[;()]/.test(s) || /\d\s*[x×]/i.test(s) || /[cC]\//.test(s)) return null
  }

  const last = plusSegs[plusSegs.length - 1]
  const recMatch = last.match(/([rR])['’]?\s*[=:]\s*(.+)$/)
  let recValue: string | null = null
  let lastEffort = last
  if (recMatch) {
    recValue = recMatch[2].trim()
    lastEffort = last.slice(0, recMatch.index).trim()
  }

  // Zona compartida tomada del último esfuerzo.
  const zoneM = lastEffort.match(/(z\s*[1-8])\s*$/i)
  const sharedZone = zoneM
    ? normalizeZone(zoneM[1].replace(/\s+/g, ""))
    : undefined

  // Para no secuestrar casos normales: exige zona compartida o recuperación.
  if (!recValue && !sharedZone) return null

  // Unidad compartida del último término (ver la nota de cabecera).
  const lastMeasure = (zoneM ? lastEffort.slice(0, zoneM.index) : lastEffort).trim()
  const sharedUnitMark = lastMeasure.includes("'")
    ? "'"
    : lastMeasure.includes('"')
      ? '"'
      : undefined
  const priorTermsAreBare = plusSegs
    .slice(0, -1)
    .every((s) => BARE_NUMBER_RE.test(s.trim()))

  const effortTexts = [...plusSegs.slice(0, -1), lastEffort]
  const efforts: Step[] = []
  for (const et of effortTexts) {
    // Un término desnudo hereda el marcador del último (`10` → `10'`).
    const inheritsUnit =
      sharedUnitMark !== undefined && priorTermsAreBare && BARE_NUMBER_RE.test(et.trim())
    const leaf = parseLeaf(inheritsUnit ? `${et.trim()}${sharedUnitMark}` : et, ctx)
    if (!leaf) return null // algún término no es un esfuerzo limpio → no es pirámide
    if (!leaf.target && sharedZone) leaf.target = { zone: sharedZone }
    efforts.push(leaf)
  }

  const restList = parseRecoveryList(recValue, ctx)

  const out: Step[] = []
  for (let i = 0; i < efforts.length; i++) {
    out.push(efforts[i])
    if (i < efforts.length - 1 && restList.length > 0) {
      const r = restList.length === 1 ? restList[0] : restList[Math.min(i, restList.length - 1)]
      out.push(cloneRest(r))
    }
  }
  return out
}

/**
 * Serie de esfuerzos separados por `/` en vez de `+`: `1500/1000/500Z5 r=4'/3'`.
 * Es la forma en que el coach escribe la serie DESCENDENTE (los 10 peldaños
 * `variation_index=6` de las escaleras de carrera/Z5 del catálogo). Misma
 * gramática que la pirámide — zona pegada al último término y compartida,
 * recuperación en lista — pero con otro separador.
 *
 * El `/` está MUY sobrecargado en esta notación (`c/1'30` salida de natación,
 * `8x50/30"` descanso, `50/1'45`), así que el disparador es deliberadamente
 * estrecho y ante la mínima duda devuelve null (y manda el camino normal):
 *
 *  - nada de `c/`, paréntesis ni sub-series `;`;
 *  - ZONA obligatoria pegada al último término (`…500Z5`);
 *  - al menos 3 términos, para no secuestrar el `NxDIST/REST` de natación
 *    (`8x50/30"`), que siempre tiene 2;
 *  - cada término, un número desnudo con reps opcionales (`3x1000`). Se tolera
 *    un término VACÍO: `2500/2000/1500/Z5` está así, literal, en el Excel.
 *
 * Un término con reps (`3000/2000/3x1000Z5 r=5'/4'/3'`) se envuelve en su
 * `repeat` y se queda con la recuperación de su índice como descanso INTRA.
 */
function tryParseSlashSeries(text: string, ctx: Ctx): Step[] | null {
  if (/[cC]\//.test(text) || /[();+]/.test(text)) return null

  // La recuperación va al final y su lista también lleva `/`: se recorta ANTES.
  const recMatch = text.match(/([rR])['’]?\s*[=:]\s*(.+)$/)
  const head = (recMatch ? text.slice(0, recMatch.index) : text).trim()
  const recValue = recMatch ? recMatch[2].trim() : null

  const terms = head.split("/").map((t) => t.trim())
  if (terms.length < 3) return null

  const { zone: sharedZone, body: lastBody } = parseZoneSuffix(terms[terms.length - 1]!)
  if (!sharedZone) return null
  terms[terms.length - 1] = lastBody.trim()

  const efforts: Array<{ reps: number; step: Step }> = []
  for (const term of terms) {
    if (!term) continue // término vacío del Excel (`…/1500/Z5`)
    const m = term.match(/^(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)$/i)
    if (!m) return null
    const leaf = parseLeaf(m[2]!, ctx)
    if (!leaf) return null
    leaf.target = { zone: sharedZone }
    efforts.push({ reps: m[1] ? Number(m[1]) : 1, step: leaf })
  }
  if (efforts.length < 2) return null

  const restList = parseRecoveryList(recValue, ctx)

  const out: Step[] = []
  for (let i = 0; i < efforts.length; i++) {
    const { reps, step } = efforts[i]!
    const rest =
      restList.length > 0 ? restList[Math.min(i, restList.length - 1)]! : undefined
    if (reps > 1) {
      const children: Step[] = [step]
      if (rest) children.push(cloneRest(rest))
      out.push({ type: "repeat", reps, children })
    } else {
      out.push(step)
    }
    if (i < efforts.length - 1 && rest) out.push(cloneRest(rest))
  }
  return out
}

/**
 * `Puerto 4km sensación PZ4/Z5 últimos 300m PZ6`: el coach describe el puerto
 * entero en prosa de sensaciones (no medible: "sensación PZ4/Z5" no es una
 * medida, es contexto) pero el tramo REALMENTE prescrito es el explícito
 * "últimos <DIST> <ZONA>" del final — ahí sí hay número y zona. Verificado
 * contra las 3 celdas reales (últimos 300/600/1000m): la medida coincide
 * exacta con `zone_amount` guardado, o sea que el resto ("Puerto 4km
 * sensación PZ4/Z5") es contexto de ejecución, no parte del volumen.
 * Devuelve null si no hay marcador "últimos" (no toca nada más).
 */
function tryParseUltimosTail(text: string, ctx: Ctx): Step[] | null {
  const m = text.match(
    /[uú]ltimos?\s+(\d+(?:[.,]\d+)?)\s*(m|metros?|km|kms?)?\s*(p?)\s*z\s*([1-8])/i,
  )
  if (!m) return null

  const value = Number(m[1]!.replace(",", "."))
  const isKm = /^k/i.test(m[2] ?? "")
  const step: Step = { type: "interval" }
  if (m[2]) {
    step.distance_m = isKm ? value * 1000 : value
  } else if (ctx.discipline === "ciclismo") {
    step.duration_s = value * 60
  } else {
    step.distance_m = value
  }
  const target: Target = { zone: `Z${m[4]}` }
  if (m[3]) target.metric = "power"
  step.target = target

  // Todo lo que rodea el tramo "últimos…" es prosa de sensaciones (axis 8):
  // no se tira, va a executionNotes y marca `partial` — es contexto real
  // ("Puerto 4km sensación PZ4/Z5"), no ruido.
  const before = text.slice(0, m.index).trim()
  const after = text.slice(m.index! + m[0].length).trim()
  const prose = [before, after].filter(Boolean)
  if (prose.length > 0) {
    ctx.degraded = true
    for (const p of prose) ctx.notes.push(p)
  }
  return [step]
}

/**
 * Drill de pie/sentado de ciclismo Z7: `2x 40"Z7 - 10" de pie + 30" sentado
 * r':2'`. El hueco que ni `parseZoneSuffix` ni `extractModifiers` cubren: la
 * zona va EN MEDIO de la expresión (tras un guion), no como sufijo, y
 * `parseLeaf` solo reconoce zona al final — el fragmento entero caía a
 * prosa. Verificado contra las 30 celdas reales (variando `inner`, la pareja
 * de pie/sentado y la duración del tramo principal): la cadencia alta
 * ("40"Z7") se repite `inner` veces, pero "de pie" y "sentado" son UNA vez
 * por serie EXTERIOR, no por cada repetición interior. Fórmula confirmada
 * exactamente contra `zone_amount`:
 *   outerReps × (mainSec × innerReps + standSec + sentadoSec)
 * "de pie"/"sentado" son la intención del coach (P14, doctrina de ejecución):
 * van al `note` del paso correspondiente, literal, sin tirarlos — y como
 * SÍ quedan atados a un paso medible (no a prosa suelta), no fuerzan
 * `partial`: el resto de la sesión puede llegar a `parsed` igual que
 * `R':2' activo` ya lo hace hoy con la coletilla del descanso.
 */
function tryParseStandSeatedDrill(text: string, ctx: Ctx): Step[] | null {
  const m = text.match(
    /^(\d+)\s*[x×]\s*(\d+)\s*"\s*(p?)\s*z\s*([1-8])\s*-\s*(\d+)\s*"\s*(de\s+pie)\s*\+\s*(\d+)\s*"\s*(sentad[oa])\s*(?:[rR]['’]?\s*[=:]\s*([^\s()]+))?\s*$/i,
  )
  if (!m) return null

  const innerReps = Number(m[1])
  const mainSec = Number(m[2])
  const target: Target = { zone: `Z${m[4]}` }
  if (m[3]) target.metric = "power"
  const standSec = Number(m[5])
  const standNote = m[6]!.replace(/\s+/g, " ").trim()
  const sentadoSec = Number(m[7])
  const sentadoNote = m[8]!.toLowerCase()
  const recValue = m[9]

  const steps: Step[] = [
    {
      type: "repeat",
      reps: innerReps,
      children: [{ type: "interval", duration_s: mainSec, target: { ...target } }],
    },
    { type: "interval", duration_s: standSec, target: { ...target }, note: standNote },
    { type: "interval", duration_s: sentadoSec, target: { ...target }, note: sentadoNote },
  ]
  if (recValue) steps.push(parseRecoveryValue(recValue, ctx))

  return steps
}

/**
 * Arranque de una SERIE de natación detrás de una barra separadora. SOLO dos
 * formas, y las dos son inequívocas: cadena de reps (`2x200`, `4x50`) o
 * distancia con su descanso pegado (`800/20"`).
 *
 * Deliberadamente NO admite una distancia con zona suelta (`25 Z1`, `75Z1`).
 * Esa forma es ambigua y en su histórico casi siempre es un TRAMO DENTRO del
 * esfuerzo anterior, no una serie nueva: en `100. 25 PN LAT C6 PAT / 25 Z1` los
 * dos 25 son el desglose de ese 100. Contarlos como serie aparte medía 2.524 m
 * donde él declara 2.500 — de más, y en silencio. Medir de más es tan mentira
 * como medir de menos, así que la frontera se queda solo con lo que no admite
 * otra lectura.
 */
const SWIM_SERIES_START_RE = /^\d+\s*(?:[x×]\s*\d|\/\s*\d)/i

/**
 * Parte una sesión de natación por la barra CON ESPACIOS a los dos lados
 * (` / `), que es como él encadena las series de un mismo bloque:
 *
 *   `4x150/10" 50Z1-25 DESC… / 800/20" AL PA Z1 / 2x200 5CLPROG-5CLZ1 / 4x50 PROG 1-4`
 *
 * Son CUATRO series de un calentamiento de 2000 m, y hasta ahora solo
 * sobrevivía la primera: las otras tres caían enteras a la nota (1.400 m de
 * 2.000). Doctrina del entrenador (2026-08-11): *"los calentamientos son una
 * pieza que tiene más cosas dentro; al final es un bloque, igual que el intenso
 * de después, que puede tener varias series."* El contenedor ya lo aguanta —
 * `Step[]` es una lista y hay sesiones con 9 segmentos —, faltaba leerlo.
 *
 * La barra está SOBRECARGADA (`50/10"` es descanso, `M/ESP/BR` son modos), así
 * que la frontera pide las tres cosas a la vez y solo en natación:
 *   1. espacios a AMBOS lados — `50/10"` (descanso) va pegada, nunca separada;
 *   2. lo de la derecha ARRANCA una serie (`SWIM_SERIES_START_RE`), lo que deja
 *      fuera las continuaciones en prosa (`/ 2ª fase`, `/ R:Bajada suave`);
 *   3. lo de la izquierda ya trae alguna medida.
 * Fuera de natación no se toca nada: en carrera `6x30"Z8 / 30"andando` esa
 * misma barra separada ES el descanso, y partirla ahí rompería lo que hoy mide
 * bien.
 */
function splitSwimSeries(text: string): string[] {
  const partes = text.split(/\s+\/\s+/)
  if (partes.length < 2) return [text]
  const out: string[] = [partes[0]!]
  for (let i = 1; i < partes.length; i++) {
    const p = partes[i]!
    const izq = out[out.length - 1]!
    if (SWIM_SERIES_START_RE.test(p.trim()) && /\d/.test(izq)) out.push(p.trim())
    // No arranca serie: la barra era interna (prosa, modos, un descanso raro).
    // Se vuelve a pegar tal cual para no cambiar lo que el resto del parser ve.
    else out[out.length - 1] = `${izq} / ${p}`
  }
  return out
}

function parseSequence(text: string, ctx: Ctx): Step[] {
  // Drill de pie/sentado de bici Z7 (ver cabecera de la función): forma muy
  // específica, se intenta ANTES que nada para no competir con el resto.
  const drill = tryParseStandSeatedDrill(text, ctx)
  if (drill) return drill

  // "Puerto…últimos N ZONA": el tramo medible es el explícito del final.
  const ultimos = tryParseUltimosTail(text, ctx)
  if (ultimos) return ultimos

  // Intento de pirámide/secuencia (esfuerzos unidos por `+` con zona/recup al final).
  const plusSegs = splitTopLevel(text, ["+"])
  if (plusSegs.length >= 2) {
    const pyramid = tryParsePyramid(plusSegs, ctx)
    if (pyramid) return pyramid
  }

  // Misma secuencia, pero escrita con `/` en vez de `+` (serie descendente).
  if (plusSegs.length === 1) {
    const slashSeries = tryParseSlashSeries(text, ctx)
    if (slashSeries) return slashSeries
  }

  const segments = splitTopLevel(text, ["+", ";"])
  const steps: Step[] = []
  for (const seg of segments) {
    // Natación: varias series del mismo bloque encadenadas con ` / `.
    const series = ctx.discipline === "natacion" ? splitSwimSeries(seg) : [seg]
    for (const serie of series) {
      // Un segmento puede traer varios bloques pegados solo con espacios.
      for (const block of splitSpaceGluedBlocks(serie)) {
        steps.push(...parseSegment(block, ctx))
      }
    }
  }
  return steps
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

export function parseWorkoutDescription(
  description: string,
  disciplineCode: DisciplineCode,
): ParseResult {
  const warnings: string[] = []
  const raw = normalizeNotation((description ?? "").trim())

  if (!raw) {
    return {
      ok: false,
      structure: null,
      status: "unparsed",
      warnings: ["Descripción vacía"],
    }
  }

  // Texto libre evidente → no intentamos estructura determinista.
  if (looksLikeFreeText(raw)) {
    return {
      ok: false,
      structure: null,
      status: "unparsed",
      unparsedRemainder: raw,
      warnings: ["Texto libre / alternativa: delegado a fase LLM (E3)"],
    }
  }

  // Alternativa " o " (ej. "2x(3x50 c/2') R':3' o 200Z1"): parseamos la opción
  // PRINCIPAL y guardamos la alternativa como nota en el último paso.
  let main = raw
  let alternativeNote: string | undefined
  const oMatch = raw.match(/\s+o\s+/)
  if (oMatch) {
    main = raw.slice(0, oMatch.index).trim()
    alternativeNote = raw.slice(oMatch.index! + oMatch[0].length).trim()
  }

  try {
    const ctx: Ctx = { discipline: disciplineCode, warnings, degraded: false, notes: [], flattened: [] }
    const steps = parseSequence(main, ctx)
    const executionNotes = ctx.notes.length > 0 ? ctx.notes.join(" · ") : undefined
    const flattened = ctx.flattened.length > 0 ? ctx.flattened : undefined

    if (alternativeNote && steps.length > 0) {
      const last = steps[steps.length - 1]
      last.note = last.note ? `${last.note} · o ${alternativeNote}` : `o ${alternativeNote}`
    }

    if (steps.length === 0) {
      return {
        ok: false,
        structure: null,
        status: "unparsed",
        unparsedRemainder: raw,
        executionNotes,
        flattened,
        warnings: ["No se reconoció ningún paso"],
      }
    }

    const structure: WorkoutStructure = { version: 1, steps }

    if (!isValidStructure(structure)) {
      return {
        ok: false,
        structure: null,
        status: "unparsed",
        unparsedRemainder: raw,
        warnings: [...ctx.warnings, "Estructura resultante inválida"],
      }
    }

    if (ctx.degraded) {
      return {
        ok: false,
        structure,
        status: "partial",
        unparsedRemainder: raw,
        executionNotes,
        flattened,
        warnings: ctx.warnings,
      }
    }

    return {
      ok: true,
      structure,
      status: "parsed",
      executionNotes,
      flattened,
      warnings: ctx.warnings,
    }
  } catch (err) {
    return {
      ok: false,
      structure: null,
      status: "unparsed",
      unparsedRemainder: raw,
      warnings: [`Error interno del parser: ${(err as Error).message}`],
    }
  }
}
