/**
 * entreno-por-bloques.ts — EL ENTRENO MAQUETADO POR BLOQUES: una fila por
 * serie, en vez de la tira de texto de TrainingPeaks (25-oct-2026: «que el
 * entreno salga maquetado por bloques para los atletas»).
 *
 *   «6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO …»
 *     → 6 × 100 · /10″ · 75 Z1 · 25 DESC        600 m
 *       8 × 100 · /10″ · aletas · N1BZO          800 m
 *
 * Cada fila (`FilaSerie`) lleva las repeticiones × la distancia o el tiempo,
 * el descanso o la salida, la zona (el color lo pone quien pinta), el
 * material y la técnica como etiquetas, las piezas de dentro de cada
 * repetición si hay más de una, y el total de la fila. Las series repetidas
 * («2x 8x75…») salen anidadas (`FilaGrupo`), y las secciones las separa la
 * raya que él escribe («--------») o una etiqueta «Calentamiento:».
 *
 * NO es otro lector: lee con `parseWorkoutDescription` (lib/workouts/parser.ts)
 * y solo MAQUETA la estructura que devuelve. Lo que el lector no lee entero
 * NUNCA se pierde: la sección se vuelve a leer por islas (`splitIslands`, el
 * troceado calibrado de lib/workouts/segmentar-sesion.ts) y cada isla que no
 * se lee sale tal cual como `FilaTexto`; las notas de ejecución que el lector
 * aparta («subiendo puerto») salen también como texto.
 *
 * Dos entradas: `entrenoPorBloques` (un texto: el «Libre», el hueco de texto
 * del grupo) y `bloquesDeEstructura` (un entreno del catálogo, que ya trae su
 * estructura). `filasQueCambian` deja solo las filas que no están en otra
 * maqueta (la columna «Niveles» del modal del hueco). PURO y sin imports de formato: es ESPEJO idéntico entre
 * entrenos-online y entrenos-atleta. Lo pintan, en la del entrenador,
 * `components/workouts/entreno-por-bloques.tsx` (el modal del hueco del grupo)
 * y, en la del atleta, `components/entreno-por-bloques.tsx` («Hoy» y el día,
 * con la maqueta hecha en el servidor, `lib/athlete/queries.ts`). Lo prueba
 * `entreno-por-bloques.test.ts`.
 */

import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser"
import { ROLE_LABEL_PREFIX, splitIslands } from "@/lib/workouts/segmentar-sesion"
import type { Step, WorkoutStructure } from "@/lib/workouts/structure"
import { materialDeSesion, NOMBRE_DE_MATERIAL, type MaterialDeSesion } from "@/lib/workouts/material-de-sesion"

/** Una pieza de dentro de una repetición: «75 Z1», «25 DESC», «25 patada». */
export interface PiezaDeSerie {
  /** «75», «4′»; null si la pieza no se mide (un descanso abierto). */
  dosis: string | null
  /** Código de zona («Z1»…«Z8») o null. */
  zona: string | null
  /** Zona de llegada de una rampa o de una progresión entre zonas. */
  zonaHasta: string | null
  /** Material y técnica propios de la pieza (los comunes van en la fila). */
  etiquetas: string[]
  /** Su texto suelto («DESC», «recobro tocando cabeza»). */
  nota: string | null
}

/** Una serie: «6 × 100 /10″ · 75 Z1 · 25 DESC». */
export interface FilaSerie {
  tipo: "serie"
  /** Repeticiones; null = una pieza suelta («400», «20′»). */
  veces: number | null
  /** Distancia («100») o tiempo («4′») de cada repetición; null si mezcla unidades. */
  dosis: string | null
  /** «10″» (o «50 m»); null sin descanso escrito. */
  descanso: string | null
  /** «c/1′40″»: la salida cada. */
  salida: string | null
  /** La zona de toda la fila (la de sus piezas si es la misma), o null. */
  zona: string | null
  zonaHasta: string | null
  /** Material y técnica comunes a toda la fila: «palas», «aletas», «patada», «prog 1-3». */
  etiquetas: string[]
  /** Texto suelto de la fila («N1BZO», «MAT CRUZ»). */
  nota: string | null
  /** Las piezas de cada repetición, si hay más de una; vacío si es una sola. */
  piezas: PiezaDeSerie[]
  /**
   * Repeticiones que ALTERNAN («8x75/15" 1-Z1 1-M/BZ/ESP»): lo que hace cada
   * una, en orden; null si todas son iguales.
   */
  alternas: PiezaDeSerie[][] | null
  /** «600 m» / «24′». */
  total: string | null
}

