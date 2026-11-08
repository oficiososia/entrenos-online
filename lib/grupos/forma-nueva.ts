/**
 * forma-nueva.ts — CAMBIAR LA FORMA DE LAS SERIES, no solo sumar repeticiones
 * (25-oct-2026, encargo: «cuando un hueco de series lleva ya 2 o más semanas
 * con la misma forma, la propuesta por defecto es otra forma de SU
 * repertorio»). Puro: sin BD.
 *
 * ── LO INNEGOCIABLE Y LO QUE VARÍA (su doctrina: variedad sí, en la familia) ─
 * Innegociable: la DISCIPLINA, la FUNCIÓN (una serie, no un rodaje) y la ZONA
 * PRINCIPAL (la de trabajo, Z3 o más, con más volumen), y el VOLUMEN EN ESA
 * ZONA (y por encima), que queda igual o algo mayor (`PARAMETROS_DE_FORMA`).
 * Varía: la forma (repeticiones, piezas, recuperaciones, el orden).
 *
 * ── DE DÓNDE SALEN ──────────────────────────────────────────────────────────
 * De SU repertorio: lo que él planificó en TrainingPeaks a los atletas del
 * grupo (`corpus_sesiones`, deduplicado por texto) y sus peldaños de la
 * biblioteca de esa disciplina y zona (`forma-nueva-queries.ts`). Nunca se
 * inventa una forma aquí. Lo que se usó en las semanas de antes va detrás.
 *
 * En NATACIÓN su serie es la sesión de técnica por series (no un continuo):
 * la zona principal es la de más metros (en suave, Z1), el volumen son sus
 * metros (los planificados de TP, o los que suma el texto), nada puede ir por
 * encima de la zona más alta que escribió, y si la suya usa palancas (técnica,
 * material, estilos) la nueva también (la regla de «Alternativas» del nado,
 * alternativas-del-hueco-queries.ts).
 *
 * «La misma forma» es el MISMO MOLDE (`moldeDe`, progresar-por-tendencia.ts:
 * el texto con cada número como #): «3x1’Z5/1’Z1» y «4x1’Z5/1’Z1» son la misma
 * forma con más repeticiones.
 *
 * Lo usan `duplicar-huecos.ts` (la propuesta por defecto y sus alternativas en
 * la vista previa) y `alternativas-del-hueco-queries.ts` («Alternativas» del
 * modal del hueco en carrera y bici).
 */

import { medidaDelTexto, moldeDe } from "@/lib/periodization/progresar-por-tendencia";
import { PASO_DE_VOLUMEN } from "@/lib/periodization/siguiente-peldano";
import { esRodaje, ZONA_DE_CALIDAD_DESDE } from "@/lib/periodization/progresar-texto";
import { normalizarTexto } from "@/lib/workouts/sesion-leida";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { palancasDe } from "@/lib/library/pedido/natacion";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import type { Step } from "@/lib/workouts/structure";

import { metrosDelTexto, zonaMasAltaEscrita } from "./alternativas-del-hueco";

export interface ParametrosDeForma {
  /** Desde cuántas semanas con el mismo molde se propone otra forma. */
  semanasConLaMismaForma: number;
  /** La banda del volumen en zona de la forma nueva frente a la actual (−/+). */
  bajadaMaxima: number;
  subidaMaxima: number;
  /** Cuántas alternativas se enseñan. */
  maximas: number;
  /** Desde qué zona es trabajo (la zona principal de una serie). */
  zonaDeTrabajoDesde: number;
  /** Cuántas series SEGUIDAS puede copiar de otra sesión de su semana (más es copiarle un bloque: el calentamiento). */
  seriesCopiadasMaximas: number;
  /** La pieza de su zona más alta: lo que puede cambiar de largo en otra forma (×min…×max): el ESTÍMULO. */
  bandaDeLaPieza: { min: number; max: number };
  /** Nado: cuánto puede discrepar lo que mide el lector de los metros de TP antes de no creerle (lectura parcial). */
  desacuerdoConTp: number;
  /**
   * Un NADO que lleva estas semanas IDÉNTICO (el mismo texto, una meseta de su serie) rota a otra forma de su
   * repertorio con sus mismos metros (±«igual»), su zona y su función, aunque su serie lo deje igual.
   */
  semanasIgualParaRotarElNado: number;
}

