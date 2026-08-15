/**
 * ¿Guardar esta estructura DESTRUIRÍA lo que ya había guardado?
 *
 * Módulo PURO (sin supabase, sin "use server", sin I/O): compara dos
 * `WorkoutStructure` y dice cuánto contenido se pierde al pasar de la primera a
 * la segunda. Lo usa el camino común de escritura del catálogo
 * (`lib/library/catalog-cell-core.ts`) para no sobreescribir en silencio.
 *
 * ── POR QUÉ EXISTE ────────────────────────────────────────────────────────────
 * Guardar una celda del catálogo RE-PARSEA su texto y escribe el resultado
 * encima de la `structure` que ya estaba. Eso está bien cuando el parser lee el
 * texto entero; es una mina cuando no. El 2026-08-14 se vio disparada por
 * primera vez: siete filas de nado tenían la estructura guardada ENTERA (10.950
 * m) y el parser solo leía 4.350. Abrir y guardar cualquiera de las siete
 * habría borrado 6.600 metros sin un solo aviso. El parser se arregló ese
 * mismo día, pero la mina no estaba en el parser: está en el camino de
 * escritura, que asume que re-parsear nunca empeora. Con una cobertura del
 * parser sobre el nado del 53,1%, esa asunción es falsa por construcción.
 *
 * ── QUÉ CUENTA COMO PÉRDIDA ───────────────────────────────────────────────────
 * Solo las dimensiones CUANTITATIVAS, las que se pueden poner delante del
 * entrenador como un número accionable:
 *
 *   metros / segundos de TRABAJO   — el volumen que el atleta hace
 *   series                         — repeticiones efectivas de esfuerzo
 *   pasos                          — nodos de esfuerzo del árbol
 *   descansos                      — nodos de descanso del árbol
 *
 * Los metros y segundos se miden SOLO sobre esfuerzo (`interval` + `ramp`), no
 * sobre los `rest`. Es deliberado: hasta hace poco el parser metía
 * `distance_m: 1` de relleno en los descansos abiertos (ver el comentario de
 * `rest` en structure.ts), así que contar la distancia de descanso haría saltar
 * la alarma por 1-5 metros de residuo en filas que no pierden nada.
 *
 * La RIQUEZA (estilo, modo, material, nota, salida cada) se mide y se reporta
 * en `razones`, pero NO dispara el bloqueo por sí sola. Perder un `note` es
 * pérdida real, pero no se expresa en un número que el entrenador pueda juzgar
 * de un vistazo, y la ruta del copiloto (que guarda estructura ensamblada y
 * cuya descripción es una stringificación) la perdería de forma sistemática:
 * bloquear ahí sería ruido constante. Lo cuantitativo es inequívoco.
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure"

/* -------------------------------------------------------------------------- */
/* Medida de una estructura                                                    */
/* -------------------------------------------------------------------------- */

export interface MedidaEstructura {
  /** Metros de ESFUERZO (interval + ramp), con las repeticiones ya aplicadas. */
  metros: number
  /** Segundos de ESFUERZO (interval + ramp), con las repeticiones aplicadas. */
  segundos: number
  /** Repeticiones efectivas de esfuerzo (lo que el entrenador llama "series"). */
  series: number
  /** Nodos hoja de esfuerzo del árbol (sin multiplicar por reps). */
  pasos: number
  /** Nodos de descanso del árbol. */
  descansos: number
  /* Riqueza — informativa, no bloquea. */
  conZona: number
  conEstilo: number
  conModo: number
  conMaterial: number
  conNota: number
  conSendOff: number
}

const MEDIDA_VACIA: MedidaEstructura = {
  metros: 0,
  segundos: 0,
  series: 0,
  pasos: 0,
  descansos: 0,
  conZona: 0,
  conEstilo: 0,
  conModo: 0,
  conMaterial: 0,
  conNota: 0,
  conSendOff: 0,
}

/**
 * Mide una estructura. `null`/vacía mide cero en todo — que es exactamente lo
 * que hace falta: si la nueva es `null`, la pérdida es TODO lo que había.
 */
export function medirEstructura(
  st: WorkoutStructure | null | undefined,
): MedidaEstructura {
  const m: MedidaEstructura = { ...MEDIDA_VACIA }
  if (!st || !Array.isArray(st.steps)) return m

  const visit = (steps: Step[], mult: number) => {
    for (const s of steps) {
      if (s.target?.zone) m.conZona++
      if (s.stroke) m.conEstilo++
      if (s.mode) m.conModo++
      if (s.equipment?.length) m.conMaterial++
      if (s.note) m.conNota++
      if (s.send_off_s !== undefined) m.conSendOff++

      switch (s.type) {
        case "repeat":
          if (s.children) visit(s.children, mult * (s.reps ?? 1))
          break
        case "interval":
        case "ramp":
          m.pasos++
          m.series += mult
          if (s.distance_m !== undefined) m.metros += s.distance_m * mult
          if (s.duration_s !== undefined) m.segundos += s.duration_s * mult
          break
        case "rest":
          m.descansos++
          break
      }
    }
  }
  visit(st.steps, 1)
  return m
}

/* -------------------------------------------------------------------------- */
/* Pérdida al guardar                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Tolerancia en metros/segundos. Los dos son enteros en la práctica; medio
 * punto absorbe el ruido de coma flotante de multiplicar por repeticiones sin
 * dejar pasar ninguna pérdida real (la más pequeña que existe es 1).
 */
