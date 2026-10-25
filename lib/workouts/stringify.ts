/**
 * Stringify PURO: `WorkoutStructure` → texto en la notación de Borja.
 *
 * Inverso fiel del parser (fase E2). Garantía de round-trip para estructuras
 * `parsed`: `stringify(parse(x)) → re-parse` da la MISMA estructura.
 *
 * Notación:
 * - repeat:   `Nx<hijos>` (si el repeat envuelve un único interval + rest, se
 *             colapsa a `Nx<interval> r=<rest>`; varios hijos → `Nx(<seq>)`).
 * - interval: `DIST` / `TIEMPO` + `ZONA` pegada, luego estilo/modo/material,
 *             el modificador, `c/<sendoff>` si send_off, y la nota.
 * - rest:     se renderiza como `r=<medida>` cuando va tras un interval dentro
 *             de un repeat; como segmento `R=<medida>` entre series.
 * - tiempo:   segundos → `M'SS"` (`90`→`1'30"`, `120`→`2'`, `30`→`30"`).
 *
 * ── LO QUE ESTA FUNCIÓN CALLABA (medido el 2026-08-29) ───────────────────────
 *
 * La cabecera prometía «inverso fiel», y no lo era: escribía la MEDIDA y la
 * ZONA y se dejaba fuera todo lo demás. Medido con `parse(t)` contra
 * `parse(stringify(parse(t)))` sobre sus dos corpus:
 *
 *   catálogo (2.807 filas `parsed`)   — 587 no volvían igual (20,9%)
 *   histórico (191 filas `parsed`)    — 106 no volvían igual (55,5%)
 *
 * El volumen NUNCA cambiaba: lo que se perdía eran los CALIFICADORES —
 * `target.modifier` (450 filas del catálogo: «al 100%», «en llano», «cuesta»,
 * «suaves»), `note` (160), y en natación `mode`/`equipment`/`stroke`.
 * Ciclismo era el peor parado, con un 72,4% de idas y vueltas rotas.
 *
 * Y no era teórico. `lib/ai/swim/warmup-proposals.ts` ya avisaba en producción
 * de que dos propuestas distintas se le presentaban al entrenador con la MISMA
 * notación al carácter, porque la diferencia estaba justo en el estilo y el
 * material que aquí no se escribían: *«la diferencia existe en el dato y se
 * pierde en lo que el entrenador lee»*. Este fichero es lo que él LEE cuando el
 * copiloto le propone una sesión (`swim-tools.ts`, `expert-review-button.tsx`), así que
 * callarse el `BR PA` no es un detalle de formato: es decirle que el entreno es otro.
 *
 * ── DÓNDE VA CADA COSA, Y POR QUÉ AHÍ ────────────────────────────────────────
 *
 * La colocación NO es libre: el parser solo lee algunas. Sondeado caso a caso
 * (`scripts/eval/_sonda-stringify2.ts`, sonda local: no está en el repo ni en los archivos del 2026-10-11):
 *
 * - estilo/modo/material van DESPUÉS de la zona pegada (`200Z2 BR PA`) — y
 *   también funcionan antes, pero ahí obligan a despegar la zona.
 * - mariposa se escribe `MARIPOSA`, no `M`: `8x25Z6 M` no vuelve (la `M` suelta
 *   pegada a la zona la lee como unidad de metros y tumba el entreno entero).
 * - `prog 1-N` es el único que NO admite la zona pegada delante: `8x50Z1 …
 *   prog 1-4` sale `unparsed`. Por eso solo se escribe cuando el paso no lleva
 *   zona, que es como él la escribe de todas formas (`8x50/10" prog 1-4`).
 *
 * NO tiene "server-only".
 */

import type {
  Step,
  SwimEquipment,
  SwimMode,
  SwimStroke,
  Target,
  WorkoutStructure,
} from "@/lib/workouts/structure"

export type DisciplineCode = "natacion" | "ciclismo" | "carrera"

/* -------------------------------------------------------------------------- */
/* Helpers de formato                                                         */
/* -------------------------------------------------------------------------- */

/** segundos → notación `M'SS"` / `M'` / `SS"`. */
function formatSeconds(total: number): string {
  const s = Math.round(total)
  const min = Math.floor(s / 60)
  const sec = s % 60
  if (min === 0) return `${sec}"`
  if (sec === 0) return `${min}'`
  return `${min}'${sec}"`
}

