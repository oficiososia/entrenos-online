/**
 * Splits a Markdown document into semantic chunks for RAG indexing.
 * Splits on H2 (##) and H3 (###) headings, preserving the heading as context.
 * Chunks are approximately 600-800 tokens (estimated as ~4 chars/token).
 */

export interface DocumentChunk {
  content: string
  heading: string | null
  chunkIndex: number
}

const MAX_CHUNK_CHARS = 2400 // ~600 tokens at 4 chars/token
const OVERLAP_CHARS = 200   // ~50 tokens overlap

/**
 * Límite duro por chunk para documentos largos/libros. Más generoso que el
 * editor corto (2400) porque un capítulo de libro tiene secciones densas: un
 * chunk demasiado fino pierde contexto y dispara el nº de embeddings. ~750
 * tokens a 4 chars/token deja margen holgado bajo el límite de 8191 tokens del
 * modelo text-embedding-3-small. */
const BOOK_MAX_CHUNK_CHARS = 3000
const BOOK_OVERLAP_CHARS = 250

/**
 * Split markdown into chunks by H2/H3 sections.
 */
export function chunkMarkdown(markdown: string): DocumentChunk[] {
  const lines = markdown.split('\n')
  const sections: { heading: string | null; content: string }[] = []

  let currentHeading: string | null = null
  let currentLines: string[] = []

  for (const line of lines) {
    const h2Match = line.match(/^##\s+(.+)/)
    const h3Match = line.match(/^###\s+(.+)/)

    if (h2Match || h3Match) {
      if (currentLines.length > 0) {
        sections.push({
          heading: currentHeading,
          content: currentLines.join('\n').trim(),
        })
      }
      currentHeading = (h2Match ?? h3Match)![1]
      currentLines = []
    } else {
      currentLines.push(line)
    }
  }

  // Push the last section
  if (currentLines.length > 0) {
    sections.push({
      heading: currentHeading,
      content: currentLines.join('\n').trim(),
    })
  }

  // Split oversized sections and build final chunks
  const chunks: DocumentChunk[] = []
  let chunkIndex = 0

  for (const section of sections) {
    if (!section.content || section.content.length < 50) continue

    if (section.content.length <= MAX_CHUNK_CHARS) {
      chunks.push({
        content: section.heading
          ? `${section.heading}\n\n${section.content}`
          : section.content,
        heading: section.heading,
        chunkIndex: chunkIndex++,
      })
    } else {
      // Split large section into sub-chunks with overlap
      let start = 0
      while (start < section.content.length) {
        const end = Math.min(start + MAX_CHUNK_CHARS, section.content.length)
        const chunkContent = section.content.slice(start, end)
        chunks.push({
          content: section.heading
            ? `${section.heading}\n\n${chunkContent}`
            : chunkContent,
          heading: section.heading,
          chunkIndex: chunkIndex++,
        })
        if (end >= section.content.length) break
        start = end - OVERLAP_CHARS
      }
    }
  }

  return chunks
}

/**
 * Trocea un documento LARGO (un libro o capítulo completo) en chunks robustos
 * para indexación RAG.
 *
 * A diferencia de {@link chunkMarkdown} (pensado para notas cortas del editor),
 * aquí:
 *  - Se respeta la jerarquía de encabezados H1/H2/H3. El `heading` de cada
 *    chunk acumula la ruta ("Capítulo 3 › Umbral › Test de 30'") para que las
 *    citas y anclas conserven el contexto del libro, no solo el subtítulo local.
 *  - Las secciones muy largas se subdividen por tamaño con un solape pequeño,
 *    intentando cortar en frontera de párrafo (doble salto de línea) para no
 *    partir frases por la mitad.
 *  - Se ignoran secciones triviales (< 50 chars) para no generar ruido.
 *
 * El texto de cada chunk arranca con el heading acumulado (igual que
 * `chunkMarkdown`), de modo que el pipeline de embeddings y las citas siguen
 * funcionando sin cambios.
 */
export function chunkLongDocument(
  markdown: string,
  opts: { maxChars?: number; overlapChars?: number } = {},
): DocumentChunk[] {
  const maxChars = opts.maxChars ?? BOOK_MAX_CHUNK_CHARS
  const overlapChars = opts.overlapChars ?? BOOK_OVERLAP_CHARS

  const lines = markdown.split('\n')
  const sections: { heading: string | null; content: string }[] = []

  // Ruta de encabezados activa por nivel (índice 0=H1, 1=H2, 2=H3).
  const headingStack: (string | null)[] = [null, null, null]
  let currentLines: string[] = []

  const composeHeading = (): string | null => {
    const parts = headingStack.filter((h): h is string => Boolean(h))
    return parts.length > 0 ? parts.join(' › ') : null
  }

  let activeHeading = composeHeading()

  const flush = () => {
    if (currentLines.length > 0) {
      sections.push({
        heading: activeHeading,
        content: currentLines.join('\n').trim(),
      })
      currentLines = []
    }
  }

  for (const line of lines) {
    const h1Match = line.match(/^#\s+(.+)/)
    const h2Match = line.match(/^##\s+(.+)/)
    const h3Match = line.match(/^###\s+(.+)/)

    if (h1Match || h2Match || h3Match) {
      flush()
      if (h1Match) {
        headingStack[0] = h1Match[1].trim()
        headingStack[1] = null
        headingStack[2] = null
      } else if (h2Match) {
        headingStack[1] = h2Match[1].trim()
        headingStack[2] = null
      } else if (h3Match) {
        headingStack[2] = h3Match[1].trim()
      }
      activeHeading = composeHeading()
    } else {
      currentLines.push(line)
    }
  }
  flush()

  const chunks: DocumentChunk[] = []
  let chunkIndex = 0

  const push = (heading: string | null, body: string) => {
    chunks.push({
      content: heading ? `${heading}\n\n${body}` : body,
      heading,
      chunkIndex: chunkIndex++,
    })
  }

  for (const section of sections) {
    if (!section.content || section.content.length < 50) continue

    if (section.content.length <= maxChars) {
      push(section.heading, section.content)
      continue
    }

    // Sección larga: subdividir por tamaño, cortando en frontera de párrafo
    // cuando sea posible para no partir frases.
    let start = 0
    while (start < section.content.length) {
      let end = Math.min(start + maxChars, section.content.length)

      if (end < section.content.length) {
        // Busca el último doble salto de línea dentro de la ventana (frontera
        // de párrafo). Solo lo usa si cae en la segunda mitad del chunk, para
        // no producir trozos demasiado pequeños.
        const window = section.content.slice(start, end)
        const paraBreak = window.lastIndexOf('\n\n')
        if (paraBreak > maxChars / 2) {
          end = start + paraBreak
        }
      }

      const body = section.content.slice(start, end).trim()
      if (body.length >= 50) push(section.heading, body)

      if (end >= section.content.length) break
      start = Math.max(end - overlapChars, start + 1)
    }
  }

  return chunks
}

/* -------------------------------------------------------------------------- */
/* Modo 3: texto normativo (reglamentos)                                      */
/* -------------------------------------------------------------------------- */

/**
 * Línea máxima (tras el número) que se acepta como TÍTULO de capítulo/artículo
 * en vez de como arranque de prosa normativa. Calibrado contra el reglamento
 * REAL de la FETRI (edición 2026, estructura mirada página a página antes de
 * escribir este código): sus títulos de capítulo/artículo miden 10-30
 * caracteres ("DEPORTISTAS", "RESPONSABILIDAD GENERAL", "APOYOS O AYUDAS
 * EXTERNAS"). 90 da margen holgado sin colar una frase normativa completa
 * como si fuera un título.
 */
const MAX_TITLE_CHARS = 90

/**
 * Numeración desnuda de capítulo/artículo, con TÍTULO en la misma línea.
 * Contrastado contra los DOS reglamentos reales de esta ingesta y NO son
 * iguales:
 *  - FETRI 2026: capítulo "2. CONDUCTA DE LOS DEPORTISTAS", artículo
 *    "2.1. DEPORTISTAS" — punto SIEMPRE tras el último grupo numérico.
 *  - World Triathlon 2026: capítulo "1. INTRODUCTION" (con punto, igual que
 *    FETRI) pero artículo "1.1 Purpose:" — SIN punto tras "1.1", solo espacio.
 * Por eso el punto es OPCIONAL en la regex (grupo 2) y `matchNormativeHeading`
 * decide según si apareció o no — ver el comentario de allí sobre por qué eso
 * no reabre el falso positivo del número decimal de prosa.
 *
 * `^\s*` (no `^`) porque la sangría es INCONSISTENTE dentro del propio
 * documento: en la FETRI, "2.1. DEPORTISTAS" sale sangrado 3 espacios pero
 * "2.3. APOYOS O AYUDAS EXTERNAS" sale sin sangrar — verificado línea a línea
 * en el fichero real, no asumido.
 *
 * SIN ancla `$` al final a propósito: `.` ya excluye los terminadores de línea
 * (\r incluido), así que un `$` aquí exige que no quede un "\r" colgando tras
 * el título — y un documento con saltos de línea CRLF (frecuente al pegar
 * texto copiado en Windows, o al convertir un PDF con alguna herramienta)
 * dejaría exactamente eso tras el `.split('\n')` de más abajo. Sin la ancla,
 * el "\r" simplemente queda fuera de la captura (el match no lo necesita) en
 * vez de romper el reconocimiento de la cabecera entera.
 */
const BARE_NUMBER_RE = /^[ \t]*(\d{1,3}(?:\.\d{1,3}){0,4})(\.)?[ \t]+(\S.*)/

/**
 * Forma con palabra explícita: "Artículo 5", "Art. 5.3", "ARTÍCULO 16.6". La
 * inicial en MAYÚSCULA es a propósito: el propio reglamento de la FETRI usa
 * la minúscula para las REMISIONES dentro de la prosa ("tal y como se detalla
 * en el artículo 16.6 del presente reglamento", "recogido en el apartado 1.5
 * del…" — ambas formas verificadas en el texto real) — exigir mayúscula
 * separa la cabecera real de la cita de pasada. `^\s*` y sin ancla `$` por
 * los mismos motivos que {@link BARE_NUMBER_RE}.
 */
const EXPLICIT_ARTICLE_RE =
  /^[ \t]*(Art[ií]culo|ART[IÍ]CULO|Art\.|ART\.)\s+(\d{1,3}(?:\.\d{1,3})*)\.?\s*[-–—]?\s*(.*)/

interface NormativeHeadingMatch {
  /** Profundidad: 1 = capítulo, 2 = artículo, 3+ = sub-artículo anidado. */
  depth: number
  /** Cabecera tal como viaja en `heading` ("2.1. DEPORTISTAS" o "Artículo 5"). */
  label: string
  /** Si la propia línea ya traía el arranque del cuerpo ("Artículo 5.- Texto…"), va aquí. */
  inlineBody: string | null
}

/**
 * Filtro anti LISTA-NUMERADA — descubierto ingiriendo los dos reglamentos
 * REALES, con datos, no por sospecha: "empieza en mayúscula" (el filtro
 * anterior) NO basta para distinguir un título real de una fila de tabla,
 * porque una frase gramatical con mayúscula inicial cuela igual de fácil que
 * un título ("2. If the race has to stop no matter where the teams are…" es
 * la entrada 2 de una lista de condiciones, no un capítulo). Verificado que
 * ambos reglamentos tienen DECENAS de listas numeradas con esta forma exacta
 * (número + punto o espacio + texto, precedidas de línea en blanco porque el
 * `-layout` de pdftotext las separa cuando la tabla se estrecha a una sola
 * columna): tabla de premios de World Triathlon ("9.   2.30%"), su tabla de
 * sanciones ("82. Blocking in a draft-legal Age-Group - Time penalty"), su
 * lista de países ("8   BEL, BRA, CHN…") y el propio ANEXO 2 de la FETRI
 * ("48. Acortar el recorrido en una competición", "140. Abandono de material
 * en el recorrido… Descalificación") — esta última es, con ironía, la tabla
 * de SANCIONES que da sentido a todo el encargo: sin este filtro quedaba
 * hecha trizas en capítulos fantasma de una fila cada uno.
 *
 * Dos reglas, una por variante de {@link BARE_NUMBER_RE} (con o sin punto
 * tras el número), calibradas contra los títulos reales de los DOS
 * reglamentos y no contra un caso suelto:
 *  - CON punto (FETRI a cualquier profundidad; capítulos de World Triathlon):
 *    el título real va SIEMPRE en mayúsculas. Umbral 0,85 (no 1,00) porque
 *    "REUNIONES TÉCNICAS y/o CONTROL DE FIRMAS" — título real de la FETRI —
 *    lleva la conjunción "y/o" en minúscula (ratio 0,94) y sería un falso
 *    rechazo con un 1,00 exigente. Las filas de tabla verificadas caen muy
 *    por debajo (≤0,15): son prosa u oraciones normales, no títulos.
 *    Exige además ALGUNA letra: "2.30%" no tiene ninguna, y sin este mínimo
 *    un ratio sobre cero letras es indefinido (0/0).
 *  - SIN punto (World Triathlon: "1.1 Purpose:"): las 217 entradas reales del
 *    índice de World Triathlon terminan TODAS en dos puntos, sin una sola
 *    excepción — la señal fiable no es la mayúscula inicial (que una frase
 *    con gramática correcta cumple igual) sino ese ":" final, que ninguna
 *    fila de lista o tabla de las verificadas lleva.
 */
function isPlausibleNormativeTitle(hasDot: boolean, title: string): boolean {
  if (!hasDot) return /:\s*$/.test(title)

  const letters = title.match(/\p{L}/gu) ?? []
  if (letters.length === 0) return false
  const upperLetters = letters.filter((ch) => ch === ch.toUpperCase() && ch !== ch.toLowerCase())
  return upperLetters.length / letters.length >= 0.85
}

/**
 * Reconoce si `line` abre un capítulo/artículo normativo. Devuelve `null` si
 * no lo es — incluida la línea rechazada por parecer más una frase de prosa
 * que un título (ver {@link MAX_TITLE_CHARS}) o más una fila de lista/tabla
 * numerada que un título real (ver {@link isPlausibleNormativeTitle}).
 */
function matchNormativeHeading(line: string): NormativeHeadingMatch | null {
  const bare = line.match(BARE_NUMBER_RE)
  if (bare) {
    const [, number, dot, rest] = bare
    const depth = number.split('.').length
    const trimmedRest = rest.trim()
    // Remanente demasiado largo para ser un título → casi seguro es una frase
    // normativa que arranca por un número decimal, no una cabecera real. Se
    // rechaza el match ENTERO (la línea cae a prosa normal de la sección
    // abierta), no solo el título — para las DOS variantes (con y sin punto).
    if (trimmedRest.length > MAX_TITLE_CHARS) return null
    if (!isPlausibleNormativeTitle(Boolean(dot), trimmedRest)) return null
    return {
      depth,
      label: trimmedRest ? `${number}. ${trimmedRest}` : `${number}.`,
      inlineBody: null,
    }
  }

  const explicit = line.match(EXPLICIT_ARTICLE_RE)
  if (explicit) {
    const [, , number, rest] = explicit
    const depth = number.split('.').length
    const trimmedRest = rest.trim()
    // A diferencia de la forma desnuda, aquí NUNCA se rechaza el match: la
    // palabra "Artículo" ya es una señal fuerte por sí sola. Si el remanente
    // es corto se trata como título en línea ("Artículo 5. Ámbito"); si es
    // largo es el arranque del propio cuerpo ("Artículo 5.- Los deportistas
    // que…", estilo estatuto sin título separado) y viaja como `inlineBody`.
    if (!trimmedRest) return { depth, label: `Artículo ${number}`, inlineBody: null }
    if (trimmedRest.length <= MAX_TITLE_CHARS) {
      return { depth, label: `Artículo ${number}. ${trimmedRest}`, inlineBody: null }
    }
    return { depth, label: `Artículo ${number}`, inlineBody: trimmedRest }
  }

  return null
}

function isBlankLine(line: string): boolean {
  return line.trim().length === 0
}

/**
 * Arranque de apartado con letra o número + paréntesis dentro de un párrafo:
 * "a) " (FETRI) o "a.) " (World Triathlon — punto antes del paréntesis,
 * verificado en el texto real: 218 apariciones de "a.)" solo en ese
 * documento). El punto es opcional para cubrir las dos formas. Frontera de
 * corte PREFERIDA al partir un artículo largo (ver
 * {@link findNormativeCutPoint}) — se resetea `lastIndex` en cada uso porque
 * es una regex global reutilizada entre llamadas.
 */
const LIST_ITEM_LINE_RE = /\n[ \t]*(?:[a-zA-Z]|[0-9]{1,2})\.?\)[ \t]/g

/**
 * Punto de corte preferido al partir una sección normativa que excede
 * `maxChars`. Además de la frontera de párrafo ("\n\n", igual que
 * {@link chunkLongDocument}), busca el último arranque de apartado con letra
 * o número ("a) ", "12) ") dentro de la ventana: el reglamento real de la
 * FETRI mete diecinueve apartados a).. s) en un solo artículo (2.2), y cortar
 * a media frase de un apartado deja un fragmento huérfano sin sentido propio.
 *
 * Se queda con el candidato (frontera de párrafo o de apartado) que caiga MÁS
 * TARDE dentro de la ventana aceptable — más contenido por chunk sin pasarse
 * del tope. Devuelve -1 si ninguno cae en la mitad final de la ventana; el
 * llamador corta entonces en seco, igual que chunkLongDocument (caso límite:
 * puede partir una frase).
 */
function findNormativeCutPoint(window: string, maxChars: number): number {
  const minAcceptable = maxChars / 2

  let bestListCut = -1
  LIST_ITEM_LINE_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = LIST_ITEM_LINE_RE.exec(window))) {
    bestListCut = m.index
  }

  const paraBreak = window.lastIndexOf('\n\n')

  return Math.max(
    bestListCut > minAcceptable ? bestListCut : -1,
    paraBreak > minAcceptable ? paraBreak : -1,
  )
}

/**
 * Trocea TEXTO NORMATIVO (reglamentos, estatutos) por número de capítulo/
 * artículo en vez de por encabezados Markdown. Motivación: un PDF de
 * reglamento convertido no pone cada artículo como encabezado `#`/`##`/`###`
 * — capítulos y artículos son párrafos numerados ("2. CONDUCTA DE LOS
 * DEPORTISTAS", "2.1. DEPORTISTAS") o, en otros reglamentos, van con la
 * palabra explícita ("Artículo 5", "Art. 5.3"). Tercer modo INDEPENDIENTE
 * junto a {@link chunkMarkdown} y {@link chunkLongDocument} — no un parche
 * dentro de ellos: mezclar los tres tipos de documento en un único detector
 * arriesgaba el troceo de los 16 documentos ya ingeridos (metodología en
 * Markdown, que SÍ usa encabezados de verdad).
 *
 * Calibrado contra el reglamento real de la FETRI (edición 2026): capítulo =
 * "N." + TÍTULO, artículo = "N.M." + TÍTULO, ambos en mayúsculas y sin marca
 * Markdown. El contenido que de verdad se pregunta ("no obtener ventaja de un
 * vehículo externo") vive en apartados con letra (a, b, c…) DENTRO del
 * artículo, no en el título del artículo — pero el ancla de la cita se queda
 * en el ARTÍCULO (heading = capítulo › artículo), sin bajar al apartado, por
 * dos motivos:
 *   1. El propio reglamento, cuando se remite a sí mismo, cita SIEMPRE a
 *      nivel de artículo ("como se detalla en el artículo 2.3", "el artículo
 *      16.6 del presente reglamento") — nunca a un apartado con letra. Anclar
 *      más abajo inventaría una granularidad de cita que el documento no usa.
 *   2. Las anclas de cita son de encabezado (`headingToAnchor` sobre
 *      `chunk.heading`) y la página de lectura solo inyecta `id` en h1/h2/h3
 *      (`app/(app)/knowledge/[id]/page.tsx`) — anclar por apartado exigiría
 *      tocar ese pipeline de render, fuera del alcance de este encargo.
 * Para no perder precisión con esta decisión, el partido de artículos largos
 * SÍ prefiere cortar entre apartados (ver {@link findNormativeCutPoint}) en
 * vez de a media frase, aunque el ancla se quede en el artículo.
 *
 * DESCARTE DE SECCIONES CORTAS — la razón de ser de este modo: chunkMarkdown
 * y chunkLongDocument descartan toda sección de menos de 50 caracteres. En
 * prosa de metodología eso quita ruido; en un reglamento BORRA ARTÍCULOS
 * ENTEROS, porque los artículos cortos son habituales y son justo los que se
 * preguntan (un artículo de una frase sigue siendo citable). Aquí NO hay
 * umbral de longitud: solo se descarta una sección genuinamente VACÍA (0
 * caracteres tras trim — dos cabeceras seguidas sin cuerpo entre medias, p.
 * ej. un capítulo sin texto propio antes de su primer artículo), y ese
 * descarte se REGISTRA con `console.warn` — nunca desaparece en silencio,
 * mismo criterio que `lib/knowledge/search.ts` ("dejamos rastro con un
 * warning… nunca en silencio total").
 *
 * Ambas formas de cabecera exigen venir precedidas de línea en blanco (o ser
 * la primera línea del texto): sin ese anclaje, cualquier número decimal que
 * el ajuste de línea de un PDF deje al principio de un renglón ("3.8 km…")
 * sería indistinguible de un artículo. Ver también MAX_TITLE_CHARS: un
 * remanente de línea demasiado largo tras el número se rechaza como cabecera.
 *
 * Riesgo conocido y no resuelto aquí: sin el documento REAL convertido a
 * texto no hay forma de verificar que el conversor PDF→texto respete el
 * "precedida de línea en blanco" en el 100% de los casos (puede pegar una
 * cabecera al final del párrafo anterior). Si al ingerir el reglamento real
 * aparecen artículos que no se detectan por esto, es la primera hipótesis a
 * revisar — no una señal de que el modo esté mal diseñado.
 */
export function chunkNormativeText(
  text: string,
  opts: { maxChars?: number; overlapChars?: number } = {},
): DocumentChunk[] {
  const maxChars = opts.maxChars ?? BOOK_MAX_CHUNK_CHARS
  const overlapChars = opts.overlapChars ?? BOOK_OVERLAP_CHARS

  const lines = text.split('\n')
  const sections: { heading: string | null; content: string }[] = []

  // Pila de cabeceras activas por PROFUNDIDAD (índice 0 = capítulo, 1 =
  // artículo, 2+ = sub-artículo anidado) — igual que el headingStack de
  // chunkLongDocument, pero de profundidad dinámica en vez de fija a 3,
  // porque un reglamento puede anidar más o menos niveles que un libro.
  const stack: string[] = []
  const composeHeading = (): string | null => {
    const parts = stack.filter((h): h is string => Boolean(h))
    return parts.length > 0 ? parts.join(' › ') : null
  }

  let activeHeading: string | null = null
  let currentLines: string[] = []
  let prevBlank = true // el inicio del documento cuenta como frontera

  const flush = () => {
    if (currentLines.length > 0) {
      sections.push({ heading: activeHeading, content: currentLines.join('\n').trim() })
      currentLines = []
    }
  }

  for (const rawLine of lines) {
    const candidate = prevBlank ? matchNormativeHeading(rawLine) : null

    if (candidate) {
      flush()
      // Trunca los niveles iguales o más profundos que el nuevo antes de
      // fijarlo: un artículo nuevo (profundidad 2) reemplaza al artículo
      // anterior pero conserva el capítulo (profundidad 1); un capítulo
      // nuevo (profundidad 1) se lleva por delante artículo y sub-artículo.
      stack.length = candidate.depth - 1
      stack[candidate.depth - 1] = candidate.label
      activeHeading = composeHeading()
      currentLines = candidate.inlineBody ? [candidate.inlineBody] : []
    } else {
      currentLines.push(rawLine)
    }

    prevBlank = isBlankLine(rawLine)
  }
  flush()

  const chunks: DocumentChunk[] = []
  let chunkIndex = 0

  const push = (heading: string | null, body: string) => {
    chunks.push({
      content: heading ? `${heading}\n\n${body}` : body,
      heading,
      chunkIndex: chunkIndex++,
    })
  }

  for (const section of sections) {
    const content = section.content

    if (!content) {
      console.warn(
        `[chunkNormativeText] Sección vacía descartada bajo heading "${section.heading ?? '(sin heading)'}" — sin cuerpo propio, no hay artículo que perder.`,
      )
      continue
    }

    if (content.length <= maxChars) {
      push(section.heading, content)
      continue
    }

    // Artículo largo: subdividir por tamaño, prefiriendo cortar entre
    // apartados (a, b, c…) o en frontera de párrafo — ver findNormativeCutPoint.
    // El heading (con el número de artículo) se antepone a CADA sub-chunk vía
    // `push()`, así que el artículo sigue siendo identificable en todos ellos.
    let start = 0
    while (start < content.length) {
      let end = Math.min(start + maxChars, content.length)

      if (end < content.length) {
        const cut = findNormativeCutPoint(content.slice(start, end), maxChars)
        if (cut > 0) end = start + cut
      }

      const body = content.slice(start, end).trim()
      if (body.length > 0) push(section.heading, body)

      if (end >= content.length) break
      start = Math.max(end - overlapChars, start + 1)
    }
  }

  return chunks
}

/* -------------------------------------------------------------------------- */
/* Preparación previa: índice y furniture de página                           */
/* -------------------------------------------------------------------------- */

export interface NormativePrepStats {
  /**
   * Líneas de PORTADA + ÍNDICE descartadas como un TRAMO ÚNICO (desde el
   * principio del documento hasta la última línea con patrón de índice) — no
   * la cuenta de líneas individuales con puntos suspensivos. Ver el porqué en
   * el comentario grande de {@link prepareNormativeText}.
   */
  tocLines: number
  /** Líneas de cabecera/pie de página recurrente descartadas. */
  furnitureLines: number
  /** Líneas que eran solo un número/página suelto ("13" o "9/212") descartadas. */
  pageNumberLines: number
}

/**
 * Entrada de índice: título + un GUION-LEADER de puntos (≥5 seguidos — una
 * frase normativa real jamás encadena 5 puntos) + número de página al final.
 * Verificado contra los dos reglamentos reales: 197 líneas en la FETRI (todas
 * entre la línea 45 y la 271, ninguna después) y 217 en World Triathlon —
 * cero coincidencias fuera de sus respectivos índices en ambos casos.
 *
 * Se usa para LOCALIZAR el tramo de portada+índice (primera a última línea
 * que casa), no para decidir línea a línea qué borrar — ver por qué en
 * {@link prepareNormativeText}. Sigue sin depender de un número de línea FIJO:
 * el tramo se calcula del contenido de cada documento (línea 271 en la FETRI,
 * 304 en World Triathlon — verificado, no asumido; un tercer reglamento
 * tendrá el suyo propio y este código lo encuentra igual).
 */
const TOC_ENTRY_RE = /\.{5,}[ \t]*\d+[ \t]*$/

/** Línea que es solo un número de página suelto ("13"). */
const BARE_PAGE_NUMBER_RE = /^\d{1,4}$/
/** Línea que es solo "página/total" ("9/212", estilo World Triathlon). */
const PAGE_OF_TOTAL_RE = /^\d{1,4}[ \t]*\/[ \t]*\d{1,4}$/

/**
 * Umbral de repeticiones (con espacios internos colapsados a uno) para tratar
 * una línea como cabecera/pie de página recurrente en vez de contenido real
 * que por casualidad se repite (p. ej. una celda de tabla que aparece en
 * varias filas). Calibrado contra los dos reglamentos reales, contando
 * frecuencias tras normalizar espacios:
 *   - Contenido legítimo más repetido: FETRI "Advertencia y corrección" (14
 *     veces, una matriz de sanciones); World Triathlon "- DSQ" (16 veces).
 *   - Pie de página real: FETRI "REGLAMENTO DE COMPETICIONES | EDICIÓN 2026…"
 *     (37 y 95 veces según variante); World Triathlon "World Triathlon
 *     Competition Rules BACK TO" / "13 December 2025 CONTENTS" (210 veces
 *     cada una).
 * 20 cae limpio en el hueco entre 16 y 37 — margen holgado a los dos lados en
 * ambos documentos, no ajustado al límite.
 */
const FURNITURE_MIN_REPEATS = 20

function normalizeForFrequency(line: string): string {
  return line.trim().replace(/[ \t]+/g, ' ')
}

/**
 * Limpia texto normativo de TRES tipos de ruido propios de un PDF convertido
 * a texto, ninguno de los cuales es contenido citable: el SALTO DE PÁGINA
 * (form feed), la PORTADA+ÍNDICE (que repite el MISMO patrón número+título
 * que los capítulos/artículos reales) y el FURNITURE de página (cabecera/pie
 * repetidos en cada página + números de página sueltos).
 *
 * 1) SALTO DE PÁGINA (`\f`, U+000C) — pdftotext -layout lo suelda al PRIMER
 *    carácter de la página siguiente, SIN salto de línea propio. Verificado
 *    en los 138/212 saltos reales de FETRI y World Triathlon: a veces cae
 *    justo sobre un capítulo de verdad ("\f1. INTRODUCTION" — el capítulo 1
 *    real de World Triathlon), y entonces rompe DOS cosas a la vez: el
 *    anclaje `^` de BARE_NUMBER_RE (ya no hay un dígito en la posición 0 de
 *    la línea) y la línea en blanco delante que exige chunkNormativeText — la
 *    cabecera se pierde en silencio, fundida con el contenido de la página
 *    anterior. Sustituir `\f` por DOS saltos de línea repara ambas cosas de
 *    un golpe, sin tener que localizar ni borrar el texto de cabecera/pie que
 *    pueda rodear el salto.
 *
 * 2) PORTADA + ÍNDICE — sin filtrarlo, {@link chunkNormativeText} crearía un
 *    capítulo/artículo FANTASMA por cada entrada del índice, con el número de
 *    página como único "contenido", que competiría en la búsqueda con los
 *    artículos de verdad. Se descarta como TRAMO ÚNICO (desde el principio
 *    del documento hasta la ÚLTIMA línea con patrón de índice —
 *    {@link TOC_ENTRY_RE}), NO línea a línea. La diferencia importa con datos
 *    reales delante: una entrada de índice puede ENVOLVER a dos o más líneas
 *    en el PDF ("32. APPENDIX J: WORLD TRIATHLON EVENTS AND WORLD" +
 *    "TRIATHLON EVENT CATEGORIES ................. 169", líneas 287-288 de
 *    wt-layout.txt) y solo la ÚLTIMA lleva los puntos suspensivos — borrar
 *    línea a línea deja la PRIMERA suelta, en mayúsculas y bajo el tope de
 *    MAX_TITLE_CHARS: indistinguible de un capítulo real. Verificado en vivo
 *    que ese fantasma concreto se colaba como capítulo ACTIVO desde la línea
 *    287 hasta el siguiente capítulo que sí se reconocía, arrastrando con su
 *    etiqueta TODOS los artículos intermedios (los capítulos 2 a 13 enteros
 *    de World Triathlon aparecían bajo "32. APPENDIX J…", capítulo que no les
 *    corresponde). Cortar el tramo entero no depende de que cada línea
 *    envuelta lleve su propio patrón de puntos: basta con que UNA lo lleve
 *    para arrastrar el tramo completo. Sigue sin depender de un número de
 *    línea FIJO (la condición del encargo): el corte se calcula del contenido
 *    de cada documento (línea 271 en la FETRI, 304 en World Triathlon —
 *    verificado, no asumido) y un tercer reglamento tendrá el suyo propio.
 *
 * 3) FURNITURE de página — cabecera/pie que se repite decenas de veces
 *    (ver {@link FURNITURE_MIN_REPEATS}) y números de página sueltos. Una
 *    línea descartada aquí se sustituye por una línea en BLANCO (nunca se
 *    borra sin más): reconstruye la frontera de sección que el furniture
 *    tapaba, igual que el punto (1) — defensa por partida doble, porque el
 *    `\f` no siempre cae exactamente sobre el primer carácter de la cabecera
 *    (a veces el furniture textual queda ANTES, con el salto de página en
 *    medio de él).
 *
 * Ninguno de los tres filtros depende de un número de línea fijo ni del texto
 * concreto de un documento — los tres son estructurales (carácter universal
 * de pdftotext, patrón de índice, frecuencia de repetición) y valen igual
 * para un tercer reglamento futuro.
 *
 * Alcance NO cubierto a propósito (residual, minoritario en los dos
 * documentos reales — un caso cada varios miles de líneas): el furniture que
 * queda PEGADO al final de una línea de contenido real sin salto de línea
 * propio (artefacto raro de `pdftotext -layout` cuando el diseño del PDF
 * solapa columnas). Ese caso no se detecta ni se limpia aquí.
 */
export function prepareNormativeText(text: string): { text: string; stats: NormativePrepStats } {
  const lines = text.replace(/\f/g, '\n\n').split('\n')

  let lastTocLine = -1
  lines.forEach((line, i) => {
    if (TOC_ENTRY_RE.test(line.trim())) lastTocLine = i
  })
  const bodyStartLine = lastTocLine === -1 ? 0 : lastTocLine + 1
  const bodyLines = lines.slice(bodyStartLine)

  const freq = new Map<string, number>()
  for (const line of bodyLines) {
    const key = normalizeForFrequency(line)
    if (key) freq.set(key, (freq.get(key) ?? 0) + 1)
  }

  const stats: NormativePrepStats = {
    tocLines: bodyStartLine, // portada + índice descartados como bloque único
    furnitureLines: 0,
    pageNumberLines: 0,
  }

  const cleaned = bodyLines.map((line) => {
    const trimmed = line.trim()
    if (!trimmed) return line // ya está en blanco: se conserva tal cual

    if (BARE_PAGE_NUMBER_RE.test(trimmed) || PAGE_OF_TOTAL_RE.test(trimmed)) {
      stats.pageNumberLines++
      return ''
    }
    if ((freq.get(normalizeForFrequency(line)) ?? 0) >= FURNITURE_MIN_REPEATS) {
      stats.furnitureLines++
      return ''
    }
    return line
  })

  return { text: cleaned.join('\n'), stats }
}