const EPS = 0.5

export interface PerdidaEstructura {
  /** Metros de esfuerzo que desaparecen (0 si no se pierden metros). */
  metros: number
  segundos: number
  series: number
  pasos: number
  descansos: number
  /** Frases sueltas, cada una con su número: "6.600 m menos". */
  razones: string[]
  /**
   * La frase para el entrenador, ya con el número delante. Ejemplo real:
   * "Se perderían 6.600 m de entreno y 12 pasos."
   */
  resumen: string
  antes: MedidaEstructura
  despues: MedidaEstructura
}

/**
 * Miles con punto, a mano. NO `toLocaleString("es-ES")`: depende de los datos
 * de ICU del runtime y en el entorno de tests devuelve "6600" en vez de
 * "6.600" — un mensaje que dice el número mal es peor que uno que no lo dice.
 */
function fmt(n: number): string {
  const v = Math.round(n)
  return String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ".").replace(/^/, v < 0 ? "-" : "")
}

/** "1.234 m", "2 h 5 min" — la unidad en la que el entrenador piensa. */
function fmtSegundos(s: number): string {
  const t = Math.round(s)
  if (t < 60) return `${t} s`
  const min = Math.round(t / 60)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r === 0 ? `${h} h` : `${h} h ${r} min`
}

/**
 * ¿Pasar de `antes` a `despues` PIERDE contenido?
 *
 * Devuelve `null` cuando no se pierde nada (o cuando no había nada que perder:
 * una celda nueva). Devuelve el desglose —con el número— cuando sí.
 *
 * La comparación es INDEPENDIENTE de si el texto cambió. Es a propósito, y es
 * la diferencia con el guardarraíl anterior (`reparseoDestruyeMedida`, que solo
 * miraba cuando el texto era idéntico): la mina de las siete filas de nado se
 * dispara igual si el entrenador toca una coma, porque lo que colapsa no es su
 * edición sino lo que el parser sabe leer. Quién manda cuando hay pérdida es
 * una decisión del llamante, no de esta función: aquí solo se mide.
 */
export function perdidaAlGuardar(
  antes: WorkoutStructure | null | undefined,
  despues: WorkoutStructure | null | undefined,
): PerdidaEstructura | null {
  const a = medirEstructura(antes)
  const b = medirEstructura(despues)

  const dMetros = a.metros - b.metros > EPS ? a.metros - b.metros : 0
  const dSegundos = a.segundos - b.segundos > EPS ? a.segundos - b.segundos : 0
  const dSeries = Math.max(0, a.series - b.series)
  const dPasos = Math.max(0, a.pasos - b.pasos)
  const dDescansos = Math.max(0, a.descansos - b.descansos)

  if (
    dMetros === 0 &&
    dSegundos === 0 &&
    dSeries === 0 &&
    dPasos === 0 &&
    dDescansos === 0
  ) {
    return null
  }

  const razones: string[] = []
  if (dMetros > 0) razones.push(`${fmt(dMetros)} m menos`)
  if (dSegundos > 0) razones.push(`${fmtSegundos(dSegundos)} menos`)
  if (dSeries > 0) razones.push(`${fmt(dSeries)} ${dSeries === 1 ? "serie" : "series"} menos`)
  if (dPasos > 0) razones.push(`${fmt(dPasos)} ${dPasos === 1 ? "paso" : "pasos"} menos`)
  if (dDescansos > 0)
    razones.push(`${fmt(dDescansos)} ${dDescansos === 1 ? "descanso" : "descansos"} menos`)

  // La riqueza no bloquea, pero si se pierde el entrenador debe verlo.
  const riqueza: Array<[keyof MedidaEstructura, string]> = [
    ["conZona", "zona"],
    ["conEstilo", "estilo"],
    ["conModo", "modo"],
    ["conMaterial", "material"],
    ["conNota", "notas"],
    ["conSendOff", "salidas"],
  ]
  for (const [k, etiqueta] of riqueza) {
    const d = (a[k] as number) - (b[k] as number)
    if (d > 0) razones.push(`${fmt(d)} de ${etiqueta} menos`)
  }

  // El resumen lidera con la magnitud que más dice: metros si los hay, si no
  // tiempo, si no la estructura. "Puede perderse información" no es accionable.
  const cabeza =
    dMetros > 0
      ? `${fmt(dMetros)} m de entreno`
      : dSegundos > 0
        ? `${fmtSegundos(dSegundos)} de entreno`
        : dSeries > 0
          ? `${fmt(dSeries)} ${dSeries === 1 ? "serie" : "series"}`
          : `${fmt(dPasos + dDescansos)} ${dPasos + dDescansos === 1 ? "paso" : "pasos"}`
  const resto = razones.filter((r) => !r.startsWith(cabeza.split(" ")[0] ?? ""))
  const resumen =
    resto.length > 0
      ? `Se perderían ${cabeza} (${resto.join(", ")}).`
      : `Se perderían ${cabeza}.`

  return {
    metros: dMetros,
    segundos: dSegundos,
    series: dSeries,
    pasos: dPasos,
    descansos: dDescansos,
    razones,
    resumen,
    antes: a,
    despues: b,
  }
}