/** Un bloque repetido que contiene series: «2x 8x75… 8x25…». */
export interface FilaGrupo {
  tipo: "grupo"
  veces: number
  filas: Fila[]
  total: string | null
}

/** Un trozo que el lector no leyó (o una nota de ejecución): tal cual. */
export interface FilaTexto {
  tipo: "texto"
  texto: string
}

export type Fila = FilaSerie | FilaGrupo | FilaTexto

export interface SeccionDeBloques {
  /** «Calentamiento» si el texto lo dice; null si no tiene nombre. */
  titulo: string | null
  filas: Fila[]
  total: string | null
}

export interface EntrenoPorBloques {
  secciones: SeccionDeBloques[]
  /** El total del entreno; null si no se mide o si quedó algo sin leer. */
  total: string | null
  /** true = todo leído (ninguna `FilaTexto` de trozo sin leer). */
  entero: boolean
  /**
   * El material de TODO el entreno, sin repetir, con los metros de cada uno
   * (`material-de-sesion.ts`). Sin leer entero, sin metros: no se cuentan a medias.
   */
  material: MaterialDeSesion[]
}

/* -------------------------------------------------------------------------- */
/* Formato (local a propósito: este fichero es espejo idéntico en los dos repos) */
/* -------------------------------------------------------------------------- */

function redondo(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10).replace(".", ",")
}

/** 10 → «10″», 90 → «1′30″», 240 → «4′», 3600 → «1h», 5400 → «1h30′». */
export function tiempoCorto(s: number): string {
  const t = Math.round(s)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const seg = t % 60
  if (h > 0) return `${h}h${m > 0 ? `${String(m).padStart(2, "0")}′` : ""}${seg > 0 ? `${String(seg).padStart(2, "0")}″` : ""}`
  if (m > 0) return `${m}′${seg > 0 ? `${String(seg).padStart(2, "0")}″` : ""}`
  return `${seg}″`
}

/** 3000 → «3000 m» (sin separador de miles: así lo escribe él). */
function metrosCortos(m: number): string {
  return `${redondo(m)} m`
}

/* -------------------------------------------------------------------------- */
/* Etiquetas de material y técnica                                            */
/* -------------------------------------------------------------------------- */

const MATERIAL: Readonly<Record<string, string>> = NOMBRE_DE_MATERIAL
// `brazada` se dice «pull»: en su notación el nado de brazos es `BR`, y `BR` es el pull (dictado 2026-10-25).
const MODO: Record<string, string> = { patada: "patada", brazada: NOMBRE_DE_MATERIAL.pull_buoy, tecnica: "técnica" }
const ESTILO: Record<string, string> = { espalda: "espalda", braza: "braza", mariposa: "mariposa", estilos: "estilos" }

function etiquetasDe(p: Step): string[] {
  const out: string[] = []
  if (p.stroke && ESTILO[p.stroke]) out.push(ESTILO[p.stroke]!)
  if (p.mode && MODO[p.mode]) out.push(MODO[p.mode]!)
  // Sin repetir: `BR` trae el modo y el material, y los dos se dicen «pull».
  for (const e of p.equipment ?? []) if (!out.includes(MATERIAL[e] ?? e)) out.push(MATERIAL[e] ?? e)
  return out
}

/* -------------------------------------------------------------------------- */
/* Medidas                                                                    */
/* -------------------------------------------------------------------------- */

interface Medida {
  m: number
  s: number
}

