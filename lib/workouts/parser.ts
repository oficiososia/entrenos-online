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

export interface ParseResult {
  ok: boolean
  structure: WorkoutStructure | null
  /** Estado de parseo, alineado con `workouts.structure_status`. */
  status: "parsed" | "partial" | "unparsed"
  /** Trozo de texto que no se pudo descomponer (si lo hay). */
  unparsedRemainder?: string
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
 */
export function normalizeNotation(raw: string): string {
  return raw
    .replace(/[’‘′]/g, "'") // ’ ‘ ′ → '
    .replace(/[”“″]/g, '"') // ” “ ″ → "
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
  /\bcuesta\b/i,
  /\bde pie\b/i,
  /\bsentad/i,
  /\bprogresiv/i,
  /\bregresiv/i,
  /\bal\s*\d+\s*%/i, // "al 100%"
  /\d+\s*-\s*\d+\s*%/, // "5-7%"
  /\bPZ\d/i, // potencia zona ciclismo "PZ5"
  /\bsprint\b/i,
  /\btécnic/i,
  /\bcalentamiento\b/i,
  /\bvuelta a la calma\b/i,
  /\s+o\s+/, // alternativa " o "
]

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
  return undefined
}

/** ¿El token contiene marcadores de tiempo (`'` o `"`)? */
function hasTimeMarker(raw: string): boolean {
  return raw.includes("'") || raw.includes('"')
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
}

/* -------------------------------------------------------------------------- */
/* Parseo de recuperación (r= / R= / R'= / R':)                               */
/* -------------------------------------------------------------------------- */

/**
 * Extrae una cláusula de recuperación de un fragmento y devuelve el `rest`
 * resultante + el resto del fragmento sin esa cláusula.
 *
 * Reconoce: `r=2'`, `r=100Z1`, `R=200Z1`, `R'=3'`, `R':3'`, `r:1'30"`.
 */
const RECOVERY_RE = /\b([rR])['’]?\s*[=:]\s*([^\s+;]+)/

function extractRecovery(
  fragment: string,
  ctx: Ctx,
): { rest: Step | null; remainder: string } {
  const m = fragment.match(RECOVERY_RE)
  if (!m) return { rest: null, remainder: fragment }
  const value = m[2]
  const rest = parseRecoveryValue(value, ctx)
  const remainder = (fragment.slice(0, m.index) + fragment.slice(m.index! + m[0].length)).trim()
  return { rest, remainder }
}

/** `100Z1`, `2'`, `1'30"`, `90"` → `rest` step. */
function parseRecoveryValue(value: string, ctx: Ctx): Step {
  // separar zona pegada al final
  const zoneMatch = value.match(/(z\s*[1-8])\s*$/i)
  let zone: string | undefined
  let core = value
  if (zoneMatch) {
    zone = normalizeZone(zoneMatch[1].replace(/\s+/g, ""))
    core = value.slice(0, zoneMatch.index).trim()
  }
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
      // no se pudo medir: descanso con nota cruda (distance_m=1 mínimo válido).
      ctx.degraded = true
      ctx.warnings.push(`Recuperación no parseable: "${value}" (ver note)`)
      rest.note = value
      rest.distance_m = 1
    }
  }
  if (zone) rest.target = { zone }
  return rest
}

/* -------------------------------------------------------------------------- */
/* Parseo de "send_off" natación (c/ , C/)                                    */
/* -------------------------------------------------------------------------- */