/**
 * ⚠️ PARÁMETROS DE DOCTRINA — propuesta inicial, A CALIBRAR POR EL ENTRENADOR.
 *   · 2 semanas: el encargo («2 o más semanas con la misma forma»).
 *   · −5 % / +15 %: «equivalente o algo mayor»; −5 % es el «igual» de su
 *     clasificación de pasos (`PASO_DE_VOLUMEN.igual`, siguiente-peldano.ts:
 *     de ahí sale, no es otro número) y
 *     +15 % la banda que mide «la misma función» en las prueba ciega.
 *   · 4 alternativas: las del modal de natación (`ALTERNATIVAS_MAXIMAS`).
 *   · trabajo desde Z3 (`ZONA_DE_CALIDAD_DESDE`, progresar-texto.ts: la misma
 *     «calidad» de toda la progresión): por debajo es rodaje o recuperación.
 *   · 1 serie seguida copiada de otra sesión de la semana (un `200Z1` o un
 *     `8x50 prog 1-4` se repiten solos); dos o más seguidas son un bloque
 *     copiado (4-nov-2026, el juez ciego: «repite el calentamiento del lunes»).
 *   · la pieza de su zona más alta, de ×0,5 a ×2 (4-nov-2026, PROPUESTA: el
 *     juez ciego cazó `10x1'Z5` → `2x6'Z5`, el mismo tiempo en zona y otro
 *     estímulo).
 *   · nado: si el lector lo lee a medias y se aparta más de ±10 % de los
 *     metros de TP, manda TP (`1600 LOCOMOTOR Z1-Z2` no lo lee y mide 1.000 de
 *     2.600 m); si lo lee entero, manda el texto.
 *   · un nado idéntico 2 semanas seguidas rota (ronda 4, 7-nov-2026; su doctrina
 *     #12 «varía, no copies»: él repite literal ~1 de cada 4 nados y los tres
 *     jueces ciegos del AJUSTE cazaron 4-5 de 5 nados copiados): a sus mismos
 *     metros (±5 %, el «igual»), su zona y su función. No rota el que sube por
 *     su racha (su serie manda) ni la calidad de un IMPACTO (sube).
 */
export const PARAMETROS_DE_FORMA: Readonly<ParametrosDeForma> = Object.freeze({
  semanasConLaMismaForma: 2,
  bajadaMaxima: PASO_DE_VOLUMEN.igual,
  subidaMaxima: 0.15,
  maximas: 4,
  zonaDeTrabajoDesde: ZONA_DE_CALIDAD_DESDE,
  seriesCopiadasMaximas: 1,
  bandaDeLaPieza: Object.freeze({ min: 0.5, max: 2 }),
  desacuerdoConTp: 0.1,
  semanasIgualParaRotarElNado: 2,
});

/** La función de una serie: su zona principal y el volumen en ella y por encima. */
export interface FuncionDeLaSerie {
  zona: string;
  /** Segundos (o metros, si no hay nada en tiempo) en la zona principal y por encima; en nado, sus metros. */
  volumen: number;
  unidad: "s" | "m";
  /** Nado: la zona más alta que escribe y si usa palancas (técnica, material, estilos). */
  techo?: string | null;
  palancas?: boolean;
}

/** Una forma de su repertorio, medida. */
export interface FormaDelRepertorio {
  clave: string;
  origen: "corpus" | "biblioteca";
  disciplina: string;
  /** El texto, como lo escribió él (el cuerpo, sin la cabecera del Libre). */
  texto: string;
  duracionS: number | null;
  distanciaM: number | null;
  workoutId: number | null;
  funcion: FuncionDeLaSerie;
  /** Su molde (`moldeDe`): lo que la distingue como forma. */
  molde: string;
}

function numeroDeZona(z: string | null | undefined): number {
  return Number(/Z(\d)/i.exec(z ?? "")?.[1] ?? 0);
}