function medidaDe(steps: readonly Step[], mult = 1, acc: Medida = { m: 0, s: 0 }): Medida {
  for (const st of steps) {
    if (st.type === "repeat") {
      medidaDe(st.children ?? [], mult * Math.max(1, st.reps ?? 1), acc)
      continue
    }
    acc.m += (st.distance_m ?? 0) * mult
    acc.s += (st.duration_s ?? 0) * mult
  }
  return acc
}

/**
 * El total de unos pasos: en natación, los metros (sus descansos son tiempo
 * parado); en el resto, el tiempo entero (su recuperación también se corre o
 * se pedalea), o los metros si no hay tiempo.
 */
function totalDe(steps: readonly Step[], disciplina: DisciplineCode): string | null {
  const { m, s } = medidaDe(steps)
  if (m > 0 && (disciplina === "natacion" || s === 0)) return metrosCortos(m)
  if (s > 0) return tiempoCorto(s)
  return null
}

function cantidad(p: Step): string | null {
  if (p.distance_m != null) return redondo(p.distance_m)
  if (p.duration_s != null) return tiempoCorto(p.duration_s)
  return null
}

/**
 * Sus siglas de ejecución, en minúscula para que se lean como texto y no
 * griten en la línea: `RESP C3-C5` → «resp C3-C5», `PROG 1-3` → «prog 1-3»
 * (la cadencia y los números se quedan como él los escribe). Las demás
 * siglas suyas (`N1BZO`, `DESC`, `PMD`) son nombres de ejercicio y no se tocan.
 */
function suavizarSiglas(t: string): string {
  return t.replace(/\bRESP\b/g, "resp").replace(/\bPROG\b/g, "prog")
}

function notaDe(p: Step): string | null {
  const partes = [p.target?.modifier, p.note].filter((x): x is string => !!x && x.trim() !== "")
  return partes.length > 0 ? suavizarSiglas(partes.join(" ")) : null
}

function piezaDe(p: Step): PiezaDeSerie {
  if (p.type === "ramp") {
    return {
      dosis: cantidad(p),
      zona: p.ramp_from?.zone ?? null,
      zonaHasta: p.ramp_to?.zone ?? null,
      etiquetas: etiquetasDe(p),
      nota: notaDe(p),
    }
  }
  const etiquetas = p.type === "rest" ? ["rec", ...etiquetasDe(p)] : etiquetasDe(p)
  return { dosis: cantidad(p), zona: p.target?.zone ?? null, zonaHasta: null, etiquetas, nota: notaDe(p) }
}

/** La dosis de varias piezas seguidas: su suma si van en la misma unidad. */
function dosisDe(piezas: readonly Step[]): string | null {
  if (piezas.length === 0) return null
  if (piezas.every((p) => p.distance_m != null)) return redondo(piezas.reduce((a, p) => a + (p.distance_m ?? 0), 0))
  if (piezas.every((p) => p.duration_s != null)) return tiempoCorto(piezas.reduce((a, p) => a + (p.duration_s ?? 0), 0))
  return null
}

/* -------------------------------------------------------------------------- */
/* Una serie                                                                  */
/* -------------------------------------------------------------------------- */

/** Los hijos de una repetición partidos por sus descansos: [[75 Z1], [25 M, 25 BZ, 25 ESP]]. */
function tramosPorDescanso(hijos: readonly Step[]): { trabajo: Step[]; descanso: Step | null }[] {
  const out: { trabajo: Step[]; descanso: Step | null }[] = []
  let actual: Step[] = []
  for (const h of hijos) {
    if (h.type === "rest") {
      out.push({ trabajo: actual, descanso: h })
      actual = []
    } else actual.push(h)
  }
  if (actual.length > 0) out.push({ trabajo: actual, descanso: null })
  return out
}

function textoDeDescanso(r: Step | null): string | null {
  if (!r) return null
  const c = r.distance_m != null ? metrosCortos(r.distance_m) : r.duration_s != null ? tiempoCorto(r.duration_s) : null
  return c ?? notaDe(r)
}

