/**
 * Formateo PURO de un entreno del modelo dual → texto pegable en TrainingPeaks.
 *
 * Contexto: el modelo dual de un entreno son DOS capas complementarias:
 * - `workouts.structure` (jsonb): el esqueleto de laps (distancia/zona/ritmo,
 *   + estilo/modo/material en natación). Es la ESTRUCTURA.
 * - `workouts.description` (texto): la prosa rica (drills, técnica, cues,
 *   material, sensaciones). Es la DESCRIPCIÓN.
 *
 * NUESTRA vía de exportación (el fichero `.zwo`, nacido para Zwift) no admite
 * natación estructurada — Zwift no tiene modo de nado. Eso NO es una
 * limitación de TrainingPeaks: TP sí tiene un modelo nativo de piscina
 * estructurada (metros + % de ritmo umbral), solo que hoy únicamente se
 * alcanza a mano en su propio Workout Builder o vía su Partner API (cerrada a
 * uso personal) — ver `docs/specs/trainingpeaks-export/formato.md` §3.1. Por
 * eso el coach acaba pegando texto: no porque TP no pueda, sino porque
 * nuestra vía de auto-servicio no llega. Este módulo produce DOS cadenas
 * independientes que el coach copia y pega en TP:
 * - los LAPS formateados (estructura) → al builder / al texto de la sesión.
 * - la DESCRIPCIÓN → al campo de descripción de TP.
 *
 * Es PURO (sin server-only, sin React): se testea de forma aislada y lo usa el
 * botón "Copiar para TrainingPeaks" de la biblioteca.
 *
 * Diseño del formato: NO es un formato propietario; es "lo que un coach
 * escribiría" — notación clara tipo `8x100 crol nado palas @ Z3 c/1'40"`. La
 * prioridad es la CLARIDAD y que la natación quede bien (estilo + material
 * visibles inline, porque TP no los modela).
 *
 * La intensidad también lleva el % del umbral entre paréntesis cuando hay
 * tabla para la métrica del target (`Z4 (94-105% umbral)`, `PZ6 (112-120%
 * FTP)`, `Z6 (112-120% CSS)` en natación) — el cálculo que el coach tenía que
 * hacer A MANO para teclear el Structured Workout Builder de TP, que ya da la
 * zona pero nunca el número (`docs/specs/trainingpeaks-export/
 * notacion-estilo-tp.md`, opción 2). SOLO al copiar: el catálogo/escalera no
 * cambian, la zona seca sigue siendo su notación de siempre. La tabla de %
 * es `DEFAULT_ZONE_DEFINITIONS` de `lib/export/trainingpeaks.ts` — la MISMA
 * que ya usan el CSV y `sessionToPlainText`, una sola fuente.
 */

import type {
  Step,
  Target,
  WorkoutStructure,
  SwimEquipment,
} from "@/lib/workouts/structure"
import { isValidStructure } from "@/lib/workouts/structure"
import {
  DEFAULT_ZONE_DEFINITIONS,
  type ZoneDefinitionsByDiscipline,
} from "@/lib/export/trainingpeaks"

export type DisciplineCode = "natacion" | "ciclismo" | "carrera"

/* -------------------------------------------------------------------------- */
/* Helpers de formato                                                         */
/* -------------------------------------------------------------------------- */

/**
 * segundos → notación `M'SS"` / `M'` / `SS"` (ej. 90→`1'30"`, 120→`2'`).
 *
 * Se parece al de `stringify.ts` pero NO es el mismo: el destino de éste es la
 * exportación a TrainingPeaks, y cambiarlo cambia lo que se pega en su
 * plataforma.
 *
 * Uno de los NUEVE «segundos → texto» del repo; el índice de los nueve, y
 * por qué NO se fusionan, está en `lib/format.ts`.
 */
function formatSeconds(total: number): string {
  const s = Math.round(total)
  const min = Math.floor(s / 60)
  const sec = s % 60
  if (min === 0) return `${sec}"`
  if (sec === 0) return `${min}'`
  return `${min}'${sec}"`
}