/** Segundos y metros por zona de una estructura (las repeticiones multiplican). PURA. */
export function volumenPorZona(steps: readonly Step[]): { s: Map<string, number>; m: Map<string, number> } {
  const s = new Map<string, number>();
  const m = new Map<string, number>();
  const visitar = (xs: readonly Step[], k: number) => {
    for (const x of xs) {
      if (x.type === "repeat") visitar(x.children ?? [], k * Math.max(1, x.reps ?? 1));
      else if (x.type === "interval" && x.target?.zone) {
        if (x.duration_s) s.set(x.target.zone, (s.get(x.target.zone) ?? 0) + x.duration_s * k);
        if (x.distance_m) m.set(x.target.zone, (m.get(x.target.zone) ?? 0) + x.distance_m * k);
      }
    }
  };
  visitar(steps, 1);
  return { s, m };
}

/**
 * La función de una SERIE: la zona de trabajo (≥ Z3) con más volumen (a
 * igualdad, la más alta) y lo que lleva en ella y por encima. null si es un
 * rodaje, no se lee o no tiene trabajo. PURA.
 */
export function funcionDeLaSerie(
  texto: string,
  disciplina: string,
  p: ParametrosDeForma = PARAMETROS_DE_FORMA,
  /** Nado: los metros planificados (los de TP), si se saben. */
  distanciaM: number | null = null,
): FuncionDeLaSerie | null {
  if (disciplina !== "carrera" && disciplina !== "ciclismo" && disciplina !== "natacion") return null;
  const cuerpo = partirLibre(texto).cuerpo.trim() || texto.trim();
  if (!cuerpo) return null;
  if (disciplina === "natacion") return funcionDelNadoPorSeries(cuerpo, distanciaM);
  if (esRodaje(cuerpo, disciplina as DisciplineCode)) return null;
  const r = parseWorkoutDescription(cuerpo, disciplina as DisciplineCode);
  if (!r.structure) return null;
  const { s, m } = volumenPorZona(r.structure.steps ?? []);
  const elegir = (mapa: Map<string, number>): { zona: string; volumen: number } | null => {
    let mejor: string | null = null;
    for (const [z, v] of mapa) {
      if (numeroDeZona(z) < p.zonaDeTrabajoDesde) continue;
      if (mejor == null || v > mapa.get(mejor)! || (v === mapa.get(mejor)! && numeroDeZona(z) > numeroDeZona(mejor))) mejor = z;
    }
    if (!mejor) return null;
    let volumen = 0;
    for (const [z, v] of mapa) if (numeroDeZona(z) >= numeroDeZona(mejor)) volumen += v;
    return { zona: mejor, volumen };
  };
  const enTiempo = elegir(s);
  if (enTiempo) return { ...enTiempo, unidad: "s" };
  const enMetros = elegir(m);
  return enMetros ? { ...enMetros, unidad: "m" } : null;
}

/** Un nado por series (no un continuo): su zona de más metros, sus metros, su techo y sus palancas. */
function funcionDelNadoPorSeries(cuerpo: string, distanciaM: number | null): FuncionDeLaSerie | null {
  const r = parseWorkoutDescription(cuerpo, "natacion");
  if (!r.structure) return null;
  const pasos = r.structure.steps ?? [];
  const series = pasos.some((x) => x.type === "repeat") || pasos.filter((x) => x.type === "interval").length > 2;
  if (!series) return null;
  const { m } = volumenPorZona(pasos);
  let zona: string | null = null;
  for (const [z, v] of m) if (zona == null || v > m.get(zona)!) zona = z;
  const metros = distanciaM && distanciaM > 0 ? distanciaM : metrosDelTexto(cuerpo);
  if (!zona || !(metros > 0)) return null;
  return { zona, volumen: metros, unidad: "m", techo: zonaMasAltaEscrita(cuerpo), palancas: palancasDe(cuerpo).size > 0 };
}

/** El molde de un texto (su forma), sin la cabecera del Libre. PURA. */
export function moldeDelTexto(texto: string): string {
  return moldeDe(partirLibre(texto).cuerpo.trim() || texto.trim()).clave;
}

