/**
 * borrador.ts — EL BORRADOR del mapa de temporada: los bloques que el
 * entrenador va eligiendo en pantalla ANTES de que nada se escriba.
 *
 * Decisión del entrenador (14-oct-2026, tras «Crear el plan del grupo» que
 * creó 5 bloques con fases elegidas por el motor sin preguntarle): crear un
 * plan NUNCA escribe de un clic. Él elige inicio y fin, divide, une y mueve
 * los límites de los bloques y rellena (o no) la casilla de cada deporte; lo
 * que el motor proponga entra aquí como borrador editable. Este módulo es ese
 * borrador y sus gestos, PUROS (sin BD, sin reloj, sin React): los usa la
 * pantalla (`components/periodization/mapa-temporada/`) y los prueba
 * `borrador.test.ts`.
 *
 * EL MODELO, sin conceptos nuevos:
 *   · un BLOQUE es un mesociclo (`mesocycles`): semanas enteras de lunes a
 *     domingo, los MISMOS límites para todos los deportes, contiguos;
 *   · su casilla por deporte es `TiposDeBloque` (tipos.ts), la MISMA forma
 *     que lee el motor del mapa: `null` = no entra, ausente = en blanco,
 *     objeto = escrita a mano;
 *   · `objetivo` es `mesocycles.coach_block_objective` («Duatlón», «Base 1»):
 *     el nombre que él le da;
 *   · `horas_semana` es `mesocycles.weekly_hours_target` (null = hereda);
 *   · `fase_sugerida` es la fase GUARDADA en el bloque (`phase_id`) o la que
 *     propuso el motor: se ENSEÑA como pista («el motor proponía Específico»)
 *     y nunca se mete sola en una casilla — eso lo hace él con un toque;
 *   · `patron` es `mesocycles.loading_pattern` («sin descarga», 3+1…; vacío =
 *     el ciclo del grupo) y `semanas_a_mano` las semanas que él pone en carga,
 *     descarga o ENTRADA (`microcycles.microcycle_type`): ver `descargas.ts`;
 *   · `factor_descarga` es `mesocycles.deload_factor`: la profundidad de su
 *     descarga que él ajustó (0,60-0,95; vacío = la del ciclo,
 *     `factor-de-descarga.ts`);
 *   · `horas_a_mano` son las horas de una semana suelta que él puso tocando
 *     la celda «Horas» (`microcycles.planned_hours_override`, 0-40, por
 *     lunes): mandan sobre lo calculado y no cambian el tipo de semana
 *     (`horas-a-mano.ts`).
 *
 * Diferencia con `mesocycle-structure.ts`: aquel inserta, borra y permuta
 * mesociclos de un plan de atleta DESPLAZANDO lo que hay detrás (y sus
 * entrenos); aquí el plan es un tramo de semanas y se mueven los LÍMITES
 * entre bloques dentro de él. Ninguno hace lo del otro.
 */

import { lunesDe, SEMANAS_MAX, codigoDeFaseDelMacro, estructuraDelPlanDelGrupo } from "@/lib/grupos/estructura-del-plan";
import { formatShortDate, shiftIso } from "@/lib/periodization/utils";
import { isTrainingPhaseCode, TRAINING_PHASE_LABELS, type TrainingPhaseCode } from "@/lib/periodization/phase-map";
import { STRENGTH_PHASE_LABELS } from "@/lib/strength/catalog";
import { siguienteSemanaAMano, type PatronDeDescarga, type SemanaAMano } from "./descargas";
import { acotarFactorDeDescarga, esAjusteDeDescarga } from "@/lib/periodization/factor-de-descarga";
import { esHorasAMano, redondearHorasAMano, SUELO_HORAS_A_MANO, TECHO_HORAS_A_MANO } from "@/lib/periodization/horas-a-mano";
import type { MiniSemanaDelBloque } from "@/lib/periodization/mini-semana";
import { textoDeZonasDeFoco, zonaDeFoco } from "./zonas-de-foco";
import type {
  BloqueMapa,
  CasillaDeFuerza,
  CasillaDeResistencia,
  DeporteDeResistencia,
  TiposDeBloque,
} from "./tipos";

/** Los cuatro deportes del mapa, en el orden en que se pintan (= INTENT_DISCIPLINES). */
export const DEPORTES_DEL_MAPA = ["natacion", "ciclismo", "carrera", "gimnasio"] as const;
export type DeporteDelMapa = (typeof DEPORTES_DEL_MAPA)[number];
export const DEPORTES_DE_RESISTENCIA_DEL_MAPA: readonly DeporteDeResistencia[] = ["natacion", "ciclismo", "carrera"];

export const NOMBRE_DEL_DEPORTE: Record<DeporteDelMapa, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  gimnasio: "Fuerza",
};