function serieDe(veces: number | null, hijos: readonly Step[], disciplina: DisciplineCode, progresion?: Step["progression"]): FilaSerie {
  const total = totalDe([{ type: "repeat", reps: Math.max(1, veces ?? 1), children: [...hijos] }], disciplina)
  const tramos = tramosPorDescanso(hijos)

  // Varias piezas separadas por el MISMO descanso y de la misma dosis: son
  // repeticiones que alternan («8x75/15" 1-Z1 1-M/BZ/ESP» → 8 × 75 /15″, una
  // Z1 y otra M-BZ-ESP), o la misma repetida.
  if (tramos.length > 1 && tramos.every((t) => t.trabajo.length > 0 && t.descanso)) {
    const dosis = tramos.map((t) => dosisDe(t.trabajo))
    const desc = tramos.map((t) => textoDeDescanso(t.descanso))
    if (dosis[0] != null && dosis.every((d) => d === dosis[0]) && desc.every((d) => d === desc[0])) {
      const formas = tramos.map((t) => t.trabajo)
      const firma = (f: readonly Step[]) => JSON.stringify(f.map(piezaDe))
      const iguales = formas.every((f) => firma(f) === firma(formas[0]!))
      return {
        ...maquetar(formas[0]!, iguales ? null : formas, tramos[0]!.descanso, progresion),
        veces: Math.max(1, veces ?? 1) * tramos.length,
        total,
      }
    }
  }

  const ultimo = hijos[hijos.length - 1]
  const descansos = hijos.filter((h) => h.type === "rest")
  // Un descanso, al final: es el de cada repetición. Si hay más, van como piezas.
  const descanso = descansos.length === 1 && ultimo?.type === "rest" && hijos.length > 1 ? ultimo : null
  const trabajo = descanso ? hijos.slice(0, -1) : [...hijos]
  return { ...maquetar(trabajo, null, descanso, progresion), veces, total }
}

/**
 * Las piezas como él las ESCRIBE. El lector despliega el desglose que cabe un
 * número exacto de veces en la repetición (`4x150 50Z1-25BZ` = 50 Z1 · 25 BZ ·
 * 50 Z1 · 25 BZ, para que mida sus 150) y la fila enseña el periodo una vez,
 * «50 Z1 · 25 braza», que es lo que él escribió. Solo si el periodo tiene dos o
 * más piezas y se repite entero e idéntico: lo demás sale tal cual.
 */
function periodoEscrito(piezas: PiezaDeSerie[]): PiezaDeSerie[] {
  const firmas = piezas.map((p) => JSON.stringify(p))
  for (let p = 2; p <= piezas.length / 2; p++) {
    if (piezas.length % p !== 0) continue
    if (firmas.every((f, i) => f === firmas[i % p])) return piezas.slice(0, p)
  }
  return piezas
}

/** La fila de una repetición: `trabajo` (sus piezas), o `alternas` si cambian de una a otra. */
function maquetar(
  trabajo: readonly Step[],
  alternas: readonly (readonly Step[])[] | null,
  descanso: Step | null,
  progresion: Step["progression"] | undefined,
): Omit<FilaSerie, "veces" | "total"> {
  const todas = alternas ? alternas.flat() : trabajo
  const piezas = todas.map(piezaDe)
  // Lo común a todas las piezas sube a la fila; lo propio se queda en la pieza.
  const comunes = piezas[0] ? piezas[0].etiquetas.filter((e) => piezas.every((p) => p.etiquetas.includes(e))) : []
  const zonas = new Set(piezas.map((p) => p.zona))
  const zonaComun = zonas.size === 1 && piezas.every((p) => !p.zonaHasta) ? ([...zonas][0] ?? null) : null
  const propia = (p: PiezaDeSerie): PiezaDeSerie => ({
    ...p,
    etiquetas: p.etiquetas.filter((e) => !comunes.includes(e)),
    zona: zonaComun ? null : p.zona,
  })
  const sola = !alternas && trabajo.length === 1 ? trabajo[0]! : null
  const etiquetas = [...comunes]
  let zona = sola ? piezas[0]!.zona : zonaComun
  let zonaHasta = sola ? piezas[0]!.zonaHasta : null
  if (progresion) {
    etiquetas.push(`prog 1-${progresion.over_reps}`)
    if (progresion.kind === "entre_zonas") {
      zona = progresion.from_zone ?? zona
      zonaHasta = progresion.to_zone ?? null
    }
  }
  return {
    tipo: "serie",
    dosis: dosisDe(alternas ? alternas[0]! : trabajo),
    descanso: textoDeDescanso(descanso),
    salida: sola?.send_off_s != null ? `c/${tiempoCorto(sola.send_off_s)}` : null,
    zona,
    zonaHasta,
    etiquetas,
    nota: sola ? piezas[0]!.nota : null,
    piezas: sola || alternas ? [] : periodoEscrito(trabajo.map(piezaDe).map(propia)),
    alternas: alternas ? alternas.map((t) => t.map(piezaDe).map(propia)) : null,
  }
}