/**
 * ¿Lleva ya `semanasConLaMismaForma` semanas con la misma forma? `serie` son
 * sus textos, del más antiguo al de la semana de origen (`serieDeLaSesion`).
 * PURA.
 */
export function formaRepetida(serie: readonly string[], p: ParametrosDeForma = PARAMETROS_DE_FORMA): boolean {
  const n = Math.max(2, p.semanasConLaMismaForma);
  if (serie.length < n) return false;
  const ultimas = serie.slice(-n).map(moldeDelTexto);
  return ultimas.every((x) => x === ultimas[0]);
}

/**
 * ¿Un nado que lleva `semanasIgualParaRotarElNado` semanas con el MISMO texto (`serie`, del más antiguo al de la
 * semana de origen)? El que rota aunque su serie lo deje en meseta. PURA.
 */
export function nadoCopiado(serie: readonly string[], p: ParametrosDeForma = PARAMETROS_DE_FORMA): boolean {
  const n = Math.max(1, Math.floor(p.semanasIgualParaRotarElNado));
  if (serie.length < n) return false;
  const ultimas = serie.slice(-n).map((x) => x.replace(/\s+/g, " ").trim());
  return ultimas.every((x) => x === ultimas[0]);
}

/** Una forma medida (null si no es una serie). PURA. */
export function medirForma(
  x: Omit<FormaDelRepertorio, "funcion" | "molde">,
  p: ParametrosDeForma = PARAMETROS_DE_FORMA,
): FormaDelRepertorio | null {
  const funcion = funcionDeLaSerie(x.texto, x.disciplina, p, x.distanciaM);
  return funcion ? { ...x, funcion, molde: moldeDelTexto(x.texto) } : null;
}

/**
 * Las formas de SU repertorio que pueden sustituir a `actual` (la serie de la
 * semana destino, ya progresada): misma disciplina y zona principal, otra
 * forma (otro molde, que no sea una de `usadas`) y el volumen en zona dentro
 * de la banda. Las de antes, las no usadas; luego las más cerca de un poco
 * más (+5 %), las suyas de TP antes que las de la biblioteca. PURA.
 */
export function formasNuevas(args: {
  actual: { texto: string; disciplina: string; distanciaM?: number | null };
  repertorio: readonly FormaDelRepertorio[];
  /** Los moldes usados en las semanas de antes (los de su serie). */
  usadas?: readonly string[];
  parametros?: Partial<ParametrosDeForma>;
}): FormaDelRepertorio[] {
  const p: ParametrosDeForma = { ...PARAMETROS_DE_FORMA, ...(args.parametros ?? {}) };
  const f = funcionDeLaSerie(args.actual.texto, args.actual.disciplina, p, args.actual.distanciaM ?? null);
  if (!f || !(f.volumen > 0)) return [];
  const propio = moldeDelTexto(args.actual.texto);
  const usadas = new Set(args.usadas ?? []);
  const vistos = new Set<string>([propio]);
  const meta = f.volumen * 1.05;
  return args.repertorio
    .filter((x) => {
      if (x.disciplina !== args.actual.disciplina || x.funcion.zona !== f.zona || x.funcion.unidad !== f.unidad) return false;
      if (x.funcion.volumen < f.volumen * (1 - p.bajadaMaxima) || x.funcion.volumen > f.volumen * (1 + p.subidaMaxima)) return false;
      // Nado: nada por encima de lo que escribió, y con palancas si la suya las usa.
      if (f.techo && x.funcion.techo && numeroDeZona(x.funcion.techo) > numeroDeZona(f.techo)) return false;
      if (f.palancas && x.funcion.palancas === false) return false;
      if (vistos.has(x.molde)) return false;
      vistos.add(x.molde);
      return true;
    })
    .sort(
      (a, b) =>
        Number(usadas.has(a.molde)) - Number(usadas.has(b.molde)) ||
        Math.abs(a.funcion.volumen - meta) - Math.abs(b.funcion.volumen - meta) ||
        Number(a.origen !== "corpus") - Number(b.origen !== "corpus") ||
        a.clave.localeCompare(b.clave),
    )
    .slice(0, p.maximas);
}