export { SEMANAS_MAX };

export interface BloqueBorrador {
  /** Clave estable en pantalla: el id del mesociclo o una clave nueva («n3»). */
  clave: string;
  /** `mesocycles.id` si el bloque ya existe en BD. */
  id: string | null;
  /** Semanas enteras (≥ 1). */
  semanas: number;
  /** `coach_block_objective`: el nombre que él le da. */
  objetivo: string | null;
  /** `weekly_hours_target`; null = hereda (grupo → ficha). */
  horas_semana: number | null;
  /** Fase guardada o propuesta por el motor: una PISTA, no una casilla. */
  fase_sugerida: TrainingPhaseCode | null;
  tipos: TiposDeBloque;
  /** `loading_pattern`: «sin», «3+1»…; ausente o null = el ciclo del grupo. */
  patron?: PatronDeDescarga | null;
  /**
   * `deload_factor`: horas de la semana de descarga respecto a la media de las
   * de carga de su ciclo (0,60-0,95); ausente o null = la del ciclo.
   */
  factor_descarga?: number | null;
}

export interface BorradorDelMapa {
  /** Lunes del primer bloque. */
  inicio: string;
  bloques: BloqueBorrador[];
  /** Semanas puestas a mano en carga o descarga, por lunes (`descargas.ts`). */
  semanas_a_mano?: Record<string, SemanaAMano>;
  /** Horas de una semana suelta puestas a mano, por lunes (`horas-a-mano.ts`). */
  horas_a_mano?: Record<string, number>;
}

export type Resultado<T> = { ok: true; borrador: T } | { ok: false; error: string };

/* -------------------------------------------------------------------------- */
/* Fechas                                                                      */
/* -------------------------------------------------------------------------- */

export function semanasTotales(b: BorradorDelMapa): number {
  return b.bloques.reduce((s, x) => s + x.semanas, 0);
}

/** Domingo de la última semana. */
export function finDelBorrador(b: BorradorDelMapa): string {
  return shiftIso(b.inicio, semanasTotales(b) * 7 - 1);
}

/** Lunes de inicio del bloque `i`. */
export function inicioDeBloque(b: BorradorDelMapa, i: number): string {
  let semanas = 0;
  for (let k = 0; k < i; k++) semanas += b.bloques[k]!.semanas;
  return shiftIso(b.inicio, semanas * 7);
}

/** Domingo final del bloque `i`. */
export function finDeBloque(b: BorradorDelMapa, i: number): string {
  return shiftIso(inicioDeBloque(b, i), b.bloques[i]!.semanas * 7 - 1);
}

/** Domingo de la semana de `iso`. */
export function domingoDe(iso: string): string {
  return shiftIso(lunesDe(iso), 6);
}

