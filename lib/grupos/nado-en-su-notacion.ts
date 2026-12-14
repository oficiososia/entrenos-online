/**
 * nado-en-su-notacion.ts — un nado escrito en SU NOTACIÓN (la de sus
 * TrainingPeaks: una línea por bloque, «8x50/10" 25PMD-25prog»), MEDIDO y
 * COMPROBADO en código, y escalado a otro nivel sin romper su reparto. Puro:
 * sin BD ni LLM. Juicio del coordinador del 26-oct-2026: «el fallo no es el
 * prompt, es el formato de salida» — swim-pro devolvía segmentos que reescribía
 * `stringifyStructure`, que no sabe escribir un reparto dentro de una
 * repetición; troceaba en 12 bloques y perdía sus PROG.
 *
 * ── LO QUE SE COMPRUEBA (en código, no en el prompt) ────────────────────────
 *   · cada línea la MIDE el lector (`parseWorkoutDescription`, línea a línea):
 *     una que no da metros es una línea que no llega al reloj. NO se exige
 *     `parsed` al texto entero: el lector deja `partial` 5 de sus 6 nados del
 *     26-oct («50Z1-25BZ», «25 sensaciones - 25 Z1»), y esa vara tumbaría su
 *     propia notación;
 *   · los metros medidos, a ±`TOLERANCIA_DE_VOLUMEN` de los del hueco;
 *   · la zona de más metros es la del hueco, y nada ESCRITO por encima en suave;
 *   · ni una palabra fuera de SU glosario (`vocabulario-natacion.ts`, cada sigla
 *     dictada por él con su fecha): sin prosa;
 *   · bloques y trozo más largo dentro del rango de SUS nados de esa función
 *     (`rangoDeSusNados`, de los ejemplos);
 *   · su material: metros con material ±`MATERIAL_TOLERANCIA` de los suyos,
 *     palas como mucho `PALAS_MAXIMO`;
 *   · de sus piezas (PROG, OND, M/BZ/ESP, DESC, REM…), al menos la mitad;
 *   · ni c7, ni apneas salvo las suyas (SUB OND corto con su descanso), ni respirar de lado con tubo (`alternativas-del-hueco.ts`);
 *   · el reparto de dentro de una repetición suma su dosis (`repartoQueNoCuadra`);
 *   · en una zona de trabajo, su PRINCIPAL (`principalQueNoCumple`, vuelta 1
 *     del bucle de swim-pro, 30-oct-2026): 2 de las 4 condiciones
 *     estructurales, desde Z5 el trozo en zona no más largo que el suyo, y
 *     zona, descanso y dosis (`lib/ai/swim/main-quality.ts`).
 *
 * ── POR NIVEL ───────────────────────────────────────────────────────────────
 * Se cambian las REPETICIONES («8x50» → «6x50»: su reparto interno, «25PMD-25prog»,
 * sigue valiendo) y, en un trozo suelto, sus metros con su grano. Las
 * repeticiones pares siguen pares.
 *
 * Lo usan `lib/ai/swim/nado-en-su-notacion.ts` (el escritor de swim-pro) y
 * `alternativas-del-hueco-queries.ts`.
 */

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { Step } from "@/lib/workouts/structure";
import { bloquesDeLaLinea, cicloDelBloque, repartoQueNoCuadra, rotacionesDe, type BloqueEnSuNotacion } from "@/lib/workouts/bloques-en-su-notacion";
import { SWIM_MARK_PATTERNS, SWIM_PHRASES, SWIM_VARIADO_RE, SWIM_VOCAB } from "@/lib/workouts/vocabulario-natacion";

import { granoAlEscalar } from "@/lib/workouts/grano";
import {
  condicionesDeLaSerie,
  metrosEnZonaDeLosPasos,
  motivoDeZonaYDescanso,
  motivoDelMinimo,
  type CondicionEstructural,
} from "@/lib/ai/swim/main-quality";
import { apneaFueraDeSuForma, formasParaElHueco, incoherencias, piezasDe, respiracionProhibida, TROZO_CORTO_M, zonaConMasVolumen, type FuncionDelNado } from "./alternativas-del-hueco";
import { TOLERANCIA_DE_VOLUMEN } from "./variedad-del-nado";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                   */
/* -------------------------------------------------------------------------- */

/** ⚠️ PARÁMETRO — cuánto pueden apartarse los metros con material de los suyos (el juicio del 26-oct). */
export const MATERIAL_TOLERANCIA = 0.25;

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — el volumen en su zona de trabajo (Z3 o más) frente
 * al suyo, −/+. Era ±15 % (la banda de `formasNuevas`); el juicio v2 del 26-oct:
 * «la principal conserva su descanso exacto y su volumen en zona ±5 %».
 */
export const VOLUMEN_EN_ZONA_TOLERANCIA = 0.05;

/** Los metros escritos en `zona` (línea a línea, con sus secciones). PURA. */
export function metrosEnLaZona(texto: string, zona: string, opciones: { sinZonaCuenta?: boolean } = {}): number {
  let total = 0;
  let k = 1;
  for (const linea of lineasDe(texto)) {
    if (/^-{3,}\s*$/.test(linea)) {
      k = 1;
      continue;
    }
    const mult = /^(\d+)\s*[xX]\s*$/.exec(linea);
    if (mult) {
      k = Number(mult[1]);
      continue;
    }
    // «Nado 2.500 m: 10x100 Z3»: si no se lee, lo que va tras los dos puntos.
    let p = parseWorkoutDescription(linea, "natacion");
    if (!p.structure && linea.includes(":")) p = parseWorkoutDescription(linea.slice(linea.indexOf(":") + 1), "natacion");
    // Y «10x100 Z3 r20"» (la zona separada, el descanso sin «=»): se junta para el lector.
    if (!p.structure) {
      const junta = linea.slice(linea.indexOf(":") + 1).replace(/(\d)\s+(Z\d)/gi, "$1$2").replace(/\br(\d+)/gi, "r=$1");
      p = parseWorkoutDescription(junta, "natacion");
    }
    if (!p.structure) continue;
    total += (volumenEnZona(p.structure.steps ?? [], zona, 1, opciones.sinZonaCuenta === true) || 0) * k;
  }
  return total;
}

/** `sinZonaCuenta`: un trozo sin zona escrita es de `zona` (un hueco que es solo la serie: todo va en su zona). */
function volumenEnZona(steps: readonly Step[], zona: string, k = 1, sinZonaCuenta = false): number {
  let m = 0;
  for (const x of steps) {
    if (x.type === "repeat") m += volumenEnZona(x.children ?? [], zona, k * Math.max(1, x.reps ?? 1), sinZonaCuenta);
    else if (x.type === "interval" && x.distance_m && (x.target?.zone === zona || (sinZonaCuenta && !x.target?.zone))) m += x.distance_m * k;
  }
  return m;
}

/** ⚠️ PARÁMETRO DE DOCTRINA — palas, como mucho esta parte de la sesión (guías de entrenadores [O]). */
export const PALAS_MAXIMO = 0.3;

/** ⚠️ PARÁMETRO — de sus piezas, la parte que tiene que seguir (variedad, no copia). */
export const PIEZAS_MINIMAS = 0.5;

/**
 * ⚠️ PARÁMETRO — el rango de bloques y el trozo más largo cuando no hay
 * ejemplos suyos que medir. Medido el 26-oct en sus 910 nados de 2.000-3.600 m
 * (`corpus_sesiones`): bloques con salida P10-P90 = 2-5, trozo más largo
 * P10-P90 = 200-600 m (todas las zonas mezcladas). Sus nados del 26-oct, ya en
 * líneas, tienen 5-9.
 */
export const RANGO_POR_DEFECTO: Readonly<RangoDeSusNados> = Object.freeze({ bloques: [3, 9] as const, trozoMaximo: 600 });

/**
 * Palabras de su notación que no son siglas del glosario pero sí estructura:
 * `PROG` (progresivo, «PROG 1-3»), `X` (la parte del «25X-25Z1»), `CL` (ciclos,
 * `SWIM_CYCLE_RE`), `R` (descanso), y la `x` de las repeticiones.
 */
const ESTRUCTURA = new Set(["PROG", "X", "CL", "R", "Z"]);

/* -------------------------------------------------------------------------- */
/* Medir                                                                        */
/* -------------------------------------------------------------------------- */

export interface RangoDeSusNados {
  /** Bloques (líneas con metros), mínimo y máximo. */
  bloques: readonly [number, number];
  /** El trozo más largo que se acepta (m). */
  trozoMaximo: number;
}

export interface MedidaEnSuNotacion {
  /** Metros, línea a línea (las secciones «2x … -----» multiplican). */
  metros: number;
  /** Líneas con metros. */
  bloques: number;
  /** Las líneas que el lector no mide (no llegarían al reloj). */
  sinMedir: string[];
  /** El trozo más largo (m). */
  trozoMaximo: number;
  /** Metros de las líneas con material, y de las de palas. */
  metrosConMaterial: number;
  metrosConPalas: number;
  /** La zona de más metros. */
  zona: string | null;
}