/* -------------------------------------------------------------------------- */
/* Lo que una forma nueva no puede hacer en la semana (4-nov-2026)             */
/* -------------------------------------------------------------------------- */

/**
 * Los METROS de un nado que se creen (4-nov-2026): la distancia que se escribe
 * es la del texto que se escribe. Si el lector lo lee ENTERO, los suyos (los de
 * TP pueden no cuadrar con el texto: «4x100 … 6x300 … 12x50 … 100» suma 2.900
 * y TP decía 4.600). Si lo lee A MEDIAS (`1600 LOCOMOTOR Z1-Z2` se lo salta y
 * mide 1.000 de 2.600 m): los suyos si cuadran con los de TP (`distanciaM`,
 * dentro de `desacuerdoConTp`) y, si no, los de TP; sin TP, null: no se puede
 * comparar a ciegas. PURA.
 */
export function metrosCreibles(texto: string, distanciaM: number | null | undefined, p: ParametrosDeForma = PARAMETROS_DE_FORMA): number | null {
  const lector = medidaDelTexto(texto, "natacion");
  if (lector != null && parseWorkoutDescription(texto, "natacion").status === "parsed") return lector;
  const tp = distanciaM != null && distanciaM > 0 ? distanciaM : null;
  if (tp == null) return null;
  return lector != null && Math.abs(lector - tp) <= p.desacuerdoConTp * tp + 1e-6 ? lector : tp;
}

/** La pieza más larga de cada unidad en la zona `z` (s y m), de una estructura. */
function piezaMasLargaEn(steps: readonly Step[], z: number): { s: number; m: number } {
  const out = { s: 0, m: 0 };
  const visitar = (xs: readonly Step[]) => {
    for (const x of xs) {
      if (x.type === "repeat") visitar(x.children ?? []);
      else if (x.type === "interval" && numeroDeZona(x.target?.zone) === z) {
        if (x.duration_s) out.s = Math.max(out.s, x.duration_s);
        if (x.distance_m) out.m = Math.max(out.m, x.distance_m);
      }
    }
  };
  visitar(steps);
  return out;
}

/**
 * ¿La forma `nueva` SOSTIENE su sesión de ORIGEN? (4-nov-2026, el juez ciego
 * de la ronda 3: un nado de 3.600 m pasaba a 2.902 m, «baja el principal de
 * 22x100 Z4 a 12x100 Z4» y `10x1'Z5` pasaba a `2x6'Z5`.)
 *   · Mide lo mismo o más que el origen («lo mismo» es su «igual»,
 *     `bajadaMaxima` = `PASO_DE_VOLUMEN.igual`, −5 %), y no más de `tope` (el
 *     techo de quien llama), con lo que mide el lector. En natación, el
 *     ORIGEN con sus metros CREÍBLES (`metrosCreibles`, con los suyos de TP,
 *     `origenM`); la NUEVA, solo si el lector la lee ENTERA: sus metros de TP
 *     son de OTRO texto (4-nov-2026: el miércoles del caso 12 declaraba 3.100 m
 *     y su texto sumaba ~2.100), y lo que no se verifica no entra.
 *   · No baja su volumen de CALIDAD: para cada zona de calidad del origen
 *     (desde `zonaDeTrabajoDesde`, la de `ZONA_DE_CALIDAD_DESDE`), lo que
 *     lleva en ella y por encima, en segundos y en metros, lo mismo o más.
 *   · Mantiene su ESTÍMULO: la pieza más larga de su zona más alta, de
 *     `bandaDeLaPieza.min` a `.max` veces la suya (en su unidad).
 * PURA.
 */
