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
 * La RIQUEZA (estilo, modo, material, notas, potencia, salida cada) se mide y se
 * reporta en `razones`, pero NO dispara el bloqueo por sí sola. Perder un `note`
 * es pérdida real, pero no se expresa en un número que el entrenador pueda
 * juzgar de un vistazo, y la ruta del copiloto (que guarda estructura ensamblada
 * y cuya descripción es una stringificación) la perdería de forma sistemática:
 * bloquear ahí sería ruido constante. Lo cuantitativo es inequívoco.
 *
 * ── ESO SE PUSO A PRUEBA EL 2026-08-29, Y AGUANTÓ ─────────────────────────────
 * La sospecha era la contraria: que salir con `return null` en cuanto los cinco
 * deltas cuantitativos son cero deja pasar en silencio 111 peldaños suyos que
 * pierden una nota. Se midió a dónde van a parar esas notas, en vez de dar por
 * hecho que se evaporan, y de los 119 peldaños afectados **108 la recuperan
 * entera** en otro sitio: 133 notas en `target.modifier` —que es donde
 * `structure.ts` dice que viven «de pie» y «cuesta 5-7%»— y 70 en la capa de
 * `executionNotes`, que el camino de escritura guarda en
 * `workouts.execution_notes`. Solo 11 faltaban de verdad, y de esas 4 eran la
 * nota de una rampa, ya arreglada en `stringify.ts`.
 *
 * Es decir: bloquear por riqueza habría parado el guardado en 111 peldaños para
 * avisar de una pérdida que no existe en ~108 de ellos. Lo que sí faltaba era
 * MEDIR bien —el `modifier` no se contaba en absoluto y la potencia tampoco—,
 * y contar las notas por slot hacía que el propio aviso mintiera. Eso es lo que
 * se ha arreglado; el umbral de bloqueo se queda donde estaba, a propósito.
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
  /**
   * Pasos con `note`. **No se reporta por separado**: sus palabras cambian de
   * slot sin perderse, así que lo que se compara es `conCalificador` (nota +
   * modificador juntos). Ver el porqué ahí.
   */
  conNota: number
  /**
   * Pasos con `target.modifier` — «al 100%», «de pie», «cuesta 5-7%».
   *
   * Faltaba, y era un agujero: el guardián no medía el `modifier` EN ABSOLUTO,
   * así que perder «al 100%» de un peldaño no aparecía ni siquiera en las
   * `razones` de un guardado que ya se estaba parando por otra cosa. Son 430
   * peldaños suyos y 72 de la máquina (medido el 2026-08-29).
   */
  conModificador: number
  /**
   * Objetivos medidos en VATIOS (`metric: "power"`), contando también los dos
   * extremos de una rampa. `PZ5` es potencia y `Z5` es pulso: cambiar lo uno
   * por lo otro no encoge nada —ni metros, ni pasos, ni notas— y hasta ahora
   * pasaba entero por debajo del guardián.
   */
  conPotencia: number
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
  conModificador: 0,
  conPotencia: 0,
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
      /* El modificador y la potencia viven en los TRES objetivos que puede
         llevar un paso: el suyo y los dos extremos de una rampa. */
      for (const t of [s.target, s.ramp_from, s.ramp_to]) {
        if (t?.modifier) m.conModificador++
        if (t?.metric === "power") m.conPotencia++
      }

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
    ["conPotencia", "potencia"],
    ["conSendOff", "salidas"],
  ]
  for (const [k, etiqueta] of riqueza) {
    const d = (a[k] as number) - (b[k] as number)
    if (d > 0) razones.push(`${fmt(d)} de ${etiqueta} menos`)
  }
  /* ── SUS PALABRAS SE CUENTAN JUNTAS, ESTÉN EN EL SLOT QUE ESTÉN ────────────
   *
   * `note` y `target.modifier` son dos cajones para lo MISMO —el texto libre
   * que él escribe pegado al esfuerzo— y el parser mueve piezas de uno a otro
   * sin perder nada: `structure.ts` dice que «de pie» y «cuesta 5-7%» son
   * `modifier`, así que releer un `note:"de pie"` viejo y devolverlo como
   * `modifier:"de pie"` no es una pérdida, es ponerlo en su sitio.
   *
   * Contarlos por separado hacía que el guardián dijera «2 de notas menos» en
   * un peldaño donde no faltaba ni una palabra. Medido el 2026-08-29 sobre sus
   * 2.999 peldaños: de las 214 notas que la cuenta por-slot daba por perdidas,
   * 133 estaban en `target.modifier` y 70 más en la capa de `executionNotes`;
   * solo 11 faltaban de verdad. Un aviso que se equivoca 19 veces de cada 20
   * es un aviso que deja de leerse — y ya hay precedente en la app
   * (`ladder-curve.tsx:290`). Sumados, el mensaje solo aparece cuando de
   * verdad falta texto suyo. */
  const dCalificadores =
    a.conNota + a.conModificador - (b.conNota + b.conModificador)
  if (dCalificadores > 0) razones.push(`${fmt(dCalificadores)} de notas menos`)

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