/**
 * Zona pegada `Z4` — y `PZ4` cuando la zona es de POTENCIA.
 *
 * La `P` no es adorno. En su notación de ciclismo `PZ5` es una zona de vatios y
 * `Z5` una de pulso, y `parseZoneSuffix` (`parser.ts:197-205`) las distingue
 * poniendo `target.metric = "power"`. Escribir `Z5` donde él puso `PZ5` no
 * pierde formato: cambia por qué se mide el esfuerzo.
 */
function formatTarget(target: Target | undefined): string {
  if (!target?.zone) return ""
  return target.metric === "power" ? `P${target.zone}` : target.zone
}

/** Medida de un step interval/rest (distancia o tiempo), según disciplina. */
function formatMeasure(step: Step, discipline: DisciplineCode): string {
  if (step.distance_m !== undefined) {
    return String(step.distance_m)
  }
  if (step.duration_s !== undefined) {
    if (discipline === "ciclismo" && step.duration_s % 60 === 0) {
      // ciclismo: minutos enteros se escriben con prima (round-trip a duration)
      return formatSeconds(step.duration_s)
    }
    return formatSeconds(step.duration_s)
  }
  return ""
}

/* -------------------------------------------------------------------------- */
/* Natación: el dato vuelve a SUS siglas                                      */
/* -------------------------------------------------------------------------- */

/**
 * De vuelta a la sigla que ÉL escribe. Cada una está elegida para que
 * `SWIM_VOCAB` (en `lib/workouts/vocabulario-natacion.ts`) la vuelva a leer
 * como el mismo valor: la ida y vuelta tiene que cerrar, no solo verse bien.
 *
 * `mariposa` es la excepción: él la escribe `M`, pero `M` pegada detrás de una
 * zona la lee el parser como la unidad de metros y tumba el entreno entero, así
 * que aquí se escribe entera. `SWIM_VOCAB` la reconoce igual.
 *
 * `nado` no se escribe: es el modo por defecto, y decirlo sería ruido en una
 * notación donde el silencio ya significa nadar.
 */
const SIGLA_ESTILO: Record<SwimStroke, string> = {
  crol: "CR",
  espalda: "ESP",
  braza: "BZ",
  mariposa: "MARIPOSA",
  estilos: "EST",
}

const SIGLA_MODO: Record<SwimMode, string> = {
  nado: "",
  patada: "PN",
  brazada: "BR",
  tecnica: "TEC",
}

/**
 * `pull_buoy` es su `BR` (dictado 2026-10-25: `BR` = pull buoy, siempre), y
 * como `BR` también es el modo `brazada`, `BR PA` sale una sola vez aunque el
 * paso traiga las dos cosas (el `!partes.includes` de `formatSwimVocab`).
 *
 * `banda` y `paracaidas` NO tienen sigla suya en el vocabulario
 * (`SWIM_VOCAB` no las traduce), así que se escriben con su nombre. Eso los
 * deja legibles pero NO cierra la ida y vuelta: el re-parseo los mandaría a la
 * nota. Es a propósito — callarlos sería decirle que el paso va sin material, y
 * eso es peor que decírselo de una forma que el parser no sepa volver a
 * comprimir. Los dos (con el pull, eran tres) no aparecen ni una vez en sus dos corpus
 * (medido el 2026-08-29), así que la elección no cuesta ninguna fila; el día
 * que aparezcan, lo que falta es la sigla en el vocabulario, no aquí.
 */
const SIGLA_MATERIAL: Record<SwimEquipment, string> = {
  palas: "PA",
  aletas: "AL",
  tabla: "TABLA",
  snorkel: "TUBO",
  pull_buoy: "BR",
  banda: "BANDA",
  paracaidas: "PARACAIDAS",
}

/** `BR PA`, `ESP`, `PN TABLA` — en su orden: modo, estilo, material. */
function formatSwimVocab(step: Step): string {
  const partes: string[] = []
  if (step.mode && SIGLA_MODO[step.mode]) partes.push(SIGLA_MODO[step.mode])
  if (step.stroke) partes.push(SIGLA_ESTILO[step.stroke])
  for (const eq of step.equipment ?? []) {
    const sigla = SIGLA_MATERIAL[eq]
    if (sigla && !partes.includes(sigla)) partes.push(sigla)
  }
  return partes.join(" ")
}

/* -------------------------------------------------------------------------- */
/* Stringify de pasos                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Todo lo que CALIFICA un paso sin ser su medida: estilo/modo/material de
 * natación y el modificador de texto libre que el parser guardó tal cual
 * («al 100%», «en llano», «cuesta 5-7%», «suaves»).
 */
function formatQualifiers(step: Step): string {
  const partes: string[] = []
  const vocab = formatSwimVocab(step)
  if (vocab) partes.push(vocab)
  if (step.target?.modifier) partes.push(step.target.modifier)
  return partes.join(" ")
}