const SEPARADOR = /^-{3,}\s*$/;
const MULTIPLICADOR = /^(\d+)\s*[xX]\s*$/;
/** Un trozo con su salida: «8x75/15"», «200/20"» (la medida del corpus del 26-oct). */
const TROZO_CON_SALIDA = /(?<![\d,.])(?:\d+\s*[xX]\s*)?(\d{2,4})\s*\/\s*\d/g;

/** Los metros de UNA línea, como los lee el lector (null si no la mide). PURA. */
export function metrosDeLaLinea(linea: string): number | null {
  const p = parseWorkoutDescription(linea, "natacion");
  if (!p.structure || p.status === "unparsed") return null;
  const m = summarizeWorkload(p.structure).total_distance_m;
  return m > 0 ? m : null;
}

/** El trozo de una línea: «8x50/10"…» → 50; «200 Z1» → 200. PURA. */
function trozoDeLaLinea(linea: string): number | null {
  const m = /^(?:\d+\s*[xX]\s*)?(\d{2,4})(?=\s*(?:\/|Z\d|[A-Za-zÁ-ú]|$))/i.exec(linea.trim());
  return m ? Number(m[1]) : null;
}

/** Metros de los pasos con material, y con palas (las repeticiones multiplican). PURA. */
function metrosConEquipo(steps: readonly Step[], k = 1): { todo: number; palas: number } {
  let todo = 0;
  let palas = 0;
  for (const x of steps) {
    if (x.type === "repeat") {
      const r = metrosConEquipo(x.children ?? [], k * Math.max(1, x.reps ?? 1));
      todo += r.todo;
      palas += r.palas;
    } else if (x.type === "interval" && x.distance_m && (x.equipment?.length ?? 0) > 0) {
      todo += x.distance_m * k;
      if (x.equipment!.includes("palas")) palas += x.distance_m * k;
    }
  }
  return { todo, palas };
}

/** Las líneas de un nado, sin la cabecera «Natación». PURA. */
export function lineasDe(texto: string): string[] {
  const ls = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (ls.length > 0 && /^nataci[oó]n\b/i.test(ls[0]!) && !/\d/.test(ls[0]!)) ls.shift();
  return ls;
}

/** Mide un nado en su notación, línea a línea; una línea sin zona es de `zonaPorDefecto` (la del hueco). PURA. */
export function medirEnSuNotacion(texto: string, zonaPorDefecto: string | null = null): MedidaEnSuNotacion {
  let metros = 0;
  let bloques = 0;
  let trozoMaximo = 0;
  let metrosConMaterial = 0;
  let metrosConPalas = 0;
  const sinMedir: string[] = [];
  const porZona = new Map<string, number>();
  let k = 1;
  for (const linea of lineasDe(texto)) {
    if (SEPARADOR.test(linea)) {
      k = 1;
      continue;
    }
    const mult = MULTIPLICADOR.exec(linea);
    if (mult) {
      k = Number(mult[1]);
      continue;
    }
    const m = metrosDeLaLinea(linea);
    if (m == null) {
      sinMedir.push(linea);
      continue;
    }
    // Un bloque es un trozo con su salida («8x75/15"», «200/20"»): en su TP van varios por línea.
    const trozos = [...linea.matchAll(TROZO_CON_SALIDA)].map((x) => Number(x[1]));
    bloques += Math.max(1, trozos.length);
    metros += m * k;
    trozoMaximo = Math.max(trozoMaximo, trozoDeLaLinea(linea) ?? 0, ...trozos);
    const p = parseWorkoutDescription(linea, "natacion");
    // El material, por PASOS del lector (su nado de TP va en una sola línea).
    const eq = p.structure ? metrosConEquipo(p.structure.steps ?? []) : { todo: 0, palas: 0 };
    metrosConMaterial += eq.todo * k;
    metrosConPalas += eq.palas * k;
    const z = (p.structure ? zonaConMasVolumen(p.structure) : null) ?? zonaPorDefecto;
    if (z) porZona.set(z, (porZona.get(z) ?? 0) + m * k);
  }
  let zona: string | null = null;
  for (const [z, v] of porZona) if (zona == null || v > porZona.get(zona)!) zona = z;
  return { metros, bloques, sinMedir, trozoMaximo, metrosConMaterial, metrosConPalas, zona };
}

/**
 * Cómo cuenta el lector los metros de un nado, línea a línea, para el
 * reintento de swim-pro cuando la suma no cuadra (mejoras IA, 14-dic-2026):
 * «“8x50/10" 25PMD-25Z1” = 400 m» … «total 2.900 m; faltan 200 m». Con «2x»
 * cada línea dice que cuenta doble. `objetivo` en metros. PURA.
 */
export function desgloseDeMetros(texto: string, objetivo: number): string {
  const partes: string[] = [];
  let k = 1;
  let total = 0;
  for (const linea of lineasDe(texto)) {
    if (SEPARADOR.test(linea)) {
      k = 1;
      continue;
    }
    const mult = MULTIPLICADOR.exec(linea);
    if (mult) {
      k = Number(mult[1]);
      continue;
    }
    const m = metrosDeLaLinea(linea);
    if (m == null) {
      partes.push(`«${linea}» = no se lee`);
      continue;
    }
    total += m * k;
    partes.push(k > 1 ? `«${linea}» = ${m} m ×${k} = ${m * k} m` : `«${linea}» = ${m} m`);
  }
  const dif = Math.round(objetivo) - total;
  const cierre = dif === 0 ? "cuadra" : dif > 0 ? `faltan ${dif} m` : `sobran ${-dif} m`;
  return `${partes.join("; ")}. Total ${total} m y tiene que ser ${Math.round(objetivo)} m: ${cierre}`;
}

/** El rango de bloques y de trozo de SUS nados de esa función (P10-P90, con holgura de 1 bloque). PURA. */
export function rangoDeSusNados(textos: readonly string[]): RangoDeSusNados {
  const medidas = textos.map((t) => medirEnSuNotacion(t)).filter((m) => m.bloques > 0);
  if (medidas.length < 3) return RANGO_POR_DEFECTO;
  const pct = (xs: number[], q: number) => {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]!;
  };
  const b = medidas.map((m) => m.bloques);
  return {
    bloques: [Math.max(1, pct(b, 0.1) - 1), pct(b, 0.9) + 1],
    trozoMaximo: Math.max(...medidas.map((m) => m.trozoMaximo).filter((x) => x > 0), 100),
  };
}

/* -------------------------------------------------------------------------- */
/* Sin prosa: solo su glosario                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Las palabras que NO son de su glosario (ni estructura): lo que delata prosa
 * o una sigla inventada. Se quitan primero sus marcas de varias palabras
 * (`SWIM_MARK_PATTERNS`, «MAT CRUZ», «variado»). PURA.
 */
