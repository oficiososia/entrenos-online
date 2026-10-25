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
 *   · ni c7 ni apneas, ni respirar de lado con tubo (`alternativas-del-hueco.ts`).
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
import { SWIM_MARK_PATTERNS, SWIM_PHRASES, SWIM_VARIADO_RE, SWIM_VOCAB } from "@/lib/workouts/vocabulario-natacion";

import { granoAlEscalar, incoherencias, piezasDe, respiracionProhibida, TROZO_CORTO_M, zonaConMasVolumen, type FuncionDelNado } from "./alternativas-del-hueco";
import { TOLERANCIA_DE_VOLUMEN } from "./variedad-del-nado";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                   */
/* -------------------------------------------------------------------------- */

/** ⚠️ PARÁMETRO — cuánto pueden apartarse los metros con material de los suyos (el juicio del 26-oct). */
export const MATERIAL_TOLERANCIA = 0.25;

/** ⚠️ PARÁMETRO DE DOCTRINA — el volumen en su zona de trabajo (Z3 o más) frente al suyo: −/+ (la banda de `formasNuevas`, +15 %). */
export const VOLUMEN_EN_ZONA_TOLERANCIA = 0.15;

/** Los metros escritos en `zona` (línea a línea, con sus secciones). PURA. */
export function metrosEnLaZona(texto: string, zona: string): number {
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
    total += (volumenEnZona(p.structure.steps ?? [], zona) || 0) * k;
  }
  return total;
}

function volumenEnZona(steps: readonly Step[], zona: string, k = 1): number {
  let m = 0;
  for (const x of steps) {
    if (x.type === "repeat") m += volumenEnZona(x.children ?? [], zona, k * Math.max(1, x.reps ?? 1));
    else if (x.type === "interval" && x.distance_m && x.target?.zone === zona) m += x.distance_m * k;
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
 * confirmado (el juicio del 26-oct: «VML» aparece en sus textos dentro de
 * series —«100RESPC5/100VML», «4x150/15" AL VML»— y no sabemos qué es; el
 * glosario la traduce como «virajes muy largos» sin dictado con fecha). No se
 * ponen en lo generado hasta que él lo diga.
 */
export const CODIGOS_SIN_CONFIRMAR: readonly string[] = ["VML"];

/* -------------------------------------------------------------------------- */
/* Comprobar                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Lo que tumba un nado propuesto en su notación (vacío = vale). `original` es
 * su nado del hueco; `rango`, el de sus nados de esa función. PURA.
 */
export function comprobarEnSuNotacion(
  texto: string,
  ctx: { funcion: FuncionDelNado; original: string; rango: RangoDeSusNados },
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
  if (ctx.funcion.zona !== "Z1") {
    const suyoEnZona = metrosEnLaZona(ctx.original, ctx.funcion.zona);
    const enZona = metrosEnLaZona(texto, ctx.funcion.zona);
    if (suyoEnZona > 0 && Math.abs(enZona - suyoEnZona) / suyoEnZona > VOLUMEN_EN_ZONA_TOLERANCIA) {
      motivos.push(`${enZona} m en ${ctx.funcion.zona} y los suyos son ${suyoEnZona} (±${Math.round(VOLUMEN_EN_ZONA_TOLERANCIA * 100)} %)`);
    }
  }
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
  motivos.push(...incoherencias(texto));
  return motivos;
}

/* -------------------------------------------------------------------------- */
/* Por nivel: repeticiones, no su reparto                                       */
/* -------------------------------------------------------------------------- */

/**
 * El nado a otro nivel con un factor: en un bloque con repeticiones cambian
 * las REPETICIONES (pares si eran pares, al menos 1); en un trozo suelto,
 * sus metros con su grano. Los multiplicadores de sección («2x»), los
 * descansos y el reparto interno no se tocan. PURA.
 */
export function escalarEnSuNotacion(texto: string, factor: number, opciones: { pares?: boolean } = {}): string {
  if (!(factor > 0) || Math.abs(factor - 1) < 0.02) return texto;
  const out: string[] = [];
  const crudas = texto.split(/\r?\n/);
  for (const l of crudas) {
    const linea = l.trim();
    if (!linea || SEPARADOR.test(linea) || MULTIPLICADOR.test(linea) || /^nataci[oó]n\b/i.test(linea)) {
      out.push(l);
      continue;
    }
    const reps = /^(\d+)(\s*[xX]\s*)(\d{2,4})/.exec(linea);
    if (reps) {
      const n = Number(reps[1]);
      // Un «PROG 1-4» entre repeticiones es un ciclo de 4: van en múltiplos de él
      // (el juez, 26-oct: «7x25 PROG 1-4 rompe sus 2 ciclos de 4»).
      const prog = /(?<!\d)\bPROG\s*(\d)\s*-\s*(\d)\b/i.exec(linea);
      const ciclo = prog ? Number(prog[2]) - Number(prog[1]) + 1 : 0;
      // Sus parejas: en los trozos cortos y en las alternancias («1-Z1 1-M»), pares si eran pares.
      const metrosDelTrozo = Number(reps[3]);
      const pareja = metrosDelTrozo <= TROZO_CORTO_M || /(?:^|\s)\d-\s*\S/.test(linea);
      const multiplo = ciclo > 1 && n % ciclo === 0 ? ciclo : opciones.pares !== false && pareja && n % 2 === 0 ? 2 : 1;
      const r = Math.max(multiplo, Math.round((n * factor) / multiplo) * multiplo);
      out.push(linea.replace(/^\d+/, String(r)));
      continue;
    }
    const suelto = /^(\d{2,4})(?=\s*(?:\/|Z\d|[A-Za-zÁ-ú]|$))/.exec(linea);
    if (suelto) {
      const m = Number(suelto[1]);
      const g = granoAlEscalar(m);
      out.push(linea.replace(/^\d{2,4}/, String(Math.max(g, Math.round((m * factor) / g) * g))));
      continue;
    }
    out.push(l);
  }
  return out.join("\n");
}

/**
 * El nado llevado lo más cerca posible de unos metros (el reparto por nivel y
 * el ajuste de lo que propone swim-pro): se prueban factores alrededor del
 * proporcional, primero con sus pares. El primero que cae dentro de la
 * tolerancia; si ninguno, el más cercano. PURA.
 */
export function aSusMetros(texto: string, objetivo: number, tolerancia: number = TOLERANCIA_DE_VOLUMEN): { texto: string; metros: number; dentro: boolean } {
  const actuales = medirEnSuNotacion(texto).metros;
  if (!(actuales > 0) || !(objetivo > 0)) return { texto, metros: actuales, dentro: false };
  const base = objetivo / actuales;
  let mejor = { texto, metros: actuales, d: Math.abs(actuales - objetivo) / objetivo };
  // Siempre con sus pares y sus ciclos: soltarlos para cuadrar metros daba «7x25 PROG 1-4».
  for (const pares of [true]) {
    for (let k = 0; k <= 30; k++) {
      for (const f of k === 0 ? [base] : [base * (1 - 0.02 * k), base * (1 + 0.02 * k)]) {
        const t = escalarEnSuNotacion(texto, f, { pares });
        const m = medirEnSuNotacion(t).metros;
        const d = Math.abs(m - objetivo) / objetivo;
        if (d <= tolerancia) return { texto: t, metros: m, dentro: true };
        if (d < mejor.d - 0.005) mejor = { texto: t, metros: m, d };
      }
    }
  }
  return { texto: mejor.texto, metros: mejor.metros, dentro: mejor.d <= tolerancia };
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
