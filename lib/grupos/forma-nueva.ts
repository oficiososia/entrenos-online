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

import { moldeDe } from "@/lib/periodization/progresar-por-tendencia";
import { esRodaje } from "@/lib/periodization/progresar-texto";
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
}

/**
 * ⚠️ PARÁMETROS DE DOCTRINA — propuesta inicial, A CALIBRAR POR EL ENTRENADOR.
 *   · 2 semanas: el encargo («2 o más semanas con la misma forma»).
 *   · −5 % / +15 %: «equivalente o algo mayor»; −5 % es el «igual» de su
 *     clasificación de pasos (`PASO_DE_VOLUMEN.igual`, siguiente-peldano.ts) y
 *     +15 % la banda que mide «la misma función» en las prueba ciega.
 *   · 4 alternativas: las del modal de natación (`ALTERNATIVAS_MAXIMAS`).
 *   · trabajo desde Z3: por debajo es rodaje o recuperación.
 */
export const PARAMETROS_DE_FORMA: Readonly<ParametrosDeForma> = Object.freeze({
  semanasConLaMismaForma: 2,
  bajadaMaxima: 0.05,
  subidaMaxima: 0.15,
  maximas: 4,
  zonaDeTrabajoDesde: 3,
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
