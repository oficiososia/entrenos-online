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

import { reescribirProsa, sinPuntoDeMiles } from "@/lib/workouts/prosa"
import { dominantUnit } from "@/lib/workouts/hardness"
import { repartoQueNoCuadra } from "@/lib/workouts/bloques-en-su-notacion"
import {
  SWIM_AGUAS_ABIERTAS_NOTA,
  SWIM_AGUAS_ABIERTAS_RE,
  SWIM_MARK_PATTERNS,
  SWIM_PHRASES,
  SWIM_VARIADO_NOTA,
  SWIM_VARIADO_RE,
  SWIM_PALABRAS,
  SWIM_VOCAB,
  vocabDeNado,
} from "@/lib/workouts/vocabulario-natacion"
import {
  isValidStructure,
  type Step,
  type SwimEquipment,
  type SwimMode,
  type SwimStroke,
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
  kind: "progresion-sin-origen" | "rampa-sin-medida" | "ordinal-sin-repartir"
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
  /**
   * Con `status:"partial"`: si lo ÚNICO que lo degrada son palabras sueltas
   * de natación que quedaron literales en la nota de un trozo de un desglose
   * que cuadra (todos los metros leídos: `4x100/15" 50 garabato - 50 Z1`),
   * esas palabras. Ausente en cualquier otro caso. El estado NO cambia: sigue
   * `partial`; esto solo deja a quien maqueta pintar la fila entera
   * (`entreno-por-bloques.ts`) en vez de partirla en islas.
   */
  palabrasSinTraducir?: string[]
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

/**
 * EL PUNTO QUE ÉL PONE DETRÁS DE LA SALIDA / DEL DESCANSO: `4x100/10". 75Z1-25DESC`,
 * `4x200/20". 75Z1-25ESP`, `8x50/10". 1 Z1 - 1 PROG Z2`. Es puntuación de
 * separación (en su corpus 19 de 191 sesiones de nado lo llevan) y el lector no
 * la conocía: la cabecera `4x100/10"` se leía bien pero el cuerpo quedaba como
 * `. 75Z1-25DESC` y caía a `partial` («No ejecutable, va a notas»); sin el punto
 * la misma línea sale `parsed`. Se quita AQUÍ, antes de leer, y SOLO cuando el
 * punto va pegado a unas comillas de tiempo (`10"`, `1'30"`) y seguido de
 * espacio: así no toca `1.Z1`, `100.Z1`, `100. 25DESC` (punto tras un número,
 * sin comillas), `1º. Z1`, decimales (`1.5`) ni `prog 1-4`.
 *
 * Se aplica en `parseWorkoutDescription` y no en `normalizeNotation` porque
 * esta última la usan también otros módulos para comparar textos.
 */
export function quitarPuntoTrasSalida(raw: string): string {
  return raw.replace(/(\d["'])\.(?=\s)/g, "$1")
}

/**
 * LA PALABRA DE SOLTAR PEGADA AL TIEMPO (bici y carrera, TrainingPeaks):
 * `15'Z1 8x3'Z5/1'suave 8'Z1` y `6x20"Z7/1'40suave"`. Con espacio
 * (`8x3'Z5/1' suave`) el lector ya los lee; pegados, el tramo entero iba a
 * notas y la sesión medía 23′ de 55′ escritos. Aquí solo se despega:
 *   · `1'suave` → `1' suave` (también `fácil`, `andando`, `trote`);
 *   · `1'40suave"` y `1'30suave` → `1'40" suave`: las comillas de los
 *     segundos, que él escribió detrás de la palabra o no escribió, vuelven a
 *     su sitio.
 * Nada más cambia: la lectura es la misma que la del texto con espacio. Solo
 * fuera del agua (se llama así desde `parseWorkoutDescription`).
 */
export function despegarPalabraDeSoltar(raw: string): string {
  const PALABRA = "(suaves?|f[aá]cil(?:es)?|andando|trote)"
  return raw
    .replace(new RegExp(`(\\d+'\\d{1,2})${PALABRA}"?(?![a-záéíóúñü])`, "gi"), `$1" $2`)
    .replace(new RegExp(`(\\d['"])${PALABRA}(?![a-záéíóúñü])`, "gi"), "$1 $2")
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

function extractModifiers(text: string, discipline?: DisciplineCode): Modifiers {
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

  // en circuito: el LUGAR/terreno donde se hace (dictado del entrenador,
  // 2026-10-22: `3x5' en progresión en circuito` = hacerlo en un circuito).
  // Solo nota, como «en llano»: no cambia ni la medida ni la zona.
  const circuitoM = remainder.match(/\ben\s+circuito\b/i)
  if (circuitoM) {
    mods.push("en circuito")
    cut(circuitoM)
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

  /* `1’all out` / `2’all out`: la punta de su escalera de bici
     (ciclismo·Z6·desarrollo_habilidad, N7-N10 #5). Es INTENSIDAD descrita —a
     tope—, no prosa: el minuto se hace y cuenta. Antes la cola de palabras se
     comía «out», quedaba `1'all` pegado y el tramo ENTERO se iba a notas: cinco
     minutos escritos y cuatro medidos, y la escalera no se podía derivar
     (docs/specs/rejilla-derivada/propuesta.md §4, P3). No se le inventa zona:
     «all out» no es una PZ, va al `modifier` como `cuesta` o `de pie`. */
  const allOutM = remainder.match(/\ball\s*-?\s*out\b/i)
  if (allOutM) {
    mods.push("all out")
    cut(allOutM)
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

  /* Las mismas palabras de ejecución en su forma CORTA o con otra palabra
     (TrainingPeaks, sep-oct 2026): `4x40" PROG` y `4x30"PROG` (sus progresivos
     tras el rodaje de carrera), `4x15' faciles.` y `4x4' en progresion` (bici).
     Son `progresivos` y `suaves` dichos de otra manera: describen CÓMO, no
     cuánto, y como ellos van al modificador sin inventar zona. Solo fuera del
     agua: en natación `PROG` es vocabulario suyo (`extractSwimVocab`) con su
     propio campo, y cogerlo aquí antes le cambiaría la forma a lo ya leído. */
  if (discipline !== "natacion") {
    const cortaM = remainder.match(
      /(?<![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])(prog|f[aá]ciles|f[aá]cil|en\s+progresi[oó]n)(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ])\.?/i,
    )
    if (cortaM) {
      mods.push(cortaM[1]!.replace(/\s+/g, " ").trim())
      cut(cortaM)
    }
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
/* Separador de BLOQUE (`-----`, ` · `) — la sesión partida en actos          */
/* -------------------------------------------------------------------------- */

/**
 * Marca con la que la sesión viene partida en ACTOS. Es el mismo papel que ya
 * hacía `;` en `splitTopLevel` — un corte de primer nivel — pero escrito con
 * más de un carácter, que es justo lo que aquel tokenizador (char a char) no
 * podía ver.
 *
 * DOS FORMAS, las dos MEDIDAS, ninguna inventada:
 *
 * 1. **`-{3,}` (`-----`, `--------`)** — la que escribe ÉL a mano en
 *    TrainingPeaks. Barrido del corpus entero (700 sesiones de los dos
 *    exports): **41 sesiones** la llevan (26 de carrera, 15 de nado). Es el
 *    3er hueco del ranking de vocabulario. Sin ella, `20'Z1 4x40"
 *    progresivos -------- 7x600/1' Z5 -------- 5'Z1` se lee como UN bloque
 *    pegado y la mayor parte se va a notas.
 * 2. **`·` (U+00B7)** — la que produce LA APP al ensamblar una descripción a
 *    partir de tramos: `scripts/eval/seed-z4-swim-decomposed.ts` (archivo 2026-10-11-scripts-versionados) une los
 *    segmentos del main con `.join(" · ")`. En el corpus del entrenador
 *    aparece **CERO veces** (inventario completo de caracteres no-ASCII: solo
 *    `’ º á ñ ª ” í ó Ñ é ×`) — no es su puño, es nuestro pegamento; pero está
 *    en 7 filas del catálogo y ahí sí perdía contenido.
 *
 * LAS DEMÁS FORMAS NO EXISTEN — no se reconocen a propósito. Barrido explícito
 * de `•` `∙` `‧` `・` `|` `___` `***` `===` `//` `→` `->` `>>` `»` `…` y del
 * salto de línea sobre las 700 sesiones del corpus **y** sobre las 3.416 filas
 * del catálogo: **0 apariciones de cada una**. Añadir un reconocedor sin caso
 * real es inventarse notación (`scripts/tmp-recon-separador-medio.ts` re-corre
 * el barrido sin cambios).
 *
 * El `y` (sticky) es lo que permite probar el patrón EN una posición concreta
 * mientras se recorre el texto contando paréntesis, igual que `splitTopLevel`.
 */
const BLOCK_SEPARATOR_RE = /·|-{3,}/y

/**
 * Parte `text` por los separadores de bloque sin romper grupos entre
 * paréntesis. Hermano de `splitTopLevel` para separadores de MÁS DE UN
 * carácter (ver `BLOCK_SEPARATOR_RE`).
 */
function splitBlockSeparators(text: string): string[] {
  const out: string[] = []
  let depth = 0
  let buf = ""
  let i = 0
  while (i < text.length) {
    const ch = text[i]!
    if (ch === "(") depth++
    else if (ch === ")") depth = Math.max(0, depth - 1)
    if (depth === 0) {
      BLOCK_SEPARATOR_RE.lastIndex = i
      const m = BLOCK_SEPARATOR_RE.exec(text)
      if (m) {
        if (buf.trim()) out.push(buf.trim())
        buf = ""
        i += m[0].length
        continue
      }
    }
    buf += ch
    i++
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
  /** Palabras sueltas que degradaron (ver `ParseResult.palabrasSinTraducir`). */
  palabrasSinTraducir?: string[]
  /** Algo degradó que NO es una palabra suelta en la nota de un trozo medido. */
  otraDegradacion?: boolean
}

/**
 * Toda degradación pasa por aquí (o por `degradarPorPalabras`): así se sabe al
 * final si lo ÚNICO que dejó el entreno en `partial` fueron palabras sueltas.
 */
function degradar(ctx: Ctx): void {
  ctx.degraded = true
  ctx.otraDegradacion = true
}

/** Degrada por palabras sueltas que quedaron literales en la nota de un trozo con sus metros. */
function degradarPorPalabras(ctx: Ctx, palabras: readonly string[]): void {
  ctx.degraded = true
  ctx.palabrasSinTraducir = [...(ctx.palabrasSinTraducir ?? []), ...palabras]
}

/** Un ctx aparte que degradó, volcado en el suyo: con sus palabras o con su otra degradación. */
function heredarDegradacion(ctx: Ctx, sub: Ctx): void {
  if (!sub.degraded) return
  if (sub.otraDegradacion || !sub.palabrasSinTraducir?.length) degradar(ctx)
  else degradarPorPalabras(ctx, sub.palabrasSinTraducir)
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
/**
 * LOS SEPARADORES DE UNA RECUPERACION: los DOS suyos (`=` y `:`) y las DOS
 * marcas que escribe la app (`≈` y `≥`).
 *
 * -- POR QUE ENTRAN LAS MARCAS DE LA APP (2026-08-29) ----------------------
 * La rejilla escribe `r≈30"Z1` (el numero se dedujo del ritmo del NIVEL) y
 * `r≥33Z1` (falta parte de la cuenta: lo que se ve es un minimo), y el
 * docblock de `notacionDeCasilla` impone que lo que la rejilla escribe pueda
 * volver a entrar por el editor. No podia: medido el 2026-08-29 sobre las
 * casillas de sus 472 celdas medibles, el 78,1% de las que llevan salida y el
 * 24,7% de las que llevan el descanso en tiempo NO parseaban, y en todas el
 * motivo era el mismo caracter. Con `r=` identico parsea entero -- el fallo
 * era la MARCA, no la combinacion.
 *
 * La marca es PROCEDENCIA, y la procedencia no cabe en la estructura: ahi solo
 * hay numeros (ver `casilla-a-estructura.ts`, «las marcas viajan al lado»).
 * Asi que al volver a entrar se lee el numero y la marca se pierde, que es
 * exactamente lo que tiene que pasar: quien reparsea un texto ya no sabe de
 * donde salio, y fingir que si seria peor.
 *
 * El no las escribe -- son de la app -- y por eso aceptarlas no puede cambiar
 * la lectura de ningun peldano suyo: no hay ni un `≈` ni un `≥` en su
 * catalogo.
 */
const RECOVERY_RE =
  /([rR])['’]?\s*[=:≈≥]\s*([^\s+;()]+(?:\s+p?\s*z\s*[1-8])?)(?:\s+(activ[oa])\b)?/gi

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
      degradar(ctx)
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

/**
 * La salida de natacion, con la marca `≈` de la app admitida detras de la
 * barra: la rejilla escribe `C/≈2’` cuando el ciclo se dedujo del ritmo del
 * NIVEL, y eso tenia que poder volver a entrar. Ver `RECOVERY_RE` -- mismo
 * motivo, misma medida, y la marca se pierde al reparsear por lo mismo.
 */
const SENDOFF_RE = /[cC]\/\s*≈?\s*([0-9][0-9'’":]*)/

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

/**
 * UNA MARCA SUYA INTERPUESTA entre la medida y la barra: `4x50 TOPE /40"`,
 * `6x30" PROG /1'30"`, `8x25 BZ /20"`.
 *
 * Antes, cualquier palabra ahí en medio rompía el par medida-barra:
 * `SLASH_REST_RE` exigía el dígito PEGADO a la `/`, no encontraba nada, y el
 * fragmento entero se iba a `executionNotes` con sus metros dentro. Medido
 * sobre sus dos corpus: **24 filas del histórico** lo hacen (y **cero del
 * catálogo**, que viene normalizado) — `TOPE` 10, `BZ` 4, `PROG` 4, `suave.` 3.
 *
 * El vocabulario NO se escribe a mano aquí: sale de `SWIM_VOCAB` más las marcas
 * que él usa como intensidad, para que ampliar el léxico amplíe también esto y
 * no haya dos listas que se separen con el tiempo.
 *
 * TRES CANDADOS, porque esto se mete en el sitio más delicado del parser:
 *
 *  1. **Es una SEGUNDA PASADA.** La regla de siempre corre primero y sin
 *     tocar; ésta solo entra cuando aquélla no encontró nada. Así, por
 *     construcción, ninguna lectura que hoy funcione puede cambiar.
 *  2. **El descanso tiene que ser un NÚMERO.** Y esto no es prudencia
 *     abstracta: sin ello, `400 remadas/técnica/nado Z1` se partía y el
 *     `/técnica` pasaba a ser un descanso abierto, rompiendo a propósito la
 *     CADENA DE ALTERNATIVAS que `extractSwimVocab` conserva entera. Lo cazó
 *     su propio test. Sus descansos de verdad son `/40"`, `/1'30"`, `/20"`.
 *  3. **Mínimo dos letras y como mucho dos marcas.** `N` y `M` son siglas suyas
 *     de una letra; y más de dos palabras seguidas ya es prosa, que tiene que
 *     seguir cayendo donde cae hoy.
 *
 * La marca se queda EN EL REMANENTE (el corte va en la `/`), así que río abajo
 * la lee `extractSwimVocab` como siempre: aquí solo se le deja pasar.
 */
const MARCAS_ANTES_DE_BARRA = [
  ...[...Object.keys(SWIM_VOCAB), ...Object.keys(SWIM_PALABRAS)].filter((k) => k.length >= 2),
  "TOPE",
  "PROG",
  "SUAVE",
  "SUAVES",
]
  .sort((a, b) => b.length - a.length)
  .join("|")

const SLASH_REST_CON_MARCA_RE = new RegExp(
  `(\\d\\s*['"]?\\s*(?:p?\\s*z\\s*[1-8])?)(?:\\s+(?:${MARCAS_ANTES_DE_BARRA})\\.?){1,2}` +
    `\\s*\\/\\s*(\\d+(?:'\\d*)?"?|\\d+'|\\d+)(p?z\\s*[1-8])?(\\s+p?\\s*z\\s*[1-8])?`,
  "i",
)

/**
 * `/10` SIN COMILLAS TRAS UNA DISTANCIA, EN EL AGUA = 10 SEGUNDOS de descanso.
 * Dictado del entrenador, 2026-10-24: *«`/10` sin comillas tras una distancia
 * (`8x50/10`) = 10 segundos de descanso»*. En su corpus: `2x200/10 MAT CRUZ`,
 * `2x300/10 MAT CRUZ`. Hasta ese día el número desnudo se leía como METROS de
 * descanso (`parseRecoveryValue`, la regla de carrera), y 2×200 medía 420.
 *
 * El 2026-10-25 lo amplió a cualquier número: *«`/5`, `/1` y en general `/N`
 * sin comillas tras una distancia de nado = N SEGUNDOS de descanso»* — hasta
 * ese día `8x50/5` medía 5 METROS de descanso.
 *
 * Candados: solo en natación (en carrera `/200` sigue siendo metros), solo
 * detrás de una DISTANCIA (con `'`/`"` en el esfuerzo es otra cosa), sin zona
 * pegada (`25 SUB/50Z1` es un tramo de 50 en Z1, no un descanso) y solo entre
 * 1 y 90 segundos, lo razonable para un descanso dentro del agua: un `/102`
 * (su `/10"` con la tecla de al lado) o un `/100` no son segundos y siguen
 * como estaban. Devuelve los segundos o null.
 */
function descansoDesnudoDeNado(valor: string): number | null {
  if (!/^\d{1,2}$/.test(valor.trim())) return null
  const n = Number(valor)
  return n >= 1 && n <= 90 ? n : null
}

function extractSlashRest(
  fragment: string,
  ctx: Ctx,
): { rest: Step | null; remainder: string } {
  /* La regla de siempre manda. La de la marca interpuesta es una SEGUNDA
     pasada que solo corre si ésta no encontró nada — así ninguna lectura que
     hoy funcione puede cambiar de resultado. */
  const m = fragment.match(SLASH_REST_RE) ?? fragment.match(SLASH_REST_CON_MARCA_RE)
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
  /* Para el `/N` en segundos, nada de zona detrás, ni pegada (`25 SUB/50Z1`
     es un tramo) ni suelta (`12x75/25 Z1`, junto a `6x200/100Z1`, es una
     recuperación de 25 m en Z1). Y la cifra de delante tiene que ser una
     DISTANCIA, no la de una sigla (`RESP C3/5`, `C3-C5 / 1 Z1` son
     respiraciones). */
  // La letra pegada delante de la cifra: la `x` de las repeticiones (`8x50`) no cuenta.
  const cifraDeSigla = /(?<![A-Za-zÑñ])[A-WYZa-wyzÑñ]\d+\D*$/.test(fragment.slice(0, m.index! + m[1]!.length))
  const segundos =
    ctx.discipline === "natacion" &&
    trailingZone === "" &&
    !cifraDeSigla &&
    !/['"]/.test(m[1]!)
      ? descansoDesnudoDeNado(m[2]!)
      : null
  const rest =
    segundos !== null
      ? { type: "rest" as const, duration_s: segundos }
      : parseRecoveryValue(zoneBelongsToRest ? `${m[2]}${trailingZone}` : m[2]!, ctx)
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
/* Vocabulario de natación — SE IMPORTA, no se declara aquí                    */
/* -------------------------------------------------------------------------- */

/*
 * Esta tabla VIVÍA AQUÍ y se había copiado a otros tres módulos, que acabaron
 * contradiciéndose entre sí. Ahora vive en `@/lib/workouts/vocabulario-natacion`
 * y la importan todos — el porqué, con su procedencia, está en ese fichero.
 * `SWIM_VOCAB`, `SWIM_MARK_PATTERNS` y `SWIM_PHRASES` se usan aquí abajo igual
 * que antes: lo único que ha cambiado es de dónde vienen.
 */

/** `RT200` / `rt 400` = ritmo objetivo de esa distancia (no es una medida). */
const SWIM_RT_RE = /\bRT\s*(\d{2,4})\b/i

/**
 * `PROG 1-4`, `prog 1-3`, `prog de la 1 a la 4` — PROGRESIÓN AUTORREGULADA
 * repartida sobre N repeticiones. Doctrina suya (2026-08-11, confirmada
 * 2026-08-12): el destino NO es una zona, es *su ritmo de entrenamiento*, y el
 * `1-4` dice **sobre cuántas repeticiones se reparte la subida**. Ver
 * `progressionSchema` en `structure.ts` — va a un campo del `repeat`, no a un
 * `modifier` de texto, y NO sube la dureza.
 *
 * TRES CANDADOS, los tres sacados de su corpus, y los tres necesarios:
 *
 *  1. **Los dos números son de UN dígito.** `200/20" prog 0-100 100PN` (3
 *     sesiones) es "progresivo del 0 al 100%", no repeticiones: el `0` no es
 *     una repetición y el `100` no es un dígito. Fuera por los dos lados.
 *  2. **Nada de dígito detrás del segundo.** `8x75/10" … -25 PROG 2-25 REC SUB`
 *     NO es `prog 2-25`: es un `PROG` que cierra el tramo anterior y detrás la
 *     marca de alternancia `2-` con su `25 REC SUB`. Sin el `(?!\d)`, la
 *     alternancia se la comía la progresión.
 *  3. **Si detrás va un RANGO DE ZONAS, no es autorregulada.** `8x50/20" prog
 *     1-4 Z3-Z7` y `progresivo 1-3 Z1-Z2` (3 sesiones) sí declaran destino:
 *     ésas son progresión PRESCRITA, la que ya cabe en un `ramp`, y decir que
 *     son autorreguladas sería borrarles la zona que él escribió.
 */
const SWIM_PROG_REPS_RE =
  /\bPROG(?:RESIV[OA]?)?\.?\s*(?:DE\s+LA\s+)?([1-9])\s*(?:[-–—]|\s+A\s+)\s*(?:LA\s+)?([1-9])(?![\d%])/i

/**
 * El candado 3 de arriba, y va aparte por un motivo concreto: cuando
 * `extractSwimVocab` recibe la prosa, el rango de zonas YA NO ESTÁ — el `Z7` de
 * `prog 1-4 Z3-Z7` se lo ha llevado `parseZoneSuffix` como zona del esfuerzo.
 * Un lookahead dentro de `SWIM_PROG_REPS_RE` no puede verlo. Así que la
 * comprobación se hace sobre el TEXTO CRUDO del segmento, antes de que nadie lo
 * despiece.
 */
/**
 * `PROG 1-3 (Z1-Z2)` — progresión en GRUPOS DE TRES de Z1 a Z2 (dictado del
 * entrenador, 2026-10-22): de la 1.ª a la 3.ª se va de Z1 a Z2 y se repite
 * cada grupo de tres. Va al `repeat` como `progression` `entre_zonas` (ver
 * `progressionSchema`). Solo con el rango ENTRE PARÉNTESIS, que es como lo
 * escribe en su corpus de oct-2026: sin paréntesis (`prog 1-4 Z3-Z7`) el
 * lector ya lo lee de otra forma y esa lectura no se toca.
 */
const SWIM_PROG_GRUPOS_ZONAS_RE =
  /\bPROG(?:RESIV[OA]?)?\.?\s*([1-9])\s*[-–—]\s*([1-9])\s*\(\s*p?\s*z\s*([1-8])\s*[-–—]\s*p?\s*z\s*([1-8])\s*\)/i

const SWIM_PROG_CON_ZONAS_RE =
  /\bPROG(?:RESIV[OA]?)?\.?\s*(?:DE\s+LA\s+)?[1-9]\s*(?:[-–—]|\s+A\s+)\s*(?:LA\s+)?[1-9]\s*p?\s*z\s*[1-8]\s*[-–—/]\s*p?\s*z\s*[1-8]/i

/* -------------------------------------------------------------------------- */
/* CICLOS: variación DENTRO de una pieza continua (`5CL PROG - 5CL Z1`)       */
/* -------------------------------------------------------------------------- */

/**
 * `CL` son **CICLOS**. Corrección suya (2026-08-12) sobre su propia traducción
 * de esa misma mañana, literal: *"CL son ciclos, no crol. Son cinco ciclos, que
 * son 10 brazadas."* → **1 ciclo = 2 brazadas**.
 *
 * Su corpus lo firma sin ambigüedad: la misma frase, escrita de las dos formas.
 *   `2x200/20"  1º 5 ciclos Z1 - 5 ciclos prog Z3`   ← con palabras
 *   `2x200      5CLPROG - 5CLZ1`                     ← con la abreviatura
 *
 * QUÉ ES — y qué NO es. Este docblock decía que `4/`/`1-`, `LOCOMOTOR` y
 * `N CL` eran "la misma idea, solo cambian de CONTADOR". Es falso, y él lo
 * corrigió (2026-08-28) señalando el caso que lo demuestra, literal: *"Un 800
 * locomotor es una FORMA DE HACER el entrenamiento. Y lo otro son 3 series en
 * Z1 y otra estilos."* Su notación tiene DOS FAMILIAS, no una:
 *
 *   `4/`, `1-` (y del mismo tipo: `3Z1-1EST`, los ordinales `1º 2º`)
 *       → QUÉ SERIES SON CUÁLES. Varias piezas DISTINTAS — `8x100/15" 1- A
 *         1- B` son cuatro repeticiones A y cuatro B, cada una su propia
 *         pieza.
 *   `LOCOMOTOR`, `N CL`
 *       → CÓMO SE HACE una pieza. La pieza es UNA sola y lo que varía
 *         (la zona, el ritmo) va DENTRO de ella — nunca la parte en piezas
 *         sueltas.
 *
 * POR QUÉ IMPORTA: la MEDIDA. Confundir las dos familias no es solo un matiz
 * de vocabulario — cambia la dureza. Medido con `measureHardness` (celda Z1):
 * un `800 LOCOMOTOR Z1-Z2` tratado como la primera familia (siete trozos
 * sueltos, cada zona cortando la del vecino como si fuera un descanso real)
 * mide **7 piezas y continuidad 0,25**, donde el mismo 800 nadado del tirón
 * (`800 Z1`) mide **1 pieza y continuidad 1,00** — ocho veces de diferencia
 * por escribir una palabra. Ver `tryParseLocomotor` más abajo: la pirámide de
 * distancias se conserva igual, pero solo la PRIMERA zona queda en
 * `target.zone`; la segunda va en `note` para que la pieza mida continua.
 *
 * LO QUE NO ES (válido para las dos, `LOCOMOTOR` y `N CL`): una medida en sí
 * misma. Y de ahí sale lo mejor de la corrección de `CL` —
 * **desaparece la pregunta de la longitud de piscina**. No hay que convertir
 * ciclos a metros: el volumen ya lo cierra la cabecera (el `200`, el `6'`), y
 * el ciclo solo dice CADA CUÁNTO CAMBIA dentro de esa pieza.
 *
 * CÓMO SE REPARTE. Si `5CL A - 5CL Z1` se repite hasta agotar el `200`,
 * exactamente la MITAD va en A y la otra mitad en Z1 — sin saber cuántas
 * vueltas son ni cuánto avanza un ciclo. Con `5CL A - 10CL B`, un tercio y dos
 * tercios. La proporción es lo ÚNICO que se deriva, y las partes suman la pieza
 * entera por construcción: esto no puede sobre-medir.
 *
 * EL CANDADO. Cada parte tiene que salir un número redondo de metros y múltiplo
 * de 25 (el largo de una piscina), o de segundos. `400` repartido `5CL - 10CL`
 * daría 133,33 m: ahí no hay reparto posible, se rechaza, la pieza conserva su
 * dosis entera y el entreno queda `partial`. Dos sesiones suyas caen justo ahí;
 * sin regla dictada, no se inventa.
 *
 * FORMAS QUE ESCRIBE (todas en su histórico): `5 CL PROG`, `5CL PROG`,
 * `5CLPROG`, `10CL Z1`, `5 ciclos Z1`. De ahí el lookahead: tras `CL` puede
 * venir directamente `PROG` o `Z1`, sin separador.
 */
const SWIM_CYCLE_RE =
  /(?<![\d.,])(\d{1,2})\s*(?:CICLOS?|CL)(?=\s|$|[-–—.,;/)]|PROG|Z\s*[1-8])/gi

/** La misma, sin `g`: `String.match` con `g` devuelve strings, no grupos. */
const SWIM_CYCLE_ONE_RE = new RegExp(SWIM_CYCLE_RE.source, "i")

interface CycleMark {
  count: number
  at: number
  end: number
}

/** Todas las marcas de ciclo de un fragmento, en orden. */
function findSwimCycleMarks(text: string): CycleMark[] {
  SWIM_CYCLE_RE.lastIndex = 0
  const out: CycleMark[] = []
  let m: RegExpExecArray | null
  while ((m = SWIM_CYCLE_RE.exec(text)) !== null) {
    out.push({ count: Number(m[1]), at: m.index, end: m.index + m[0].length })
  }
  return out
}

/**
 * Tapa las marcas de ciclo con espacios, sin mover los índices. Imprescindible
 * antes de BUSCAR tramos: el `10` de `10 CL Z1` tiene dos dígitos y
 * `swimPieceStarts` lo tomaría por un tramo de 10 metros — un tramo inventado
 * dentro de lo que es un contador.
 */
function maskSwimCycles(text: string): string {
  return text.replace(SWIM_CYCLE_RE, (s) => " ".repeat(s.length))
}

/**
 * Las marcas suyas que LLEVAN NÚMERO. Van aparte porque hay que quitarlas del
 * fragmento ANTES de medirlo: `extractSwimMidProse` se niega (con razón) a
 * apartar nada que tenga dígitos, no vaya a ser una medida escondida, así que
 * un `150 Z1 RESP C5` o un `4x50 RT200 c/1'` tumbaban el tramo entero. Aquí sí
 * se sabe que ese número no es metros — es una cadencia de respiración, una
 * cadencia de patada o una distancia de RITMO — y se puede sacar sin riesgo.
 */
const SWIM_NUMBERED_MARK_PATTERNS: RegExp[] = [
  /* La cadencia de respiración es de UN dígito (`C3-C5`, `C5/C7/C9`). Sin el
     `\d` corto y el `(?!\d)`, `RESP C3 - 50 RESP C5` se comía el `- 50`: un
     tramo de 50 m desaparecido dentro de lo que parecía una cadencia. */
  /\bRESP\s*C\s*\d(?:\s*[-/]\s*C?\s*\d)*(?!\d)/i,
  /\bC\s*\d+\s*PAT\b/i,
  /\b\d+\s*POS\b/i,
  /\bRT\s*\d{2,4}\b/i,
  /* CONTADOR DE CICLOS (`5CL`, `10 ciclos`). Llegar aquí significa que el
     reparto por ciclos ya se intentó y se rechazó (`tryParseSwimCyclePiece` va
     antes que `extractModifiers`, y esto va después). Quitarlo del fragmento es
     lo que permite que la pieza CONSERVE SU DOSIS en ese caso: sin esto,
     `400/20" 5CL PROG - 10CL Z1` no medía 400 sino nada — el candado
     anti-sobre-medida ve el `10` y tumba el bloque entero. */
  SWIM_CYCLE_ONE_RE,
]

/** Saca las marcas con número de un fragmento. Devuelve el texto sin ellas. */
function stripSwimNumberedMarks(text: string): { text: string; marks: string[] } {
  let rest = text
  const marks: string[] = []
  for (const re of SWIM_NUMBERED_MARK_PATTERNS) {
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const m = rest.match(re)
      if (!m) break
      marks.push(m[0].replace(/\s+/g, " ").trim())
      rest = `${rest.slice(0, m.index)} ${rest.slice(m.index! + m[0].length)}`
    }
  }
  return { text: rest.replace(/\s+/g, " ").trim(), marks }
}

/**
 * Las mismas marcas, tapadas con espacios en vez de borradas: los índices no se
 * mueven. Sirve para BUSCAR tramos sin que el `200` de un `RT200`, el `5` de
 * un `RESP C5` o el `10` de un `10 CL` se cuelen como si fueran metros, pero
 * pudiendo luego recortar los trozos del texto ORIGINAL, con su marca dentro y
 * en su sitio.
 */
function maskSwimNumberedMarks(text: string): string {
  let masked = maskSwimCycles(text)
  for (const re of SWIM_NUMBERED_MARK_PATTERNS) {
    for (let vuelta = 0; vuelta < 6; vuelta++) {
      const m = masked.match(re)
      if (!m) break
      masked =
        masked.slice(0, m.index) +
        " ".repeat(m[0].length) +
        masked.slice(m.index! + m[0].length)
    }
  }
  return masked
}

/**
 * Arranques de tramo: número de 2+ dígitos suelto (en piscina no hay tramos de
 * <10 m). Admite el MEDIO LARGO de su notación, `12,5` / `37,5` (dictado
 * 2026-10-22: `12x50 12,5 X- 37,5 Z1` = dentro de cada 50, 12,5 m a estilos y
 * 37,5 en Z1). Solo `,5`/`.5` detrás: un largo de 25 partido en dos; cualquier
 * otro decimal no es un tramo de piscina y sigue sin serlo.
 */
function swimPieceStarts(masked: string): Array<{ index: number; num: number; end: number }> {
  const out: Array<{ index: number; num: number; end: number }> = []
  const re = /(?<![\d.,])(\d{2,}(?:[.,]5)?)(?![\d.,])/g
  let m: RegExpExecArray | null
  while ((m = re.exec(masked)) !== null) {
    out.push({ index: m.index, num: Number(m[1]!.replace(",", ".")), end: m.index + m[0].length })
  }
  return out
}

interface SwimVocab {
  stroke?: SwimStroke
  mode?: SwimMode
  equipment: SwimEquipment[]
  /** Marcas reconocidas sin sitio en el modelo, literales (`RESP C3-C5`). */
  marks: string[]
  /** Ritmo objetivo declarado (`RT200`). */
  rt?: string
  /** Zona suelta encontrada en el fragmento. */
  zone?: string
  /** ¿Lleva marca de progresión? */
  prog: boolean
  /** `prog 1-4`: sobre cuántas repeticiones se reparte la subida. */
  progOverReps?: number
  /** `PROG 1-3 (Z1-Z2)`: el origen y el destino de cada grupo. */
  progZonas?: { from: string; to: string }
  /** Lo que NO se reconoció. Vacío = el vocabulario se entendió entero. */
  remainder: string
  /**
   * Si TODO el `remainder` son palabras sueltas (ni cifras, ni cadenas
   * `a/b/c`, ni símbolos sin leer), esas palabras; si no, ausente.
   */
  palabrasSueltas?: string[]
}

/**
 * Traduce un fragmento de prosa de natación. Devuelve lo estructurable en sus
 * campos y lo que NO conoce en `remainder`, que es la señal para que el
 * llamante siga marcando el entreno como `partial`: reconocer la mitad del
 * vocabulario no autoriza a decir "lo entendí todo".
 */
function extractSwimVocab(text: string): SwimVocab {
  const out: SwimVocab = { equipment: [], marks: [], prog: false, remainder: "" }
  let rest = ` ${text} `

  const eat = (re: RegExp): string | undefined => {
    const m = rest.match(re)
    if (!m) return undefined
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index! + m[0].length)}`
    return m[0].trim()
  }

  const rtM = rest.match(SWIM_RT_RE)
  if (rtM) {
    out.rt = `RT${rtM[1]}`
    eat(SWIM_RT_RE)
  }
  /* Marcas de varias palabras (`MAT CRUZ`): antes que los tokens sueltos, o
     `CRUZ` sale por desconocido y `MAT` con él. */
  for (const frase of SWIM_PHRASES) {
    const hit = eat(frase.re)
    if (!hit) continue
    out.marks.push(hit.replace(/\s+/g, " "))
    for (const eq of frase.equipment) {
      if (!out.equipment.includes(eq)) out.equipment.push(eq)
    }
  }
  /* CICLOS sueltos. Llegar aquí significa que el reparto por ciclos NO se pudo
     hacer (ver `buildSwimCycleSplit`): la pieza conserva su dosis entera y el
     conteo se guarda literal, que es lo que él lee. Reconocerlo evita, además,
     que el número acabe en `remainder` pareciendo una medida sin traducir. */
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    const m = rest.match(SWIM_CYCLE_ONE_RE)
    if (!m) break
    out.marks.push(`${m[1]} ciclos`)
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index! + m[0].length)}`
  }
  /* `variado(s) [en]` = CONTENIDO LIBRE (dictado 2026-10-22, ver
     `SWIM_VARIADO_RE`): la pieza se nada en su zona y su distancia, y la nota
     dice «variado», normalizada. */
  if (eat(SWIM_VARIADO_RE)) out.marks.push(SWIM_VARIADO_NOTA)
  /* `0W`/`OW`/`open water` = AGUAS ABIERTAS (dictado 2026-10-24, ver
     `SWIM_AGUAS_ABIERTAS_RE`): contenido, a la nota normalizada. */
  if (eat(SWIM_AGUAS_ABIERTAS_RE)) out.marks.push(SWIM_AGUAS_ABIERTAS_NOTA)
  for (const re of SWIM_MARK_PATTERNS) {
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      const hit = eat(re)
      if (!hit) break
      out.marks.push(hit.replace(/\s+/g, " "))
    }
  }
  /* `prog 1-4` ENTERO antes que el `PROG` suelto: si no, el `PROG` se va solo y
     deja `1-4` suelto pareciendo dos medidas — o, peor, una alternancia. */
  const progGrupos = rest.match(SWIM_PROG_GRUPOS_ZONAS_RE)
  if (progGrupos && Number(progGrupos[2]) > Number(progGrupos[1])) {
    out.progOverReps = Number(progGrupos[2])
    out.progZonas = { from: `Z${progGrupos[3]}`, to: `Z${progGrupos[4]}` }
    out.prog = true
    eat(SWIM_PROG_GRUPOS_ZONAS_RE)
  }
  const progReps = out.progZonas ? null : rest.match(SWIM_PROG_REPS_RE)
  if (progReps && Number(progReps[2]) > Number(progReps[1])) {
    out.progOverReps = Number(progReps[2])
    out.prog = true
    eat(SWIM_PROG_REPS_RE)
  }
  while (eat(/\bPROG(?:RESIV\w*)?\b/i)) out.prog = true

  /* `X` = ESTILOS (él, 17-oct-2026: «la X son estilos, eso es importante»):
     `4x50/10" 25X-25Z1`, `4x100/10" 1-X 1-Z1`, `400/20" 100X-100Z1-…` en su
     histórico de TrainingPeaks. Es el mismo estilo que `EST`/`ESTILOS` del
     glosario (`vocabulario-natacion.ts`), NO una zona: la pieza no lleva zona
     escrita y hereda la de la celda en la medida (`canInheritZone`,
     `hardness.ts`). Solo la `X` MAYÚSCULA y suelta: el `x` de `8x100` y el
     `2X` de una cabecera nunca llegan aquí con un dígito delante, y por eso
     se exige que no lo tenga. */
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const xM = rest.match(/(?<![\dA-Za-zÁÉÍÓÚÜÑáéíóúüñ])X(?![A-Za-zÁÉÍÓÚÜÑáéíóúüñ\d])/)
    if (!xM) break
    if (!out.stroke) out.stroke = "estilos"
    rest = `${rest.slice(0, xM.index)} ${rest.slice(xM.index! + 1)}`
  }

  const zoneM = rest.match(/\bp?\s*z\s*([1-8])\b/i)
  if (zoneM) {
    out.zone = `Z${zoneM[1]}`
    eat(/\bp?\s*z\s*[1-8]\b/i)
  }

  /* CADENA DE ALTERNATIVAS — `remadas/técnica/nado`, `M-ESP-BZ-CR`, `M/ESP/CR`.
     Son VARIOS estilos o modos turnándose dentro del mismo tramo, y un `Step`
     solo admite uno. Quedarse con el primero sería inventar (y de hecho el
     parser ya evitaba justo eso mandando el grupo a la nota del atleta), así
     que la cadena entera se declara no representable: el texto se conserva y
     el entreno sigue diciendo `partial`. La ÚNICA forma dictada (24-oct) es la
     de barra como contenido entero de un grupo de alternancia (`1-M/BZ/ESP`
     en un 75 = 25 de cada), y la lee antes `repartoDeEstilosEnLaRepeticion`. */
  const desconocidos: string[] = []
  /* CADENA CONTADA — `4M-4ESP-4BZ`. Detrás de un tramo a estilos (`12x50 12,5
     X- 37,5 Z1 4M-4ESP-4BZ`) es el reparto de las repeticiones por estilo
     (dictado 2026-10-24) y la lee antes `tryParseSwimRepartoPorEstilo`. Si
     llega hasta aquí es que no había dónde ponerlo: sin esto, el primer token
     ganaba y una pieza en Z1 salía «a mariposa». Se guarda literal y la pieza
     no recibe ningún estilo. */
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const contada = eat(/(?<![\w,.])\d\s*[A-ZÑ]{1,6}(?:\s*[-–—]\s*\d\s*[A-ZÑ]{1,6})+(?![\wÑ])/)
    if (!contada) break
    desconocidos.push(contada.replace(/\s+/g, ""))
  }
  for (let vuelta = 0; vuelta < 4; vuelta++) {
    const cadena = eat(
      /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{1,10}(?:\s*[/-]\s*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{1,10})+/,
    )
    if (!cadena) break
    desconocidos.push(cadena.replace(/\s+/g, ""))
  }

  /* Tokens sueltos. `M` en MAYÚSCULA es mariposa (así lo escribe él, siempre
     junto a ESP/BZ/CR); en minúscula pegada a un número es la unidad metros y
     no debe inventar un estilo. */
  const tokens = rest.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g) ?? []
  const enCadena = desconocidos.length // las de arriba son cadenas, no palabras sueltas
  const sueltas: string[] = []
  for (const tok of tokens) {
    if (tok === "m") continue // unidad, ya la consumió quien midió
    const hit = vocabDeNado(tok)
    if (!hit) {
      desconocidos.push(tok)
      sueltas.push(tok)
      continue
    }
    if (tok === "m") continue
    if (hit.stroke && !out.stroke) out.stroke = hit.stroke
    if (hit.mode && !out.mode) out.mode = hit.mode
    if (hit.equipment && !out.equipment.includes(hit.equipment)) {
      out.equipment.push(hit.equipment)
    }
    rest = rest.replace(new RegExp(`\\b${tok}\\b`), " ")
  }
  // Lo que queda: palabras desconocidas + cualquier número/símbolo sin traducir.
  const sobrante = rest.replace(/[\s.,;:·/\-–—+()"']+/g, " ").trim()
  out.remainder = sobrante ? [...desconocidos, ...(sobrante.match(/\d+/g) ?? [])].join(" ").trim() : ""
  if (desconocidos.length > 0 && !out.remainder) out.remainder = desconocidos.join(" ")
  if (out.remainder && enCadena === 0 && sueltas.length > 0) {
    let fuera = sobrante
    for (const w of sueltas) fuera = fuera.replace(w, " ")
    if (!fuera.trim()) out.palabrasSueltas = sueltas
  }
  return out
}

/**
 * Cuelga la progresión autorregulada del `repeat` MÁS INTERNO de la cadena.
 * En `2x 4x100/20" prog 1-4` la subida se reparte dentro de las CUATRO, no
 * entre las dos series. Devuelve si encontró dónde colgarla: sin `repeat` no
 * hay repeticiones sobre las que repartir nada, y entonces el `prog` se queda
 * como estaba (texto en el modificador), que es la verdad de ese caso.
 */
function attachAutoProgression(
  steps: Step[],
  overReps: number,
  zonas?: { from: string; to: string },
): boolean {
  let nodo: Step | undefined
  let actual = steps.find((s) => s.type === "repeat")
  while (actual) {
    nodo = actual
    actual = actual.children?.find((s) => s.type === "repeat")
  }
  if (!nodo) return false
  nodo.progression = zonas
    ? { kind: "entre_zonas", over_reps: overReps, from_zone: zonas.from, to_zone: zonas.to }
    : { kind: "autorregulada", over_reps: overReps }
  return true
}

/** Vuelca el vocabulario traducido sobre un paso. NO toca la medida. */
function applySwimVocab(step: Step, v: SwimVocab, extraNote?: string): void {
  if (v.stroke && !step.stroke) step.stroke = v.stroke
  if (v.mode && !step.mode) step.mode = v.mode
  if (v.equipment.length > 0) {
    step.equipment = [...new Set([...(step.equipment ?? []), ...v.equipment])]
  }
  const notas = [...v.marks, extraNote].filter((x): x is string => Boolean(x))
  if (notas.length > 0) {
    step.note = [step.note, notas.join(" ")].filter(Boolean).join(" ")
  }
  if (v.zone || v.rt || v.prog) {
    const target: Target = { ...(step.target ?? {}) }
    if (v.zone && !target.zone) target.zone = v.zone
    const mods = [target.modifier, v.prog ? "PROG" : undefined, v.rt]
      .filter((x): x is string => Boolean(x))
    if (mods.length > 0) target.modifier = mods.join(" ")
    // `RT200` es un ritmo objetivo, no una zona de pulso: si no hay zona, la
    // métrica del objetivo es el ritmo.
    if (v.rt && !target.zone) target.metric = "pace"
    if (Object.keys(target).length > 0) step.target = target
  }
}

/* -------------------------------------------------------------------------- */
/* Reparto de una pieza continua por CICLOS                                   */
/* -------------------------------------------------------------------------- */

/**
 * Reparte la dosis de UNA pieza continua entre los contenidos que él alterna
 * por ciclos (ver `SWIM_CYCLE_RE` para el porqué del modelo).
 *
 * `dosis` es lo que YA cerró la cabecera — el `200`, el `6'` — y sale intacta:
 * las partes son fracciones exactas de ella y suman el total. Esta pieza no
 * puede sobre-medir por construcción, igual que la alternancia por repetición.
 *
 * Devuelve null ante la menor duda. Cuando hay marcas de ciclo pero el reparto
 * NO sale redondo, además de rendirse deja el entreno en `partial`: hay una
 * alternancia escrita que no se está representando, y callarlo sería decir que
 * la pieza es un continuo liso cuando no lo es.
 */
function buildSwimCycleSplit(
  body: string,
  medida: { distance_m?: number; duration_s?: number },
  comun: SwimVocab | undefined,
  ctx: Ctx,
): Step[] | null {
  const marcas = findSwimCycleMarks(body)
  if (marcas.length < 2) return null

  const totalCiclos = marcas.reduce((a, b) => a + b.count, 0)
  const dosis = medida.distance_m ?? medida.duration_s
  const esDistancia = medida.distance_m !== undefined
  if (totalCiclos <= 0 || dosis === undefined || dosis <= 0) return null

  const partes = marcas.map((mk) => (dosis * mk.count) / totalCiclos)
  const repartoRedondo = partes.every(
    (p) => p > 0 && Number.isInteger(p) && (!esDistancia || p % 25 === 0),
  )
  if (!repartoRedondo) {
    /* `400` entre `5CL` y `10CL` son 133,33 m: no hay reparto. La pieza se
       queda entera (su dosis es correcta) y el entreno lo dice. */
    degradar(ctx)
    ctx.warnings.push(
      `Alternancia por ciclos que no reparte en largos (${marcas.map((m) => m.count).join("/")} ciclos sobre ${dosis}${esDistancia ? " m" : " s"}): la pieza conserva su dosis entera.`,
    )
    return null
  }

  // Lo anterior a la primera marca es vocabulario de TODA la pieza.
  const cabecera = extractSwimVocab(body.slice(0, marcas[0]!.at))
  if (cabecera.remainder) degradar(ctx)

  const pasos: Step[] = []
  for (let i = 0; i < marcas.length; i++) {
    const hasta = i + 1 < marcas.length ? marcas[i + 1]!.at : body.length
    const v = extractSwimVocab(body.slice(marcas[i]!.end, hasta))
    const paso: Step = { type: "interval" }
    if (esDistancia) paso.distance_m = partes[i]!
    else paso.duration_s = partes[i]!
    if (comun) applySwimVocab(paso, comun)
    applySwimVocab(paso, cabecera)
    /* El conteo de ciclos ES la información que no cabe en la medida: dice cada
       cuánto cambia. Va al `note` para que no se pierda al repartir. */
    applySwimVocab(paso, v, `${marcas[i]!.count} ciclos`)
    if (v.remainder) {
      degradar(ctx)
      paso.note = [paso.note, v.remainder].filter(Boolean).join(" ")
    }
    pasos.push(paso)
  }
  return pasos
}

/**
 * Una PIEZA CONTINUA con su alternancia de ciclos detrás. Las formas suyas:
 *   `200 10 CL PROG - 10 CL Z1`   → 100 PROG + 100 Z1
 *   `6' 10 CL Z1 - 10CL PROG`     → pieza de TIEMPO: 180 s y 180 s
 *   `2x 200 5CLPROG-5CLZ1`        → la cadena de reps la envuelve `parseSegment`
 *
 * Y la forma con PIEZAS DELANTE, que es como la escribe dentro de un grupo:
 *   `2x 200 resp C3-C5 200 10 CL PROG -10 CL Z1`
 * Ahí la pieza que alterna es la ÚLTIMA medida antes de la primera marca, y lo
 * de delante se parsea aparte por el camino de siempre. Sin separarlo, ese
 * `200` escondido se colaría como vocabulario de la pieza que alterna y el
 * bloque mediría la mitad — 2×200 donde son 2×400. Entre la medida y la primera
 * marca no puede quedar NINGÚN dígito por lo mismo.
 */
function tryParseSwimCyclePiece(text: string, ctx: Ctx): Step[] | null {
  const t = text.trim()
  const marcas = findSwimCycleMarks(t)
  if (marcas.length < 2) return null

  /* Candidatas a medida, sobre el texto con las marcas numeradas tapadas: sin
     eso el `3` de un `RESP C3-C5` pasaría por medida de la pieza. Tapar
     conserva los índices, así que siguen valiendo sobre el texto original. */
  const cabeza = maskSwimNumberedMarks(t.slice(0, marcas[0]!.at))
  const candidatas: Array<{ at: number; end: number; raw: string }> = []
  const re = /(?<![\d.,])(\d+)(\s*'\s*\d*\s*"?|\s*"|\s*m\b)?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(cabeza)) !== null) {
    candidatas.push({ at: m.index, end: m.index + m[0].length, raw: m[0].trim() })
  }
  const pieza = candidatas[candidatas.length - 1]
  if (!pieza) return null
  if (/\d/.test(cabeza.slice(pieza.end))) return null

  const medida = parseLeaf(pieza.raw, ctx)
  if (!medida) return null
  if (medida.distance_m === undefined && medida.duration_s === undefined) return null

  /* Lo de DELANTE se parsea en un `Ctx` aparte: si al final el reparto se
     rechaza, esta pasada especulativa no puede haber dejado avisos ni notas
     sueltas de un camino que no se tomó. */
  const antes = t.slice(0, pieza.at).trim()
  let previos: Step[] = []
  let ctxPrevios: Ctx | undefined
  if (antes) {
    ctxPrevios = { discipline: ctx.discipline, warnings: [], degraded: false, notes: [], flattened: [] }
    previos = parseSequence(antes, ctxPrevios)
    if (previos.length === 0) return null
  }

  const partes = buildSwimCycleSplit(t.slice(pieza.end), medida, undefined, ctx)
  if (!partes) return null

  if (ctxPrevios) {
    ctx.warnings.push(...ctxPrevios.warnings)
    ctx.notes.push(...ctxPrevios.notes)
    ctx.flattened.push(...ctxPrevios.flattened)
    heredarDegradacion(ctx, ctxPrevios)
  }
  return [...previos, ...partes]
}

/* -------------------------------------------------------------------------- */
/* Desglose de una repetición de natación (solo si CUADRA)                    */
/* -------------------------------------------------------------------------- */

/**
 * La COLA de un desglose de nado: lo que `extractModifiers` apartó detrás del
 * último trozo ANTES de que `parseSwimBreakdown` lo viera. Hasta el 28-oct-2026
 * la rama del desglose volvía sin mirarlo: el texto se perdía en silencio con
 * el entreno `parsed` (`4x50/15" 25 patada 25 nado` perdía el «nado»,
 * `75Z1-25 DESC` el «DESC», `… 50 Z1 pensando` el «pensando»).
 *
 * Devuelve el texto con el que leer el desglose y qué hacer con la cola:
 *  - si la cola es vocabulario suyo que `extractSwimVocab` traduce ENTERO
 *    (`nado`, `DESC`, `TEC PUÑOS`, `AL pa`, `PROG`), es del ÚLTIMO trozo: en su
 *    notación lo que va detrás del número de un trozo es de ese trozo
 *    (`25 TEC PUÑOS-75 Z1`), así que el desglose se lee con la cola dentro;
 *  - si no —palabras que no conoce, prosa (también una línea que el lector
 *    pega a la anterior), `suave`, `al 90%`, `prog a Z3`—, no se le inventa
 *    trozo: va ENTERA a `executionNotes` y el entreno a `partial`.
 * Nada se pierde: o se traduce, o va a notas y degrada.
 */
function colaDelDesglose(antesDeModificadores: string, mods: Modifiers): { conCola?: string; aNotas: string[] } {
  const cola = [...(mods.prose ?? []), ...(mods.modifier ? [mods.modifier] : [])]
  if (cola.length === 0) return { aNotas: [] }
  const conCifras = mods.pctLow !== undefined || mods.ramp !== undefined || mods.toZone !== undefined
  const v = conCifras ? undefined : extractSwimVocab(cola.join(" "))
  if (v && !v.remainder && !v.zone && !v.rt) {
    return { conCola: antesDeModificadores.replace(/\s+/g, " ").trim(), aNotas: cola }
  }
  return { aNotas: cola }
}

/**
 * Trocea el desglose que él escribe DENTRO de una repetición
 * (`50Z1-25 DESC-50Z1-25ESP` dentro de un `4x150`) y lo devuelve como pasos.
 *
 * EL CANDADO, y es el que hace esto seguro: **solo se acepta si los trozos
 * suman EXACTAMENTE la distancia de la repetición**. Su notación no siempre
 * cuadra (`12x100 … 4/ 25 PN 25 Z1` son 50 escritos donde hay 100) y hay
 * números que no son metros (`5 CL PROG` son largos, `C6 PAT` es una cadencia).
 * Con la suma exigida, el desglose o describe la repetición entera o no se usa
 * — y el volumen del bloque sigue siendo, exactamente, reps × distancia. Ni un
 * metro de más ni de menos, que es la regla de la pasada anterior.
 *
 * DOS COMPLETADOS DICTADOS, que mantienen esa medida exacta: el desglose que
 * cabe un número EXACTO de veces se repite hasta completar la repetición (la
 * mitad el 2026-10-24: `4/ 25 PN 25 Z1` en un 100 = (25 PN + 25 Z1) ×2; el
 * tercio, el cuarto… el 2026-10-25: `25 PMD - 75 Z1` en un 300 = ×3), y el que
 * no llega ni cabe exacto lleva el RESTO en Z1 (2026-10-24: `25 SUB/50Z1` en
 * un 100 = + 25 Z1). Solo si se han leído todos sus números y trozos.
 *
 * Los trozos arrancan en un número de DOS O MÁS dígitos: en una piscina no hay
 * tramos de menos de 10 m, así que ese umbral (el mismo que ya usa
 * `extractSwimMidProse`) separa tramo de cualificador sin ambigüedad.
 *
 * `DESC` es DESCOMPENSADO (dictado del entrenador, 2026-10-20): un EJERCICIO
 * de técnica que se nada y que trabaja la patada y la posición del cuerpo. Es
 * un trozo con sus metros como cualquier otro, no una recuperación: se modela
 * como `interval` y su sigla queda literal en la nota (marca de
 * `SWIM_MARK_PATTERNS`, como `PMD` o `GAMBRILL`). Hasta esa fecha se leía como
 * `rest` con distancia («se nada, a ritmo de recuperación»), lectura que
 * cuadraba en metros pero ponía un ejercicio donde no hay recuperación. La suma
 * sigue cuadrando igual, porque cuenta metros y no tipos: `50Z1-25 DESC-50Z1-25ESP`
 * = 150 (rep de 150), `25 DESC - 25 respirando alante` = 50, `25Z1 25DESC 50Z1`
 * = 100. La zona no se inventa.
 */
function parseSwimBreakdown(content: string, distM: number, ctx: Ctx): Step[] | null {
  /* Una palabra suelta en la nota de un trozo (`4x100/15" 50 garabato - 50 Z1`)
     solo cuenta como «palabra sin traducir» si el desglose se USA: entonces
     todos sus metros están leídos. Si no se usa, degrada como siempre. */
  const palabras: string[] = []
  const pasos = leerDesgloseDeNado(content, distM, ctx, palabras)
  if (palabras.length > 0) {
    if (pasos) degradarPorPalabras(ctx, palabras)
    else degradar(ctx)
  }
  return pasos
}

function leerDesgloseDeNado(content: string, distM: number, ctx: Ctx, palabras: string[]): Step[] | null {
  const texto = content.trim()
  if (!texto) return null

  const arranques = swimPieceStarts(maskSwimNumberedMarks(texto))
  if (arranques.length < 2) return null

  // Todo lo anterior al primer trozo es vocabulario común de la repetición.
  const cabecera = texto.slice(0, arranques[0]!.index).trim()
  const comun = extractSwimVocab(cabecera)

  const pasos: Step[] = []
  let suma = 0
  for (let i = 0; i < arranques.length; i++) {
    const a = arranques[i]!
    const hasta = i + 1 < arranques.length ? arranques[i + 1]!.index : texto.length
    const cola = texto.slice(a.end, hasta)
    suma += a.num
    /* El trozo puede traer DENTRO su propia alternancia por ciclos:
       `2x200/20" 100Z1 100. 5CL PROG-5CL Z1` son dos tramos de 100, y el
       segundo se reparte 50/50. El reparto no cambia la suma del desglose, así
       que el candado de arriba sigue valiendo igual. */
    const porCiclos = buildSwimCycleSplit(cola, { distance_m: a.num }, comun, ctx)
    if (porCiclos) {
      pasos.push(...porCiclos)
      continue
    }
    const v = extractSwimVocab(cola)
    const paso: Step = { type: "interval", distance_m: a.num }
    applySwimVocab(paso, comun)
    applySwimVocab(paso, v)
    /* `6x100/15" 50PROG 1-3 - 50Z1`: el `1-3` es de ESTE trozo (los 50
       progresivos de la 1.ª a la 3.ª), no de la repetición entera: se queda
       literal en su modificador para que se lea («50 PROG 1-3»). */
    const progDelTrozo = v.progOverReps ? cola.match(SWIM_PROG_REPS_RE) : null
    if (progDelTrozo && paso.target?.modifier) {
      paso.target = { ...paso.target, modifier: paso.target.modifier.replace(/\bPROG\b/, `PROG ${progDelTrozo[1]}-${progDelTrozo[2]}`) }
    }
    if (v.remainder) {
      // Palabra suya que aún no está traducida: el trozo conserva su medida y
      // el texto, pero el entreno sigue diciendo la verdad (`partial`).
      if (v.palabrasSueltas) palabras.push(...v.palabrasSueltas)
      else degradar(ctx)
      paso.note = [paso.note, v.remainder].filter(Boolean).join(" ")
    }
    pasos.push(paso)
  }

  if (suma === distM) return pasos
  /* Las dos reglas de abajo COMPLETAN un desglose que no llega; solo valen si
     se han visto TODOS sus números. Si queda alguna cifra que no se leyó como
     tramo ni como marca (`100. 25DESC-25Z1`: el `100.` es la cabecera de un
     sub-tramo; `1-PROG Z2 1-25PM 25Z1`: el `1-` es una marca de alternancia
     pegada al número), lo que «falta» no es un resto: es lectura que no se ha
     hecho. Ahí, como siempre, el desglose no se usa. */
  const tapado = maskSwimNumberedMarks(texto)
  let sinTramos = tapado
  for (const a of arranques) sinTramos = sinTramos.slice(0, a.index) + " ".repeat(a.end - a.index) + sinTramos.slice(a.end)
  // Ni las zonas ni la cifra DENTRO de una sigla (`N1BZO`) son cifras sueltas.
  if (/(?<![A-Za-zÑñ\d])\d/.test(sinTramos.replace(/\bp?\s*z\s*[1-8]\b/gi, " "))) return null
  /* Y lo mismo con un trozo SIN número: `25 recobro … - 25 máximo empuje -
     PROG` en un 100 son CUATRO trozos (el último, de 25, es el `PROG`), no tres
     y un resto. Un guion que no es el que separa dos trozos numerados (sobre el
     texto con las marcas tapadas: el de `RESP C3-C5` no cuenta) delata un
     trozo que no se ha leído. */
  for (let i = 0; i < arranques.length; i++) {
    const hasta = i + 1 < arranques.length ? arranques[i + 1]!.index : tapado.length
    const cola = tapado.slice(arranques[i]!.end, hasta).replace(/[\s\-–—]+$/, "")
    if (/[-–—]\s*[^\s\-–—]/.test(cola)) return null
  }
  /* EL DESGLOSE QUE CABE UN NÚMERO EXACTO DE VECES SE REPITE (dictado del
     entrenador: la mitad el 2026-10-24, *«`8x100 br pa tubo (25 REM-25Z1)`: el
     desglose que suma la mitad se REPITE dentro de la repetición hasta
     completarla»*; el tercio, el cuarto… el 2026-10-25, *«un desglose que cabe
     un número EXACTO de veces en la repetición SE REPITE dentro de ella»*):
     `(25 rem - 25 prog)` en un 200 = (25 rem + 25 prog) ×4, `25 PMD - 75 Z1` en
     un 300 = ×3. Va desplegado, en orden, para que la repetición siga midiendo
     exactamente su distancia. */
  if (suma < distM && distM % suma === 0) {
    const veces = distM / suma
    const desplegado: Step[] = []
    for (let v = 0; v < veces; v++) desplegado.push(...(v === 0 ? pasos : pasos.map((p) => structuredClone(p))))
    return desplegado
  }
  /* EL RESTO, EN Z1 (dictado del entrenador, 2026-10-24): *«un desglose que
     no completa la repetición y no es exactamente la mitad (`1- 25 SUB/50Z1`
     en un 100): el RESTO hasta la distancia de la repetición va en Z1»*. El
     resto lleva el material común de la repetición (`AL pa`), como cualquier
     otro trozo de ella. Un desglose que se PASA sigue sin usarse: eso no lo
     ha dictado nadie y mediría de más. */
  if (suma < distM) {
    const resto: Step = { type: "interval", distance_m: distM - suma }
    applySwimVocab(resto, comun)
    resto.target = { ...resto.target, zone: "Z1" }
    pasos.push(resto)
    return pasos
  }
  return null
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

/**
 * Grupo `N x (a/b/c/…)` de TRAMOS CRONOMETRADOS con zona, en orden: la
 * repetición es la sucesión de tramos, no «esfuerzo/recuperación» alternados.
 * Texto suyo (carrera, 21-oct-2026):
 *
 *     3x(1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1)
 *
 * Seis tramos con SU duración y SU zona. Por la vía de siempre (`/` = descanso
 * del esfuerzo anterior) la lectura se rendía con 6 tramos y, con 4, leía los
 * Z6 como recuperaciones.
 *
 * Disparador ESTRECHO a propósito: al menos 3 tramos y TODOS con tiempo
 * (`1'`, `30"`, `1'30"`) y zona explícita pegados. Un tramo en Z1 (FC) es la
 * recuperación (`rest`); cualquier otra zona es esfuerzo (`interval`). Con
 * menos de 3 tramos (`3x(4'Z4/2')`, `9x(1'Z6/1'Z1)`) o con un tramo sin zona
 * o sin tiempo devuelve null y manda el camino de siempre.
 */
const TRAMO_CRONOMETRADO_RE = /^\d+\s*['"](?:\s*\d+\s*"?)?\s*p?\s*z\s*[1-8]$/i

function tryParseTimedSlashGroup(inner: string): Step[] | null {
  if (/[();+]|[cC]\//.test(inner)) return null
  const terms = inner.split("/").map((t) => t.trim())
  if (terms.length < 3) return null
  if (!terms.every((t) => TRAMO_CRONOMETRADO_RE.test(t))) return null

  const out: Step[] = []
  for (const term of terms) {
    const { zone, metric, body } = parseZoneSuffix(term)
    const duration_s = parseTimeToken(body)
    if (!zone || duration_s === undefined) return null
    const target: Target = { zone }
    if (metric) target.metric = metric
    const recuperacion = zone === "Z1" && !metric
    out.push({ type: recuperacion ? "rest" : "interval", duration_s, target })
  }
  return out
}

/**
 * Grupo `N x (a-b-c…)` de TRAMOS CRONOMETRADOS separados por GUION, fuera del
 * agua. Textos suyos de TrainingPeaks (bici y carrera, 2025-2026):
 *
 *     10'Z1 2x(5'Z2-2'suave) 5'Z1 5x(2'Z4-2'suave) 5'Z1     (73′ planificados)
 *     8x(3'Z4/1'facil) 6x(20"Z6-1'Z1)                       (el 6x… se perdía)
 *     20'Z1 4x(2'Z4-1'Z1-2x30"Z5/30"Z1-2'Z1) 10'Z1          (58′ planificados)
 *
 * El guion es la sucesión de tramos de UNA repetición, en orden, como la barra
 * de `tryParseTimedSlashGroup`. Antes el grupo entero iba a notas y la sesión
 * medía la mitad (25′ de 73′; 30′ de 58′).
 *
 * Candados (con cualquier duda, null y el camino de siempre):
 *   · fuera del agua (en natación `25Z2-75Z1` es su desglose, otra vía);
 *   · al menos 2 tramos, y TODOS se leen: un tiempo (`2'`, `30"`, `1'30"`) con
 *     su zona (`Z4`, `PZ6`) o con su palabra de soltar (`suave`, `fácil`,
 *     `andando`, `trote`), o una serie entera con tiempo (`2x30"Z5/30"Z1`) que
 *     se lee sin degradarse. Un tramo sin zona ni palabra (`2'`) o con otra
 *     palabra tumba el grupo: no se adivina qué es.
 *   · el guion solo parte delante de una cifra: `Z3-Z5` (rampa) y `prog 1-3`
 *     no se tocan (y si se tocaran, sus trozos no pasan el candado).
 *
 * Un tramo en Z1 (FC) o «suave/fácil/andando/trote» es la recuperación
 * (`rest`, con la palabra en la nota); cualquier otra zona es esfuerzo. Es la
 * misma regla que la barra.
 */
const TRAMO_GUION_RE =
  /^(\d+\s*['"](?:\s*\d+\s*"?)?)\s*(?:(p?\s*z\s*[1-8])|(suaves?|f[aá]cil(?:es)?|andando|trote))\.?$/i

function tryParseTimedDashGroup(inner: string, ctx: Ctx): Step[] | null {
  if (ctx.discipline === "natacion") return null
  if (/[();+]|[cC]\//.test(inner)) return null
  const terms = inner.split(/\s*-\s*(?=\d)/).map((t) => t.trim())
  if (terms.length < 2 || terms.some((t) => !t)) return null

  const out: Step[] = []
  for (const term of terms) {
    const m = term.match(TRAMO_GUION_RE)
    if (m) {
      const duration_s = parseTimeToken(m[1]!.replace(/\s+/g, ""))
      if (duration_s === undefined) return null
      if (m[2]) {
        const { zone, metric } = parseZoneSuffix(m[2])
        if (!zone) return null
        const target: Target = { zone }
        if (metric) target.metric = metric
        out.push({ type: zone === "Z1" && !metric ? "rest" : "interval", duration_s, target })
      } else {
        out.push({ type: "rest", duration_s, note: m[3]!.toLowerCase() })
      }
      continue
    }
    // Una serie entera dentro del tramo: `2x30"Z5/30"Z1`.
    if (!/^\d+\s*[x×]/i.test(term) || !hasTimeMarker(term)) return null
    const sub: Ctx = { discipline: ctx.discipline, warnings: [], degraded: false, notes: [], flattened: [] }
    const pasos = parseSequence(term, sub)
    if (sub.degraded || sub.notes.length > 0 || pasos.length === 0) return null
    out.push(...pasos)
  }
  return out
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
/**
 * ROTACIÓN DE EJERCICIOS DE TÉCNICA con su cuenta delante. Texto suyo
 * (oct-2026):
 *
 *   `12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua
 *    4 recobro brazo estirado`
 *
 * Dictado del entrenador, 2026-10-22: son TRES ejercicios de técnica de
 * recobro distintos, y «4 recobro …» = 4 repeticiones de cada uno. La
 * repetición (`25TCA - 25Z1`) es la misma en las doce; lo que cambia es QUÉ
 * ejercicio se hace en su tramo de técnica. Se despliega en grupos —
 * `4x(25 técnica «recobro tocando cabeza» + 25 Z1)`, y así los otros dos —,
 * que el modelo ya aguanta (`repeat.children` no exige homogeneidad).
 *
 * Candados: los ejercicios tienen que ser los de su glosario (las marcas de
 * recobro de `SWIM_MARK_PATTERNS`), la suma de cuentas tiene que ser las
 * repeticiones de la cabecera, y la repetición tiene que tener UN tramo de
 * técnica (`TCA`/`TEC`) donde colgar el ejercicio — o ser ella misma una
 * pieza sola. Con cualquier duda, null y el camino de siempre.
 */
const ROTACION_TECNICA_RE =
  /^(\d+)\s*[x×]\s*(\d{2,}\s*(?:\/\s*\d+\s*(?:'\s*\d*)?\s*"?)?)\s*(.*?)\s+((?:\d+\s+RECOBRO\b.*))$/i

function tryParseSwimDrillRotation(segment: string, ctx: Ctx): Step[] | null {
  const m = segment.trim().match(ROTACION_TECNICA_RE)
  if (!m) return null
  const reps = Number(m[1])
  const cabecera = m[2]!.trim()
  const cuerpo = m[3]!.trim()
  const grupos = [...m[4]!.matchAll(/(\d+)\s+(RECOBRO\b.*?)(?=\s+\d+\s+RECOBRO\b|$)/gi)].map((g) => ({
    n: Number(g[1]),
    ejercicio: g[2]!.trim().replace(/\s+/g, " "),
  }))
  if (grupos.length < 2) return null
  if (grupos.reduce((a, g) => a + g.n, 0) !== reps) return null
  if (!grupos.every((g) => SWIM_MARK_PATTERNS.some((re) => re.source.startsWith("\\bRECOBRO") && new RegExp(`^${re.source}$`, "i").test(g.ejercicio)))) return null

  const out: Step[] = []
  for (const g of grupos) {
    const sub: Ctx = { discipline: ctx.discipline, warnings: [], degraded: false, notes: [], flattened: [] }
    const pasos = parseSegment(`${g.n}x${cabecera} ${cuerpo}`, sub)
    if (pasos.length === 0) return null
    const hojas: Step[] = []
    const recorrer = (ss: Step[]) => {
      for (const s of ss) {
        if (s.children) recorrer(s.children)
        else if (s.type === "interval") hojas.push(s)
      }
    }
    recorrer(pasos)
    const tecnica = hojas.filter((h) => h.mode === "tecnica")
    const destino = tecnica.length === 1 ? tecnica[0]! : hojas.length === 1 ? hojas[0]! : null
    if (!destino) return null
    destino.note = [destino.note, g.ejercicio].filter(Boolean).join(" ")
    if (!destino.mode) destino.mode = "tecnica"
    ctx.warnings.push(...sub.warnings)
    ctx.notes.push(...sub.notes)
    ctx.flattened.push(...sub.flattened)
    heredarDegradacion(ctx, sub)
    out.push(...pasos)
  }
  return out
}

/**
 * REPARTO DE LAS REPETICIONES POR ESTILO con su cuenta delante. Texto suyo
 * (oct-2026): `12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ`.
 *
 * Dictado del entrenador, 2026-10-24: *«`4M-4ESP-4BZ` justo después de
 * `12,5 X-37,5 Z1` = reparto de las 12 repeticiones por estilo (4 mariposa,
 * 4 espalda, 4 braza)»*. La `X` (estilos) de cada repetición se concreta en el
 * estilo de su grupo: `4x(12,5 mariposa + 37,5 Z1)`, y así espalda y braza. El
 * tramo en Z1 no cambia. Hasta ese día la cadena contada quedaba literal en la
 * nota del tramo de Z1 y el entreno a medias (ver la CADENA CONTADA de
 * `extractSwimVocab`).
 *
 * Candados: cada eslabón es un ESTILO de su glosario (no `EST`), sin repetir;
 * las cuentas suman las repeticiones de la cabecera; y la repetición tiene al
 * menos un tramo a ESTILOS (`X`/`EST`) donde ponerlo — sin él, no está dictado
 * a qué tramo va el estilo, y se deja el camino de siempre. Con cualquier
 * duda, null.
 */
const REPARTO_POR_ESTILO_RE =
  /^(\d+)\s*[x×]\s*(\d{2,}\s*(?:\/\s*\d+\s*(?:'\s*\d*)?\s*"?)?)\s*(.*?)\s+(\d+\s*[A-Za-zÑñ]{1,8}(?:\s*[-–—]\s*\d+\s*[A-Za-zÑñ]{1,8})+)$/

function tryParseSwimRepartoPorEstilo(segment: string, ctx: Ctx): Step[] | null {
  const m = segment.trim().match(REPARTO_POR_ESTILO_RE)
  if (!m) return null
  const reps = Number(m[1])
  const cabecera = m[2]!.trim()
  const cuerpo = m[3]!.trim()
  if (!cuerpo) return null
  const grupos: Array<{ n: number; stroke: SwimStroke }> = []
  for (const g of m[4]!.matchAll(/(\d+)\s*([A-Za-zÑñ]{1,8})/g)) {
    if (g[2] === "m") return null
    const hit = vocabDeNado(g[2]!)
    if (!hit?.stroke || hit.stroke === "estilos" || grupos.some((x) => x.stroke === hit.stroke)) return null
    grupos.push({ n: Number(g[1]), stroke: hit.stroke })
  }
  if (grupos.length < 2 || grupos.reduce((a, g) => a + g.n, 0) !== reps) return null

  const out: Step[] = []
  const sub: Ctx = { discipline: ctx.discipline, warnings: [], degraded: false, notes: [], flattened: [] }
  for (const g of grupos) {
    const pasos = parseSegment(`${g.n}x${cabecera} ${cuerpo}`, sub)
    if (pasos.length === 0) return null
    const aEstilos: Step[] = []
    const recorrer = (ss: Step[]) => {
      for (const s of ss) {
        if (s.children) recorrer(s.children)
        else if (s.type === "interval" && s.stroke === "estilos") aEstilos.push(s)
      }
    }
    recorrer(pasos)
    if (aEstilos.length === 0) return null
    for (const s of aEstilos) s.stroke = g.stroke
    out.push(...pasos)
  }
  ctx.warnings.push(...sub.warnings)
  ctx.notes.push(...sub.notes)
  ctx.flattened.push(...sub.flattened)
  heredarDegradacion(ctx, sub)
  return out
}

function parseSegment(segment: string, ctx: Ctx): Step[] {
  let text = segment.trim()
  if (!text) return []

  if (ctx.discipline === "natacion") {
    const rotacion = tryParseSwimDrillRotation(text, ctx)
    if (rotacion) return rotacion
    const porEstilo = tryParseSwimRepartoPorEstilo(text, ctx)
    if (porEstilo) return porEstilo
  }

  // Cadena de reps al inicio: "3x", "10 x", "4×", y reps anidadas "2x4x30"".
  const repsChain: number[] = []
  while (true) {
    const m = text.match(/^(\d+)\s*[x×]\s*/i)
    if (!m) break
    repsChain.push(Number(m[1]))
    text = text.slice(m[0].length).trim()
    if (text.startsWith("(")) break // el resto es un grupo → su última rep lo envuelve
  }

  /* `800 LOCOMOTOR Z4-Z1` genera su pirámide (ver `tryParseLocomotor`). Va
     detrás de la cadena de reps para que `2x 800 LOCOMOTOR Z4-Z1` la envuelva. */
  if (ctx.discipline === "natacion") {
    const loco = tryParseLocomotor(text, ctx)
    if (loco) return wrapReps(repsChain, loco)
  }

  // ¿empieza por grupo "(...)"?
  if (text.startsWith("(")) {
    const close = findMatchingParen(text, 0)
    /* PARÉNTESIS QUE ÉL NO CERRÓ: se sigue rindiendo, y es a propósito.
       Cerrarlo al final del texto da la lectura BUENA en los dos únicos casos
       de su catálogo — `3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1`
       (workouts 565 y 648) sale 2.475 m y 675 en zona, exactamente lo que dice
       su `structure` guardada, que hoy el reparseo tira a cero. Pero la misma
       regla convierte un texto TRUNCADO (`3x(2x100Z6`) en un entreno medible
       de 600 m, que es justo lo que la decisión de 2026-08-2x descartó: no hay
       señal que distinga un `)` que falta de una entrada a medio escribir.
       Medido y no aplicado: gana 2 filas (4.950 m) y deja pasar la truncada.
       Lo decide él. */
    if (close === -1) {
      degradar(ctx)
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

    const childSteps = tryParseTimedSlashGroup(inner) ?? tryParseTimedDashGroup(inner, ctx) ?? parseSequence(inner, ctx)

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
          degradar(ctx)
          ctx.warnings.push(`Cola de grupo no parseable: "${tail}"`)
        }
      }
    }

    /* Un grupo cuyo interior no se ha leído (todo fue a notas) y del que no
       cuelga NINGUNA recuperación leída NO se convierte en un `repeat` vacío:
       la estructura sería inválida y se llevaría POR DELANTE los bloques bien
       leídos que lo rodean (`10'Z1 2x(5'Z2-2'suave) 5'Z1` pasaba de partial a
       unparsed al abrir la frontera de bloque). El texto ya está en las
       notas; los demás bloques se conservan. Con recuperación colgando, el
       camino de siempre queda intacto. */
    if (childSteps.length === 0 && tailSteps.length === 0) {
      degradar(ctx)
      return []
    }

    // El descanso escrito TRAS el grupo va DENTRO del repeat (ver
    // `attachRecoveryInsideRepeat`): es la recuperación ENTRE series y ocurre
    // una vez por serie, no una sola vez al final de todas.
    return attachRecoveryInsideRepeat(repsChain, childSteps, tailSteps)
  }

  /* `3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1` (carrera, oct-2026): la MISMA repetición
     en orden de `tryParseTimedSlashGroup`, escrita sin el paréntesis. Sin él,
     la vía de siempre lee `/` como «descanso del esfuerzo anterior»: con seis
     tramos se rendía entera y con cuatro leía el `1'Z6` como recuperación. Va
     con el mismo disparador estrecho (3+ tramos, todos con tiempo y zona) y
     solo con repeticiones delante y fuera del agua. */
  if (repsChain.length > 0 && ctx.discipline !== "natacion") {
    const tramos = tryParseTimedSlashGroup(text)
    if (tramos) return attachRecoveryInsideRepeat(repsChain, tramos, [])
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

  /* ALTERNANCIA POR CICLOS (`200 10 CL PROG -10 CL Z1`). Va ANTES que
     `extractModifiers`: el `PROG` del último tramo es de ESE tramo, y si lo
     recoge primero el extractor de modificadores se lo queda para la pieza
     entera y el reparto pierde justo la mitad que lo hacía interesante. Sus
     números no son metros, así que ninguna de las piezas de abajo debe verlos
     antes; el reparto no toca la dosis (ver `buildSwimCycleSplit`). */
  if (ctx.discipline === "natacion") {
    const porCiclos = tryParseSwimCyclePiece(afterSlash, ctx)
    if (porCiclos) {
      if (sendOff !== undefined) porCiclos[0]!.send_off_s = sendOff
      return attachRecoveryInsideRepeat(repsChain, [...porCiclos, ...intraRests], series)
    }
  }

  // Modificadores de ciclismo (cuesta / de pie / al % / en llano) y rampa.
  const mods = extractModifiers(afterSlash, ctx.discipline)
  let leafText = mods.remainder

  /* Prosa de natación entre la medida y la zona (ver `extractSwimMidProse`).
     Solo natación: en bici un número desnudo es tiempo y el vocabulario suelto
     ya lo cubre `extractModifiers`; tocarlo ahí cambiaría lo que hoy mide bien. */
  const swimProse: string[] = []
  if (ctx.discipline === "natacion") {
    // Marcas suyas con número (`RESP C5`, `C6 PAT`, `RT200`, `4 POS`): fuera
    // antes de medir, o el candado anti-sobre-medida las toma por metros.
    const sinMarcas = stripSwimNumberedMarks(leafText)
    if (sinMarcas.marks.length > 0) {
      leafText = sinMarcas.text
      swimProse.push(...sinMarcas.marks)
    }
    /* DESGLOSE SIN MARCA: `8x100/20" 25 RESP C5 - 25 ESP - 50Z1`. No hay `4/`
       ni `1-`, simplemente escribe lo que lleva DENTRO una repetición. Es la
       misma pieza que los grupos de la alternancia y lleva el mismo candado:
       solo se expande si los trozos suman EXACTAMENTE la distancia de la
       repetición, así que el bloque mide reps × distancia — ni un metro más ni
       menos, esté el desglose completo o no. Cuando no cuadra (`4x150 … 50 Z1
       - 25 PN` son 75 escritos de 150) no se toca nada y sigue el camino de
       siempre, que ya medía bien la dosis. */
    const sinDescansosEnMetros = intraRests.every((r) => r.distance_m === undefined)
    if (repsChain.length > 0 && sinDescansosEnMetros) {
      /* El desglose se lee sobre el texto CON sus marcas (`100X-100 RESP C3-C5`):
         `parseSwimBreakdown` ya las tapa para buscar los trozos, y así cada una
         acaba en la nota de SU trozo. Leído sobre el texto sin ellas, la marca
         se perdía por el camino (26-oct-2026). */
      const cola = colaDelDesglose(afterSlash, mods)
      if (cola.conCola) {
        // En un ctx aparte: un intento que no cuadra no deja rastro.
        const sub: Ctx = { discipline: ctx.discipline, warnings: [], degraded: false, notes: [], flattened: [] }
        const m = cola.conCola.match(/^(\d{2,})\s+(.+)$/)
        const desglose = m ? parseSwimBreakdown(m[2]!, Number(m[1]), sub) : null
        if (desglose) {
          ctx.warnings.push(...sub.warnings)
          ctx.notes.push(...sub.notes)
          ctx.flattened.push(...sub.flattened)
          heredarDegradacion(ctx, sub)
          if (sendOff !== undefined) desglose[0]!.send_off_s = sendOff
          return attachRecoveryInsideRepeat(repsChain, [...desglose, ...intraRests], series)
        }
      }
      const conMarcas = sinMarcas.marks.length > 0 ? mods.remainder.trim().match(/^(\d{2,})\s+(.+)$/) : null
      const cab = conMarcas ?? leafText.match(/^(\d{2,})\s+(.+)$/)
      if (cab) {
        const desglose = parseSwimBreakdown(cab[2]!, Number(cab[1]), ctx)
        if (desglose) {
          // La cola que no es de ningún trozo, a notas (ver `colaDelDesglose`).
          if (cola.aNotas.length > 0) {
            degradar(ctx)
            ctx.notes.push(...cola.aNotas)
          }
          if (sendOff !== undefined) desglose[0]!.send_off_s = sendOff
          return attachRecoveryInsideRepeat(repsChain, [...desglose, ...intraRests], series)
        }
      }
    }

    const swim = extractSwimMidProse(
      leafText,
      repsChain.length > 0,
      sinDescansosEnMetros,
    )
    if (swim.prose) {
      leafText = swim.text
      swimProse.push(swim.prose)
    }
  }

  /* La prosa apartada no es gratis: el entreno queda `partial`. La medida es
     correcta (ése era el fallo gordo), pero decir `parsed` sería afirmar que
     entendí TODO lo que el entrenador escribió, y no es verdad — "alcanzando
     95%fcmax en el último minuto" es entrenamiento, no adorno. */
  if (mods.prose) {
    if (ctx.discipline === "natacion") {
      swimProse.push(...mods.prose)
    } else {
      degradar(ctx)
      for (const p of mods.prose) ctx.notes.push(p)
    }
  }

  /* NATACIÓN: la prosa apartada ya no se tira a un bolsón de texto, se TRADUCE
     (ver `SWIM_VOCAB`). `800/20" AL PA Z1` deja de ser "800 m Z1 + la nota
     'AL PA'" y pasa a ser 800 m Z1 con `equipment:[aletas,palas]`, que es lo
     que él escribió. Los metros no cambian — esto es metadato del trozo.
     Si queda algo SIN traducir, el comportamiento es el de siempre: la prosa
     entera a `executionNotes` y el entreno a `partial`. Reconocer la mitad del
     vocabulario no autoriza a decir "lo entendí todo". */
  let swimVocab: SwimVocab | undefined
  /* `prog 1-4`: se reparte sobre las repeticiones, así que va al `repeat`, no
     al esfuerzo. Con un `repeat` donde colgarla, el `PROG` de texto SOBRA — y
     quitarlo es lo que hace que deje de contar como "progresión aplanada":
     ya no está aplanada, está en su campo. */
  let autoProg: number | undefined
  let autoProgZonas: { from: string; to: string } | undefined
  /* ALTERNANCIA POR REPETICIÓN QUE NO SE HA REPRESENTADO — el fallo que
     escribía una pieza IMPOSIBLE en silencio.
     `8x100/10" 3- Z1 1- EST` dice "de cada cuatro repeticiones, tres en Z1 y
     una a estilos". Como el reconocedor de alternancia solo cuenta hasta uno
     (ver `SWIM_ALT_MARKER_RE`), la región no se reconocía como alternancia y
     el fragmento entero caía aquí: `extractSwimVocab` barría el texto de los
     DOS grupos y `applySwimVocab` los pegaba a la MISMA pieza, produciendo
     ocho cien que eran Z1 **y** estilos a la vez — 800 m de una cosa que él
     nunca escribió, y sin un solo aviso.
     La regla es la de la CADENA DE ALTERNATIVAS (`M-ESP-BZ-CR`, ver
     `extractSwimVocab`): lo que alterna entre repeticiones NO cabe en una
     pieza, así que el fragmento se declara no representable ENTERO. La pieza
     conserva su dosis, el texto se conserva literal en las notas del atleta
     —que es lo que él lee— y el entreno dice `partial` con su aviso. Es
     exactamente lo que ya hacía la escritura pegada (`3Z1-1EST`, que muere en
     `parseLeaf`): esto alinea las cuatro escrituras de la misma notación.
     No se rescata nada del fragmento a propósito, ni siquiera la zona: no
     sabemos a CUÁL de los grupos pertenece cada marca, y una pieza muda la
     hereda de la celda (`canInheritZone` en `hardness.ts`), que es el camino
     por el que ya pasan 501 de las 536 filas del catálogo con piezas mudas.
     El umbral es DOS marcas: una sola no reparte nada. */
  if (
    ctx.discipline === "natacion" &&
    swimProse.length > 0 &&
    countSwimCountedAltMarks(segment) >= 2
  ) {
    degradar(ctx)
    ctx.warnings.push(`Alternancia por repetición no representable, va a notas: "${segment.trim()}"`)
    for (const p of swimProse) ctx.notes.push(p)
    swimProse.length = 0
  }
  if (swimProse.length > 0) {
    swimVocab = extractSwimVocab(swimProse.join(" "))
    if (
      swimVocab.progOverReps !== undefined &&
      repsChain.length > 0 &&
      !SWIM_PROG_CON_ZONAS_RE.test(segment)
    ) {
      autoProg = swimVocab.progOverReps
      autoProgZonas = swimVocab.progZonas
      swimVocab.prog = false
    }
    if (swimVocab.remainder) {
      degradar(ctx)
      for (const p of swimProse) ctx.notes.push(p)
    }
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
      degradar(ctx)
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
      /* SEGUNDA PASADA DE RESCATE — ver `rescatarSegmento`. Solo llega aquí
         un segmento que la regla de siempre ha dejado en CERO pasos, así que
         nada de lo que hoy se lee bien puede cambiar por esto: si el rescate
         no encuentra nada, se sigue al camino de siempre. */
      const rescatado = rescatarSegmento(segment, ctx)
      if (rescatado) return rescatado

      /* No es un paso: es prosa. Antes se devolvía un intervalo falso de 1 m
         "para no perder el texto", y ese metro se sumaba al total del entreno
         — el fantasma que hacía que 2700 m midieran 1. El texto no se pierde:
         sale por `executionNotes` a la capa que lee el atleta. */
      degradar(ctx)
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

  if (swimVocab) applySwimVocab(main, swimVocab)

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
  const salida = repsWouldFuse
    ? attachRecoveryInsideRepeat(repsChain, body, series)
    : [...wrapReps(repsChain, body), ...series]
  if (autoProg !== undefined && !attachAutoProgression(salida, autoProg, autoProgZonas)) {
    // No había `repeat`: se devuelve el `PROG` al modificador, que es donde
    // estaba antes. Nada se pierde en silencio.
    if (main.type !== "repeat") {
      main.target = { ...(main.target ?? {}), modifier: [main.target?.modifier, "PROG"].filter(Boolean).join(" ") }
    }
  }
  return salida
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
const BLOCK_START_RE = /^(?:\d+\s*[x×]\s*[\d(]|\d+\s*['"]|\d+\s*p?\s*z\s*[1-8])/i

/**
 * FRONTERA ANCHA — SOLO para la segunda pasada de rescate (`rescatarSegmento`).
 *
 * `BLOCK_START_RE` no reconoce una DISTANCIA DESNUDA (`600 AL VLM`) como
 * principio de bloque, y con razón: en la notación normal un número suelto
 * detrás de un espacio suele ser cola del esfuerzo anterior (`75 Z7`,
 * `4x100 Z1`), y ensanchar la frontera de siempre cambiaría lecturas que hoy
 * salen bien. Pero cuando un segmento entero se ha ido a notas sin dar NI UN
 * paso, no hay nada que romper: ahí sí se puede mirar más fino.
 *
 * Dos formas más que ésta admite y la de siempre no:
 *  - `800/20" AL PA Z1` — distancia con su descanso pegado por barra;
 *  - `600 AL VLM` — distancia desnuda seguida de PALABRA (su material, su
 *    modo). Se pide múltiplo de 25 y ≥ 100 para que un `-1 Z1` o un `25` de
 *    un desglose no abra bloque: eso duplicaría metros ya contados.
 */
const RESCATE_START_RE =
  /^(?:\d+\s*[x×]\s*\d|\d+\s*['"]|\d+\s*p?\s*z\s*[1-8]|\d{2,4}\s*\/\s*\d|\d{2,4}(?=\s+[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]))/i

/** Marca ordinal suya: `1º`, `2º.`, `3.` — «la repetición número N». */
const MARCA_ORDINAL_RE = /(?:^|\s)\d\s*(?:[º°]\s*\.?|\.)(?=\s|$)/g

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
function splitSpaceGluedBlocks(segment: string, startRe = BLOCK_START_RE): string[] {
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
    if (!startRe.test(segment.slice(j))) continue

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
 * SEGUNDA PASADA DE RESCATE sobre un segmento que se iba ENTERO a notas.
 *
 * EL PORQUÉ. Medido sobre sus 148 sesiones de nado con total planificado: de
 * los 168.773 m que el parser no leía, la mayor parte NO estaba en notación
 * exótica sino en **series completas que viajaban dentro de un segmento
 * descartado**. Su forma dominante es una serie con su desglose pegado y, a
 * continuación y sin separador, otra pieza entera:
 *
 *     12x50/10". 1 Z1 - 1 PROG Z2  600 AL VLM  12x50/10". 1 Z3 - 1 Z1  600 …
 *
 * El `600 AL VLM` es una pieza suya de pleno derecho, pero como empieza por
 * una distancia DESNUDA la frontera de bloque de siempre no la ve, se pega al
 * desglose de delante, el conjunto no cuaja, y se van los dos a notas.
 *
 * LA REGLA DE SEGURIDAD. Esto corre SOLO cuando el segmento no ha dado ni un
 * paso — es decir, cuando lo que hoy sale de él es exactamente cero. Por
 * CONSTRUCCIÓN, y no por medición, ninguna lectura que hoy funcione puede
 * cambiar: o el rescate encuentra algo donde no había nada, o se sigue al
 * camino de siempre y el texto va a notas igual que antes.
 *
 * Dos intentos, del más fiel al menos:
 *  1. volver a partir con la frontera ANCHA (`RESCATE_START_RE`) y leer los
 *     trozos por separado — el desglose sigue sin cuajar (y así debe ser: sus
 *     metros ya los cuenta la cabecera) y la pieza suelta se recupera;
 *  2. quitar sus marcas ordinales (`1º`, `2.`) y reintentar — `3x800/30" 1º`
 *     es una serie de 2.400 m que solo se atraganta por el ordinal de detrás.
 *
 * Medido sobre sus 148 sesiones de nado: 321.395 m → 364.343 m. 48 sesiones
 * mejoran, NINGUNA empeora. Un tercer intento medido y NO aplicado está
 * documentado abajo, donde iría.
 *
 * Lo que el rescate NO hace: inventar la distribución del desglose entre las
 * repeticiones. Eso es modelado de su notación y hace falta que lo dicte él
 * (ver el informe de los ordinales).
 */
function rescatarSegmento(segment: string, ctx: Ctx): Step[] | null {
  const texto = segment.trim()
  if (!texto) return null

  /** Lee `trozos` en un ctx aparte; si algo cuaja, vuelca avisos y notas. */
  const leerTrozos = (trozos: string[]): Step[] | null => {
    const sub: Ctx = {
      discipline: ctx.discipline,
      warnings: [],
      degraded: false,
      notes: [],
      flattened: [],
    }
    const pasos: Step[] = []
    for (const t of trozos) {
      if (!t.trim() || t.trim().length >= texto.length) continue
      pasos.push(...parseSegment(t, sub))
    }
    if (pasos.length === 0) return null
    ctx.warnings.push(...sub.warnings)
    ctx.notes.push(...sub.notes)
    ctx.flattened.push(...sub.flattened)
    heredarDegradacion(ctx, sub)
    return pasos
  }

  // 1. Frontera ancha.
  const anchos = splitSpaceGluedBlocks(texto, RESCATE_START_RE)
  if (anchos.length > 1) {
    const pasos = leerTrozos(anchos)
    if (pasos) return pasos
  }

  // 2. Sin sus marcas ordinales.
  MARCA_ORDINAL_RE.lastIndex = 0
  if (MARCA_ORDINAL_RE.test(texto)) {
    const limpio = texto.replace(MARCA_ORDINAL_RE, " ").replace(/\s+/g, " ").trim()
    const pasos = limpio && limpio.length < texto.length ? leerTrozos([limpio]) : null
    if (pasos) {
      degradar(ctx)
      ctx.flattened.push({
        kind: "ordinal-sin-repartir",
        text: texto,
        reason:
          "Marcas ordinales (1º, 2º…) apartadas para poder medir la serie: se conserva el volumen, no el reparto del desglose entre repeticiones.",
      })
      return pasos
    }
  }

  /* NO HAY TERCER INTENTO, y es una decisión con número.
        El tercero medido fue «el PREFIJO MÁS LARGO que cuaje»: recortar por la
        derecha hasta que algo lea. Da **+17.251 m más** sobre su histórico (18
        sesiones) y arregla un defecto vivo — `2x100Z6 C/2'15 + 4x50Z6 C/1'30 +
        8x25 Z6 C/45")200Z1`, con un paréntesis que él cerró de más, se lee hoy
        como 400 m y son 600.
        Pero arreglarlo MUEVE ese peldaño de coordenada: pasa a una fila de
        continuidad ≈0,194 con dos tamaños de repetición mezclados, y ahí el
        generador de casillas no tiene forma que ofrecer. La celda
        natación·Z6·N2 baja de 10 de 10 entrenos suyos con casilla a 9 de 10.
        Eso se decide en el generador de casillas, no aquí. Hasta que se decida,
        el rescate se queda en los dos intentos de arriba: 0 lecturas rotas. */
  return null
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
  const recMatch = last.match(/([rR])['’]?\s*[=:≈≥]\s*(.+)$/)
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
  const recMatch = text.match(/([rR])['’]?\s*[=:≈≥]\s*(.+)$/)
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
    degradar(ctx)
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

/* -------------------------------------------------------------------------- */
/* Alternancia "una de cada": `4/ … 4/ …` y `1- … 1- …`                       */
/* -------------------------------------------------------------------------- */

/**
 * Las dos marcas con las que él reparte las repeticiones de una serie en
 * grupos de contenido distinto. Dictadas por él (2026-08-12):
 *
 *   `12x100/10"  4/ 25Z1 25DESC 50Z1   4/ 25 PN 25 Z1   4/ 25M - 25 ESP - 50 Z1`
 *      → doce cien en GRUPOS DE CUATRO, cada grupo con contenido distinto.
 *   `8x100/15"  1- resp C3-C5  1- 5 CL PROG - 5 CL Z1  1- PROG Z3  1- M-ESP-BZ-CR`
 *      → lo mismo DE UNO EN UNO: ocho repes rotando entre cuatro contenidos.
 *
 * Es la alternancia que el modelo llevaba aguantando sin que nadie la
 * escribiera: `repeat.children` es un array sin restricción de homogeneidad y
 * `summarizeWorkload` lo recorre bien (verificado 2026-08-11). El hueco estaba
 * aquí, en leerla.
 *
 * `1-` exige que detrás vaya un espacio o una letra: sin eso, `prog 1-4`
 * (progresivo de la 1 a la 4, otra notación suya distinta) se leería como una
 * marca de alternancia. Y `N/` solo con UN dígito pegado al `/`, para no
 * confundirla nunca con el descanso de `4x25/10"` ni con la salida `c/1'30`.
 */
const SWIM_ALT_MARKER_RE =
  /(?:^|\s)(?:([1-9])\s*\/|([1-9])\s*-(?:\s+|(?=[a-záéíóúñü])|(?=\d{1,2}\s*(?:CICLOS?|CL)\b)))/gi

/**
 * ORDINALES — LA MISMA ALTERNANCIA, ESCRITA `1º 2º 3º`. **CONFIRMADO POR ÉL**
 * (2026-08-12, sin matices: "significan lo mismo que `1-`").
 *
 *   `4x300/20"  1º Z1  2º 25 DESC-75 Z1  3º 25 PN ESP-75 Z1  4º 100 EST-200 PROG Z2`
 *
 * Es palabra por palabra lo que hace `1- … 1- … 1- …`: repartir las
 * repeticiones de una serie en contenidos distintos, de una en una. Solo cambia
 * el signo.
 *
 * FORMAS SUYAS, barridas sobre el corpus entero antes de fijar el reconocedor:
 * `1º`, `1º.`, `1ª`, `1.` — y ninguna más. (`primera`/`segunda` en palabra solo
 * aparece una vez, y es prosa sobre lo que YA hizo, no una prescripción.) El
 * `1.-Z7/40" 1.-25 Z8` es esta misma marca con el punto delante del guion.
 *
 * DOS EXCLUSIONES, las dos sacadas de su corpus:
 *  1. `1ª fase / 2ª fase / 3ª fase` NO es alternancia: son las FASES de la
 *     brazada dentro de un ejercicio de remadas (`4x50/10" remadas. 1ªfase /
 *     2ª fase`). Mismo signo, otra cosa. Fuera por el nombre.
 *  2. `1.` no puede morder un decimal (`2.5 km`) ni su separador de sub-tramo
 *     (`100. 25DESC-25Z1`): de ahí el `(?!\d)` y que el ordinal sea de UN dígito.
 *
 * El candado de siempre sigue aplicando y aquí ya hace trabajo: en
 * `3x800/30" 1º … 2º … 3º … 4º …` hay CUATRO ordinales para TRES repeticiones,
 * y como 4 no divide a 3 la región se rechaza entera.
 */
const SWIM_ORDINAL_MARKER_RE =
  /(?:^|\s)([1-9])\s*(?:[ºª°]\s*\.?|\.(?!\d))(?!\s*fase)/gi

/**
 * La MISMA marca de `1-`, pero con cualquier cuenta (`3-`, `4-`). Solo sirve
 * para DETECTAR que él repartió las repeticiones, no para representarlo: quien
 * la usa (`parseSegment`) manda el fragmento a notas con su aviso en vez de
 * fundir los dos grupos en una pieza. Ver el comentario allí.
 *
 * Hereda los candados del `1-`, que son los que la separan de sus otras dos
 * notaciones con guion: detrás de la marca tiene que ir un espacio o una letra
 * MINÚSCULA, así que ni `prog 1-4` (progresivo de la 1 a la 4) ni un rango de
 * zonas `Z3-Z7` la disparan.
 *
 * Medido sobre sus dos corpus antes de escribirla: `N-` con N≥2 aparece 0
 * veces en las 3.416 filas del catálogo y 0 veces en las 703 sesiones del
 * histórico de TrainingPeaks. Es notación que él acaba de estrenar.
 */
const SWIM_ALT_COUNTED_MARKER_RE = /(?:^|\s)[1-9]\s*-(?:\s+|(?=[a-záéíóúñü]))/gi

/**
 * SU CONTRASTE PEGADO (P11): `8x100 1Z4-1Z1`, `8x25/10" 1Z4-1Z1`,
 * `4x200 Z4 /50" 1Z4-1Z5` (histórico de TrainingPeaks). Es la misma
 * alternancia por repetición que `1- Z4 1- Z1`, escrita sin el espacio: la
 * cuenta (UN dígito) pegada a la zona, y el guion entre las dos mitades. Se
 * reescribe a la forma con barra (`1/ Z4 1/ Z1`, que admite cualquier tamaño
 * de grupo) SOLO para reconocerla; el texto original no se toca, y si la
 * región no pasa el candado de `tryParseSwimAlternation` sigue el camino de
 * siempre con su texto intacto.
 *
 * Los candados: la cuenta es de UN dígito y no lleva otro dígito delante (así
 * `25Z6-25Z1`, que son metros, no muerde), y las dos mitades son una zona o la
 * `X` de su contraste. `3Z1-1EST` (zona contra estilo) NO entra: ésa sigue
 * siendo no representable, como dice `parseSegment`.
 */
const SWIM_CONTRASTE_PEGADO_RE =
  /(?<![\d.,'’"])([1-9])\s*((?:[pP]?\s*[zZ]\s*[1-8])|X)\s*[-–—]\s*([1-9])\s*((?:[pP]?\s*[zZ]\s*[1-8])|X)(?![\d\w])/g

/**
 * EL MISMO CONTRASTE PEGADO, PERO DE ZONA CONTRA CONTENIDO: `6x100/10" 3Z1-1EST`
 * = tres en Z1 y una a estilos, EN BUCLE. Dictado del entrenador, 2026-10-22:
 * *«patrón que se repite en bucle (3 en Z1, 1 a estilos, …; lo que no completa
 * el patrón al final, se queda en lo que toque del bucle)»*. Seis cien son
 * Z1 Z1 Z1 EST Z1 Z1.
 *
 * Se reescribe a la marca con GUION (`3- Z1 1- EST`), que es la que admite el
 * bucle incompleto (ver `tryParseSwimAlternation`); la de barra (zona contra
 * zona, arriba) conserva su candado de ciclo exacto, así que nada de lo que hoy
 * se lee cambia.
 *
 * Candados: cada mitad es una zona, la `X` o una sigla de SU glosario
 * (`SWIM_VOCAB`: `EST`, `ESP`, `PN`…) y al menos una es sigla; y no puede ir
 * encadenada a otra mitad (`4M-4ESP-4BZ`, tres grupos sin regla dictada, no
 * muerde: ni por delante ni por detrás puede haber otro guion).
 */
const SWIM_CONTRASTE_CONTENIDO_RE =
  /(?<![\d.,'’"])(?<![-–—]\s?)([1-9])\s*((?:[pP]?\s*[zZ]\s*[1-8])|X|[A-ZÑ]{2,6}(?:[zZ][1-8])?)\s*[-–—]\s*([1-9])\s*((?:[pP]?\s*[zZ]\s*[1-8])|X|[A-ZÑ]{2,6}(?:[zZ][1-8])?)(?![\dA-Za-zÑñ])(?!\s*[-–—])/g

/**
 * Una mitad del contraste: zona, `X`, o sigla — y la sigla puede llevar su
 * zona PEGADA detrás, sin espacio (`PROGZ3` = progresivo a Z3, plan del grupo del 29-oct:
 * `6x50/10" 1Z1-1PROGZ3`). `PROG` cuenta como sigla aunque no esté en
 * `SWIM_VOCAB`: lo lee `extractSwimVocab` aparte (`PROG Z3` = Z3 con «prog»,
 * igual que en `1- PROG Z3`, que ya se leía así).
 */
function esMitadDeContraste(m: string): "zona" | "sigla" | null {
  const t = m.replace(/\s+/g, "")
  if (/^[pP]?[zZ][1-8]$/.test(t) || t === "X") return "zona"
  const sigla = t.replace(/[zZ][1-8]$/, "")
  return SWIM_VOCAB[sigla] || sigla === "PROG" ? "sigla" : null
}

/** `PROGZ3` → `PROG Z3`: la zona pegada a la sigla, despegada para leerla. */
function mitadDespegada(m: string): string {
  return m.replace(/\s+/g, "").replace(/^([A-ZÑ]{2,6})([zZ][1-8])$/, "$1 $2")
}

function normalizarContrastePegado(text: string): string {
  SWIM_CONTRASTE_PEGADO_RE.lastIndex = 0
  const zonas = text.replace(
    SWIM_CONTRASTE_PEGADO_RE,
    (_s, a: string, za: string, b: string, zb: string) =>
      ` ${a}/ ${za.replace(/\s+/g, "")} ${b}/ ${zb.replace(/\s+/g, "")}`,
  )
  SWIM_CONTRASTE_CONTENIDO_RE.lastIndex = 0
  return zonas.replace(
    SWIM_CONTRASTE_CONTENIDO_RE,
    (s, a: string, za: string, b: string, zb: string) => {
      const ka = esMitadDeContraste(za)
      const kb = esMitadDeContraste(zb)
      if (!ka || !kb || (ka === "zona" && kb === "zona")) return s
      /* Lo nuevo del 29-oct (`PROG`, la zona pegada a la sigla) SOLO escrito
         pegado entero: con espacios (`1 Z1 - 1 PROG Z2 600 AL VLM`, de su
         histórico) la región de la alternancia se tragaría el `600` de detrás
         en la nota del último grupo. Esa forma sigue como estaba. */
      const nuevo = [za, zb].some((z) => z.replace(/\s+/g, "").startsWith("PROG") || /[A-ZÑ]{2}[zZ][1-8]$/.test(z))
      if (nuevo && /\s/.test(s.trim())) return s
      return ` ${a}- ${mitadDespegada(za)} ${b}- ${mitadDespegada(zb)}`
    },
  )
}

/** Cuántas marcas de alternancia con cuenta lleva un fragmento. */
function countSwimCountedAltMarks(text: string): number {
  SWIM_ALT_COUNTED_MARKER_RE.lastIndex = 0
  let n = 0
  while (SWIM_ALT_COUNTED_MARKER_RE.exec(text) !== null) n++
  return n
}

/** Una marca de alternancia: cuántas repeticiones cubre y dónde está. */
interface AltMark {
  size: number
  at: number
  end: number
  /** `guion` (`1-`, `3-`) admite el bucle incompleto; `barra` y `ordinal`, no. */
  kind: "barra" | "guion" | "ordinal"
}

/**
 * Todas las marcas de alternancia de un fragmento, ordenadas. Un ordinal cubre
 * SIEMPRE una repetición (`1º` es "la primera", no "un grupo de uno"); las de
 * `N/` traen su tamaño en el número.
 */
function findSwimAltMarkers(text: string): AltMark[] {
  const out: AltMark[] = []
  const empujar = (m: RegExpExecArray, size: number, kind: AltMark["kind"]) => {
    out.push({
      size,
      kind,
      // el `\s` inicial forma parte del match: la marca empieza en el dígito
      at: m.index + m[0].length - m[0].trimStart().length,
      end: m.index + m[0].length,
    })
  }
  SWIM_ALT_MARKER_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = SWIM_ALT_MARKER_RE.exec(text)) !== null)
    empujar(m, Number(m[1] ?? m[2]), m[1] !== undefined ? "barra" : "guion")
  SWIM_ORDINAL_MARKER_RE.lastIndex = 0
  while ((m = SWIM_ORDINAL_MARKER_RE.exec(text)) !== null) empujar(m, 1, "ordinal")
  return out.sort((a, b) => a.at - b.at)
}

/** Cualquier cabecera de repeticiones (`8x100`, `2x `): cierra una región. */
const SWIM_REPS_TOKEN_RE = /(?:^|\s)\d+\s*[x×]/g

/** Cabecera de la que cuelga una alternancia: `12x100/10"`, `8x75`. */
const SWIM_ALT_HEADER_RE = /^(\d+)\s*[x×]\s*(\d{2,})\s*(?:\/\s*(\d+\s*(?:'\s*\d*)?\s*"?))?/

/**
 * ESTILOS CON BARRA DENTRO DE UNA REPETICIÓN = A PARTES IGUALES, EN ORDEN.
 * Dictado del entrenador, 2026-10-24: *«`1-M/BZ/ESP` dentro de una serie de 75
 * = 25 m de cada estilo (mariposa 25 + braza 25 + espalda 25) en la misma
 * repetición»*. En su corpus: `2X 8x75/15" 1-Z1 1-M/BZ/ESP …` y
 * `6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1` (4 × 25 en el 100).
 *
 * Hasta ese día la cadena se declaraba no representable (ver la CADENA DE
 * ALTERNATIVAS de `extractSwimVocab`): la repetición conservaba su medida y el
 * texto iba a la nota. Ahora cada estilo es un trozo.
 *
 * Candados: el contenido es SOLO la cadena con barra (nada más detrás), cada
 * eslabón es un ESTILO de su glosario (`M`, `ESP`, `BZ`, `CR`… — `EST` no:
 * estilos ya es «de todo»), sin repetir, y la distancia se reparte EXACTA
 * entre ellos. La cadena con guion (`M-ESP-BZ`) no está dictada y sigue igual.
 */
function repartoDeEstilosEnLaRepeticion(content: string, distM: number, comun: SwimVocab): Step[] | null {
  const t = content.trim()
  if (!/^[A-Za-zÑñ]{1,8}(?:\s*\/\s*[A-Za-zÑñ]{1,8})+$/.test(t)) return null
  const tokens = t.split("/").map((s) => s.trim())
  const estilos: SwimStroke[] = []
  for (const tok of tokens) {
    if (tok === "m") return null // la `m` minúscula es la unidad, no mariposa
    const hit = vocabDeNado(tok)
    if (!hit?.stroke || hit.stroke === "estilos" || estilos.includes(hit.stroke)) return null
    estilos.push(hit.stroke)
  }
  if (distM % estilos.length !== 0) return null
  const tramo = distM / estilos.length
  return estilos.map((stroke) => {
    const paso: Step = { type: "interval", distance_m: tramo }
    applySwimVocab(paso, comun)
    paso.stroke = stroke
    return paso
  })
}

/**
 * Construye el contenido de UN grupo de la alternancia: o el desglose que
 * cuadra, o una sola repetición de la distancia de la cabecera con todo lo que
 * se entienda encima. En los dos casos el grupo mide EXACTAMENTE la distancia
 * de una repetición, así que el bloque entero sigue midiendo reps × distancia.
 */
function buildSwimAltGroup(
  content: string,
  distM: number,
  comun: SwimVocab,
  ctx: Ctx,
): Step[] {
  /* Alternancia por CICLOS dentro del grupo: `1- 5 CL PROG - 5 CL Z1` sobre una
     repetición de 100 son 50 y 50. Va ANTES del desglose por distancia porque
     los números de un ciclo NO son metros y `parseSwimBreakdown` no debe verlos
     como tramos (por eso `maskSwimNumberedMarks` también los tapa). */
  const porCiclos = buildSwimCycleSplit(content, { distance_m: distM }, comun, ctx)
  if (porCiclos) return porCiclos

  const estilos = repartoDeEstilosEnLaRepeticion(content, distM, comun)
  if (estilos) return estilos

  const desglose = parseSwimBreakdown(content, distM, ctx)
  if (desglose) {
    for (const paso of desglose) applySwimVocab(paso, comun)
    return desglose
  }
  const v = extractSwimVocab(content)
  const paso: Step = { type: "interval", distance_m: distM }
  applySwimVocab(paso, comun)
  applySwimVocab(paso, v)
  if (v.remainder) {
    /* El desglose no cuadraba (su notación no siempre suma: `4/ 25 PN 25 Z1`
       son 50 escritos donde la repetición es de 100). La repetición conserva su
       medida y en la nota va SU TEXTO tal cual, que es lo que él lee — no los
       restos sueltos de haberlo troceado. */
    degradar(ctx)
    paso.note = [paso.note, content.trim().replace(/\s+/g, " ")]
      .filter(Boolean)
      .join(" ")
  }
  return [paso]
}

/**
 * Parsea una región de alternancia completa (cabecera + marcas + contenidos).
 * Devuelve null ante la menor duda: entonces la región sigue el camino normal
 * y se comporta exactamente como antes de este cambio.
 */
function tryParseSwimAlternation(region: string, ctx: Ctx): Step[] | null {
  const h = region.match(SWIM_ALT_HEADER_RE)
  if (!h) return null
  const reps = Number(h[1])
  const distM = Number(h[2])
  const restRaw = h[3]?.trim()
  const body = normalizarContrastePegado(region.slice(h[0].length))

  const marcas = findSwimAltMarkers(body)
  if (marcas.length < 2) return null

  /* El ciclo es la suma de los tamaños y tiene que caber un número ENTERO de
     veces en las repeticiones. Es el candado que distingue la alternancia de
     verdad de una coincidencia: `8x100/10" 1/ … 2/ …` suma 3, que no divide a
     8, y se rechaza (ahí `2/` parece un ordinal, no un tamaño de grupo). */
  const ciclo = marcas.reduce((a, b) => a + b.size, 0)
  if (ciclo <= 0) return null
  /* EL BUCLE (dictado 2026-10-22): con la marca de GUION el patrón se repite
     en bucle y lo que no lo completa al final «se queda en lo que toque del
     bucle». Solo con guion: con barra (`1/ … 2/ …`) el `2/` puede ser un
     ordinal y el candado de ciclo exacto es lo que lo distingue; con
     ordinales, una marca de más (`1º…4º` en un `3x`) es un error suyo, no un
     bucle. */
  const enBucle = marcas.every((mk) => mk.kind === "guion")
  if (reps % ciclo !== 0 && (!enBucle || reps < ciclo)) return null
  const vueltas = Math.floor(reps / ciclo)
  const sobran = reps % ciclo

  // Lo que va entre la cabecera y la primera marca es vocabulario común a
  // todos los grupos (`8x75/10" AL pa 1- … 1- …`, `12x50/10" TCA 1- … 1- …`).
  const comun = extractSwimVocab(body.slice(0, marcas[0]!.at))
  /* Contraste pegado con una zona común delante (`4x200 Z4 /50" 1Z4-1Z5`):
     la común pisaría la de cada mitad (el `1Z5` saldría Z4). No se adivina
     cuál manda: la región sigue el camino de siempre. */
  if (comun.zone && body !== region.slice(h[0].length)) return null
  if (comun.remainder) degradar(ctx)

  /* El descanso de la cabecera (`/10"`) va DENTRO del grupo, una vez por
     repetición — la misma colocación que `attachRecoveryInsideRepeat`. Solo se
     admite si es de TIEMPO: un número desnudo se convertiría en metros de
     descanso y multiplicaría metros fantasma por las repeticiones, que es
     exactamente la sobre-medida que costó descartar el rescate anterior. La
     excepción es la suya del 24-oct: `/10` sin comillas en el agua son 10
     SEGUNDOS (`descansoDesnudoDeNado`), no metros. */
  const desnudo = restRaw ? descansoDesnudoDeNado(restRaw) : null // `8x50/10` = 10" (dictado 2026-10-24)
  const descanso =
    desnudo !== null
      ? ({ type: "rest", duration_s: desnudo } as Step)
      : restRaw && hasTimeMarker(restRaw)
        ? parseRecoveryValue(restRaw, ctx)
        : null

  /** Una vuelta del patrón; `tope` corta la última (el bucle incompleto). */
  const vuelta = (tope: number): Step[] => {
    const hijos: Step[] = []
    let quedan = tope
    for (let i = 0; i < marcas.length && quedan > 0; i++) {
      const desde = marcas[i]!.end
      const hasta = i + 1 < marcas.length ? marcas[i + 1]!.at : body.length
      const cuerpo = buildSwimAltGroup(body.slice(desde, hasta), distM, comun, ctx)
      if (descanso) cuerpo.push(cloneRest(descanso))
      const size = Math.min(marcas[i]!.size, quedan)
      quedan -= size
      if (size > 1) hijos.push({ type: "repeat", reps: size, children: cuerpo })
      else hijos.push(...cuerpo)
    }
    return hijos
  }

  const hijos = vuelta(ciclo)
  const enteras: Step[] =
    vueltas > 1 ? [{ type: "repeat", reps: vueltas, children: hijos }] : vueltas === 1 ? hijos : []
  return sobran > 0 ? [...enteras, ...vuelta(sobran)] : enteras
}

/**
 * Aparta las regiones de alternancia del resto del texto SIN tocar nada más:
 * los trozos que no son alternancia salen enteros y siguen el camino de
 * siempre. Una región va de su cabecera `Nx…` hasta la siguiente cabecera de
 * repeticiones (incluido un `2x ` suelto, que en su notación abre un grupo
 * anidado y no puede quedarse dentro de la región anterior).
 */
/**
 * Un `800 LOCOMOTOR Z4-Z1` casi nunca viene solo: va en medio de la sesión
 * (`…100 prog Z3 800 LOCOMOTOR Z1-Z3 200Z1`) y `splitSpaceGluedBlocks` no lo
 * separa, porque `800 L…` no abre bloque para sus reglas. Se recorta aquí, con
 * su cadena de reps delante si la lleva (`2x 800 LOCOMOTOR Z4-Z1`).
 *
 * Entre el número y la palabra solo se admiten letras, puntos y espacios (el
 * material: `500/40" AL PA. LOCOMOTOR Z1-Z2`). Así el `2º LOCOMOTOR` que va
 * dentro de un `3x800/30"` con ordinales NO se captura: ahí el tamaño lo da la
 * cabecera y los ordinales aún no tienen regla dictada.
 */
const SWIM_LOCOMOTOR_REGION_RE =
  /(?:\d+\s*[x×]\s*)?\d{3,4}\s*(?:\/\s*\d+\s*(?:'\s*\d*)?\s*"?)?\s*[A-Za-zÁÉÍÓÚÑÜáéíóúñü. ]{0,20}?\bLOCOMOTOR\b\s*p?\s*z\s*[1-8]\s*[-–—/]\s*p?\s*z\s*[1-8]/gi

function splitSwimLocomotorRegions(
  text: string,
): Array<{ loco: boolean; text: string }> {
  SWIM_LOCOMOTOR_REGION_RE.lastIndex = 0
  const out: Array<{ loco: boolean; text: string }> = []
  let last = 0
  let m: RegExpExecArray | null
  while ((m = SWIM_LOCOMOTOR_REGION_RE.exec(text)) !== null) {
    const antes = text.slice(last, m.index).trim()
    if (antes) out.push({ loco: false, text: antes })
    out.push({ loco: true, text: m[0].trim() })
    last = m.index + m[0].length
  }
  const cola = text.slice(last).trim()
  if (cola) out.push({ loco: false, text: cola })
  return out.length > 0 ? out : [{ loco: false, text }]
}

function splitSwimAlternationRegions(
  text: string,
): Array<{ alt: boolean; text: string; vecesFuera?: number }> {
  SWIM_REPS_TOKEN_RE.lastIndex = 0
  const cabeceras: number[] = []
  let m: RegExpExecArray | null
  while ((m = SWIM_REPS_TOKEN_RE.exec(text)) !== null) {
    cabeceras.push(m.index + m[0].length - m[0].trimStart().length)
  }
  if (cabeceras.length === 0) return [{ alt: false, text }]

  const out: Array<{ alt: boolean; text: string; vecesFuera?: number }> = []
  let plano = 0
  for (let i = 0; i < cabeceras.length; i++) {
    const desde = cabeceras[i]!
    const hasta = i + 1 < cabeceras.length ? cabeceras[i + 1]! : text.length
    let region = text.slice(desde, hasta)
    const marcasRegion = findSwimAltMarkers(normalizarContrastePegado(region))
    if (marcasRegion.length < 2 || !SWIM_ALT_HEADER_RE.test(region)) continue
    /* Una SERIE NUEVA sin cabecera de repeticiones detrás del último grupo
       (`8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa`): el `200/20"` es otra
       pieza —distancia con su descanso de tiempo pegado—, no contenido del
       último grupo. Sin cortarla aquí, el grupo se la tragaba como texto. */
    const ultima = marcasRegion[marcasRegion.length - 1]!
    const sinReescribir = normalizarContrastePegado(region) === region
    const nueva = sinReescribir
      ? /\s(?=\d{2,4}\s*\/\s*\d+\s*(?:'\s*\d*\s*"?|"))/.exec(region.slice(ultima.end))
      : null
    let fin = hasta
    if (nueva) {
      fin = desde + ultima.end + nueva.index
      region = text.slice(desde, fin)
    }
    let antes = text.slice(plano, desde).trim()
    /* UN MULTIPLICADOR DESNUDO DELANTE (`2X 8x75/15" 1-Z1 1-M/BZ/ESP`): es la
       serie entera dos veces. Antes se quedaba como región suelta —`2X` sin
       nada detrás— y acababa en notas, con la alternancia leída una sola vez
       (la mitad de los metros). Ahora viaja con la región que abre. */
    const fuera = /(?:^|\s)(\d{1,2})\s*[x×]$/i.exec(antes)
    const vecesFuera = fuera ? Number(fuera[1]) : undefined
    if (fuera) antes = antes.slice(0, fuera.index).trim()
    if (antes) out.push({ alt: false, text: antes })
    out.push(
      vecesFuera && vecesFuera > 1
        ? { alt: true, text: region.trim(), vecesFuera }
        : { alt: true, text: region.trim() },
    )
    plano = fin
  }
  const cola = text.slice(plano).trim()
  if (cola) out.push({ alt: false, text: cola })
  return out.length > 0 ? out : [{ alt: false, text }]
}

/* -------------------------------------------------------------------------- */
/* LOCOMOTOR: una estructura, no una etiqueta                                 */
/* -------------------------------------------------------------------------- */

/**
 * `800 LOCOMOTOR Z4-Z1` es UNA pieza continua de 800 — no se para entre tramo
 * y tramo, es una FORMA DE NADARLA — cuya intensidad sigue una PIRÁMIDE de
 * distancias con las dos zonas alternando trozo a trozo. Regla de la
 * pirámide, dictada por él (2026-08-12), literal:
 *
 *   500 → 25 25 50 50 75 75 100 100
 *   800 → 25 25 50 50 75 75 100 100 75 75 50 50 25 25
 *
 * Las dos suman exactamente su número (comprobado abajo en cada uso, no de
 * palabra). La primera zona la lleva el trozo impar, la segunda el par.
 *
 * SOLO estos dos tamaños. Él dio esos dos y en su histórico no hay otro
 * (verificado: 500 y 800, más una aparición sin número dentro de un `3x800`).
 * Un `600 LOCOMOTOR` no se inventa — se avisa y cae al camino de siempre, para
 * que la regla la dé él.
 *
 * LA MEDIDA (corrección suya, 2026-08-28 — ver el docblock de CICLOS, más
 * arriba: es del mismo modelo que `N CL`, no el de `4/`/`1-`). Antes, las
 * CATORCE (u OCHO) trozos quedaban como piezas sueltas, cada una con su
 * `target.zone` — y un `800 LOCOMOTOR Z1-Z2` medía **7 piezas, continuidad
 * 0,25**, donde el mismo 800 liso (`800 Z1`) mide 1 y 1,00. Abajo, solo el
 * trozo de la PRIMERA zona lleva `target.zone`; el de la segunda va SIN zona
 * y con su nombre en `note`. Con la zona de la celda declarada, ese trozo
 * mudo HEREDA la primera (`canInheritZone`, en `hardness.ts` — no se toca
 * aquí, solo se deja de romper su condición de unanimidad) y la pieza entera
 * vuelve a medir continua: **1 pieza, continuidad 1,00**, igual que nadarla
 * de verdad. La pirámide de distancias — lo que SÍ dictó él — no cambia; lo
 * que cambia es solo cómo se cuenta.
 */
const LOCOMOTOR_PIRAMIDES: Record<number, number[]> = {
  500: [25, 25, 50, 50, 75, 75, 100, 100],
  800: [25, 25, 50, 50, 75, 75, 100, 100, 75, 75, 50, 50, 25, 25],
}

const LOCOMOTOR_RE =
  /^(\d{3,4})\s*(?:\/\s*(\d+\s*(?:'\s*\d*)?\s*"?))?\s*(.*?)\bLOCOMOTOR\b\s*(p?)\s*z\s*([1-8])\s*[-–—/]\s*(p?)\s*z\s*([1-8])\s*$/i

function tryParseLocomotor(text: string, ctx: Ctx): Step[] | null {
  const m = text.trim().match(LOCOMOTOR_RE)
  if (!m) return null
  const total = Number(m[1])
  const piramide = LOCOMOTOR_PIRAMIDES[total]
  if (!piramide) {
    // Tamaño que él no ha dictado: no se extrapola la forma.
    degradar(ctx)
    ctx.warnings.push(
      `LOCOMOTOR de ${total} m: solo están dictadas las pirámides de 500 y 800. Sin regla, no se genera.`,
    )
    return null
  }
  // La comprobación es gratis y evita justo el fallo que se viene cazando.
  if (piramide.reduce((a, b) => a + b, 0) !== total) return null

  const metric = m[4] || m[6] ? ("power" as const) : undefined
  const zonas = [`Z${m[5]}`, `Z${m[7]}`]
  const comun = extractSwimVocab(m[3] ?? "")
  if (comun.remainder) degradar(ctx)

  const pasos: Step[] = piramide.map((d, i) => {
    const paso: Step = { type: "interval", distance_m: d }
    if (i % 2 === 0) {
      // Primera zona: la que ancla la medida. Lleva `target.zone` de verdad.
      const target: Target = { zone: zonas[0]! }
      if (metric) target.metric = metric
      paso.target = target
    } else {
      // Segunda zona: SIN `target.zone`, a propósito (ver el docblock de
      // arriba y el de CICLOS). Con la zona de la celda declarada, este
      // trozo mudo HEREDA la primera zona y la pieza entera mide continua,
      // como se nada de verdad — un 800 locomotor no se para entre tramos.
      // Su zona sigue constando: aquí, en la nota.
      paso.note = zonas[1]
    }
    applySwimVocab(paso, comun)
    return paso
  })

  const restRaw = m[2]?.trim()
  if (restRaw && hasTimeMarker(restRaw)) pasos.push(parseRecoveryValue(restRaw, ctx))
  return pasos
}

/**
 * ¿Estos dos bloques pegados son una cabecera de repeticiones y SU desglose?
 *
 * `splitSpaceGluedBlocks` parte `4x150/10" 50Z1-25 DESC-50Z1-25ESP` en dos
 * (el `50Z1` de la derecha parece abrir bloque), y entonces la cabecera mide su
 * dosis pero el desglose se pierde entero. Volver a pegarlos solo se autoriza
 * cuando los tramos suman EXACTAMENTE la distancia de la repetición: con esa
 * condición el resultado es el mismo volumen que ya medía la cabecera sola
 * (reps × distancia), nunca más, y encima con las zonas y el material dentro.
 *
 * Y CON LA MISMA REGLA DICTADA que ya aplica `parseSwimBreakdown`: el desglose
 * que cabe un número EXACTO de veces en la repetición se repite dentro de ella
 * (2026-10-24 y 2026-10-25). Hasta el 28-oct-2026 este candado solo aceptaba la
 * suma exacta, así que `4x150/15" 50Z1-25BZ` (75 que caben ×2 en 150) se partía
 * aquí en dos bloques —cabecera sin desglose y `50Z1-25BZ` a las notas— y la
 * regla de abajo nunca llegaba a verlo; `25 PMD - 25 Z1` sí funcionaba porque
 * `25 PMD` no parece abrir bloque y nadie lo partía. La medida sigue siendo
 * reps × distancia. El RESTO EN Z1 (la otra regla de `parseSwimBreakdown`) NO
 * autoriza a pegar: dos bloques que no se completan uno a otro pueden ser dos
 * series de verdad.
 */
function swimRepBreakdownFits(text: string): boolean {
  const m = text
    .trim()
    .match(/^(?:\d+\s*[x×]\s*)+(\d{2,})\s*(?:\/\s*\d+\s*(?:'\s*\d*)?\s*"?)?\s+(.+)$/)
  if (!m) return false
  const cola = m[2]!
  const nums = swimPieceStarts(maskSwimNumberedMarks(cola)).map((p) => p.num)
  if (nums.length < 2) return false
  const suma = nums.reduce((a, b) => a + b, 0)
  const dist = Number(m[1])
  return suma === dist || (suma > 0 && suma < dist && dist % suma === 0)
}

/* -------------------------------------------------------------------------- */
/* `2X ` / `3x ` con ESPACIO: repite TODO el bloque que viene detrás           */
/* -------------------------------------------------------------------------- */

/**
 * DICTADO DEL ENTRENADOR, 2026-10-22: *«`2X `/`3x ` con ESPACIO delante de
 * varias series repite TODO EL BLOQUE: todas las series que vienen detrás
 * hasta el siguiente bloque o la línea `------`»*.
 *
 *   `2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN OND 1-PN PROG 200/20" TUBO pa`
 *      → 2 × (8x75 + 8x25 + 200), no `2x8x75` y lo demás una vez.
 *   `3x 1'30Z6/1'30 1'15 Z6/1'15 1' Z6/1' 45"Z6/45"` (carrera)
 *      → 3 × la escalera entera, no 3 × su primer peldaño.
 *
 * Hasta ese día el lector aplicaba la cadena de repeticiones solo a la serie
 * pegada a ella (`2x 4x100` = `2x4x100`) y las demás se leían una vez. Es la
 * ÚNICA lectura `parsed` que su respuesta autorizó a cambiar.
 *
 * El ALCANCE: desde la marca hasta la siguiente marca igual o el final del
 * bloque (la frontera `------`/` · ` ya la ha partido `splitBlockSeparators`
 * antes de llegar aquí). Lo de delante de la primera marca se lee como
 * siempre.
 *
 * Lo que NO entra, y por qué:
 *   · un cuerpo con `+` o `;` (`2x 1000 + 2x500 Z1`): él ya escribió cómo se
 *     encadena; el espacio tras la `x` es estilo.
 *   · `3x 10x100` con UNA sola serie detrás: ahí repetir el bloque y repetir
 *     la serie es lo mismo, y se deja el camino de siempre — la lectura es
 *     idéntica byte a byte.
 *   · `2x (…)`: el paréntesis YA delimita lo que se repite; manda él.
 *   · una marca dentro de un paréntesis: es de ese grupo, no del bloque.
 *   · `2x3x…` sin espacio: es una cadena de repeticiones de UNA serie.
 *
 * Devuelve null cuando no hay nada que repetir: el texto sigue el camino de
 * siempre sin que nada cambie.
 */
const BLOQUE_REPETIDO_RE = /(?:^|\s)(\d+)\s*[xX×]\s+(?=\d)/g

function contarSeriesDelBloque(text: string, discipline: DisciplineCode): number {
  /* Con `+`/`;` él YA ha escrito cómo se encadenan las series (`2x 1000 +
     2x500 Z1`, `2x 4'Z4+1'Z1 2x2'Z5+1'Z1`): el espacio tras la `x` ahí es
     estilo, no la marca de bloque. No se toca (cuenta como una). */
  if (splitTopLevel(text, ["+", ";"]).length > 1) return 1
  const series = discipline === "natacion" ? splitSwimSeries(text) : [text]
  let n = 0
  for (const s of series) n += splitSpaceGluedBlocks(s).length
  return n
}

function splitBloqueRepetido(
  text: string,
  discipline: DisciplineCode = "natacion",
): Array<{ reps?: number; text: string }> | null {
  BLOQUE_REPETIDO_RE.lastIndex = 0
  const marcas: Array<{ reps: number; at: number; end: number }> = []
  let m: RegExpExecArray | null
  while ((m = BLOQUE_REPETIDO_RE.exec(text)) !== null) {
    const at = m.index + m[0].length - m[0].trimStart().length
    // Fuera de paréntesis: dentro, la marca es del grupo.
    let depth = 0
    for (let i = 0; i < at; i++) {
      if (text[i] === "(") depth++
      else if (text[i] === ")") depth = Math.max(0, depth - 1)
    }
    if (depth !== 0) continue
    marcas.push({ reps: Number(m[1]), at, end: m.index + m[0].length })
  }
  if (marcas.length === 0) return null

  const out: Array<{ reps?: number; text: string }> = []
  const antes = text.slice(0, marcas[0]!.at).trim()
  if (antes) out.push({ text: antes })
  let alguna = false
  for (let i = 0; i < marcas.length; i++) {
    const hasta = i + 1 < marcas.length ? marcas[i + 1]!.at : text.length
    const cuerpo = text.slice(marcas[i]!.end, hasta).trim()
    if (!cuerpo) return null // `2x 3x 4x100`: marcas encadenadas, no se adivina
    const marca = text.slice(marcas[i]!.at, marcas[i]!.end)
    if (contarSeriesDelBloque(cuerpo, discipline) >= 2) {
      out.push({ reps: marcas[i]!.reps, text: cuerpo })
      alguna = true
    } else {
      // Una sola serie detrás: la lectura de siempre (`3x 10x100`), pegada a
      // lo plano de delante para que lo vea igual que antes.
      const previo = out[out.length - 1]
      if (previo && previo.reps === undefined) previo.text = `${previo.text} ${marca}${cuerpo}`
      else out.push({ text: `${marca}${cuerpo}` })
    }
  }
  return alguna ? out : null
}

function parseSequence(text: string, ctx: Ctx): Step[] {
  /* Separador de BLOQUE (`-----`, ` · `): la sesión viene partida en actos y
     cada acto se lee ENTERO por su cuenta. Va lo PRIMERO de todo, antes que
     cualquier reconocedor de forma (pirámide, serie con `/`, alternancia de
     nado): si no, esos reconocedores intentan leer a caballo de dos bloques y
     lo que sale es un bloque medido y el resto en notas — que es exactamente
     el fallo que se está arreglando. Recursivo y sin riesgo de bucle: los
     trozos ya no llevan separador. */
  const bloques = splitBlockSeparators(text)
  if (bloques.length > 1) {
    const out: Step[] = []
    for (const b of bloques) out.push(...parseSequence(b, ctx))
    return out
  }


  // Drill de pie/sentado de bici Z7 (ver cabecera de la función): forma muy
  // específica, se intenta ANTES que nada para no competir con el resto.
  const drill = tryParseStandSeatedDrill(text, ctx)
  if (drill) return drill

  // "Puerto…últimos N ZONA": el tramo medible es el explícito del final.
  const ultimos = tryParseUltimosTail(text, ctx)
  if (ultimos) return ultimos

  /* `2X `/`3x ` CON ESPACIO delante de VARIAS series repite TODO EL BLOQUE
     (dictado 2026-10-22, ver `splitBloqueRepetido`). Va detrás de la frontera
     de bloque — su alcance llega hasta ella — y de las dos formas cerradas de
     bici de arriba (el drill de pie/sentado lleva su propio `2x ` dentro), y
     antes que cualquier otro reconocedor. */
  const repetido = splitBloqueRepetido(text, ctx.discipline)
  if (repetido) {
    const out: Step[] = []
    for (const parte of repetido) {
      const pasos = parseSequence(parte.text, ctx)
      if (parte.reps === undefined) out.push(...pasos)
      else if (pasos.length > 0) out.push({ type: "repeat", reps: parte.reps, children: pasos })
    }
    return out
  }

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
      /* Natación: las regiones con alternancia (`4/…4/…`, `1-…1-…`) se leen
         enteras y no pasan por `splitSpaceGluedBlocks`, que las partiría por
         el primer `25Z1` del desglose y perdería la cabecera de repeticiones.
         Todo lo demás sale intacto y sigue el camino de siempre. */
      const trozos =
        ctx.discipline === "natacion"
          ? splitSwimLocomotorRegions(serie)
          : [{ loco: false, text: serie }]
      const regiones = trozos.flatMap((t) =>
        t.loco
          ? [{ alt: false, text: t.text } as { alt: boolean; text: string; vecesFuera?: number }]
          : ctx.discipline === "natacion"
            ? splitSwimAlternationRegions(t.text)
            : [{ alt: false, text: t.text }],
      )
      for (const region of regiones) {
        if (region.alt) {
          const alt = tryParseSwimAlternation(region.text, ctx)
          if (alt) {
            if (region.vecesFuera) steps.push({ type: "repeat", reps: region.vecesFuera, children: alt })
            else steps.push(...alt)
            continue
          }
          /* No era alternancia de verdad: el multiplicador vuelve delante del
             texto y sigue el camino de siempre. */
          if (region.vecesFuera) region.text = `${region.vecesFuera}x ${region.text}`
        }
        // Un segmento puede traer varios bloques pegados solo con espacios.
        const bloques = splitSpaceGluedBlocks(region.text)
        for (let i = 0; i < bloques.length; i++) {
          // Natación: si el bloque siguiente es el DESGLOSE de éste y cuadra
          // exacto, se vuelven a pegar (ver `swimRepBreakdownFits`).
          if (ctx.discipline === "natacion" && i + 1 < bloques.length) {
            const fusion = `${bloques[i]} ${bloques[i + 1]}`
            if (swimRepBreakdownFits(fusion)) {
              steps.push(...parseSegment(fusion, ctx))
              i++
              continue
            }
          }
          steps.push(...parseSegment(bloques[i]!, ctx))
        }
      }
    }
  }
  return steps
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* La equivalencia `o`: el MISMO descanso escrito de dos formas               */
/* -------------------------------------------------------------------------- */

/**
 * La COLA de recuperación al final del texto: el marcador y su valor.
 * Marcadores suyos: `R'=`, `R':`, `R';`, `r'=`, `r:` … y la BARRA de
 * `4x(4x25/5"Z8)/10'`, que es su otra manera de colgar el descanso de serie.
 * El `$` obliga a quedarse con la ULTIMA: en ese ejemplo hay dos barras y la
 * que manda es la de fuera del grupo, no el `/5"` de dentro.
 */
const COLA_RECUPERACION = /((?:[rR]['’]?\s*[=:;≈≥]|\/)\s*)([0-9][0-9'’":.]*)\s*$/

/** Una MEDIDA desnuda (`200Z1`, `100 Z1`, `600Z1`) - no prosa. */
const ALTERNATIVA_MEDIDA = /^[0-9][0-9'’":.]*(?:\s*p?\s*z\s*[1-8])?$/i

/** El `rest` mas a la derecha del arbol: el descanso que cuelga del final. */
function ultimoDescanso(steps: readonly Step[]): Step | null {
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]
    if (s.children?.length) {
      const dentro = ultimoDescanso(s.children)
      if (dentro) return dentro
    }
    if (s.type === "rest") return s
  }
  return null
}

/** ¿Ese paso trae medida en `unidad`? */
function mideEn(step: Step | null, unidad: "s" | "m"): boolean {
  if (!step) return false
  return unidad === "m" ? (step.distance_m ?? 0) > 0 : (step.duration_s ?? 0) > 0
}

/** Parseo de tanteo: devuelve los pasos o `null`, sin ensuciar el ctx bueno. */
function parseDeTanteo(text: string, discipline: DisciplineCode): Step[] | null {
  try {
    const ctx: Ctx = { discipline, warnings: [], degraded: false, notes: [], flattened: [] }
    const steps = parseSequence(text, ctx)
    return steps.length > 0 ? steps : null
  } catch {
    return null
  }
}

/**
 * ÉL ESCRIBE EL MISMO DESCANSO DE DOS FORMAS: `R':3' o 200Z1`. Son tres
 * minutos, o los doscientos metros de Z1 que se tarda en nadarlos - su propia
 * frase: «la referencia es el ritmo de Z1, que es a lo que se descansa; pero
 * como ya está en metros, el descanso es el que es». No son dos descansos, ni
 * una media: es una sola cosa dicha dos veces, y una de las dos veces está en
 * la unidad en la que se mide el entreno.
 *
 * Hasta hoy el parser se quedaba SIEMPRE con el lado izquierdo y mandaba el
 * derecho a una nota. Como el entreno va en metros y ese lado va en segundos,
 * la medida lo tiraba: 128 filas del catálogo con el descanso escrito y
 * `recovery_amount = 0`. Determinista - fallaba en las 128, en ninguna se leyó
 * el lado en metros.
 *
 * LA REGLA, suya: **con dos formas escritas, se queda la que está en la unidad
 * del TRABAJO.** Entreno en metros -> los metros. Entreno en segundos -> los
 * segundos. Ni se promedia ni se elige por gusto: se elige por unidad, y la
 * unidad del trabajo la dice `dominantUnit` (una sola copia de esa regla).
 *
 * Sólo cambia de lado cuando (a) la alternativa es una MEDIDA y no prosa
 * (`… o la bajada` no es una equivalencia), (b) el lado izquierdo tiene una
 * cola de recuperación reconocible que sustituir, (c) el descanso del lado
 * izquierdo NO está en la unidad del trabajo y (d) el del derecho SÍ. Con
 * cualquiera de las cuatro sin cumplir se comporta EXACTAMENTE como antes.
 *
 * El lado descartado no se pierde nunca: sigue yendo a la nota del último paso.
 */
function resolverEquivalencia(
  raw: string,
  discipline: DisciplineCode,
): { main: string; alternativeNote?: string } {
  const oMatch = raw.match(/\s+o\s+/)
  if (!oMatch) return { main: raw }

  const izquierda = raw.slice(0, oMatch.index).trim()
  const derecha = raw.slice(oMatch.index! + oMatch[0].length).trim()
  /** Lo de siempre: parsear la izquierda y guardar la derecha como nota. */
  const comoAntes = { main: izquierda, alternativeNote: derecha }

  if (!ALTERNATIVA_MEDIDA.test(derecha)) return comoAntes
  const cola = izquierda.match(COLA_RECUPERACION)
  if (!cola) return comoAntes

  const pasosIzquierda = parseDeTanteo(izquierda, discipline)
  if (!pasosIzquierda) return comoAntes
  const unidad = dominantUnit(pasosIzquierda)
  if (!unidad) return comoAntes
  // El lado escrito ya está en la unidad del trabajo: no hay nada que elegir.
  if (mideEn(ultimoDescanso(pasosIzquierda), unidad)) return comoAntes

  const conAlternativa = izquierda.slice(0, cola.index) + cola[1] + derecha
  const pasosDerecha = parseDeTanteo(conAlternativa, discipline)
  if (!mideEn(pasosDerecha ? ultimoDescanso(pasosDerecha) : null, unidad)) return comoAntes

  // Se cambia de lado: a la nota va ahora la forma que él escribió primero.
  return { main: conAlternativa, alternativeNote: cola[2] }
}

/**
 * LA RESPIRACIÓN SIN «RESP» (natación): `100X-100C3C5`, `100 C3-C5`. Es la
 * misma marca que `RESP C3-C5` (respirar cada 3 y cada 5; él, 26-oct-2026),
 * escrita sin la palabra. Solo con DOS cadencias seguidas (`C3C5`, `C3-C5`,
 * `C3/C5`): una `C6` suelta es de `C6 PAT` (cada 6 patadas) y no se toca. Si
 * ya lleva `RESP` delante, nada cambia.
 */
const RESPIRACION_SUELTA_RE = /(?<![A-Za-zÑñ])(?<!RES(?:P|PIRANDO)?\s{0,2})C\s?([2-9])\s*([-/]?)\s*C\s?([2-9])(?![\d])/gi

export function normalizarRespiracionSuelta(raw: string): string {
  return raw.replace(RESPIRACION_SUELTA_RE, (_m, a: string, _s: string, b: string, offset: number, todo: string) => {
    const antes = todo.slice(0, offset)
    return `${/[^\s(]$/.test(antes) ? " " : ""}RESP C${a}-C${b}`
  })
}

/**
 * LA BARRA ENTRE LOS TROZOS DE UNA REPETICIÓN (natación): `6x100/15" 50PROG
 * 1-3 / 50Z1` = cada 100, 50 progresivo de la 1.ª a la 3.ª y 50 en Z1. Con
 * espacio a los dos lados y un trozo de 2+ cifras detrás, esa barra separa
 * trozos como el guion (`50PROG 1-3 - 50Z1`, que ya se leía). Solo se usa en
 * la SEGUNDA lectura de `parseWorkoutDescription`, la que corre cuando la
 * primera no sale `parsed`: así ninguna lectura que hoy sale bien cambia.
 */
const BARRA_ENTRE_TROZOS_RE = /(\d{2,}\s*[A-Za-zÁÉÍÓÚÑáéíóúñ][^/\n]*?)\s+\/\s+(?=\d{2,}\s*(?:p?\s*z\s*[1-8]|[A-Za-zÁÉÍÓÚÑáéíóúñ]))/gi

function barraEntreTrozos(raw: string): string {
  return raw.replace(BARRA_ENTRE_TROZOS_RE, "$1 - ")
}

export function parseWorkoutDescription(
  description: string,
  disciplineCode: DisciplineCode,
): ParseResult {
  // `2.000 m` son dos mil metros en TODAS las lecturas (antes se leía 2 m). Ver `prosa.ts`.
  const texto = sinPuntoDeMiles(description ?? "")
  const primera = leerDescripcion(texto, disciplineCode)
  if (primera.status === "parsed") return primera
  const base = normalizeNotation(texto.trim())
  /* SEGUNDA LECTURA: solo si la primera no salió `parsed`, y solo se acepta si
     ésta sí. En natación, la barra entre trozos; en todas, la prosa del
     entrenador (`Rodaje 50' Z2`, `Bici 1h30 Z2 en llano`; `reescribirProsa`,
     revisión del 20-dic-2026). Ninguna lectura que hoy sale bien cambia. */
  const reescrito = reescribirProsa(disciplineCode === "natacion" ? barraEntreTrozos(base) : base)
  if (reescrito === base) return primera
  const segunda = leerDescripcion(reescrito, disciplineCode)
  return segunda.status === "parsed" ? segunda : primera
}

function leerDescripcion(
  description: string,
  disciplineCode: DisciplineCode,
): ParseResult {
  const warnings: string[] = []
  const normalizado = quitarPuntoTrasSalida(normalizeNotation((description ?? "").trim()))
  const raw = disciplineCode === "natacion" ? normalizarRespiracionSuelta(normalizado) : despegarPalabraDeSoltar(normalizado)
  // El reparto de dentro de una repetición tiene que sumar su dosis (juicio v2 del 26-oct): solo un aviso, no cambia el estado.
  if (disciplineCode === "natacion") for (const r of repartoQueNoCuadra(raw)) warnings.push(`Reparto que no cuadra con la dosis: ${r}`)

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

  // Alternativa " o " (ej. "2x(3x50 c/2') R':3' o 200Z1"): de las dos formas se
  // parsea LA QUE ESTÁ EN LA UNIDAD DEL TRABAJO y la otra queda como nota en el
  // último paso. Ver `resolverEquivalencia` para el porqué y las cuatro
  // condiciones que tienen que darse para cambiar de lado.
  const { main, alternativeNote } = resolverEquivalencia(raw, disciplineCode)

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
        /* Los avisos de por qué se fue rindiendo cada trozo SOBREVIVEN. Antes
           se tiraban y quedaba solo "no reconocí nada", que no dice nada:
           el motivo concreto ("LOCOMOTOR de 600 m: sin regla dictada") es
           justo lo que hace falta para saber qué preguntarle al entrenador. */
        warnings: [...ctx.warnings, "No se reconoció ningún paso"],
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
      const palabras = !ctx.otraDegradacion && ctx.palabrasSinTraducir?.length ? [...new Set(ctx.palabrasSinTraducir)] : undefined
      return {
        ok: false,
        structure,
        status: "partial",
        unparsedRemainder: raw,
        executionNotes,
        flattened,
        ...(palabras ? { palabrasSinTraducir: palabras } : {}),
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