/* -------------------------------------------------------------------------- */
/* Filas de una lista de pasos                                                */
/* -------------------------------------------------------------------------- */

function filasDe(steps: readonly Step[], disciplina: DisciplineCode): Fila[] {
  const out: Fila[] = []
  for (const st of steps) {
    if (st.type === "repeat") {
      const hijos = st.children ?? []
      if (hijos.some((h) => h.type === "repeat")) {
        out.push({ tipo: "grupo", veces: Math.max(1, st.reps ?? 1), filas: filasDe(hijos, disciplina), total: totalDe([st], disciplina) })
      } else {
        out.push(serieDe(st.reps ?? 1, hijos, disciplina, st.progression))
      }
      continue
    }
    if (st.type === "rest") {
      // El descanso que va detrás de una pieza suelta es SU descanso («400/20″»).
      const prev = out[out.length - 1]
      const texto = textoDeDescanso(st)
      if (prev && prev.tipo === "serie" && prev.veces == null && prev.descanso == null && texto && !prev.etiquetas.includes("rec")) {
        prev.descanso = texto
        continue
      }
      out.push(serieDe(null, [st], disciplina))
      continue
    }
    out.push(serieDe(null, [st], disciplina))
  }
  return out
}

/* -------------------------------------------------------------------------- */
/* Secciones                                                                  */
/* -------------------------------------------------------------------------- */

/** La raya con la que él separa las partes: «--------» (tres o más). */
const RAYA = /(?:^|\s)[-–—_=]{3,}(?=\s|$)/

function partirEnSecciones(texto: string): { titulo: string | null; texto: string }[] {
  return texto
    .split(new RegExp(RAYA.source, "g"))
    .map((t) => t.trim())
    .filter((t) => t !== "")
    .map((t) => {
      const etiqueta = t.match(ROLE_LABEL_PREFIX)
      // Una etiqueta de papel («Calentamiento:») da nombre a la sección.
      if (etiqueta && etiqueta[0].trim().length > 1 && /[a-zA-ZÁÉÍÓÚáéíóúñÑ]/.test(etiqueta[0])) {
        const titulo = etiqueta[0].replace(/:\s*$/, "").trim()
        return { titulo: titulo.charAt(0).toUpperCase() + titulo.slice(1), texto: t.slice(etiqueta[0].length).trim() }
      }
      return { titulo: null, texto: t }
    })
}

/** Una línea que es SOLO la cabecera de un grupo: «2x», «3X», «2 ×». */
const GRUPO_EN_LINEA = /^\d+\s*[xX×]$/

function juntarTextos(filas: Fila[]): Fila[] {
  const out: Fila[] = []
  for (const f of filas) {
    const prev = out[out.length - 1]
    if (f.tipo === "texto" && prev?.tipo === "texto") prev.texto = `${prev.texto} ${f.texto}`
    else out.push(f)
  }
  return out
}

/**
 * `partial` SOLO por palabras sueltas que el lector no conoce, literales en la
 * nota de un trozo de un desglose que cuadra (`4x100/15" 50 garabato - 50 Z1`,
 * ver `ParseResult.palabrasSinTraducir`): todos los metros están leídos, así
 * que la fila se pinta entera, con la palabra en su nota, en vez de partirse
 * en islas. La sección no se da por entera (no lo está): sin total.
 */