function stringifyInterval(step: Step, discipline: DisciplineCode): string {
  if (step.note && step.distance_m === undefined && step.duration_s === undefined) {
    return step.note
  }
  let out = formatMeasure(step, discipline)
  out += formatTarget(step.target)
  const califica = formatQualifiers(step)
  if (califica) out += ` ${califica}`
  if (step.send_off_s !== undefined) {
    out += ` c/${formatSeconds(step.send_off_s)}`
  }
  if (step.note) out += ` ${step.note}`
  return out.trim()
}

/** rest como cláusula de recuperación: `r=100Z1`, `r=2'`. */
function stringifyRest(step: Step, discipline: DisciplineCode, marker: "r" | "R"): string {
  if (step.note && step.distance_m === 1 && step.duration_s === undefined) {
    // rest degradado (nota cruda)
    return `${marker}=${step.note}`
  }
  const measure = formatMeasure(step, discipline)
  const zone = formatTarget(step.target)
  /* La recuperación también se califica: él escribe `r’:la bajada`,
     `R=3’ activo`. Sin esto, un descanso «activo» y uno parado se escriben
     igual. */
  const califica = formatQualifiers(step)
  /* La nota del descanso: aquí es donde `resolverEquivalencia` deja su
     alternativa (`R’:3’ o 200Z1` — descansa tres minutos O nada 200 suaves).
     Sin escribirla, de las dos formas que él ofrece solo le vuelve una. */
  const nota = step.note ? ` ${step.note}` : ""
  return `${marker}=${measure}${zone}${califica ? ` ${califica}` : ""}${nota}`
}

/**
 * `8' progresivo PZ3 a PZ6 cuesta 5-7%` — la rampa entera.
 *
 * ── LO QUE ESCRIBÍA ANTES, Y POR QUÉ ERA OTRA PRESCRIPCIÓN ───────────────────
 *
 * Escribía `progresivo Z3 a Z6` y se dejaba fuera TRES cosas: la duración, la
 * métrica y la nota. Sus `8’ puerto progresivos PZ3 a PZ6` salían como
 * `progresivo Z3 a Z6` — sin los ocho minutos y con la potencia convertida en
 * pulso. Medido el 2026-08-29 sobre sus 59 rampas del catálogo: las 59 perdían
 * duración Y métrica, cero excepciones. `PZ3` es una zona de VATIOS y `Z3` una
 * de PULSO (ver `formatTarget`), así que eso no era un detalle de formato: le
 * enseñaba un entreno distinto del que él escribió, y esto es justo lo que lee
 * cuando el copiloto le propone una sesión.
 *
 * ── POR QUÉ LA NOTA MANDA CUANDO NOMBRA LAS DOS ZONAS ────────────────────────
 *
 * El parser deja en `note` la FRASE QUE CONSUMIÓ, no un comentario aparte. Sus
 * 59 rampas guardan cuatro formas (medidas): `cuesta 5-7%` (28), `progresivo`
 * (10), `progresivos PZ3 a PZ6` (10), `progresivo PZ5 a PZ6 cuesta 5-7%` (1) y
 * diez sin nota. Escribir la canónica MÁS la nota duplicaría la frase en las
 * dos últimas (`progresivo PZ3 a PZ6 progresivos PZ3 a PZ6`), y escribir solo
 * la nota tumbaría las 28 de `cuesta 5-7%`: `2' cuesta 5-7%` se vuelve a leer
 * como un INTERVALO y la rampa desaparece entera. De ahí la regla: si su nota
 * ya nombra las dos zonas es la frase completa y se escribe tal cual; si no, la
 * canónica lleva las zonas y su nota va detrás.
 */
function stringifyRamp(step: Step, discipline: DisciplineCode): string {
  const medida = formatMeasure(step, discipline)
  const de = formatTarget(step.ramp_from)
  const a = formatTarget(step.ramp_to)
  const canonica = de && a ? `progresivo ${de} a ${a}` : "progresivo"
  const nota = step.note?.trim()
  /* ¿Su nota YA es la frase entera? Solo si nombra las dos zonas. */
  const notaEsLaFrase = Boolean(nota && de && a && nota.includes(de) && nota.includes(a))
  /* `progresivo`/`progresivos` a secas no añade nada: la canónica ya lo dice. */
  const resto = !nota || notaEsLaFrase || /^progresivos?$/i.test(nota) ? "" : ` ${nota}`
  const cuerpo = notaEsLaFrase ? nota : `${canonica}${resto}`
  return [medida, cuerpo].filter(Boolean).join(" ")
}