/** Medida de un interval/rest: distancia en metros o duración en tiempo. */
function formatMeasure(step: Step): string {
  if (step.distance_m !== undefined) return `${step.distance_m}m`
  if (step.duration_s !== undefined) return formatSeconds(step.duration_s)
  return ""
}

/**
 * Palabra del umbral para el % de una zona, según disciplina + métrica — o
 * `null` si no hay tabla para esa métrica (y por tanto no hay % que calcular,
 * nunca se inventa uno).
 *
 * El % de `DEFAULT_ZONE_DEFINITIONS` es fracción de VELOCIDAD en natación/
 * carrera y de FTP en ciclismo (`lib/zones.ts` — `computePaceZone`/
 * `computePowerZone`, reflejo del seed de `zone_definitions`: "Definición
 * estándar... velocidad para natación/carrera, FTP para ciclismo"). NO existe
 * una tabla de % de FC umbral en este modelo (los umbrales guardados son
 * ritmo/CSS y FTP, nunca pulso — ver columna `athlete_physiology`), así que
 * `metric: "hr"` nunca produce %.
 *
 *  - `metric: "power"` (ciclismo) → "FTP". Fuera de ciclismo no hay tabla de
 *    potencia → null.
 *  - `metric: "hr"` → null siempre: no hay tabla de FC en este modelo.
 *  - sin metric (implícito — el caso de hoy; el parser nunca emite "pace"
 *    tampoco, ver `parseZoneSuffix`) → ritmo de natación/carrera. En
 *    natación ese umbral es CSS (velocidad crítica): es el mismo concepto
 *    que TP llama "Threshold Pace (CSS)" en su Structured Swim Workouts
 *    Builder, no un "umbral" genérico. En carrera no hay nombre propio
 *    equivalente, así que se queda "umbral" (mismo término que ya usa
 *    `sessionToPlainText`/el CSV de `lib/export/trainingpeaks.ts`).
 *  - en ciclismo SIN `metric: "power"` explícito, una zona a secas (`Z2`) es
 *    ambigua (FC o RPE — nunca se sabe cuál) y no hay tabla para ninguna de
 *    las dos. Repetir aquí "toda zona de bici es FTP" sería exactamente el
 *    bug que motivó el prefijo `P` (ver comentario de `formatTarget`) — así
 *    que tampoco lleva %.
 */
function thresholdSuffix(
  discipline: DisciplineCode,
  metric: Target["metric"],
): string | null {
  if (metric === "power") return discipline === "ciclismo" ? "FTP" : null
  if (metric === "hr") return null
  if (discipline === "natacion") return "CSS"
  if (discipline === "carrera") return "umbral"
  return null // ciclismo sin metric power: zona ambigua, sin tabla
}

/**
 * Zona (+ prefijo `P` si potencia) con el % del umbral entre paréntesis,
 * cuando hay tabla para la métrica: `Z4 (94-105% umbral)`, `PZ6 (112-120%
 * FTP)`, `Z6 (112-120% CSS)`. Si no hay tabla (`thresholdSuffix` → null) o la
 * zona no está en `definitions` (zona rara, o definiciones vacías en tests),
 * cae a la zona sola — MISMO criterio de "no inventar" que `resolveZoneLabel`
 * en `lib/export/trainingpeaks.ts`, del que esta función es la variante que
 * sí conoce `metric` (el CSV no lo modela; el árbol de `Step` sí).
 */
function formatZoneWithThreshold(
  zone: string,
  metric: Target["metric"],
  discipline: DisciplineCode,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  const token = metric === "power" ? `P${zone}` : zone
  const suffix = thresholdSuffix(discipline, metric)
  if (!suffix) return token

  const def = definitions.get(discipline)?.get(zone)
  if (!def) return token

  const low = Math.round(def.pctLow * 100)
  const high = Math.round(def.pctHigh * 100)
  return `${token} (${low}-${high}% ${suffix})`
}