function soloPalabrasSinTraducir(r: ReturnType<typeof parseWorkoutDescription>): boolean {
  return r.status === "partial" && (r.palabrasSinTraducir?.length ?? 0) > 0
}

/** Una sección leída: sus filas, sus pasos (para el total) y si quedó algo sin leer. */
function leerSeccion(texto: string, disciplina: DisciplineCode): { filas: Fila[]; steps: Step[]; entera: boolean } {
  const r = parseWorkoutDescription(texto, disciplina)
  if ((r.status === "parsed" || soloPalabrasSinTraducir(r)) && r.structure) {
    const filas = filasDe(r.structure.steps, disciplina)
    if (r.executionNotes) filas.push({ tipo: "texto", texto: r.executionNotes })
    return { filas, steps: r.structure.steps, entera: r.status === "parsed" }
  }
  // No se leyó entera: se vuelve a leer LÍNEA a línea (cada línea suya suele
  // ser una serie: `8x75/10" 25 Pn estilos - 50 Z1` se lee entera y su reparto
  // queda DENTRO de la serie, no en dos filas sueltas), y la que no se lee,
  // isla a isla. Lo que no se lee sale tal cual.
  const filas: Fila[] = []
  const steps: Step[] = []
  let alguna = false
  const leido = (ri: ReturnType<typeof parseWorkoutDescription>): boolean => {
    if ((ri.status !== "parsed" && !soloPalabrasSinTraducir(ri)) || !ri.structure) return false
    alguna = true
    filas.push(...filasDe(ri.structure.steps, disciplina))
    steps.push(...ri.structure.steps)
    if (ri.executionNotes) filas.push({ tipo: "texto", texto: ri.executionNotes })
    return true
  }
  const lineas = texto.split("\n").map((l) => l.trim()).filter((l) => l !== "")
  /* `2x` en una línea SOLA abre un grupo que llega hasta el siguiente `Nx`
     solo o el final de la sección (la raya ya la partió): la misma regla que
     el lector aplica a `2x ` con espacio (`splitBloqueRepetido`). Si la
     sección se hubiera leído entera, el lector ya lo habría anidado; aquí,
     con alguna línea sin leer DENTRO, el grupo no se deshace — sus líneas van
     dentro de un `FilaGrupo`, y la que no se lee sale como texto ahí. */
  const cabecera = lineas.findIndex((l, i) => i < lineas.length - 1 && GRUPO_EN_LINEA.test(l))
  if (cabecera >= 0) {
    const antes = lineas.slice(0, cabecera)
    const fin = lineas.findIndex((l, i) => i > cabecera && GRUPO_EN_LINEA.test(l))
    const dentro = lineas.slice(cabecera + 1, fin < 0 ? lineas.length : fin)
    const despues = fin < 0 ? [] : lineas.slice(fin)
    const a = antes.length > 0 ? leerSeccion(antes.join("\n"), disciplina) : null
    const g = leerSeccion(dentro.join("\n"), disciplina)
    const d = despues.length > 0 ? leerSeccion(despues.join("\n"), disciplina) : null
    const veces = Number(lineas[cabecera]!.match(/\d+/)![0])
    const grupo: Step = { type: "repeat", reps: veces, children: g.steps }
    return {
      filas: [
        ...(a?.filas ?? []),
        { tipo: "grupo", veces, filas: g.filas, total: g.entera ? totalDe([grupo], disciplina) : null },
        ...(d?.filas ?? []),
      ],
      steps: [...(a?.steps ?? []), ...(g.steps.length > 0 ? [grupo] : []), ...(d?.steps ?? [])],
      entera: false,
    }
  }
  for (const linea of lineas.length > 1 ? lineas : [texto]) {
    if (lineas.length > 1 && leido(parseWorkoutDescription(linea, disciplina))) continue
    for (const isla of splitIslands(linea)) {
      if (!leido(parseWorkoutDescription(isla.text, disciplina))) filas.push({ tipo: "texto", texto: isla.text })
    }
  }
  if (!alguna) return { filas: [{ tipo: "texto", texto }], steps: [], entera: false }
  return { filas: juntarTextos(filas), steps, entera: false }
}