/**
 * Stringify de una secuencia de steps de un mismo nivel, unidos por `+`.
 * Un `rest` que sigue inmediatamente a un `interval` dentro de un repeat se
 * fusiona como ` r=…` en lugar de generar un segmento aparte.
 */
function stringifySequence(
  steps: Step[],
  discipline: DisciplineCode,
  insideRepeat: boolean,
): string {
  const parts: string[] = []
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    if (step.type === "rest") {
      // recuperación entre series (nivel superior) → R=
      parts.push(stringifyRest(step, discipline, "R"))
      continue
    }
    parts.push(stringifyStep(step, discipline))
  }
  return parts.join(" + ")
}

function stringifyStep(step: Step, discipline: DisciplineCode): string {
  switch (step.type) {
    case "interval":
      return stringifyInterval(step, discipline)
    case "rest":
      return stringifyRest(step, discipline, "r")
    case "ramp":
      return stringifyRamp(step, discipline)
    case "repeat":
      return stringifyRepeat(step, discipline)
    default:
      return ""
  }
}

/**
 * `prog 1-N` — la progresión AUTORREGULADA, que cuelga del repeat.
 *
 * Solo se escribe si NINGÚN hijo lleva zona pegada: el parser no sabe leer
 * `8x50Z1 r=10" prog 1-4` (sale `unparsed`), mientras que `8x50 r=10" prog 1-4`
 * vuelve entero. Escribirla igualmente convertiría un entreno que hoy se lee
 * bien en uno que no se lee — un arreglo que rompe más de lo que gana.
 *
 * Cuando hay zona, la progresión se queda sin escribir: sigue siendo una
 * pérdida, pero es la que ya había, no una nueva.
 */
function formatProgression(step: Step): string {
  if (!step.progression) return ""
  const conZona = (ss: Step[]): boolean =>
    ss.some((s) => Boolean(s.target?.zone) || (s.children ? conZona(s.children) : false))
  if (conZona(step.children ?? [])) return ""
  // `entre_zonas` (dictado 2026-10-22): su forma, con el rango entre paréntesis.
  if (step.progression.kind === "entre_zonas" && step.progression.from_zone && step.progression.to_zone) {
    return ` PROG 1-${step.progression.over_reps} (${step.progression.from_zone}-${step.progression.to_zone})`
  }
  return ` prog 1-${step.progression.over_reps}`
}

function stringifyRepeat(step: Step, discipline: DisciplineCode): string {
  const reps = step.reps ?? 1
  const children = step.children ?? []
  const prog = formatProgression(step)
  /* LA EQUIVALENCIA que él ofrece. De `R’:3’ o 200Z1` el parser se queda con la
     forma que está en la unidad del trabajo y cuelga la OTRA como nota del
     repeat de más afuera (ver `resolverEquivalencia`). Sin escribirla aquí, de
     las dos maneras que él da solo le vuelve una — y son 158 peldaños suyos.
     Va al final: `2x(3x50 c/2')R=200Z1 o 3'` se vuelve a leer entera. */
  const nota = step.note ? ` ${step.note}` : ""

  // Caso colapsable: [interval, rest] → `Nx<interval> r=<rest>`
  if (
    children.length === 2 &&
    children[0].type === "interval" &&
    children[1].type === "rest"
  ) {
    const interval = stringifyInterval(children[0], discipline)
    const rest = stringifyRest(children[1], discipline, "r")
    return `${reps}x${interval} ${rest}${prog}${nota}`
  }

  // Caso simple: un único interval → `Nx<interval>`
  if (children.length === 1 && children[0].type === "interval") {
    return `${reps}x${stringifyInterval(children[0], discipline)}${prog}${nota}`
  }

  // Caso general: agrupar entre paréntesis. La recuperación entre series
  // (rest final) se saca fuera del paréntesis como `R=…`.
  let inner = children
  let trailingRest: Step | null = null
  if (inner.length > 1 && inner[inner.length - 1].type === "rest") {
    trailingRest = inner[inner.length - 1]
    inner = inner.slice(0, -1)
  }
  const body = stringifySequence(inner, discipline, true)
  let out = `${reps}x(${body})${prog}`
  if (trailingRest) {
    out += stringifyRest(trailingRest, discipline, "R")
  }
  return out + nota
}

/* -------------------------------------------------------------------------- */
/* API pública                                                                */
/* -------------------------------------------------------------------------- */

export function stringifyStructure(
  s: WorkoutStructure,
  disciplineCode: DisciplineCode,
): string {
  return stringifySequence(s.steps, disciplineCode, false)
}