/** Cuántas semanas enteras van del lunes de `inicio` al domingo de `fin` (0 si fin < inicio). */
export function semanasEntre(inicio: string, fin: string): number {
  const a = Date.parse(`${lunesDe(inicio)}T00:00:00Z`);
  const b = Date.parse(`${domingoDe(fin)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.round((b - a + 86_400_000) / (7 * 86_400_000));
}

/** Los lunes de todas las semanas del borrador, con el índice del bloque de cada una. */
export function semanasDelBorrador(b: BorradorDelMapa): Array<{ lunes: string; bloque: number }> {
  const out: Array<{ lunes: string; bloque: number }> = [];
  let lunes = b.inicio;
  b.bloques.forEach((x, i) => {
    for (let k = 0; k < x.semanas; k++) {
      out.push({ lunes, bloque: i });
      lunes = shiftIso(lunes, 7);
    }
  });
  return out;
}

/** Inicio del plan si empieza DESPUÉS de una carrera: el lunes siguiente a su semana. */
export function inicioTrasCarrera(fechaCarrera: string): string {
  return shiftIso(lunesDe(fechaCarrera), 7);
}

/** Fin del plan si acaba EN una carrera: el domingo de su semana. */
export function finEnCarrera(fechaCarrera: string): string {
  return domingoDe(fechaCarrera);
}

/* -------------------------------------------------------------------------- */
/* Nombres y textos                                                            */
/* -------------------------------------------------------------------------- */

export function nombreDeBloque(b: BorradorDelMapa, i: number): string {
  const o = b.bloques[i]?.objetivo?.trim();
  return o ? o : `Bloque ${i + 1}`;
}

/** «Específico», «Fuerza máxima»… — la etiqueta del tipo de bloque de un deporte. */
export function nombreDeFase(deporte: DeporteDelMapa, fase: string | null | undefined): string | null {
  if (!fase) return null;
  if (deporte === "gimnasio") return STRENGTH_PHASE_LABELS[fase as keyof typeof STRENGTH_PHASE_LABELS] ?? fase;
  return isTrainingPhaseCode(fase) ? TRAINING_PHASE_LABELS[fase] : fase;
}

export type EstadoDeCasilla = "no_entra" | "en_blanco" | "a_mano";

/** El estado de la casilla de `deporte` en un bloque (la misma regla que `resolverCasilla`). */
export function estadoDeCasilla(tipos: TiposDeBloque, deporte: DeporteDelMapa): EstadoDeCasilla {
  const c = tipos[deporte];
  if (c === null) return "no_entra";
  if (c === undefined) return "en_blanco";
  if (deporte === "gimnasio") return (c as CasillaDeFuerza).fase != null ? "a_mano" : "en_blanco";
  const r = c as CasillaDeResistencia;
  return r.fase != null || r.zona_foco != null || r.carga != null ? "a_mano" : "en_blanco";
}

/**
 * Lo que dice la casilla, en sus palabras: «Específico · Z5 + Z7 · sin carga» /
 * «en blanco» / «no entra». La nota va aparte (`notaDeCasilla`).
 */
export function textoDeCasilla(tipos: TiposDeBloque, deporte: DeporteDelMapa): string {
  const c = tipos[deporte];
  if (c === null) return "no entra";
  if (c === undefined) return "en blanco";
  const partes: string[] = [];
  const fase = nombreDeFase(deporte, c.fase ?? null);
  if (fase) partes.push(fase);
  if (deporte !== "gimnasio") {
    const r = c as CasillaDeResistencia;
    const zonas = textoDeZonasDeFoco(r.zona_foco);
    if (zonas) partes.push(zonas);
    if (r.carga === "sin_carga") partes.push("sin carga, solo rodajes");
  }
  return partes.length > 0 ? partes.join(" · ") : "en blanco";
}

/**
 * Lo que se lee en la CELDA de la tabla del mapa: vacío si está en blanco,
 * «—» si no entra, y si no lo elegido en corto («Específico · Z4 · sin carga»,
 * «Base · Z5 + Z7»).
 */
export function textoCortoDeCasilla(tipos: TiposDeBloque, deporte: DeporteDelMapa): string {
  const estado = estadoDeCasilla(tipos, deporte);
  if (estado === "no_entra") return "—";
  if (estado === "en_blanco") return "";
  const c = tipos[deporte]!;
  const partes: string[] = [];
  const fase = nombreDeFase(deporte, c.fase ?? null);
  if (fase) partes.push(fase);
  if (deporte !== "gimnasio") {
    const r = c as CasillaDeResistencia;
    const zonas = textoDeZonasDeFoco(r.zona_foco);
    if (zonas) partes.push(zonas);
    if (r.carga === "sin_carga") partes.push("sin carga");
  }
  return partes.join(" · ");
}

export function notaDeCasilla(tipos: TiposDeBloque, deporte: DeporteDelMapa): string | null {
  const c = tipos[deporte];
  const n = c?.nota?.trim();
  return n ? n : null;
}

/* -------------------------------------------------------------------------- */
/* Crear                                                                       */
/* -------------------------------------------------------------------------- */

let contador = 0;
/** Clave nueva para un bloque que aún no existe en BD. */
export function claveNueva(): string {
  contador += 1;
  return `n${Date.now().toString(36)}${contador}`;
}

function bloqueNuevo(semanas: number, extra: Partial<BloqueBorrador> = {}): BloqueBorrador {
  return {
    clave: claveNueva(),
    id: null,
    semanas,
    objetivo: null,
    horas_semana: null,
    fase_sugerida: null,
    tipos: {},
    ...extra,
  };
}

/** Un bloque en blanco de `inicio` a `fin` (semanas enteras). */
export function borradorEnBlanco(inicio: string, fin: string): Resultado<BorradorDelMapa> {
  const semanas = semanasEntre(inicio, fin);
  if (semanas < 1) return { ok: false, error: "El fin tiene que ir después del inicio." };
  if (semanas > SEMANAS_MAX) return { ok: false, error: `Como mucho ${SEMANAS_MAX} semanas (pides ${semanas}).` };
  return { ok: true, borrador: { inicio: lunesDe(inicio), bloques: [bloqueNuevo(semanas)] } };
}

/**
 * LA PROPUESTA del motor como borrador: los límites y la fase de cada bloque
 * de la doctrina de siempre (`estructuraDelPlanDelGrupo` → `buildDefaultMacro`:
 * base → específico → pico → descarga, con el afinamiento de la carrera y el
 * ciclo del grupo). Las fases van como PISTA (`fase_sugerida`) y las casillas
 * EN BLANCO: él decide qué pone en cada deporte.
 */
export function proponerBorrador(args: {
  inicio: string;
  fin: string;
  distancia?: string | null;
  prioridad?: "A" | "B" | "C";
  ciclo?: number | null;
  diasAfinamiento?: number | null;
}): Resultado<BorradorDelMapa> {
  const semanas = semanasEntre(args.inicio, args.fin);
  if (semanas < 2) return { ok: false, error: "Para proponer bloques hacen falta al menos 2 semanas." };
  if (semanas > SEMANAS_MAX) return { ok: false, error: `Como mucho ${SEMANAS_MAX} semanas (pides ${semanas}).` };
  const est = estructuraDelPlanDelGrupo({
    inicioLunes: lunesDe(args.inicio),
    semanas,
    distancia: args.distancia ?? null,
    prioridad: args.prioridad ?? "A",
    ciclo: args.ciclo ?? null,
    diasAfinamiento: args.diasAfinamiento ?? null,
  });
  const bloques = est.bloques.map((b) => {
    const code = codigoDeFaseDelMacro(b.phase_id);
    return bloqueNuevo(est.semanas.filter((s) => s.week_start >= b.start_date && s.week_start <= b.end_date).length, {
      fase_sugerida: code && isTrainingPhaseCode(code) ? code : null,
    });
  });
  return { ok: true, borrador: { inicio: est.start_date, bloques: bloques.filter((b) => b.semanas > 0) } };
}

/**
 * ¿El borrador está SIN TRABAJO suyo? Ningún bloque con nombre, horas,
 * descarga propia ni casillas (tampoco un «no entra»), y ninguna semana puesta
 * a mano. Solo entonces
 * se ofrece «Proponer bloques» (17-oct: «ese botón borra todo»): proponer
 * sustituye el borrador entero por bloques en blanco. Los límites solos no
 * cuentan como trabajo: proponer otra vez sobre bloques vacíos no pierde nada
 * que no se recupere con «Deshacer». PURA.
 */
export function borradorSinTrabajo(b: BorradorDelMapa): boolean {
  if (Object.keys(b.semanas_a_mano ?? {}).length > 0) return false;
  if (Object.keys(b.horas_a_mano ?? {}).length > 0) return false;
  return b.bloques.every(
    (x) =>
      !x.objetivo?.trim() &&
      x.horas_semana == null &&
      x.patron == null &&
      x.factor_descarga == null &&
      // Ausente = en blanco; `null` = «no entra», que ya es una decisión suya.
      Object.keys(x.tipos).length === 0,
  );
}

/**
 * En qué se basa «Proponer bloques», con sus palabras: la carrera A que cierra
 * la temporada (si la hay), el ciclo y el afinamiento. Es lo que recibe
 * `proponerBorrador`, dicho antes de pulsar. PURA.
 */
export function baseDeLaPropuesta(args: {
  carrera: { nombre: string; fecha: string } | null;
  ciclo: number | null;
  diasAfinamiento: number | null;
}): string {
  const partes = [
    args.carrera
      ? `Para ${args.carrera.nombre} (A · ${formatShortDate(args.carrera.fecha)})`
      : "Sin carrera A al final: base → específico → pico → descarga",
    args.ciclo != null ? `ciclo ${args.ciclo}+1` : "ciclo por defecto",
  ];
  if (args.carrera) {
    partes.push(args.diasAfinamiento != null ? `afinamiento de ${args.diasAfinamiento} días` : "afinamiento de la doctrina");
  }
  return partes.join(" · ");
}

/* -------------------------------------------------------------------------- */
/* Gestos sobre los límites                                                    */
/* -------------------------------------------------------------------------- */

function conBloques(b: BorradorDelMapa, bloques: BloqueBorrador[]): BorradorDelMapa {
  return { ...b, bloques };
}

/**
 * Parte el bloque `i` en dos: el primero se queda con `semanasPrimero` semanas
 * (y con su id, su objetivo y sus casillas) y el segundo, nuevo, con el resto
 * y una COPIA de sus casillas (las cambia él después).
 */
export function dividirBloque(b: BorradorDelMapa, i: number, semanasPrimero: number): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  if (!x) return { ok: false, error: "Ese bloque no existe." };
  if (x.semanas < 2) return { ok: false, error: "Un bloque de una semana no se puede dividir." };
  const k = Math.floor(semanasPrimero);
  if (k < 1 || k >= x.semanas) return { ok: false, error: `Elige entre 1 y ${x.semanas - 1} semanas para el primero.` };
  const primero: BloqueBorrador = { ...x, semanas: k };
  const segundo = bloqueNuevo(x.semanas - k, {
    horas_semana: x.horas_semana,
    fase_sugerida: x.fase_sugerida,
    tipos: clonarTipos(x.tipos),
    patron: x.patron ?? null,
    factor_descarga: x.factor_descarga ?? null,
  });
  const bloques = [...b.bloques];
  bloques.splice(i, 1, primero, segundo);
  return { ok: true, borrador: conBloques(b, bloques) };
}

/** Une el bloque `i` con el siguiente: gana el `i` (id, objetivo, casillas). */
export function unirConSiguiente(b: BorradorDelMapa, i: number): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  const y = b.bloques[i + 1];
  if (!x || !y) return { ok: false, error: "No hay bloque siguiente con el que unirlo." };
  const bloques = [...b.bloques];
  bloques.splice(i, 2, { ...x, semanas: x.semanas + y.semanas });
  return { ok: true, borrador: conBloques(b, bloques) };
}

/**
 * Mueve el límite entre el bloque `i` y el `i+1` `delta` semanas (+ = el `i`
 * crece y el siguiente encoge). Ninguno puede quedarse sin semanas.
 */
export function moverLimite(b: BorradorDelMapa, i: number, delta: number): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  const y = b.bloques[i + 1];
  if (!x || !y) return { ok: false, error: "Ese límite no existe." };
  const d = Math.trunc(delta);
  if (x.semanas + d < 1) return { ok: false, error: `«${nombreDeBloque(b, i)}» no puede quedarse sin semanas.` };
  if (y.semanas - d < 1) return { ok: false, error: `«${nombreDeBloque(b, i + 1)}» no puede quedarse sin semanas.` };
  const bloques = [...b.bloques];
  bloques[i] = { ...x, semanas: x.semanas + d };
  bloques[i + 1] = { ...y, semanas: y.semanas - d };
  return { ok: true, borrador: conBloques(b, bloques) };
}

/**
 * Cambia la duración del bloque `i`: si tiene siguiente, mueve el límite con
 * él (el plan no cambia de fin); si es el último, alarga o acorta el plan.
 */
export function cambiarSemanas(b: BorradorDelMapa, i: number, semanas: number): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  if (!x) return { ok: false, error: "Ese bloque no existe." };
  const n = Math.floor(semanas);
  if (n < 1) return { ok: false, error: "Un bloque tiene al menos una semana." };
  if (i < b.bloques.length - 1) return moverLimite(b, i, n - x.semanas);
  const total = semanasTotales(b) - x.semanas + n;
  if (total > SEMANAS_MAX) return { ok: false, error: `Como mucho ${SEMANAS_MAX} semanas en el plan.` };
  const bloques = [...b.bloques];
  bloques[i] = { ...x, semanas: n };
  return { ok: true, borrador: conBloques(b, bloques) };
}

/**
 * Lleva el inicio del plan a la semana de `nuevoInicio`: el primer bloque gana
 * o pierde las semanas (si pierde todas, se van los bloques enteros que caen
 * antes, de delante hacia atrás).
 */
export function cambiarInicio(b: BorradorDelMapa, nuevoInicio: string): Resultado<BorradorDelMapa> {
  const lunes = lunesDe(nuevoInicio);
  const delta = Math.round((Date.parse(`${b.inicio}T00:00:00Z`) - Date.parse(`${lunes}T00:00:00Z`)) / (7 * 86_400_000));
  if (delta === 0) return { ok: true, borrador: b };
  if (delta > 0) {
    if (semanasTotales(b) + delta > SEMANAS_MAX) return { ok: false, error: `Como mucho ${SEMANAS_MAX} semanas en el plan.` };
    const bloques = [...b.bloques];
    bloques[0] = { ...bloques[0]!, semanas: bloques[0]!.semanas + delta };
    return { ok: true, borrador: { inicio: lunes, bloques } };
  }
  let quitar = -delta;
  if (quitar >= semanasTotales(b)) return { ok: false, error: "El inicio tiene que ir antes del fin." };
  const bloques = [...b.bloques];
  while (quitar > 0) {
    const p = bloques[0]!;
    if (p.semanas > quitar) {
      bloques[0] = { ...p, semanas: p.semanas - quitar };
      quitar = 0;
    } else {
      quitar -= p.semanas;
      bloques.shift();
    }
  }
  return { ok: true, borrador: { inicio: lunes, bloques } };
}

/** Lleva el fin del plan al domingo de la semana de `nuevoFin` (el último bloque gana o pierde). */
export function cambiarFin(b: BorradorDelMapa, nuevoFin: string): Resultado<BorradorDelMapa> {
  const total = semanasEntre(b.inicio, nuevoFin);
  if (total < 1) return { ok: false, error: "El fin tiene que ir después del inicio." };
  if (total > SEMANAS_MAX) return { ok: false, error: `Como mucho ${SEMANAS_MAX} semanas en el plan.` };
  const actual = semanasTotales(b);
  if (total === actual) return { ok: true, borrador: b };
  const bloques = [...b.bloques];
  if (total > actual) {
    const u = bloques.length - 1;
    bloques[u] = { ...bloques[u]!, semanas: bloques[u]!.semanas + (total - actual) };
    return { ok: true, borrador: conBloques(b, bloques) };
  }
  let quitar = actual - total;
  while (quitar > 0) {
    const u = bloques.length - 1;
    const p = bloques[u]!;
    if (p.semanas > quitar) {
      bloques[u] = { ...p, semanas: p.semanas - quitar };
      quitar = 0;
    } else {
      quitar -= p.semanas;
      bloques.pop();
    }
  }
  return { ok: true, borrador: conBloques(b, bloques) };
}

/* -------------------------------------------------------------------------- */
/* Gestos sobre el contenido                                                   */
/* -------------------------------------------------------------------------- */

function clonarTipos(t: TiposDeBloque): TiposDeBloque {
  const out: TiposDeBloque = {};
  for (const d of DEPORTES_DEL_MAPA) {
    if (!(d in t)) continue;
    const c = t[d];
    (out as Record<string, unknown>)[d] = c == null ? c : { ...c };
  }
  return out;
}

function limpiarTexto(s: string | null | undefined, max: number): string | null {
  const t = (s ?? "").trim();
  return t ? t.slice(0, max) : null;
}

export const NOTA_MAX = 500;
export const OBJETIVO_MAX = 500;

/**
 * Pone la casilla de `deporte` en el bloque `i`: `null` = no entra,
 * `undefined` = en blanco, objeto = a mano. Una casilla a mano sin nada
 * (ni fase, ni zona, ni carga, ni nota) se guarda como en blanco.
 */
export function ponerCasilla(
  b: BorradorDelMapa,
  i: number,
  deporte: DeporteDelMapa,
  casilla: CasillaDeResistencia | CasillaDeFuerza | null | undefined,
): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  if (!x) return { ok: false, error: "Ese bloque no existe." };
  const tipos = clonarTipos(x.tipos);
  if (casilla === undefined) {
    delete (tipos as Record<string, unknown>)[deporte];
  } else if (casilla === null) {
    (tipos as Record<string, unknown>)[deporte] = null;
  } else if (deporte === "gimnasio") {
    const c = casilla as CasillaDeFuerza;
    const limpia: CasillaDeFuerza = { fase: c.fase ?? null, nota: limpiarTexto(c.nota, NOTA_MAX) };
    if (limpia.fase == null && limpia.nota == null) delete tipos.gimnasio;
    else tipos.gimnasio = limpia;
  } else {
    const c = casilla as CasillaDeResistencia;
    const limpia: CasillaDeResistencia = {
      fase: c.fase ?? null,
      zona_foco: zonaDeFoco(c.zona_foco),
      carga: c.carga === "sin_carga" ? "sin_carga" : null,
      nota: limpiarTexto(c.nota, NOTA_MAX),
    };
    if (limpia.fase == null && limpia.zona_foco == null && limpia.carga == null && limpia.nota == null) {
      delete (tipos as Record<string, unknown>)[deporte];
    } else {
      (tipos as Record<string, unknown>)[deporte] = limpia;
    }
  }
  const bloques = [...b.bloques];
  bloques[i] = { ...x, tipos };
  return { ok: true, borrador: conBloques(b, bloques) };
}

export function ponerObjetivo(b: BorradorDelMapa, i: number, objetivo: string | null): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  if (!x) return { ok: false, error: "Ese bloque no existe." };
  const bloques = [...b.bloques];
  bloques[i] = { ...x, objetivo: limpiarTexto(objetivo, OBJETIVO_MAX) };
  return { ok: true, borrador: conBloques(b, bloques) };
}

export function ponerHoras(b: BorradorDelMapa, i: number, horas: number | null): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  if (!x) return { ok: false, error: "Ese bloque no existe." };
  if (horas != null && (!Number.isFinite(horas) || horas < 0 || horas > 40)) {
    return { ok: false, error: "Las horas del bloque van de 0 a 40 a la semana." };
  }
  const bloques = [...b.bloques];
  bloques[i] = { ...x, horas_semana: horas == null ? null : Math.round(horas * 2) / 2 };
  return { ok: true, borrador: conBloques(b, bloques) };
}

/**
 * «Usar la fase sugerida»: pone `fase_sugerida` como tipo de bloque en los
 * deportes de resistencia que entran en el bloque, conservando su zona, su
 * carga y su nota. Es un gesto suyo, nunca automático.
 */
export function usarFaseSugerida(b: BorradorDelMapa, i: number): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  if (!x) return { ok: false, error: "Ese bloque no existe." };
  if (!x.fase_sugerida) return { ok: false, error: "Ese bloque no tiene fase sugerida." };
  const tipos = clonarTipos(x.tipos);
  for (const d of DEPORTES_DE_RESISTENCIA_DEL_MAPA) {
    const c = tipos[d];
    if (c === null) continue;
    tipos[d] = { ...(c ?? {}), fase: x.fase_sugerida };
  }
  const bloques = [...b.bloques];
  bloques[i] = { ...x, tipos };
  return { ok: true, borrador: conBloques(b, bloques) };
}

/* -------------------------------------------------------------------------- */
/* Descarga                                                                    */
/* -------------------------------------------------------------------------- */

/** El patrón de descarga del bloque `i` (`null` = el ciclo del grupo). */
export function ponerPatron(b: BorradorDelMapa, i: number, patron: PatronDeDescarga | null): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  if (!x) return { ok: false, error: "Ese bloque no existe." };
  if ((x.patron ?? null) === patron) return { ok: true, borrador: b };
  const bloques = [...b.bloques];
  bloques[i] = { ...x, patron };
  // Las semanas a mano de ese bloque se quedan: siguen siendo lo que él puso.
  return { ok: true, borrador: conBloques(b, bloques) };
}

/**
 * La profundidad de la descarga del bloque `i` (`null` = la del ciclo,
 * `factor-de-descarga.ts`). Se acota al suelo y al techo (0,60-0,95).
 */
export function ponerFactorDescarga(b: BorradorDelMapa, i: number, factor: number | null): Resultado<BorradorDelMapa> {
  const x = b.bloques[i];
  if (!x) return { ok: false, error: "Ese bloque no existe." };
  if (factor != null && !esAjusteDeDescarga(factor)) return { ok: false, error: "Ese porcentaje de descarga no vale." };
  const f = factor == null ? null : Math.round(acotarFactorDeDescarga(factor) * 100) / 100;
  if ((x.factor_descarga ?? null) === f) return { ok: true, borrador: b };
  const bloques = [...b.bloques];
  bloques[i] = { ...x, factor_descarga: f };
  return { ok: true, borrador: conBloques(b, bloques) };
}

/**
 * Tocar una semana en la fila «Tipo» (`siguienteSemanaAMano`, descargas.ts):
 * si no estaba a mano, se pone en lo contrario de lo que se ve
 * (`esDescargaAhora`: carga ↔ descarga); si estaba en carga o descarga a mano,
 * pasa a ENTRADA (carga suave, la primera semana del ciclo siguiente); si
 * estaba en ENTRADA, vuelve a lo que salga del patrón.
 */
export function alternarSemana(b: BorradorDelMapa, lunes: string, esDescargaAhora: boolean): Resultado<BorradorDelMapa> {
  if (!semanasDelBorrador(b).some((s) => s.lunes === lunes)) return { ok: false, error: "Esa semana no está en el plan." };
  const aMano = { ...(b.semanas_a_mano ?? {}) };
  const siguiente = siguienteSemanaAMano(aMano[lunes], esDescargaAhora);
  if (siguiente) aMano[lunes] = siguiente;
  else delete aMano[lunes];
  return { ok: true, borrador: { ...b, semanas_a_mano: aMano } };
}

/**
 * Las horas de la semana `lunes` puestas a mano (la celda «Horas»): mandan
 * sobre lo calculado y no cambian su tipo. `null` = vuelve a lo calculado.
 * De 0 a 40, a una décima.
 */
export function ponerHorasDeSemana(b: BorradorDelMapa, lunes: string, horas: number | null): Resultado<BorradorDelMapa> {
  if (!semanasDelBorrador(b).some((s) => s.lunes === lunes)) return { ok: false, error: "Esa semana no está en el plan." };
  if (horas != null && !esHorasAMano(horas)) {
    return { ok: false, error: `Las horas de una semana van de ${SUELO_HORAS_A_MANO} a ${TECHO_HORAS_A_MANO}.` };
  }
  const aMano = { ...(b.horas_a_mano ?? {}) };
  const h = horas == null ? null : redondearHorasAMano(horas);
  if ((aMano[lunes] ?? null) === h) return { ok: true, borrador: b };
  if (h == null) delete aMano[lunes];
  else aMano[lunes] = h;
  return { ok: true, borrador: { ...b, horas_a_mano: aMano } };
}

/* -------------------------------------------------------------------------- */
/* Validar y traducir                                                          */
/* -------------------------------------------------------------------------- */

/** Lo que impide guardar el borrador (lista vacía = se puede). */
export function erroresDelBorrador(b: BorradorDelMapa): string[] {
  const errores: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.inicio) || lunesDe(b.inicio) !== b.inicio) errores.push("El inicio tiene que ser un lunes.");
  if (b.bloques.length === 0) errores.push("El plan necesita al menos un bloque.");
  const total = semanasTotales(b);
  if (total > SEMANAS_MAX) errores.push(`Como mucho ${SEMANAS_MAX} semanas (tiene ${total}).`);
  b.bloques.forEach((x, i) => {
    if (!Number.isInteger(x.semanas) || x.semanas < 1) errores.push(`«${nombreDeBloque(b, i)}» necesita al menos una semana.`);
    if (DEPORTES_DEL_MAPA.every((d) => x.tipos[d] === null)) {
      errores.push(`En «${nombreDeBloque(b, i)}» no entra ningún deporte: deja al menos uno (aunque sea en blanco).`);
    }
  });
  return errores;
}

/** Los bloques en la forma que lee el motor (`calcularMapaTemporada`). */
export function aBloquesDelMotor(b: BorradorDelMapa, miniSemanas?: ReadonlyArray<MiniSemanaDelBloque> | null): BloqueMapa[] {
  const aMano = b.semanas_a_mano ?? {};
  const horasAMano = b.horas_a_mano ?? {};
  /** La mini semana PROPIA del bloque con ese id (con sesiones), o null. */
  const propia = (id: string | null) => {
    const m = id ? miniSemanas?.find((x) => x.mesocicloId === id) : null;
    return m?.propia && m.sesiones.length > 0 ? m.sesiones : null;
  };
  return b.bloques.map((x, i) => {
    const inicio = inicioDeBloque(b, i);
    return {
      id: x.clave,
      nombre: nombreDeBloque(b, i),
      inicio,
      fin: finDeBloque(b, i),
      tipos: x.tipos,
      horas_semana: x.horas_semana,
      patron_de_descarga: x.patron ?? null,
      factor_descarga: x.factor_descarga ?? null,
      semanas_a_mano: Array.from({ length: x.semanas }, (_, k) => aMano[shiftIso(inicio, 7 * k)] ?? null),
      horas_a_mano: Array.from({ length: x.semanas }, (_, k) => horasAMano[shiftIso(inicio, 7 * k)] ?? null),
      ...(propia(x.id) ? { mini_semana: propia(x.id) } : {}),
    };
  });
}

/** Las semanas a mano de un bloque, por posición (la forma de `resolveWeekPlansByMicrocycle`). */
export function semanasAManoDelBloque(b: BorradorDelMapa, i: number): Array<SemanaAMano | null> {
  const x = b.bloques[i];
  if (!x) return [];
  const inicio = inicioDeBloque(b, i);
  return Array.from({ length: x.semanas }, (_, k) => b.semanas_a_mano?.[shiftIso(inicio, 7 * k)] ?? null);
}

/**
 * La fase que se guarda en `mesocycles.phase_id` (la columna es obligatoria):
 * la que él puso en más deportes de resistencia (a igualdad, en el orden
 * natación → bici → carrera); si no puso ninguna, la sugerida; si tampoco,
 * `base` (el defecto del motor para una fase que no se conoce).
 */
export function faseParaGuardar(x: BloqueBorrador): TrainingPhaseCode {
  const cuenta = new Map<TrainingPhaseCode, number>();
  for (const d of DEPORTES_DE_RESISTENCIA_DEL_MAPA) {
    const f = (x.tipos[d] as CasillaDeResistencia | null | undefined)?.fase ?? null;
    if (f) cuenta.set(f, (cuenta.get(f) ?? 0) + 1);
  }
  let mejor: TrainingPhaseCode | null = null;
  let max = 0;
  for (const [f, n] of cuenta) {
    if (n > max) {
      mejor = f;
      max = n;
    }
  }
  return mejor ?? x.fase_sugerida ?? "base";
}

/** «19 oct – 13 dic · 8 sem». */
export function textoDeTramo(inicio: string, fin: string, semanas: number): string {
  return `${formatShortDate(inicio)} – ${formatShortDate(fin)} · ${semanas} sem`;
}

/** ¿Son iguales dos casillas (para no contar como cambio lo que no cambia)? */
export function mismasCasillas(a: TiposDeBloque, b: TiposDeBloque): boolean {
  for (const d of DEPORTES_DEL_MAPA) {
    const ea = estadoDeCasilla(a, d);
    const eb = estadoDeCasilla(b, d);
    if (ea !== eb) return false;
    if (textoDeCasilla(a, d) !== textoDeCasilla(b, d)) return false;
    if (notaDeCasilla(a, d) !== notaDeCasilla(b, d)) return false;
  }
  return true;
}