function materialDe(steps: readonly Step[], entero: boolean): MaterialDeSesion[] {
  const material = materialDeSesion(steps)
  return entero ? material : material.map((x) => ({ ...x, metros: null, segundos: null }))
}

/**
 * El entreno de un TEXTO, por bloques. `texto` es el cuerpo, sin la cabecera
 * «Natación» del Libre. null si no hay nada que maquetar (vacío, o nada leído:
 * entonces se enseña el texto como siempre).
 */
export function entrenoPorBloques(texto: string | null | undefined, disciplina: DisciplineCode): EntrenoPorBloques | null {
  const limpio = (texto ?? "").replace(/\r\n/g, "\n").trim()
  if (!limpio) return null
  const secciones: SeccionDeBloques[] = []
  const todos: Step[] = []
  let entero = true
  let leidoAlgo = false
  for (const s of partirEnSecciones(limpio)) {
    const l = leerSeccion(s.texto, disciplina)
    if (l.steps.length > 0) leidoAlgo = true
    if (!l.entera) entero = false
    todos.push(...l.steps)
    // Un total que no cuenta lo que no se leyó mentiría: sin leer entera, sin total.
    secciones.push({ titulo: s.titulo, filas: l.filas, total: l.entera ? totalDe(l.steps, disciplina) : null })
  }
  if (!leidoAlgo) return null
  // Con una sola sección, su total es el del entreno: no se repite. Tampoco el
  // de una sección que es una sola fila (ya lleva el suyo).
  for (const s of secciones) {
    const unica = s.filas.length === 1 ? s.filas[0]! : null
    if (secciones.length === 1 || (unica && unica.tipo !== "texto" && unica.total === s.total)) s.total = null
  }
  return { secciones, total: entero ? totalDe(todos, disciplina) : null, entero, material: materialDe(todos, entero) }
}

/** El entreno del CATÁLOGO (ya trae su estructura), por bloques. null si no tiene pasos. */
export function bloquesDeEstructura(structure: WorkoutStructure | null | undefined, disciplina: DisciplineCode): EntrenoPorBloques | null {
  if (!structure || structure.steps.length === 0) return null
  return {
    secciones: [{ titulo: null, filas: filasDe(structure.steps, disciplina), total: null }],
    total: totalDe(structure.steps, disciplina),
    entero: true,
    material: materialDe(structure.steps, true),
  }
}

/** Los metros que mide el lector en un texto; null si no lee ninguno. */
export function metrosLeidos(texto: string | null | undefined, disciplina: DisciplineCode): number | null {
  const limpio = (texto ?? "").trim()
  if (!limpio) return null
  const r = parseWorkoutDescription(limpio.split(new RegExp(RAYA.source, "g")).join(" "), disciplina)
  if (!r.structure) return null
  const { m } = medidaDe(r.structure.steps)
  return m > 0 ? m : null
}

/**
 * Lo que CAMBIA de un entreno respecto a otro de referencia (la columna
 * «Niveles» del modal del hueco: de cada atleta, solo las series que no son
 * las del nivel de referencia). Fila a fila, en orden: la que también está en
 * la referencia no sale. null = no cambia nada (es la misma sesión).
 */
export function filasQueCambian(entreno: EntrenoPorBloques, referencia: EntrenoPorBloques | null): EntrenoPorBloques | null {
  if (!referencia) return entreno
  const firma = (f: Fila) => JSON.stringify(f)
  const quedan = new Map<string, number>()
  for (const s of referencia.secciones) for (const f of s.filas) quedan.set(firma(f), (quedan.get(firma(f)) ?? 0) + 1)
  const secciones: SeccionDeBloques[] = []
  for (const s of entreno.secciones) {
    const filas = s.filas.filter((f) => {
      const n = quedan.get(firma(f)) ?? 0
      if (n === 0) return true
      quedan.set(firma(f), n - 1)
      return false
    })
    if (filas.length > 0) secciones.push({ ...s, filas })
  }
  const sobran = [...quedan.values()].some((n) => n > 0)
  if (secciones.length === 0 && !sobran) return null
  return { ...entreno, secciones }
}