export function palabrasFueraDeSuGlosario(texto: string): string[] {
  // Sus marcas de VARIAS palabras primero («SUB OND», «MAT CRUZ», «recobro tocando agua», «variado en»).
  let t = ` ${lineasDe(texto).join("\n")} `;
  for (const re of [...SWIM_MARK_PATTERNS.filter((r) => /\\s/.test(r.source)), ...SWIM_PHRASES.map((p) => p.re), SWIM_VARIADO_RE]) {
    t = t.replace(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`), " ");
  }
  const fuera = new Set<string>();
  for (const m of t.matchAll(/[A-Za-zÁÉÍÓÚÑáéíóúñ]+/g)) {
    const w = m[0].toUpperCase();
    if (CODIGOS_SIN_CONFIRMAR.includes(w)) {
      fuera.add(m[0]);
      continue;
    }
    if (SWIM_VOCAB[w] || ESTRUCTURA.has(w)) continue;
    // «Z1», «C3» y la «x» de las repeticiones van pegadas a números.
    if (/^[ZC]$/.test(w)) continue;
    // Sus marcas de UNA palabra, también pegadas a un número («25PMD»): se mira la palabra sola.
    if (SWIM_MARK_PATTERNS.some((re) => new RegExp(re.source, "i").test(` ${w} `))) continue;
    fuera.add(m[0]);
  }
  return [...fuera];
}

/**
 * ⚠️ PARÁMETRO — siglas que están en el glosario pero cuyo significado NO está
 * confirmado: no se ponen en lo generado hasta que él lo diga. Vacío desde el
 * 26-oct-2026: «VML» estaba aquí (aparecía en sus series —«100RESPC5/100VML»,
 * «4x150/15" AL VML»— sin dictado con fecha) y él lo confirmó, «vml es virajes
 * muy largos».
 */
export const CODIGOS_SIN_CONFIRMAR: readonly string[] = [];

/* -------------------------------------------------------------------------- */
/* Comprobar                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Lo que tumba un nado propuesto en su notación (vacío = vale). `original` es
 * su nado del hueco; `rango`, el de sus nados de esa función. PURA.
 */
export function comprobarEnSuNotacion(
  texto: string,
  ctx: {
    funcion: FuncionDelNado;
    original: string;
    rango: RangoDeSusNados;
    /** El nivel del grupo y su dosis en la zona (`mainVolumeForLevel`): el tope de metros en zona de la principal. */
    nivel?: number | null;
    dosisEnZonaM?: number | null;
  },
): string[] {
  const motivos: string[] = [];
  const m = medirEnSuNotacion(texto, ctx.funcion.zona);
  if (m.sinMedir.length > 0) motivos.push(`el lector no mide ${m.sinMedir.length === 1 ? "la línea" : "las líneas"} «${m.sinMedir.slice(0, 2).join("», «")}»`);
  if (ctx.funcion.metros && Math.abs(m.metros - ctx.funcion.metros) / ctx.funcion.metros > TOLERANCIA_DE_VOLUMEN) {
    motivos.push(`suma ${m.metros} m y son ${Math.round(ctx.funcion.metros)} (±${Math.round(TOLERANCIA_DE_VOLUMEN * 100)} %)`);
  }
  // En suave la zona es la de más metros; en una de trabajo (Z3+) la función la da su volumen en zona (abajo),
  // porque el calentamiento y el resto en Z1 pueden sumar más metros que la serie.
  if (ctx.funcion.zona === "Z1" && m.zona && m.zona !== ctx.funcion.zona) motivos.push(`la zona de más metros es ${m.zona}, no ${ctx.funcion.zona}`);
  // El volumen EN su zona de trabajo es innegociable (en suave, la zona es casi toda la sesión y ya lo mide el total).
  // Después de la serie de trabajo, la vuelta es suave (juicio v3): ni un PROG detrás de su Z3.
  const vuelta = progresivoEnLaVuelta(texto, ctx.funcion.zona);
  if (vuelta) motivos.push(`la vuelta tras la serie tiene que ser suave y lleva un progresivo: «${vuelta}»`);
  // Y en una zona de trabajo, su densidad: el mismo descanso y ±5 % de volumen en zona.
  const densidad = densidadQueNoSeConserva(texto, ctx.original, ctx.funcion.zona, ctx.funcion.metros);
  if (densidad) motivos.push(densidad);
  const alta = /Z(\d)/gi;
  let max = 0;
  for (const x of texto.matchAll(alta)) max = Math.max(max, Number(x[1]));
  const z = Number(/Z(\d)/.exec(ctx.funcion.zona)?.[1] ?? 0);
  if (z > 0 && max > z) motivos.push(`lleva trabajo escrito en Z${max} en un nado de ${ctx.funcion.zona}`);
  const fuera = palabrasFueraDeSuGlosario(texto);
  if (fuera.length > 0) motivos.push(`palabras que no son de su glosario: ${fuera.slice(0, 6).join(", ")}`);
  if (m.bloques < ctx.rango.bloques[0] || m.bloques > ctx.rango.bloques[1]) {
    motivos.push(`tiene ${m.bloques} bloques y los suyos de esta función tienen ${ctx.rango.bloques[0]}-${ctx.rango.bloques[1]}`);
  }
  if (m.trozoMaximo > ctx.rango.trozoMaximo) motivos.push(`un trozo de ${m.trozoMaximo} m, y los suyos llegan a ${ctx.rango.trozoMaximo}`);
  const suyo = medirEnSuNotacion(ctx.original);
  if (suyo.metrosConMaterial > 0) {
    const d = Math.abs(m.metrosConMaterial - suyo.metrosConMaterial) / suyo.metrosConMaterial;
    if (d > MATERIAL_TOLERANCIA) motivos.push(`${m.metrosConMaterial} m con material y los suyos son ${suyo.metrosConMaterial} (±${Math.round(MATERIAL_TOLERANCIA * 100)} %)`);
  }
  if (m.metros > 0 && m.metrosConPalas / m.metros > PALAS_MAXIMO) motivos.push(`palas en el ${Math.round((100 * m.metrosConPalas) / m.metros)} % (como mucho ${Math.round(PALAS_MAXIMO * 100)} %)`);
  const suyas = piezasDe(ctx.original);
  if (suyas.length > 0) {
    const hay = new Set(piezasDe(texto));
    const siguen = suyas.filter((p) => hay.has(p));
    if (siguen.length < Math.ceil(suyas.length * PIEZAS_MINIMAS)) {
      motivos.push(`de sus piezas (${suyas.join(", ")}) solo siguen ${siguen.length > 0 ? siguen.join(", ") : "ninguna"}`);
    }
  }
  if (respiracionProhibida(texto)) motivos.push("pide respirar cada 7 o apneas");
  const relleno = rellenoDelNado(texto);
  if (relleno) motivos.push(relleno);
  for (const x of sueltosFueraDeSuGramatica(texto)) motivos.push(`un trozo suelto que no es de su gramática: «${x}» (en series, «7x50/10\"», o en múltiplos de 100)`);
  const apnea = apneaFueraDeSuForma(texto);
  if (apnea) motivos.push(apnea);
  // El reparto de dentro de una repetición suma su dosis (o un divisor): «1- 25 REM-25 Z1 1- 50 Z1» en 100, no.
  for (const r of repartoQueNoCuadra(texto)) motivos.push(`el reparto no cuadra: ${r}`);
  motivos.push(...incoherencias(texto));
  // Su principal (vuelta 1 del bucle de swim-pro): 2 de 4 condiciones, su trozo, zona y descanso.
  motivos.push(...principalQueNoCumple(texto, { zona: ctx.funcion.zona, original: ctx.original, dosisEnZonaM: ctx.dosisEnZonaM, nivel: ctx.nivel }));
  return motivos;
}

/* -------------------------------------------------------------------------- */
/* Reparar sin otra llamada (vuelta 5 del bucle de swim-pro)                    */
/* -------------------------------------------------------------------------- */

/**
 * Lo que se le ARREGLA en código al nado de swim-pro antes de comprobarlo
 * (vuelta 5 del bucle, 30-oct-2026). Medido: en las vueltas 3 y 4 y en una
 * pasada de prueba, de 12 rechazos, 8 llevaban «tiene N bloques y los suyos
 * tienen a-b» (casi siempre UNO o DOS de más, delante de la principal), y
 * otros «lo de antes de la principal se come el 48 %», «un trozo suelto que
 * no es de su gramática: «650 Z1»», «relleno: 2 bloques de nado a secas» o
 * «suma 3100 y son 3500» — y cada reintento era otra llamada de 70-80 s que
 * a menudo volvía con otro fallo. Sin tocar NUNCA su principal (la sección con
 * más metros en la zona, con su descanso y su volumen en zona):
 *  1. un trozo suelto fuera de su gramática se redondea a su centena;
 *  2. el nado a secas de en medio que sobra (`RELLENO_EN_MEDIO_MAXIMO`) se quita;
 *  3. mientras haya más bloques que los suyos o lo de antes de la principal
 *     pese más de su tope (`preSerieQueSePasa`), se quita un bloque de antes
 *     de la principal — no el primero (el nado suave de entrada), ni uno dentro
 *     de una sección «Nx», y antes los que no llevan sus piezas, el más corto
 *     primero; en suave, de en medio;
 *  4. los metros, a los del hueco: escalando SOLO el marco (`aSusMetros` sobre
 *     lo que no es la principal) o el nado entero como antes, y con los sueltos
 *     otra vez a su centena; gana la versión con MENOS motivos de
 *     `comprobarEnSuNotacion` (escalar el marco puede pasar el material o la
 *     pre-serie de su tope), y sin cambiar los metros si ninguna mejora.
 * Lo demás (principal plana, zona, densidad, glosario…) no tiene arreglo
 * determinista y vuelve al modelo con su motivo. `arreglos` vacío = nada. PURA.
 */
export function repararEnSuNotacion(
  texto: string,
  ctx: Parameters<typeof comprobarEnSuNotacion>[1],
): { texto: string; arreglos: string[] } {
  const arreglos: string[] = [];
  const zona = ctx.funcion.zona;
  const enSuave = Number(/Z(\d)/.exec(zona)?.[1] ?? 0) < 2;
  let lineas = lineasDe(texto);

  // 1 · Sueltos fuera de su gramática → su centena.
  const aSuCentena = (l: string, anotar: boolean) => {
    let nueva = l;
    for (const b of [...bloquesDeLaLinea(l)].reverse()) {
      if (b.tipo !== "suelto" || b.dosis <= SUELTO_SIN_SERIE_MAXIMO_M || b.dosis % 100 === 0) continue;
      const centena = Math.max(SUELTO_SIN_SERIE_MAXIMO_M, Math.round(b.dosis / 100) * 100);
      nueva = conRepeticiones(nueva, b, centena);
      if (anotar) arreglos.push(`${b.dosis} → ${centena} m`);
    }
    return nueva;
  };
  lineas = lineas.map((l) => aSuCentena(l, true));

  // Qué líneas son la principal y cuáles van dentro de una sección «Nx».
  const mapa = () => {
    const seccionDe: number[] = [];
    let abierta = -1;
    let n = 0;
    lineas.forEach((l) => {
      if (SEPARADOR.test(l)) {
        seccionDe.push(abierta);
        abierta = -1;
        return;
      }
      if (MULTIPLICADOR.test(l)) {
        abierta = n++;
        seccionDe.push(abierta);
        return;
      }
      seccionDe.push(abierta >= 0 ? abierta : n++);
    });
    const r = enSuave ? null : seccionesConSuPrincipal(lineas.join("\n"), zona);
    // `seccionesConSuPrincipal` numera solo las que miden; se casa por las líneas.
    const lineasDeLaPrincipal = new Set(r ? r.secciones[r.principal]!.lineas : []);
    const primeraDeLaPrincipal = lineas.findIndex((l) => lineasDeLaPrincipal.has(l));
    const seccionPrincipal = primeraDeLaPrincipal >= 0 ? seccionDe[primeraDeLaPrincipal]! : -1;
    const enSeccion = (i: number) => {
      const sec = seccionDe[i]!;
      return seccionDe.filter((x) => x === sec).length > 1;
    };
    return { seccionDe, seccionPrincipal, primeraDeLaPrincipal, enSeccion };
  };

  // 2 · El relleno de en medio que sobra.
  const aSecas = (l: string) =>
    l.replace(/^(?:\d+\s*[xX]\s*)?\d{2,4}\s*(?:\/\s*\d+\s*["']{0,2}\.?)?/, "").replace(/\b(?:Z[12]|CR)\b/gi, "").trim() === "";
  for (let guard = 0; guard < 10 && rellenoDelNado(lineas.join("\n")); guard++) {
    const { seccionDe, seccionPrincipal } = mapa();
    const i = lineas.findIndex(
      (l, j) => j > 0 && j < lineas.length - 1 && !SEPARADOR.test(l) && !MULTIPLICADOR.test(l) && aSecas(l) && seccionDe[j] !== seccionPrincipal,
    );
    if (i < 0) break;
    arreglos.push(`fuera el relleno «${lineas[i]}»`);
    lineas = lineas.filter((_, j) => j !== i);
  }

  // 3 · Bloques de más o pre-serie que se pasa: fuera un bloque de antes de la principal.
  const suyas = new Set(piezasDe(ctx.original));
  for (let guard = 0; guard < 10; guard++) {
    const t = lineas.join("\n");
    const sobranBloques = medirEnSuNotacion(t, zona).bloques > ctx.rango.bloques[1];
    const preSerie = !enSuave && preSerieQueSePasa(t, ctx.original, zona) != null;
    if (!sobranBloques && !preSerie) break;
    const { seccionDe, seccionPrincipal, primeraDeLaPrincipal, enSeccion } = mapa();
    const hasta = enSuave ? lineas.length - 1 : primeraDeLaPrincipal;
    const candidatas = lineas
      .map((l, i) => ({ l, i, m: metrosDeLaLinea(l) ?? 0, suya: piezasDe(l).some((x) => suyas.has(x)) }))
      .filter(({ l, i, m }) => i > 0 && i < hasta && m > 0 && !SEPARADOR.test(l) && !MULTIPLICADOR.test(l) && !enSeccion(i) && seccionDe[i] !== seccionPrincipal)
      .sort((a, b) => Number(a.suya) - Number(b.suya) || a.m - b.m);
    const fuera = candidatas[0];
    if (!fuera) break;
    arreglos.push(`fuera «${fuera.l}» (${sobranBloques ? "bloques de más" : "pre-serie"})`);
    lineas = lineas.filter((_, j) => j !== fuera.i);
  }

  // 4 · Los metros: el marco o el nado entero, y gana la que menos falla.
  const base = lineas.join("\n");
  const objetivo = ctx.funcion.metros;
  const actual = medirEnSuNotacion(base, zona).metros;
  let t = base;
  if (objetivo && actual > 0 && Math.abs(actual - objetivo) / objetivo > TOLERANCIA_DE_VOLUMEN) {
    const centenas = (x: string) => x.split("\n").map((l) => aSuCentena(l, false)).join("\n");
    const candidatas: string[] = [];
    const { seccionDe, seccionPrincipal } = mapa();
    const esPrincipal = lineas.map((_, i) => seccionPrincipal >= 0 && seccionDe[i] === seccionPrincipal);
    const marco = lineas.filter((_, i) => !esPrincipal[i]);
    if (marco.length > 0 && esPrincipal.some(Boolean)) {
      const metrosPrincipal = actual - medirEnSuNotacion(marco.join("\n"), zona).metros;
      const nuevo = aSusMetros(marco.join("\n"), objetivo - metrosPrincipal).texto.split("\n");
      if (nuevo.length === marco.length) {
        let k = 0;
        candidatas.push(centenas(lineas.map((l, i) => (esPrincipal[i] ? l : nuevo[k++]!)).join("\n")));
      }
    }
    candidatas.push(centenas(aSusMetros(base, objetivo).texto));
    const fallos = (x: string) => comprobarEnSuNotacion(x, ctx).length;
    const mejor = candidatas.reduce((a, c) => (fallos(c) < fallos(a) ? c : a), base);
    if (mejor !== base) {
      arreglos.push(`metros ${actual} → ${medirEnSuNotacion(mejor, zona).metros}`);
      t = mejor;
    }
  }
  return { texto: arreglos.length > 0 ? t : texto, arreglos };
}

/* -------------------------------------------------------------------------- */
/* Por nivel: repeticiones, no su reparto                                       */
/* -------------------------------------------------------------------------- */

/** Pone `n` en el número del bloque; una sola repetición se escribe como él, sin «1x» («300/20"»). PURA. */
function conRepeticiones(linea: string, b: BloqueEnSuNotacion, n: number): string {
  if (b.tipo === "repeticiones" && n === 1) {
    const cabeza = /^\d+\s*[xX]\s*/.exec(linea.slice(b.numeroDesde));
    if (cabeza) return linea.slice(0, b.numeroDesde) + linea.slice(b.numeroDesde + cabeza[0].length);
  }
  return linea.slice(0, b.numeroDesde) + String(n) + linea.slice(b.numeroHasta);
}

/**
 * El nado a otro nivel con un factor, BLOQUE a BLOQUE (su TP pega la sesión
 * entera en una línea: `bloquesDeLaLinea`): en un bloque con repeticiones
 * cambian las REPETICIONES, en múltiplos de su ciclo (un «PROG 1-4» entre
 * repeticiones, una rotación «2- A 2- B…»: `cicloDelBloque`) y pares en los
 * trozos cortos si eran pares; en un trozo suelto, sus metros con su grano.
 * Los multiplicadores de sección («2x»), los descansos y el reparto interno no
 * se tocan. PURA.
 */
export function escalarEnSuNotacion(texto: string, factor: number, opciones: { pares?: boolean } = {}): string {
  if (!(factor > 0) || Math.abs(factor - 1) < 0.02) return texto;
  const out: string[] = [];
  for (const l of texto.split(/\r?\n/)) {
    const linea = l.trim();
    if (!linea || SEPARADOR.test(linea) || MULTIPLICADOR.test(linea) || /^nataci[oó]n\s*$/i.test(linea)) {
      out.push(l);
      continue;
    }
    let nueva = linea;
    // De derecha a izquierda, para que las posiciones sigan valiendo.
    for (const b of bloquesDeLaLinea(linea).reverse()) {
      let n: number;
      if (b.tipo === "repeticiones") {
        const ciclo = cicloDelBloque(b);
        const multiplo = ciclo > 1 ? ciclo : opciones.pares !== false && b.dosis <= TROZO_CORTO_M && b.reps % 2 === 0 ? 2 : 1;
        n = Math.max(multiplo, Math.round((b.reps * factor) / multiplo) * multiplo);
      } else {
        const g = granoAlEscalar(b.dosis);
        n = Math.max(g, Math.round((b.dosis * factor) / g) * g);
      }
      nueva = conRepeticiones(nueva, b, n);
    }
    out.push(nueva);
  }
  return out.join("\n");
}

/** ⚠️ PARÁMETRO — cuánto puede apartarse un bloque del factor del nivel al escalar (relativo). */
export const BLOQUE_FUERA_DEL_FACTOR = 0.5;

/**
 * El nado llevado lo más cerca posible de unos metros (el reparto por nivel y
 * el ajuste de lo que propone swim-pro), TODOS sus bloques en proporción: cada
 * bloque prueba los múltiplos de su paso (su ciclo, sus pares, el grano de un
 * suelto) alrededor de lo proporcional, y gana la combinación que cae dentro
 * de la tolerancia con los bloques más cerca del factor (el juicio v2: «escala
 * solo el primer bloque»). Lo que gana se MIDE de verdad antes de darlo por
 * bueno. Si ninguna cae dentro, la más cercana (`dentro: false`). PURA.
 */
export function aSusMetros(texto: string, objetivo: number, tolerancia: number = TOLERANCIA_DE_VOLUMEN): { texto: string; metros: number; dentro: boolean } {
  const actuales = medirEnSuNotacion(texto).metros;
  if (!(actuales > 0) || !(objetivo > 0)) return { texto, metros: actuales, dentro: false };
  if (Math.abs(actuales - objetivo) / objetivo <= tolerancia && Math.abs(actuales - objetivo) / objetivo < 0.005) return { texto, metros: actuales, dentro: true };
  const f = objetivo / actuales;
  const lineas = texto.split(/\r?\n/);
  type Pieza = { linea: number; b: BloqueEnSuNotacion; v: number; paso: number; unidad: number; opciones: number[] };
  const piezas: Pieza[] = [];
  let k = 1;
  lineas.forEach((l, i) => {
    const linea = l.trim();
    if (SEPARADOR.test(linea)) return void (k = 1);
    const mult = MULTIPLICADOR.exec(linea);
    if (mult) return void (k = Number(mult[1]));
    if (!linea || /^nataci[oó]n\s*$/i.test(linea)) return;
    for (const b of bloquesDeLaLinea(l)) {
      const rep = b.tipo === "repeticiones";
      const v = rep ? b.reps : b.dosis;
      const ciclo = rep ? cicloDelBloque(b) : 1;
      const paso = rep ? (ciclo > 1 ? ciclo : b.dosis <= TROZO_CORTO_M && b.reps % 2 === 0 ? 2 : 1) : granoAlEscalar(b.dosis);
      const t = (v * f) / paso;
      // Ningún bloque se aparta del factor más que `BLOQUE_FUERA_DEL_FACTOR` (un «200/20"» no baja a «50/20"» para cuadrar).
      const todas = [...new Set([Math.floor(t) - 1, Math.floor(t), Math.ceil(t), Math.ceil(t) + 1].map((x) => Math.max(1, x) * paso))];
      const cerca = todas.filter((c) => Math.abs(c / v / f - 1) <= BLOQUE_FUERA_DEL_FACTOR);
      const opciones = cerca.length > 0 ? cerca : [todas.reduce((a, c) => (Math.abs(c / v - f) < Math.abs(a / v - f) ? c : a))];
      piezas.push({ linea: i, b, v, paso, unidad: (rep ? b.dosis : 1) * k, opciones });
    }
  });
  if (piezas.length === 0) return { texto, metros: actuales, dentro: false };
  // Si hay demasiadas combinaciones, solo el suelo y el techo de cada bloque.
  if (piezas.reduce((p, x) => p * x.opciones.length, 1) > 60_000) {
    for (const p of piezas) {
      const t = (p.v * f) / p.paso;
      p.opciones = [...new Set([Math.floor(t), Math.ceil(t)].map((x) => Math.max(1, x) * p.paso))];
    }
  }
  const factibles: Array<{ elegidas: number[]; nota: number; total: number }> = [];
  let cercana: { elegidas: number[]; d: number } = { elegidas: piezas.map((p) => p.v), d: Math.abs(actuales - objetivo) };
  const elegidas: number[] = [];
  const recorrer = (i: number, total: number, nota: number) => {
    if (i === piezas.length) {
      const d = Math.abs(total - objetivo);
      if (d / objetivo <= tolerancia) factibles.push({ elegidas: [...elegidas], nota, total });
      if (d < cercana.d) cercana = { elegidas: [...elegidas], d };
      return;
    }
    const p = piezas[i]!;
    for (const c of p.opciones) {
      elegidas.push(c);
      recorrer(i + 1, total + (c - p.v) * p.unidad, nota + (c / p.v - f) ** 2);
      elegidas.pop();
    }
  };
  recorrer(0, actuales, 0);
  const componer = (valores: readonly number[]) => {
    const nuevas = [...lineas];
    // De derecha a izquierda dentro de cada línea, para que las posiciones sigan valiendo.
    piezas
      .map((p, i) => ({ p, c: valores[i]! }))
      .sort((a, b) => a.p.linea - b.p.linea || b.p.b.numeroDesde - a.p.b.numeroDesde)
      .forEach(({ p, c }) => {
        const l = nuevas[p.linea]!;
        nuevas[p.linea] = conRepeticiones(l, p.b, c);
      });
    return nuevas.join("\n");
  };
  factibles.sort((a, b) => a.nota - b.nota || Math.abs(a.total - objetivo) - Math.abs(b.total - objetivo));
  for (const x of factibles.slice(0, 20)) {
    const t = componer(x.elegidas);
    const m = medirEnSuNotacion(t).metros;
    if (Math.abs(m - objetivo) / objetivo <= tolerancia) return { texto: t, metros: m, dentro: true };
  }
  const t = componer(cercana.elegidas);
  const m = medirEnSuNotacion(t).metros;
  return { texto: t, metros: m, dentro: Math.abs(m - objetivo) / objetivo <= tolerancia };
}

/**
 * ¿Un nado suyo (de su repertorio) sirve tal cual para el hueco? Su zona de más
 * metros es la del hueco y el lector mide todas sus líneas (para poder
 * repartirlo por nivel). Los metros y el techo ya los filtra `formasNuevas`. PURA.
 */
export function mismaFuncionEnSuNotacion(texto: string, f: Pick<FuncionDelNado, "zona">): boolean {
  const m = medirEnSuNotacion(texto, f.zona);
  if (!(m.metros > 0) || m.sinMedir.length > 0) return false;
  return f.zona === "Z1" ? m.zona === f.zona : metrosEnLaZona(texto, f.zona) > 0;
}

/**
 * ⚠️ PARÁMETRO — dos niveles cuyos pesos difieren más que esto no pueden
 * recibir el mismo nado (el juicio v2 del 26-oct: «N3, N6 y N8 salen
 * idénticos, todos con 2800 m»).
 */
export const NIVELES_DISTINTOS = 0.05;

/**
 * Su nado a cada nivel N1-N10: a SUS metros reales (los suyos × peso del
 * nivel / peso del de referencia), bloque a bloque y sin romper sus ciclos
 * (`aSusMetros`). Un nivel al que no se llega dentro de `tolerancia` sin
 * romper un ciclo NO recibe el nado (null), y tampoco el que saldría igual que
 * otro nivel de peso distinto. PURA.
 */
export function nadoPorNivel(
  texto: string,
  args: { nivel: number; pesos: ReadonlyMap<number, number>; zona?: string | null; tolerancia: number },
): Array<{ nivel: number; texto: string | null }> {
  const metros = medirEnSuNotacion(texto, args.zona ?? null).metros;
  const pr = args.pesos.get(args.nivel);
  const vistos = new Map<string, number>([[texto, pr ?? 1]]);
  const out: Array<{ nivel: number; texto: string | null }> = [];
  for (let n = 1; n <= 10; n++) {
    if (n === args.nivel) {
      out.push({ nivel: n, texto });
      continue;
    }
    const pn = args.pesos.get(n);
    if (!pr || !pn || !(metros > 0)) {
      out.push({ nivel: n, texto: null });
      continue;
    }
    // Primero a ±tolerancia; si con sus bloques no cabe (tres bloques gruesos: «4x250 3x200 2x200»), lo más cerca
    // a ±`TOLERANCIA_DE_VOLUMEN` antes que dejar al nivel sin nado (26-oct, en vivo: N3 se quedaba con el de N5).
    const estricto = aSusMetros(texto, (metros * pn) / pr, args.tolerancia);
    const a = estricto.dentro ? estricto : aSusMetros(texto, (metros * pn) / pr, Math.max(args.tolerancia, TOLERANCIA_DE_VOLUMEN));
    const igual = vistos.get(a.texto);
    const repetido = igual != null && Math.abs(pn / igual - 1) > NIVELES_DISTINTOS;
    if (!a.dentro || repetido) {
      out.push({ nivel: n, texto: null });
      continue;
    }
    if (igual == null) vistos.set(a.texto, pn);
    out.push({ nivel: n, texto: a.texto });
  }
  return out;
}

/**
 * El bloque con un progresivo DETRÁS de la última serie de trabajo (zona del
 * hueco o por encima) de un nado de zona de trabajo; null si la vuelta es
 * suave. En suave no aplica. PURA.
 */
export function progresivoEnLaVuelta(texto: string, zona: string): string | null {
  const z = Number(/Z(\d)/.exec(zona)?.[1] ?? 0);
  if (!(z > 1)) return null;
  const bloques: string[] = [];
  for (const linea of lineasDe(texto)) {
    if (SEPARADOR.test(linea) || MULTIPLICADOR.test(linea)) continue;
    for (const parte of linea.split(/-{3,}/)) for (const b of bloquesDeLaLinea(parte)) bloques.push(parte.slice(b.desde, b.hasta).trim());
  }
  const trabajo = (b: string) => Math.max(0, ...[...b.matchAll(/Z(\d)/gi)].map((m) => Number(m[1]))) >= z;
  const ultima = bloques.map(trabajo).lastIndexOf(true);
  if (ultima < 0) return null;
  return bloques.slice(ultima + 1).find((b) => /\bPROG/i.test(b)) ?? null;
}

/* -------------------------------------------------------------------------- */
/* La densidad de su principal (zona de trabajo)                                */
/* -------------------------------------------------------------------------- */

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — cuánto puede cambiar el descanso de su principal
 * en una zona de trabajo (s). 0 = el suyo exacto: la densidad es parte de la
 * sesión mientras él no diga lo contrario (juicio v2 del 26-oct; es la
 * pregunta 6 para él).
 */
export const DESCANSO_EN_ZONA_TOLERANCIA_S = 0;

/** Los pasos de UNA línea, con los rescates de `metrosEnLaZona` («Nado 2.500 m: 10x100 Z3 r20"»). PURA. */
function pasosDeLaLinea(linea: string): readonly Step[] | null {
  let p = parseWorkoutDescription(linea, "natacion");
  if (!p.structure && linea.includes(":")) p = parseWorkoutDescription(linea.slice(linea.indexOf(":") + 1), "natacion");
  if (!p.structure) {
    const junta = linea.slice(linea.indexOf(":") + 1).replace(/(\d)\s+(Z\d)/gi, "$1$2").replace(/\br(\d+)/gi, "r=$1");
    p = parseWorkoutDescription(junta, "natacion");
  }
  return p.structure?.steps ?? null;
}

/** Los descansos (s) detrás de los trozos escritos en `zona`, sin repetir y ordenados. PURA. */
export function descansosEnLaZona(texto: string, zona: string): number[] {
  const out = new Set<number>();
  const recorrer = (steps: readonly Step[]) => {
    steps.forEach((x, i) => {
      if (x.type === "repeat") return recorrer(x.children ?? []);
      const sig = steps[i + 1];
      if (x.type === "interval" && x.target?.zone === zona && sig?.type === "rest" && sig.duration_s) out.add(sig.duration_s);
    });
  };
  for (const linea of lineasDe(texto)) {
    if (SEPARADOR.test(linea) || MULTIPLICADOR.test(linea)) continue;
    const pasos = pasosDeLaLinea(linea);
    if (pasos) recorrer(pasos);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Si un nado conserva la densidad de SU principal en una zona de trabajo: sus
 * descansos en zona, los mismos (±`DESCANSO_EN_ZONA_TOLERANCIA_S`), y su
 * volumen en zona ±`VOLUMEN_EN_ZONA_TOLERANCIA`. null = la conserva; si no, el
 * motivo. En suave no aplica (Z1 es la sesión). PURA.
 */
export function densidadQueNoSeConserva(texto: string, original: string, zona: string, metrosDelHueco: number | null = null): string | null {
  if (zona === "Z1") return null;
  const suyoEnZona = metrosEnLaZona(original, zona);
  // Si su nado es SOLO la serie (todo en su zona), un trozo propuesto sin zona escrita («25 REM-25 CR») es de esa zona.
  const soloLaSerie = metrosDelHueco != null && metrosDelHueco > 0 && suyoEnZona >= metrosDelHueco * (1 - TOLERANCIA_DE_VOLUMEN);
  const enZona = metrosEnLaZona(texto, zona, { sinZonaCuenta: soloLaSerie });
  if (suyoEnZona > 0 && Math.abs(enZona - suyoEnZona) / suyoEnZona > VOLUMEN_EN_ZONA_TOLERANCIA) {
    return `${enZona} m en ${zona} y los suyos son ${suyoEnZona} (±${Math.round(VOLUMEN_EN_ZONA_TOLERANCIA * 100)} %)`;
  }
  const suyos = descansosEnLaZona(original, zona);
  if (suyos.length === 0) return null;
  const estos = descansosEnLaZona(texto, zona);
  const igual = estos.length > 0 && estos.every((d) => suyos.some((s) => Math.abs(d - s) <= DESCANSO_EN_ZONA_TOLERANCIA_S));
  return igual ? null : `descansa ${estos.length > 0 ? estos.map((d) => `${d}"`).join("/") : "sin descanso"} en ${zona} y el suyo es ${suyos.map((d) => `${d}"`).join("/")} (la densidad es suya)`;
}

/* -------------------------------------------------------------------------- */
/* Su calentamiento, de un nado suyo de la misma función                        */
/* -------------------------------------------------------------------------- */

/** Sus piezas de técnica (de `PIEZAS_SUYAS`, sin el progresivo ni el material). */
const TECNICA_DEL_CALENTAMIENTO: readonly string[] = ["OND", "SUB", "PMD", "DESC", "REM", "M", "BZ", "ESP", "PN", "RESP"];

/**
 * El marco de un nado SUYO de esa función, llevado a `metros`: sus bloques
 * hasta el primero con trabajo escrito en la zona (o por encima) son el
 * calentamiento, y los de después de su principal, la vuelta; uno por línea
 * (su TP los pega en una sola). Se descarta el que no tiene al menos dos
 * bloques antes (o uno que rota su técnica: «10x100/20" 2-Z1 2-AL … 2-5CL PROG»), el que tiene secciones («3x …»), palabras fuera de su
 * glosario, sin técnica (`TECNICA_DEL_CALENTAMIENTO`), líneas que el lector no mide, un trozo por encima de
 * `trozoMaximo`, o que no se lleva a los metros sin romper sus ciclos. Rota
 * con `semilla`. PURA.
 */
export function calentamientoDeSuRepertorio(
  textos: readonly string[],
  args: { zona: string; metros: number; trozoMaximo: number; semilla: number },
): { antes: string[]; despues: string[] } | null {
  const z = Number(/Z(\d)/.exec(args.zona)?.[1] ?? 0);
  if (!(z > 1) || textos.length === 0) return null;
  const seccion = (b: string) => /(?:^|\s)\d+\s*[xX]\s*$/.test(b) || /(?:^|\s)\d+\s*[xX]\s+\d/.test(b);
  for (let i = 0; i < textos.length; i++) {
    const texto = textos[(Math.abs(args.semilla) + i) % textos.length]!;
    // Sus tramos: su «------» (en su línea o pegado en la de TP) separa calentamiento, principal y vuelta.
    const tramos: string[][] = [[]];
    let roto = false;
    for (const linea of lineasDe(texto)) {
      if (SEPARADOR.test(linea)) {
        tramos.push([]);
        continue;
      }
      // Una sección «2x … -----»: no es un marco simple.
      if (MULTIPLICADOR.test(linea)) {
        roto = true;
        break;
      }
      linea.split(/-{3,}/).forEach((parte, k) => {
        if (k > 0) tramos.push([]);
        for (const b of bloquesDeLaLinea(parte)) tramos[tramos.length - 1]!.push(parte.slice(b.desde, b.hasta).trim());
      });
    }
    const conTrabajo = (b: string) => Math.max(0, ...[...b.matchAll(/Z(\d)/gi)].map((m) => Number(m[1]))) >= z;
    const llenos = tramos.filter((t) => t.length > 0);
    let antes: string[] = [];
    let despues: string[] = [];
    let principal = false;
    if (llenos.length >= 2) {
      // Con sus tramos: el primero es el calentamiento y el último, si no lleva trabajo y hay tres, la vuelta.
      antes = llenos[0]!.some(conTrabajo) ? [] : llenos[0]!;
      principal = llenos.slice(1).some((t) => t.some(conTrabajo));
      despues = llenos.length >= 3 && !llenos[llenos.length - 1]!.some(conTrabajo) ? llenos[llenos.length - 1]! : [];
    } else {
      // Sin tramos: hasta el primer bloque con trabajo en la zona, y lo de después de su principal.
      let fase: "antes" | "principal" | "despues" = "antes";
      for (const b of llenos[0] ?? []) {
        if (conTrabajo(b)) {
          if (fase === "despues") roto = true; // una segunda principal: no es un marco simple
          fase = fase === "despues" ? "despues" : "principal";
          principal = true;
        } else if (fase === "principal") fase = "despues";
        if (fase === "antes") antes.push(b);
        else if (fase === "despues") despues.push(b);
      }
    }
    // Varios bloques, o UNO que rota su técnica y su progresivo («10x100/20" 2-Z1 2-AL 50 ESP/50Z1 … 2-5CL PROG/5CLZ1»): su forma.
    const variado = antes.length >= 2 || (antes.length === 1 && rotacionesDe(antes[0]!).length >= 2);
    if (roto || !principal || !variado || [...antes, ...despues].some(seccion)) continue;
    const marco = [...antes, ...despues].join("\n");
    if (palabrasFueraDeSuGlosario(marco).length > 0) continue;
    // Su calentamiento lleva técnica (el juicio v2: «con su técnica y un progresivo corto»), no solo nado y PROG.
    if (!piezasDe(antes.join(" ")).some((p) => TECNICA_DEL_CALENTAMIENTO.includes(p))) continue;
    const a = aSusMetros(marco, args.metros);
    if (!a.dentro) continue;
    const m = medirEnSuNotacion(a.texto, "Z1");
    if (m.sinMedir.length > 0 || m.trozoMaximo > args.trozoMaximo) continue;
    const lineas = a.texto.split("\n");
    return { antes: lineas.slice(0, antes.length), despues: lineas.slice(antes.length) };
  }
  return null;
}

/**
 * ⚠️ PARÁMETRO — el trozo más largo de un calentamiento, aunque sus nados de
 * la función tengan uno más largo (un «1600 progresivo» no es un calentamiento):
 * dentro de su rango del corpus (trozo más largo P10-P90 = 200-600 m) y nunca el
 * «1100 Z1» de un solo trozo que tumbó el juicio v2.
 */
export const CALENTAMIENTO_TROZO_MAXIMO = 400;

/**
 * Las formas gratuitas de swim-pro para un hueco de zona de trabajo, con SU
 * densidad y SU calentamiento: la principal en su volumen en zona (±5 %) y con
 * su descanso exacto (`descansoEnZona`), el calentamiento de un nado suyo de la
 * misma función (`calentamientoDeSuRepertorio`; si no, de la zona de trabajo
 * vecina) o, si no hay, el de su
 * notación por varias líneas; y fuera la que no conserva su densidad. PURA.
 */
export function formasConSuDensidad(args: {
  funcion: FuncionDelNado;
  nivel: number;
  objetivo: string;
  original: string;
  evitar: readonly string[];
  sesionEntera: boolean;
  semilla: number;
  /** Sus nados de la misma zona (su repertorio), de donde sale el calentamiento. */
  suyos: readonly string[];
  /**
   * Y si ninguno sirve, los de la zona de trabajo vecina (Z3↔Z4): su
   * calentamiento es el de lo que viene detrás, una serie de trabajo, y en
   * Adarraga sus Z3 no tienen uno limpio y sus Z4 sí (medido el 26-oct).
   */
  vecinos?: readonly string[];
  /** Su material («BR PA») cuando es la única palanca de su nado (`materialDeSuNado`). */
  material?: string | null;
  cuantas?: number;
}): Array<{ texto: string; metros: number; formId: string }> {
  const zona = args.funcion.zona;
  const descansos = zona === "Z1" ? [] : descansosEnLaZona(args.original, zona);
  const trozoMaximo = Math.min(rangoDeSusNados(args.suyos).trozoMaximo, CALENTAMIENTO_TROZO_MAXIMO);
  return formasParaElHueco({
    funcion: args.funcion,
    nivel: args.nivel,
    objetivo: args.objetivo,
    evitar: args.evitar,
    cuantas: args.cuantas ?? 4,
    sesionEntera: args.sesionEntera,
    metrosEnZona: zona === "Z1" ? null : metrosEnLaZona(args.original, zona) || null,
    semilla: args.semilla,
    descansoEnZona: descansos.length === 1 ? descansos[0]! : null,
    calentamiento: (metros, intento) => {
      const a = { zona, metros, trozoMaximo, semilla: args.semilla + intento };
      return calentamientoDeSuRepertorio(args.suyos, a) ?? calentamientoDeSuRepertorio(args.vecinos ?? [], a);
    },
    trozoMaximo,
    material: args.material ?? null,
  })
    .filter((f) => densidadQueNoSeConserva(f.texto, args.original, zona, args.funcion.metros) == null)
    // Con su descanso, varias formas acaban en la misma principal («5x200/20" Z3»): una por principal.
    .filter((f, i, todas) => todas.findIndex((g) => principalDeLaForma(g.texto, zona) === principalDeLaForma(f.texto, zona)) === i);
}

/** La zona de trabajo vecina (Z3 → Z4, Z4 → Z3, Z5 → Z4): de donde sale su calentamiento si la suya no tiene. PURA. */
export function zonaDeTrabajoVecina(zona: string): string | null {
  const z = Number(/Z(\d)/.exec(zona)?.[1] ?? 0);
  return z === 3 ? "Z4" : z >= 4 ? `Z${z - 1}` : null;
}

/** La línea de la principal de una forma (la que escribe la zona). PURA. */
function principalDeLaForma(texto: string, zona: string): string {
  return lineasDe(texto).find((l) => new RegExp(`\\b${zona}\\b`, "i").test(l)) ?? texto;
}

/**
 * Su material tal como lo escribe («5x400/20" Z2 BR PA» → «BR PA»): las siglas
 * de su glosario que son material o pull/pies, en su orden y sin repetir, en
 * mayúscula. null = no lleva. PURA.
 */
export function materialDeSuNado(texto: string): string | null {
  const vistas: string[] = [];
  for (const m of texto.matchAll(/[A-Za-zÁÉÍÓÚÑáéíóúñ]+/g)) {
    const w = m[0].toUpperCase();
    const v = SWIM_VOCAB[w];
    if (!v || !(v.equipment || v.mode === "brazada" || v.mode === "patada")) continue;
    if (!vistas.includes(w)) vistas.push(w);
  }
  return vistas.length > 0 ? vistas.join(" ") : null;
}

/**
 * ⚠️ PARÁMETRO — cuántos bloques de nado suave «a secas» («2x400/20" Z1», sin
 * ejercicio, material, estilo, respiración ni progresivo) caben ENTRE el
 * primero y el último (el encargo del 26-oct: «nada de relleno»).
 */
export const RELLENO_EN_MEDIO_MAXIMO = 1;

/** El relleno de un nado propuesto: sus bloques de nado a secas en medio, si pasan de `RELLENO_EN_MEDIO_MAXIMO`; null = no hay. PURA. */
export function rellenoDelNado(texto: string): string | null {
  const lineas = lineasDe(texto).filter((l) => !SEPARADOR.test(l) && !MULTIPLICADOR.test(l));
  const aSecas = lineas.slice(1, -1).filter((l) => {
    const contenido = l.replace(/^(?:\d+\s*[xX]\s*)?\d{2,4}\s*(?:\/\s*\d+\s*["']{0,2}\.?)?/, "").replace(/\b(?:Z[12]|CR)\b/gi, "").trim();
    return contenido === "";
  });
  return aSecas.length > RELLENO_EN_MEDIO_MAXIMO ? `relleno: ${aSecas.length} bloques de nado a secas en medio («${aSecas.slice(0, 2).join("», «")}»)` : null;
}

/**
 * En un nado de zona de trabajo, los trozos del CALENTAMIENTO (antes de la
 * primera línea con su zona o por encima) que no dicen zona llevan «Z1»
 * (juicio del 26-oct: «350 TUBO PULL» iba suelto, sin zona). Los progresivos se
 * quedan como están. En suave no hace falta: lo que no dice zona ya es Z1. PURA.
 */
export function conZonaEnElCalentamiento(texto: string, zona: string): string {
  const z = Number(/Z(\d)/.exec(zona)?.[1] ?? 0);
  if (!(z > 1)) return texto;
  const lineas = texto.split("\n");
  const primera = lineas.findIndex((l) => Math.max(0, ...[...l.matchAll(/Z(\d)/gi)].map((m) => Number(m[1]))) >= z);
  if (primera <= 0) return texto;
  return lineas
    .map((l, i) => (i < primera && l.trim() && !/Z\d/i.test(l) && !/\bPROG/i.test(l) && !SEPARADOR.test(l.trim()) && !MULTIPLICADOR.test(l.trim()) ? `${l.trimEnd()} Z1` : l))
    .join("\n");
}

/**
 * ⚠️ PARÁMETRO — un trozo SUELTO (sin repeticiones) más largo que esto va en
 * múltiplos de 100 o en series: «350 TUBO PULL» no es de su gramática (juicio
 * del 26-oct); «200/20"», «300», «400» sí.
 */
export const SUELTO_SIN_SERIE_MAXIMO_M = 200;

/** Los trozos sueltos que no son de su gramática (más de `SUELTO_SIN_SERIE_MAXIMO_M` y no múltiplo de 100). PURA. */
export function sueltosFueraDeSuGramatica(texto: string): string[] {
  const out: string[] = [];
  for (const linea of lineasDe(texto)) {
    for (const parte of linea.split(/-{3,}/)) {
      for (const b of bloquesDeLaLinea(parte)) {
        if (b.tipo === "suelto" && b.dosis > SUELTO_SIN_SERIE_MAXIMO_M && b.dosis % 100 !== 0) out.push(parte.slice(b.desde, b.hasta).trim());
      }
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Su principal: el mínimo estructural y la zona con su descanso                */
/* -------------------------------------------------------------------------- */

/**
 * Su alternancia escrita que el lector no desdobla («4x400/40" Z2 1y2 BR PA 3
 * pa 4 N»: el lector pone las cuatro con palas), o las impares/pares dichas.
 */
const ALTERNANCIA_ESCRITA = /\b\d+\s*y\s*\d+\b.*\b\d+\s*(?:pa|y)\s*\d+\b|\bimpares\b|\bpares\b/i;

/** La principal de un nado en su notación: los pasos y si su texto dice alternancia. */
export interface PrincipalEnSuNotacion {
  pasos: Step[];
  lineas: string[];
  alternanciaEscrita: boolean;
}

/**
 * La PRINCIPAL de un nado en su notación: la sección con más metros en `zona`
 * — una línea suelta, o las líneas de un «3x» hasta su «-----» (o hasta el
 * final: así lo mide `medirEnSuNotacion`), que van como UNA repetición
 * anidada («3x / 8x50/10" Z6 / 2x50/10" Z1» = 3x(8x50 Z6 + 2x50 Z1)). null si
 * nada lleva la zona. PURA.
 */
export function principalEnSuNotacion(texto: string, zona: string): PrincipalEnSuNotacion | null {
  const r = seccionesConSuPrincipal(texto, zona);
  if (!r) return null;
  const s = r.secciones[r.principal]!;
  const pasos: Step[] = s.k > 1 ? [{ type: "repeat", reps: s.k, children: s.pasos }] : s.pasos;
  return { pasos, lineas: s.lineas, alternanciaEscrita: s.lineas.some((l) => ALTERNANCIA_ESCRITA.test(l)) };
}

/** Una sección de un nado en su notación: una línea suelta o las de un «3x» (con su multiplicador). */
interface SeccionEnSuNotacion {
  k: number;
  lineas: string[];
  pasos: Step[];
}

/** Las secciones de un nado y cuál es su principal (la de más metros en `zona`); null si nada lleva la zona. PURA. */
function seccionesConSuPrincipal(texto: string, zona: string): { secciones: SeccionEnSuNotacion[]; principal: number } | null {
  type Seccion = SeccionEnSuNotacion;
  const secciones: Seccion[] = [];
  let abierta: Seccion | null = null;
  for (const linea of lineasDe(texto)) {
    if (SEPARADOR.test(linea)) {
      abierta = null;
      continue;
    }
    const mult = MULTIPLICADOR.exec(linea);
    if (mult) {
      abierta = { k: Number(mult[1]), lineas: [], pasos: [] };
      secciones.push(abierta);
      continue;
    }
    const pasos = pasosDeLaLinea(linea);
    if (!pasos) continue;
    if (abierta) {
      abierta.lineas.push(linea);
      abierta.pasos.push(...pasos);
    } else secciones.push({ k: 1, lineas: [linea], pasos: [...pasos] });
  }
  let mejor: { i: number; m: number } | null = null;
  secciones.forEach((s, i) => {
    const m = metrosEnZonaDeLosPasos(s.pasos, zona, s.k);
    if (m > 0 && (!mejor || m > mejor.m)) mejor = { i, m };
  });
  if (!mejor) return null;
  return { secciones, principal: (mejor as { i: number }).i };
}

/**
 * ⚠️ PARÁMETRO — lo de antes de la principal (calentamiento, técnica y
 * activación) como mucho pesa esto del nado. Procedencia: backlog P0 del juez
 * de la vuelta 3 del bucle de swim-pro (30-oct-2026: «calentamiento + técnica
 * + activación ≤ 45 % del total»; S09, 1500 m de técnica antes de una
 * principal de 900). En el nado de las Alternativas NUNCA más estricto que SU
 * original: sus propios Z6 llevan el 60 % antes de la serie (S06 de la vuelta
 * 3), y la alternativa copia su forma (`preSerieQueSePasa`).
 */
export const PRE_SERIE_MAXIMA_DEL_NADO = 0.45;

/** ⚠️ PARÁMETRO — holgura sobre ese tope: llevar su nado a otros metros (`aSusMetros`, de repetición en repetición) mueve el reparto un par de puntos. */
export const PRE_SERIE_HOLGURA = 0.02;

/** Parte (0-1) de los metros de un nado que va ANTES de su principal en `zona` (null si no hay principal o no se mide). PURA. */
export function pesoDeLaPreSerie(texto: string, zona: string): number | null {
  const r = seccionesConSuPrincipal(texto, zona);
  if (!r) return null;
  const metros = (s: SeccionEnSuNotacion) => s.k * summarizeWorkload({ version: 1, steps: s.pasos }).total_distance_m;
  const total = r.secciones.reduce((a, s) => a + metros(s), 0);
  if (total <= 0) return null;
  return r.secciones.slice(0, r.principal).reduce((a, s) => a + metros(s), 0) / total;
}

/**
 * Motivo si lo de antes de la principal pesa más de `PRE_SERIE_MAXIMA_DEL_NADO`
 * y más que en SU original (null = bien). En suave no aplica: no hay
 * principal, Z1 es la sesión. PURA.
 */
export function preSerieQueSePasa(texto: string, original: string, zona: string): string | null {
  if (Number(/Z(\d)/.exec(zona)?.[1] ?? 0) < 2) return null;
  const este = pesoDeLaPreSerie(texto, zona);
  if (este == null) return null;
  const suyo = pesoDeLaPreSerie(original, zona) ?? 0;
  const tope = Math.max(PRE_SERIE_MAXIMA_DEL_NADO, suyo);
  if (este <= tope + PRE_SERIE_HOLGURA) return null;
  return `lo de antes de la principal se come el ${Math.round(este * 100)} % del nado (como mucho el ${Math.round(tope * 100)} %): menos técnica delante y más peso en la serie`;
}

/**
 * Las condiciones estructurales de su principal (`main-quality.ts`), con la
 * alternancia que él escribe y el lector no desdobla. PURA.
 */
export function condicionesEnSuNotacion(texto: string, zona: string): CondicionEstructural[] {
  const p = principalEnSuNotacion(texto, zona);
  if (!p) return [];
  const c = condicionesDeLaSerie(p.pasos, zona);
  return p.alternanciaEscrita && !c.includes("alternancia") ? [...c, "alternancia"] : c;
}

/** El trozo más largo escrito en `zona` (m; 0 = ninguno). PURA. */
export function trozoMaximoEnLaZona(texto: string, zona: string): number {
  let max = 0;
  const recorrer = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat") recorrer(s.children ?? []);
      else if (s.type === "interval" && s.target?.zone === zona) max = Math.max(max, s.distance_m ?? 0);
    }
  };
  for (const linea of lineasDe(texto)) {
    if (SEPARADOR.test(linea) || MULTIPLICADOR.test(linea)) continue;
    const pasos = pasosDeLaLinea(linea);
    if (pasos) recorrer(pasos);
  }
  return max;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — desde esta zona, el trozo en la zona no pasa del
 * más largo de SU original: la densidad son el descanso Y el trozo. Su «3x
 * 8x50/10" Z6» se convirtió en «12x100/10" Z6» (mismo descanso, mismos 1200 m,
 * trozo doble): un umbral rotulado como Z6 (juicio S11 de la vuelta 1).
 */
export const ZONA_DEL_TROZO_SUYO = 5;

/**
 * Lo que tumba la PRINCIPAL de un nado de trabajo (Z2 o más) en su notación
 * (vacío = vale): el mínimo estructural (2 de 4, petición expresa del
 * entrenador en la vuelta 1), el trozo en la zona no más largo que el suyo
 * desde `ZONA_DEL_TROZO_SUYO`, y zona, descanso y dosis
 * (`motivoDeZonaYDescanso`). En suave no aplica: Z1 es la sesión. PURA.
 */
export function principalQueNoCumple(
  texto: string,
  ctx: { zona: string; original: string; dosisEnZonaM?: number | null; nivel?: number | null },
): string[] {
  const z = Number(/Z(\d)/.exec(ctx.zona)?.[1] ?? 0);
  if (z < 2) return [];
  const p = principalEnSuNotacion(texto, ctx.zona);
  if (!p) return [];
  const motivos: string[] = [];
  const plano = motivoDelMinimo(condicionesEnSuNotacion(texto, ctx.zona), ctx.zona);
  if (plano) motivos.push(plano);
  if (z >= ZONA_DEL_TROZO_SUYO) {
    const suyo = trozoMaximoEnLaZona(ctx.original, ctx.zona);
    const este = trozoMaximoEnLaZona(texto, ctx.zona);
    if (suyo > 0 && este > suyo) motivos.push(`trozos de ${este} m en ${ctx.zona} y los suyos son de ${suyo} como mucho (la densidad es su descanso y su trozo)`);
  }
  const zonaYDescanso = motivoDeZonaYDescanso(p.pasos, ctx.zona, { dosisM: ctx.dosisEnZonaM ?? null, nivel: ctx.nivel ?? null });
  if (zonaYDescanso) motivos.push(zonaYDescanso);
  const preSerie = preSerieQueSePasa(texto, ctx.original, ctx.zona);
  if (preSerie) motivos.push(preSerie);
  return motivos;
}