const SENDOFF_RE = /[cC]\/\s*([0-9]+['’"]?(?:[0-9]+["]?)?)/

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
 * Devuelve el `rest` resultante (o null) y el fragmento sin la cláusula `/REST`.
 */
const SLASH_REST_RE = /(\d)\s*\/\s*(\d+(?:'\d*)?"?|\d+'|\d+)/

function extractSlashRest(
  fragment: string,
  ctx: Ctx,
): { rest: Step | null; remainder: string } {
  const m = fragment.match(SLASH_REST_RE)
  if (!m) return { rest: null, remainder: fragment }
  const value = m[2]
  const rest = parseRecoveryValue(value, ctx)
  // conservamos el dígito previo (m[1]) y eliminamos solo "/VALOR".
  const cut = m.index! + m[0].indexOf("/")
  const remainder = (
    fragment.slice(0, cut) + fragment.slice(m.index! + m[0].length)
  ).trim()
  return { rest, remainder }
}

/* -------------------------------------------------------------------------- */
/* Parseo de un leaf "interval": DIST/TIEMPO + ZONA pegada                    */
/* -------------------------------------------------------------------------- */

/**
 * Parsea un fragmento sin reps ni grupos: `2500Z4`, `4'Z4`, `1'30"Z4`, `100`.
 * Devuelve el `interval` o null si no encaja con la gramática determinista.
 */
function parseLeaf(fragment: string, ctx: Ctx): Step | null {
  const text = fragment.trim()
  if (!text) return null

  // zona pegada al final (z6 / Z4)
  let zone: string | undefined
  let body = text
  const zoneMatch = text.match(/(z\s*[1-8])\s*$/i)
  if (zoneMatch) {
    zone = normalizeZone(zoneMatch[1].replace(/\s+/g, ""))
    body = text.slice(0, zoneMatch.index).trim()
  }

  const step: Step = { type: "interval" }
  const time = parseTimeToken(body)
  if (time !== undefined) {
    step.duration_s = time
  } else if (hasTimeMarker(body)) {
    return null // parecía tiempo pero no parseó limpio
  } else {
    const num = body.match(/^(\d+(?:\.\d+)?)$/)
    if (!num) return null
    if (ctx.discipline === "ciclismo") {
      // número desnudo en ciclismo = minutos
      step.duration_s = Number(num[1]) * 60
    } else {
      step.distance_m = Number(num[1])
    }
  }

  const target: Target | undefined = zone ? { zone } : undefined
  if (target) step.target = target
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

  // reps al inicio: "3x", "10 x", "4×"
  let reps: number | undefined
  const repsMatch = text.match(/^(\d+)\s*[x×]\s*/i)
  if (repsMatch) {
    reps = Number(repsMatch[1])
    text = text.slice(repsMatch[0].length).trim()
  }

  // ¿empieza por grupo "(...)"?
  if (text.startsWith("(")) {
    const close = findMatchingParen(text, 0)
    if (close === -1) {
      ctx.degraded = true
      ctx.warnings.push(`Paréntesis sin cerrar: "${segment}"`)
      return [{ type: "interval", distance_m: 1, note: segment }]
    }
    const inner = text.slice(1, close)
    const tail = text.slice(close + 1).trim() // recup detrás del grupo (R=…)

    const childSteps = parseSequence(inner, ctx)

    // recuperación tras el grupo (entre series): R=200Z1, R':3'
    const tailSteps: Step[] = []
    if (tail) {
      const { rest, remainder } = extractRecovery(tail, ctx)
      if (rest) tailSteps.push(rest)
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

    if (reps !== undefined) {
      const repeatStep: Step = { type: "repeat", reps, children: childSteps }
      return [repeatStep, ...tailSteps]
    }
    // sin reps: el grupo es solo agrupación → devolver hijos + cola
    return [...childSteps, ...tailSteps]
  }

  // leaf (posiblemente con send_off, recuperación intra `r=` y `/REST` natación)
  const { sendOff, remainder: afterSendoff } = extractSendOff(text)
  const { rest: eqRest, remainder: afterEqRest } = extractRecovery(afterSendoff, ctx)
  // `/REST` (NxDIST/REST) solo si no hubo ya un `r=` explícito.
  const { rest: slashRest, remainder: leafText } = eqRest
    ? { rest: null, remainder: afterEqRest }
    : extractSlashRest(afterEqRest, ctx)
  const rest = eqRest ?? slashRest

  // Segmento que es SOLO recuperación entre series (ej. "R=200Z1"): sin reps,
  // sin medida → devolver únicamente el rest.
  if (rest && !leafText && reps === undefined && sendOff === undefined) {
    return [rest]
  }

  const leaf = parseLeaf(leafText, ctx)
  if (!leaf) {
    ctx.degraded = true
    ctx.warnings.push(`Fragmento no parseable: "${segment}"`)
    return [{ type: "interval", distance_m: 1, note: segment.trim() }]
  }
  if (sendOff !== undefined) leaf.send_off_s = sendOff

  const body: Step[] = [leaf]
  if (rest) body.push(rest)

  if (reps !== undefined) {
    return [{ type: "repeat", reps, children: body }]
  }
  return body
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

function parseSequence(text: string, ctx: Ctx): Step[] {
  const segments = splitTopLevel(text, ["+", ";"])
  const steps: Step[] = []
  for (const seg of segments) {
    steps.push(...parseSegment(seg, ctx))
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

  try {
    const ctx: Ctx = { discipline: disciplineCode, warnings, degraded: false }
    const steps = parseSequence(raw, ctx)

    if (steps.length === 0) {
      return {
        ok: false,
        structure: null,
        status: "unparsed",
        unparsedRemainder: raw,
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
        warnings: ctx.warnings,
      }
    }

    return {
      ok: true,
      structure,
      status: "parsed",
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