export function formaSostieneElOrigen(
  origen: string,
  nueva: string,
  disciplina: DisciplineCode,
  opciones: { origenM?: number | null; tope?: number } = {},
  p: ParametrosDeForma = PARAMETROS_DE_FORMA,
): boolean {
  const igual = 1 - p.bajadaMaxima;
  const medir = (t: string, tp: number | null | undefined) => (disciplina === "natacion" ? metrosCreibles(t, tp, p) : medidaDelTexto(t, disciplina));
  const a = medir(origen, opciones.origenM);
  // La nueva, sin TP: solo lo que el lector lee entero (`metrosCreibles` sin TP es null si lee a medias).
  const b = medir(nueva, null);
  if (disciplina === "natacion" && (a == null || b == null)) return false;
  if (a != null) {
    if (b == null || b < a * igual - 1e-6) return false;
    if (opciones.tope != null && b > a * opciones.tope + 1e-6) return false;
  }
  const leer = (t: string) => parseWorkoutDescription(t, disciplina).structure?.steps ?? null;
  const so = leer(origen);
  if (!so) return true;
  const sn = leer(nueva);
  const vo = volumenPorZona(so);
  const umbrales = [...new Set([...vo.s.keys(), ...vo.m.keys()].map(numeroDeZona))].filter((z) => z >= p.zonaDeTrabajoDesde);
  if (umbrales.length === 0) return true;
  if (!sn) return false;
  const vn = volumenPorZona(sn);
  const desde = (mapa: Map<string, number>, z: number) => [...mapa].reduce((n, [k, v]) => n + (numeroDeZona(k) >= z ? v : 0), 0);
  if (!umbrales.every((z) => desde(vn.s, z) >= desde(vo.s, z) * igual - 1e-6 && desde(vn.m, z) >= desde(vo.m, z) * igual - 1e-6)) return false;
  // El estímulo: la pieza de su zona más alta.
  const alta = Math.max(...umbrales);
  const po = piezaMasLargaEn(so, alta);
  const pn = piezaMasLargaEn(sn, alta);
  const enBanda = (o: number, n: number) => o === 0 || (n >= o * p.bandaDeLaPieza.min - 1e-6 && n <= o * p.bandaDeLaPieza.max + 1e-6);
  return enBanda(po.s, pn.s) && enBanda(po.m, pn.m);
}

/** Una serie empieza en su `Nx` (`8x50`, `2X (`, `4x 4x50`: la cabecera va con la que la sigue). */
const INICIO_DE_SERIE = /(^|\s)(\d+\s*[xX])(?=\s*[\d(])/g;
const SOLO_CABECERA = /^\s*\d+\s*[xX]\s*$/;

/**
 * Las SERIES de un texto, en su orden y normalizadas (`normalizarTexto`): lo que
 * separan sus `-----`, sus líneas y cada `Nx` que abre una serie (sus textos de
 * TP llegan en UNA línea). Solo lo que empieza por su `Nx`: un `200Z1` suelto
 * para soltar no es una serie. PURA.
 */
export function seriesDelTexto(texto: string): string[] {
  const out: string[] = [];
  for (const trozo of texto.split(/\n|-{3,}/)) {
    const cortes = [0];
    for (const m of trozo.matchAll(INICIO_DE_SERIE)) {
      const i = m.index! + m[1]!.length;
      if (i > 0 && !SOLO_CABECERA.test(trozo.slice(cortes.at(-1)!, i))) cortes.push(i);
    }
    cortes.push(trozo.length);
    for (let k = 0; k + 1 < cortes.length; k++) {
      const t = normalizarTexto(trozo.slice(cortes[k], cortes[k + 1]).trim());
      if (/^\d+x/i.test(t)) out.push(t);
    }
  }
  return out;
}

/**
 * ¿La forma `nueva` copia un BLOQUE de otra sesión de su semana: más de
 * `seriesCopiadasMaximas` series SEGUIDAS idénticas (`seriesDelTexto`)?
 * (4-nov-2026, el juez ciego: la forma del viernes traía el calentamiento
 * entero del nado del lunes.) PURA.
 */
export function copiaUnBloque(nueva: string, otras: readonly string[], p: ParametrosDeForma = PARAMETROS_DE_FORMA): boolean {
  const n = seriesDelTexto(nueva);
  const largo = p.seriesCopiadasMaximas + 1;
  if (n.length < largo) return false;
  for (const otra of otras) {
    const o = seriesDelTexto(otra);
    for (let i = 0; i + largo <= n.length; i++) {
      for (let j = 0; j + largo <= o.length; j++) {
        let k = 0;
        while (k < largo && n[i + k] === o[j + k]) k++;
        if (k === largo) return true;
      }
    }
  }
  return false;
}