/**
 * Etiqueta legible de intensidad: zona (+ % del umbral cuando hay tabla, ver
 * `formatZoneWithThreshold`) + modificador de texto libre.
 *
 * La zona lleva prefijo `P` cuando `target.metric === "power"` (`PZ6`, no
 * `Z6`): es la MISMA convención que ya acepta el parser en la entrada
 * (`parseZoneSuffix`, `lib/workouts/parser.ts` — el coach escribe `PZ6` y eso
 * se guarda como `{ zone: "Z6", metric: "power" }`). Antes de ese fix,
 * `formatTarget` ignoraba `metric` del todo: una serie de POTENCIA en
 * ciclismo se pegaba en TrainingPeaks como "Z5/Z6" a secas, indistinguible de
 * una zona de FC — se perdía justo la distinción que el coach había escrito.
 */
function formatTarget(
  target: Target | undefined,
  discipline: DisciplineCode,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  if (!target) return ""
  const parts: string[] = []
  if (target.zone) {
    parts.push(
      formatZoneWithThreshold(target.zone, target.metric, discipline, definitions),
    )
  }
  if (target.modifier) parts.push(target.modifier)
  return parts.join(" ")
}

/** Material de natación → texto legible (`palas`, `pull-buoy`, `aletas`…). */
const EQUIPMENT_LABELS: Record<SwimEquipment, string> = {
  palas: "palas",
  pull_buoy: "pull-buoy",
  aletas: "aletas",
  tabla: "tabla",
  banda: "banda",
  snorkel: "snorkel",
  paracaidas: "paracaídas",
}

/** Modo de natación → texto legible (omite `nado`, que es el modo por defecto). */
const MODE_LABELS: Record<string, string> = {
  nado: "nado",
  patada: "patada",
  brazada: "brazada",
  tecnica: "técnica",
}

/**
 * Descriptores de natación de un paso, en orden coach: estilo · modo · material.
 * Ej. `crol nado palas`, `espalda patada`, `estilos tabla`. Devuelve "" si el
 * paso no tiene ningún descriptor de natación.
 */
function formatSwimDescriptors(step: Step): string {
  const parts: string[] = []
  if (step.stroke) parts.push(step.stroke)
  // El modo `nado` es el por defecto: solo lo mostramos si hay material que
  // matizar (p.ej. "nado palas") quedaría redundante, así que lo omitimos
  // siempre y dejamos que el material hable por sí mismo.
  if (step.mode && step.mode !== "nado") parts.push(MODE_LABELS[step.mode] ?? step.mode)
  if (step.equipment && step.equipment.length > 0) {
    parts.push(step.equipment.map((e) => EQUIPMENT_LABELS[e] ?? e).join("+"))
  }
  return parts.join(" ")
}

/* -------------------------------------------------------------------------- */
/* Stringify de pasos a una línea de lap                                      */
/* -------------------------------------------------------------------------- */

/**
 * Un `interval` como línea pegable: `<medida> [descriptores nado] [@ zona]
 * [c/<sendoff>] [— nota]`. Ej.:
 *   - natación: `100m crol nado palas @ Z3 c/1'40"`
 *   - carrera/bici: `5' @ Z4`
 */
function formatInterval(
  step: Step,
  discipline: DisciplineCode,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  // Paso degradado: solo una nota cruda, sin medida.
  if (
    step.note &&
    step.distance_m === undefined &&
    step.duration_s === undefined
  ) {
    return step.note
  }

  const segs: string[] = []
  const measure = formatMeasure(step)
  if (measure) segs.push(measure)

  if (discipline === "natacion") {
    const desc = formatSwimDescriptors(step)
    if (desc) segs.push(desc)
  }

  const target = formatTarget(step.target, discipline, definitions)
  if (target) segs.push(`@ ${target}`)

  if (step.send_off_s !== undefined) segs.push(`c/${formatSeconds(step.send_off_s)}`)

  let out = segs.join(" ")
  if (step.note) out += ` — ${step.note}`
  return out.trim()
}

/** Un `rest` como línea pegable: `descanso <medida> [@ zona]`. */
function formatRest(
  step: Step,
  discipline: DisciplineCode,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  const measure = formatMeasure(step)
  const target = formatTarget(step.target, discipline, definitions)
  let out = "descanso"
  if (measure) out += ` ${measure}`
  if (target) out += ` @ ${target}`
  if (step.note) out += ` — ${step.note}`
  return out.trim()
}