/* -------------------------------------------------------------------------- */
/* Desfase entre lo que dice el TEXTO y lo que dice la ESTRUCTURA              */
/* -------------------------------------------------------------------------- */

/**
 * ¿Van a quedar juntos un texto y una estructura que dicen CANTIDADES DISTINTAS?
 *
 * ── POR QUÉ NO BASTA `perdidaAlGuardar` ──────────────────────────────────────
 * `perdidaAlGuardar` mide en UNA dirección (encoger) porque su pregunta es
 * "¿guardar destruye?". Aquí la pregunta es otra: "¿estas dos copias del mismo
 * entreno se contradicen?", y contradecirse es SIMÉTRICO — un texto que dice
 * `170' continuo Z2` al lado de una estructura de 85' miente igual que uno que
 * dice 85' al lado de una de 170'. Crecer también es mentir.
 *
 * ── DÓNDE SE USA ─────────────────────────────────────────────────────────────
 * En la propagación de familia (`lib/library/propagate-family.ts`): antes de
 * escribir un peldaño derivado se compara la estructura que RESPALDA el texto
 * (la del nivel ancla, de la que ese texto es la lectura) con la estructura
 * ESCALADA que se va a escribir al lado. Si difieren, ese texto ya no describe
 * ese entreno y no se puede escribir como si lo hiciera.
 *
 * ── QUÉ SE COMPARA ───────────────────────────────────────────────────────────
 * Las mismas dimensiones cuantitativas de `medirEstructura` — metros y segundos
 * de esfuerzo, series y pasos. Son las que el entrenador puede juzgar de un
 * vistazo y las únicas que la propagación puede mover (escala repeticiones,
 * distancias o duraciones; ver `resolveWithRule`). Deliberadamente NO se compara
 * la estructura objeto a objeto: Postgres reordena las claves de un `jsonb` al
 * guardarlo, así que dos estructuras idénticas vuelven de la base con las claves
 * en otro orden. Comparar medidas es inmune a eso.
 *
 * Devuelve `null` cuando las dos dicen lo mismo (o cuando no hay nada que
 * comparar). Los deltas van CON SIGNO: positivo = el texto dice MÁS.
 */
export interface DesfaseNotacion {
  /** Metros que dice el texto de más (negativo: de menos). */
  metros: number
  segundos: number
  series: number
  pasos: number
  /** Frases sueltas con su número: "el texto dice 1.500 m de más". */
  razones: string[]
  /**
   * La frase para el entrenador, con las dos cifras enfrentadas. Ejemplo real
   * del catálogo: "Tu texto dice 2 h 50 min y la estructura, 1 h 25 min."
   */
  resumen: string
  /** Medida de la estructura que respalda el texto. */
  texto: MedidaEstructura
  /** Medida de la estructura que se va a escribir al lado. */
  estructura: MedidaEstructura
}