/** Una `ramp` como línea pegable: `progresivo <from> → <to>`. */
function formatRamp(
  step: Step,
  discipline: DisciplineCode,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  const from = formatTarget(step.ramp_from, discipline, definitions) || "?"
  const to = formatTarget(step.ramp_to, discipline, definitions) || "?"
  return `progresivo ${from} → ${to}`
}

/**
 * Cuerpo legible de un `repeat`: si envuelve un único interval (con o sin un
 * rest acoplado), se colapsa a una línea `Nx<interval> / <rest>`; en otro caso
 * se expande como `Nx(<linea> + <linea> + …)`.
 */
function formatRepeat(
  step: Step,
  discipline: DisciplineCode,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  const reps = step.reps ?? 1
  const children = step.children ?? []

  // [interval, rest] → `Nx<interval> / descanso …`
  if (
    children.length === 2 &&
    children[0].type === "interval" &&
    children[1].type === "rest"
  ) {
    const interval = formatInterval(children[0], discipline, definitions)
    const rest = formatRest(children[1], discipline, definitions)
    return `${reps}x ${interval} / ${rest}`
  }

  // único interval → `Nx<interval>`
  if (children.length === 1 && children[0].type === "interval") {
    return `${reps}x ${formatInterval(children[0], discipline, definitions)}`
  }

  // general: agrupar entre paréntesis, unidos por ` + `.
  const body = children.map((c) => formatStep(c, discipline, definitions)).join(" + ")
  return `${reps}x (${body})`
}