export function desfaseNotacion(
  respaldoDelTexto: WorkoutStructure | null | undefined,
  estructuraQueSeEscribe: WorkoutStructure | null | undefined,
): DesfaseNotacion | null {
  const t = medirEstructura(respaldoDelTexto)
  const e = medirEstructura(estructuraQueSeEscribe)

  const dMetros = Math.abs(t.metros - e.metros) > EPS ? t.metros - e.metros : 0
  const dSegundos = Math.abs(t.segundos - e.segundos) > EPS ? t.segundos - e.segundos : 0
  const dSeries = t.series - e.series
  const dPasos = t.pasos - e.pasos

  if (dMetros === 0 && dSegundos === 0 && dSeries === 0 && dPasos === 0) return null

  const razones: string[] = []
  const sentido = (d: number) => (d > 0 ? "de más" : "de menos")
  if (dMetros !== 0) razones.push(`el texto dice ${fmt(Math.abs(dMetros))} m ${sentido(dMetros)}`)
  if (dSegundos !== 0)
    razones.push(`el texto dice ${fmtSegundos(Math.abs(dSegundos))} ${sentido(dSegundos)}`)
  if (dSeries !== 0) {
    const n = Math.abs(dSeries)
    razones.push(`el texto dice ${fmt(n)} ${n === 1 ? "serie" : "series"} ${sentido(dSeries)}`)
  }
  if (dPasos !== 0) {
    const n = Math.abs(dPasos)
    razones.push(`el texto dice ${fmt(n)} ${n === 1 ? "paso" : "pasos"} ${sentido(dPasos)}`)
  }

  // El resumen enfrenta las DOS cifras en la magnitud que más dice — "dice 3.000
  // m y la estructura 1.500 m" es accionable; "hay un desfase" no lo es.
  const [suyo, nuestro] =
    dMetros !== 0
      ? [`${fmt(t.metros)} m`, `${fmt(e.metros)} m`]
      : dSegundos !== 0
        ? [fmtSegundos(t.segundos), fmtSegundos(e.segundos)]
        : dSeries !== 0
          ? [
              `${fmt(t.series)} ${t.series === 1 ? "serie" : "series"}`,
              `${fmt(e.series)} ${e.series === 1 ? "serie" : "series"}`,
            ]
          : [
              `${fmt(t.pasos)} ${t.pasos === 1 ? "paso" : "pasos"}`,
              `${fmt(e.pasos)} ${e.pasos === 1 ? "paso" : "pasos"}`,
            ]

  return {
    metros: dMetros,
    segundos: dSegundos,
    series: dSeries,
    pasos: dPasos,
    razones,
    resumen: `Tu texto dice ${suyo} y la estructura, ${nuestro}.`,
    texto: t,
    estructura: e,
  }
}

/* -------------------------------------------------------------------------- */
/* Igualdad estructural estable                                                */
/* -------------------------------------------------------------------------- */

/**
 * `JSON.stringify` con las claves ORDENADAS y las `undefined` fuera.
 *
 * Hace falta porque Postgres devuelve el `jsonb` con SU orden de claves, que no
 * es el que escribió el parser: comparar con `JSON.stringify` a secas dice que
 * TODAS las filas del catálogo han cambiado (medido: 3.416 de 3.416) cuando en
 * realidad no ha cambiado ninguna. Y las claves con valor `undefined` se
 * ignoran igual que hace `JSON.stringify`, porque nunca llegan a la columna.
 *
 * Es la misma función que ya vivía suelta en
 * `scripts/reparse-workout-structures.ts`; se sube aquí para que el camino de
 * ESCRITURA use exactamente la misma vara que el script de re-parseo, en vez de
 * dos copias que puedan divergir.
 */
function serializarEstable(value: unknown): string {
  if (value === undefined) return "undefined"
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  if (Array.isArray(value)) return `[${value.map(serializarEstable).join(",")}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${serializarEstable(obj[k])}`)
    .join(",")}}`
}

/**
 * ¿Son estas dos estructuras LA MISMA, con independencia del orden de claves?
 *
 * `false` significa "el re-parseo ha producido algo distinto de lo guardado" —
 * ni mejor ni peor, distinto. Quién decide qué hacer con eso es el camino de
 * escritura (ver `catalog-cell-core.ts`: si el TEXTO no ha cambiado, manda la
 * guardada).
 */
export function mismaEstructura(
  a: WorkoutStructure | null | undefined,
  b: WorkoutStructure | null | undefined,
): boolean {
  return serializarEstable(a ?? null) === serializarEstable(b ?? null)
}