function formatStep(
  step: Step,
  discipline: DisciplineCode,
  definitions: ZoneDefinitionsByDiscipline,
): string {
  switch (step.type) {
    case "interval":
      return formatInterval(step, discipline, definitions)
    case "rest":
      return formatRest(step, discipline, definitions)
    case "ramp":
      return formatRamp(step, discipline, definitions)
    case "repeat":
      return formatRepeat(step, discipline, definitions)
    default:
      return ""
  }
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Serializa la ESTRUCTURA (laps) de un entreno a texto pegable en TrainingPeaks.
 * Una línea por paso de primer nivel. Cada línea es la notación clara del coach
 * (`8x100 crol nado palas @ Z3 (112-120% CSS) c/1'40"`). En natación incluye
 * estilo/modo/material inline (TP no los modela). La intensidad lleva el %
 * del umbral cuando hay tabla para la métrica del target (ver
 * `formatZoneWithThreshold`); si no la hay, se queda solo la zona.
 *
 * `definitions` por defecto es `DEFAULT_ZONE_DEFINITIONS` (misma tabla que el
 * CSV/`sessionToPlainText` de `lib/export/trainingpeaks.ts`) — parámetro
 * opcional solo para tests; en producción nunca hace falta pasarlo.
 *
 * Tolera estructuras nulas / inválidas / sin pasos devolviendo "" (cadena
 * vacía) — el botón "Copiar bloques" debe deshabilitarse en ese caso.
 */
export function structureToTrainingPeaksLaps(
  structure: unknown,
  disciplineCode: DisciplineCode,
  definitions: ZoneDefinitionsByDiscipline = DEFAULT_ZONE_DEFINITIONS,
): string {
  if (!isValidStructure(structure)) return ""
  const s = structure as WorkoutStructure
  if (s.steps.length === 0) return ""

  const lines: string[] = []

  // Natación: prefijo de piscina como contexto (TP no lleva pool_length).
  if (disciplineCode === "natacion" && s.pool_length_m) {
    lines.push(`Piscina ${s.pool_length_m}m`)
  }

  for (const step of s.steps) {
    const line = formatStep(step, disciplineCode, definitions).trim()
    if (line) lines.push(line)
  }

  return lines.join("\n").trim()
}

/**
 * Añade el CONTEXTO DE EJECUCIÓN como última línea del texto formateado.
 *
 * Vive aquí, y no en `lib/workouts/contexto-ejecucion.ts`, por una razón de
 * bundle: DERIVAR el contexto necesita el parser (~2.900 líneas) y solo se hace
 * en servidor, mientras que PEGARLO es formateo puro y lo ejecuta el
 * componente cliente `CopyToTrainingPeaks`. Juntar las dos cosas en un módulo
 * arrastraría el parser entero al navegador.
 *
 * Dos guardas, las dos por no ensuciar lo que el entrenador pega:
 *  - sin contexto, devuelve el texto TAL CUAL (ni una línea de más, así que un
 *    entreno sin contexto sale idéntico a como salía antes).
 *  - si el contexto ya aparece en el texto, no lo repite: en natación hay
 *    prosa que sale por `executionNotes` y además quedó en la `note` de un
 *    paso, que `formatInterval` ya imprime.
 */
function conContexto(texto: string, contexto: string | null | undefined): string {
  const c = contexto?.trim()
  if (!c) return texto
  if (texto.toLowerCase().includes(c.toLowerCase())) return texto
  return texto ? `${texto}\n${c}` : c
}

/** Resultado dual de `workoutToTrainingPeaks`. */
export interface TrainingPeaksDual {
  /** Estructura (laps) formateada, pegable en el builder. "" si no hay. */
  laps: string
  /** Descripción (prosa) saneada, pegable en el campo de descripción. */
  description: string
}

/**
 * Devuelve las DOS cadenas del modelo dual listas para copiar a TrainingPeaks:
 * - `laps`: la estructura formateada (ver `structureToTrainingPeaksLaps`).
 * - `description`: la prosa tal cual (con un saneado mínimo de espacios).
 *
 * Maneja con gracia structure/description nulos: cada cadena cae a "".
 *
 * `opciones.contexto` es el CONTEXTO DE EJECUCIÓN del entreno entero
 * (`workouts.execution_notes`, o lo que `contextoDeEjecucion` deriva de la
 * descripción): «subiendo puerto». No cabe en ningún `Step` —el parser lo
 * aparta justo para que no contamine el volumen— así que hasta el 2026-08-17
 * no llegaba a los laps: el atleta recibía `6x8'` en Z4 sin saber que era
 * subiendo un puerto. Ahora cierra la estructura como última línea.
 */
export function workoutToTrainingPeaks(
  structure: unknown,
  description: string | null | undefined,
  disciplineCode: DisciplineCode,
  opciones?: { contexto?: string | null },
): TrainingPeaksDual {
  return {
    laps: conContexto(
      structureToTrainingPeaksLaps(structure, disciplineCode),
      opciones?.contexto,
    ),
    description: (description ?? "").trim(),
  }
}

/* -------------------------------------------------------------------------- */
/* Sesión completa: calentamiento + principal + vuelta a la calma             */
/* -------------------------------------------------------------------------- */

/**
 * Un segmento de una pieza de calentamiento/vuelta a la calma tal y como vive
 * en `session_segments`: o referencia un workout con su propia `structure`/
 * `description`, o trae solo su texto suelto (columna `custom_description`
 * cuando `workout_id` es null). Mismo shape mínimo que `AssignmentSegmentLike`
 * de `lib/export/trainingpeaks.ts`, reducido a lo que hace falta para laps.
 */
export interface PieceSegment {
  /** jsonb crudo de `workouts.structure`, si el segmento referencia un workout. */
  structure?: unknown
  /** `workouts.description` del workout referenciado, o `session_segments.custom_description` si no hay workout. */
  text: string | null
}

/**
 * Resuelve los segmentos de una pieza de calentamiento/vuelta a la calma
 * (`workout_sessions` con `piece_kind`) a un `TrainingPeaksDual`.
 *
 * HOY, en la práctica, toda pieza sembrada o creada desde la UI
 * (`app/(app)/library/new-piece-actions.ts`, `scripts/eval/seed-warmup-*.ts`)
 * trae UN único segmento SIN `workout_id`, con la notación suelta en su
 * `text` (ej. `"10' Z1 · 3' Z2 · 2' Z3"`). Ese texto se trata como LAPS
 * (estructura/posición), no como prosa: es el mismo tipo de contenido que
 * produce `structureToTrainingPeaksLaps`, solo que ya viene en texto porque
 * la pieza no tiene un árbol `Step` propio que formatear. Si algún día un
 * segmento SÍ referencia un workout con `structure`, esa estructura se
 * formatea igual que el entreno principal y su `description` cuenta como
 * prosa — mismo criterio dual que el resto del módulo.
 */
export function pieceToTrainingPeaks(
  segments: readonly PieceSegment[],
  disciplineCode: DisciplineCode,
): TrainingPeaksDual {
  const laps: string[] = []
  const prose: string[] = []
  for (const seg of segments) {
    if (isValidStructure(seg.structure)) {
      const line = structureToTrainingPeaksLaps(seg.structure, disciplineCode)
      if (line) laps.push(line)
      const text = seg.text?.trim()
      if (text) prose.push(text)
    } else {
      const text = seg.text?.trim()
      if (text) laps.push(text)
    }
  }
  return { laps: laps.join("\n"), description: prose.join("\n\n") }
}

const SESSION_SECTION_LABEL = {
  warmup: "Calentamiento",
  main: "Principal",
  cooldown: "Vuelta a la calma",
} as const

/**
 * Compone calentamiento + principal + vuelta a la calma en un ÚNICO texto
 * pegable por sección (laps y descripción por separado — mismo contrato dual
 * que el resto del módulo). Encargo del coach: *"la idea sería que se
 * copiara con su calentamiento y su suelto"* — que la sesión completa sea lo
 * natural al copiar, no un modo escondido.
 *
 * Las piezas ausentes (`warmup`/`cooldown` null/undefined — el bloque no
 * tiene una asociada) se omiten SIN inventar nada y sin dejar hueco: nunca se
 * fabrica un calentamiento de relleno. El encabezado de sección
 * ("Calentamiento:", "Principal:", "Vuelta a la calma:") solo aparece cuando
 * hay MÁS DE UNA sección con contenido real — con una sola pieza presente
 * (el caso de hoy más común: bloque sin calentamiento asociado, o pieza sin
 * texto) el resultado es IDÉNTICO al de `workoutToTrainingPeaks` a secas, así
 * que no rompe el comportamiento ni los tests existentes.
 */
export function composeTrainingPeaksSession(input: {
  main: TrainingPeaksDual
  warmup?: TrainingPeaksDual | null
  cooldown?: TrainingPeaksDual | null
}): TrainingPeaksDual {
  const sections: Array<{
    key: keyof typeof SESSION_SECTION_LABEL
    dual: TrainingPeaksDual
  }> = []
  if (input.warmup) sections.push({ key: "warmup", dual: input.warmup })
  sections.push({ key: "main", dual: input.main })
  if (input.cooldown) sections.push({ key: "cooldown", dual: input.cooldown })

  function join(pick: (d: TrainingPeaksDual) => string): string {
    const present = sections
      .map((s) => ({ key: s.key, text: pick(s.dual).trim() }))
      .filter((s) => s.text.length > 0)
    if (present.length === 0) return ""
    if (present.length === 1) return present[0]!.text
    return present
      .map((s) => `${SESSION_SECTION_LABEL[s.key]}:\n${s.text}`)
      .join("\n\n")
  }

  return { laps: join((d) => d.laps), description: join((d) => d.description) }
}

/**
 * Describe en prosa corta QUÉ va a copiar el botón, para su `title`/tooltip:
 * "calentamiento + principal + vuelta a la calma", "calentamiento + principal",
 * "principal + vuelta a la calma", o "el bloque principal" cuando el bloque no
 * tiene ninguna pieza asociada (o la pieza asociada no aporta texto — mismo
 * resultado visible para el coach). Compartido por `CopyToTrainingPeaks` y
 * `LadderCopyActions` para no repetir el criterio en dos sitios.
 */
export function describeTrainingPeaksScope(
  warmup: TrainingPeaksDual | null | undefined,
  cooldown: TrainingPeaksDual | null | undefined,
): string {
  const hasWarmup = !!warmup && (warmup.laps.length > 0 || warmup.description.length > 0)
  const hasCooldown = !!cooldown && (cooldown.laps.length > 0 || cooldown.description.length > 0)
  if (hasWarmup && hasCooldown) return "calentamiento + principal + vuelta a la calma"
  if (hasWarmup) return "calentamiento + principal"
  if (hasCooldown) return "principal + vuelta a la calma"
  return "el bloque principal"
}
