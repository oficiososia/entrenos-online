/**
 * escalera-del-bloque.ts — LA ESCALERA de un bloque desde la principal de su
 * semana 1: cuántos peldaños hacen falta, en qué orden se guardan, CÓMO SE
 * CALCULAN (su regla del 16-oct) y si una escalera dada la cumple. Puro.
 * Propuesta §4.3 y «Decisión 16-oct: progresión de la escalera».
 *
 * Quién lo llama: `lib/ai/pedido-de-entreno.ts` (la IA escribe solo la base;
 * la escalera sale de `escaleraDesdeLaSemana1` y pasa `verificarEscalera`),
 * `pedir.ts` (lo que pide el bloque) y la edición a mano de los pasos
 * (`verificarEscalera`: AVISA, no bloquea; quien llama decide).
 *
 * ── CUÁNTOS Y EN QUÉ ORDEN ─────────────────────────────────────────────────
 * «Duplicar y progresar» (`progresion-por-orden.ts`) avanza +1 en SU orden por
 * cada semana de carga desde la base y, en la descarga, baja uno desde la base
 * original (`pasosRelativosDesdeLaBase`, `duplicate-week.ts`). Así que un
 * bloque de N semanas con su patrón necesita: la base, una por cada semana de
 * carga siguiente y UNA de descarga (todas las descargas del bloque bajan al
 * mismo sitio). 3+1 en 4 semanas = 4; en 8 = 7; tope 10 (los diez del nivel).
 * Se guardan CONTIGUOS y en su orden: descarga, base, +1, +2…
 *
 * ── SU REGLA (16-oct, tras el brief de literatura) ─────────────────────────
 * Los textos salen EDITANDO su texto con los operadores del lector
 * (`lib/workouts/operadores.ts` sobre `sesion-leida.ts`): solo cambia el
 * número pedido, el lector lo vuelve a leer y comprueba que nada más cambió.
 *   1. PALANCA por semana de carga, LA DE SU DEPORTE (su decisión del 22-oct-
 *      2026: natación sube repeticiones; bici y carrera alargan el trozo):
 *      natación, +1 repetición (o +1 vuelta de un `Nx(…)`); bici y carrera,
 *      +1’ por repetición, +2’ por repetición (solo repeticiones largas,
 *      ≥ `REP_LARGA_S` = 8’) y, después, +1 repetición. Siempre minutos enteros:
 *      la palanca de minutos solo existe sobre una pieza en minutos enteros y
 *      ninguna palanca acorta la repetición. El DESCANSO NO es palanca: no se
 *      toca (Seiler & Hetlelid 2005: con menos descanso baja la intensidad
 *      sostenible).
 *   2. SALTO: el salto es la subida del tiempo en zona sobre la semana
 *      anterior, y lo mide el criterio ÚNICO de siguiente-peldano.ts
 *      (`elegirSalto` con `PASO_DE_VOLUMEN`): vale una palanca si no pasa el
 *      techo (+50 %), ni el techo de zona, ni lo que `cabe` rechace; de las que
 *      valen, la PRIMERA en su orden que llega a `cuadra` (+20 %); si ninguna
 *      llega, la de salto mayor. Así, en bici, 3x8’ → 3x10’ (+25 %, +2’) y en
 *      natación 8x150 → 10x150 no (una rep a la vez: 9x150, +12,5 %, la mayor).
 *      Hasta el 23-oct el techo era 35 % y el mínimo 10 % (16-oct), y la
 *      palanca era la misma para los tres deportes.
 *   3. TECHO de trabajo por sesión (`TECHO_Z4_S` 60’, `TECHO_Z5_S` 24’;
 *      `TECHO_Z3_S` configurable y sin número): si el paso siguiente lo pasa,
 *      se mantiene (MESETA). La meseta no se escribe repetida (sería el mismo
 *      peldaño dos veces): la escalera acaba ahí y «Duplicar y progresar»,
 *      pasado el último peldaño, repite el último (`repite_fin_de_escalera`).
 *   4. DESCARGA: la MISMA sesión a la misma intensidad con el tiempo en zona
 *      en `BANDA_DE_DESCARGA` (40-60 %) de la semana de carga más alta del
 *      primer ciclo (todas las descargas del bloque bajan al mismo peldaño,
 *      que se guarda debajo de la base), por debajo de la base y distinta de
 *      las cargas: primero menos repeticiones
 *      (mínimo 2), si no repeticiones más cortas en minutos enteros, y una sola
 *      repetición solo como último recurso; dentro de la banda, la más cerca
 *      del 50 % (empate: la que deja más). 5x5’ → 2x5’ (3x5’ es la base).
 *   5. NADO: en metros, y la palanca es SOLO +1 repetición (alargar en metros
 *      cambiaría la salida y el descanso de su repertorio, que no se tocan).
 *      Su techo por zona en metros no tiene número (`TECHO_NADO_M`). La
 *      CARRERA en metros (`10x400 Z5`) usa su techo en tiempo pasado a metros
 *      (`TECHO_CARRERA_M`), nunca la tabla de nado.
 * Una base que no va en minutos enteros (6x3’15") no se escala: no sale
 * ningún paso y `verificarEscalera` lo dice («la base … no va en minutos
 * enteros»), para que se reescriba la base.
 *
 * Literatura (brief en engram `research/progresion-series-semana-a-semana`):
 * ningún estudio compara palancas; los ECA mantienen el formato fijo (Seiler
 * 2013; Sylta 2016); dosis mínima útil ≥ 15’ de trabajo con piezas ≥ 2’ (Wen
 * 2019); descarga extrapolada del taper, −41-60 % del volumen manteniendo la
 * intensidad (Bosquet 2007). Los números son PARÁMETROS suyos, no evidencia.
 */

import { cicloDelPatron, type PatronDeDescarga } from "@/lib/periodization/mapa-temporada/descargas";
import { explicarTransicion } from "@/lib/library/derivar/oraculo";
import { firmaExacta } from "@/lib/library/firma-exacta";
import { TOPE_ESPINA } from "@/lib/library/tope-espina";
import { cambiarDosis, cambiarReps, cambiarVueltas, type Aplicado } from "@/lib/workouts/operadores";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { leerSesion, type PiezaLeida, type SesionLeida } from "@/lib/workouts/sesion-leida";
import { elegirSalto, PASO_DE_VOLUMEN, type PasoDeVolumen } from "@/lib/periodization/siguiente-peldano";

/* ========================================================================== */
/* Sus parámetros                                                               */
/* ========================================================================== */

/** ⚠️ PARÁMETRO — repetición «larga», desde la que +2’ por repetición es palanca (8’). */
export const REP_LARGA_S = 480;
/** ⚠️ PARÁMETRO — techo de trabajo en Z4 por sesión (60’, él 16-oct). */
export const TECHO_Z4_S = 3600;
/** ⚠️ PARÁMETRO — techo de trabajo en Z5 por sesión (24’, él 16-oct). */
export const TECHO_Z5_S = 1440;
/** ⚠️ PARÁMETRO — techo de trabajo en Z3: configurable, SIN número por defecto (`null` = sin techo). */
export const TECHO_Z3_S: number | null = null;
/** Los techos por zona en segundos (bici y carrera). Zona que no está = sin techo. */
export const TECHO_DE_TRABAJO_S: Readonly<Record<string, number | null>> = {
  Z3: TECHO_Z3_S,
  Z4: TECHO_Z4_S,
  Z5: TECHO_Z5_S,
};
/** ⚠️ PARÁMETRO — techos de nado por zona en metros: sin número (no lo ha dado). */
export const TECHO_NADO_M: Readonly<Record<string, number | null>> = {};
/**
 * ⚠️ PARÁMETRO — el ritmo con que su techo en TIEMPO pasa a metros en carrera
 * (s/km): 165, el ritmo de Z6 de su N10 en `level_thresholds` (lo leído el
 * 16-oct; N1 = 300 … N10 = 165). Es el MÁS RÁPIDO de sus diez niveles, así que
 * el techo en metros es una COTA: no corta a ningún atleta antes de su techo
 * en tiempo (24’ de Z5 a 2’45”/km son 8,7 km); uno más lento pasa sus 24’
 * antes de llegar a él, y ahí lo para el umbral de salto. El techo por sesión no conoce al atleta: la
 * biblioteca no fija su ritmo (`hardness.ts`, `zwo.ts`), y por eso no se
 * convierte con el umbral de cada uno.
 */
export const RITMO_DEL_TECHO_DE_CARRERA_S_POR_KM = 165;
/** Un techo en segundos, en metros de carrera a `RITMO_DEL_TECHO_DE_CARRERA_S_POR_KM` (en centenas enteras, hacia abajo). */
function techoEnMetrosDeCarrera(techoS: number | null): number | null {
  if (techoS == null) return null;
  return Math.floor((techoS / RITMO_DEL_TECHO_DE_CARRERA_S_POR_KM) * 10) * 100;
}
/**
 * ⚠️ PARÁMETRO — los techos de CARRERA en metros (`10x400 Z5`): los de
 * `TECHO_DE_TRABAJO_S` pasados a metros (Z4 60’ → 21.800 m, Z5 24’ → 8.700 m;
 * Z3 sin techo, como en segundos). Antes, una carrera en metros usaba la tabla
 * de NADO (vacía) y solo la paraba el umbral de salto.
 */
export const TECHO_CARRERA_M: Readonly<Record<string, number | null>> = {
  Z3: techoEnMetrosDeCarrera(TECHO_Z3_S),
  Z4: techoEnMetrosDeCarrera(TECHO_Z4_S),
  Z5: techoEnMetrosDeCarrera(TECHO_Z5_S),
};
/** ⚠️ PARÁMETRO — la descarga: tiempo en zona entre el 40 y el 60 % de la semana de carga más alta. */
export const BANDA_DE_DESCARGA: Readonly<{ min: number; max: number }> = { min: 0.4, max: 0.6 };

export interface ParametrosDeEscalera {
  /** El paso de volumen (techo y «cuadra»): el del criterio único por defecto. */
  paso: Partial<PasoDeVolumen>;
  repLargaS: number;
  techoS: Readonly<Record<string, number | null>>;
  techoNadoM: Readonly<Record<string, number | null>>;
  techoCarreraM: Readonly<Record<string, number | null>>;
  bandaDeDescarga: Readonly<{ min: number; max: number }>;
}

export const PARAMETROS_DE_ESCALERA: Readonly<ParametrosDeEscalera> = {
  paso: PASO_DE_VOLUMEN,
  repLargaS: REP_LARGA_S,
  techoS: TECHO_DE_TRABAJO_S,
  techoNadoM: TECHO_NADO_M,
  techoCarreraM: TECHO_CARRERA_M,
  bandaDeDescarga: BANDA_DE_DESCARGA,
};

const EPS = 1e-9;

/* ========================================================================== */
/* Las semanas y los peldaños del bloque                                        */
/* ========================================================================== */

export interface SemanaDelBloque {
  semana: number;
  descarga: boolean;
}

/**
 * Las semanas de un bloque con su patrón. Sin patrón (o «sin»), todas de carga.
 * `cicloDelPatron` dice cuántas de carga van antes de cada descarga.
 */
export function semanasDelBloque(semanas: number, patron: PatronDeDescarga | null | undefined): SemanaDelBloque[] {
  const n = Math.max(1, Math.min(52, Math.floor(semanas)));
  const { cicloSemanasDeCarga, sinDescarga } = cicloDelPatron(patron ?? "sin", null);
  return Array.from({ length: n }, (_, i) => {
    const semana = i + 1;
    const descarga = !sinDescarga && cicloSemanasDeCarga != null && semana % (cicloSemanasDeCarga + 1) === 0;
    return { semana, descarga };
  });
}

export interface PeldanosDelBloque {
  /** Semanas de carga (la base incluida). */
  cargas: number;
  descarga: boolean;
  /** Peldaños a escribir (tope `TOPE_ESPINA`). */
  total: number;
  /** Cuántos pasos de carga DESPUÉS de la base. */
  siguientes: number;
}

export function peldanosDelBloque(semanas: readonly SemanaDelBloque[]): PeldanosDelBloque {
  const cargas = semanas.filter((s) => !s.descarga).length;
  const descarga = semanas.some((s) => s.descarga);
  const total = Math.min(TOPE_ESPINA, cargas + (descarga ? 1 : 0));
  const siguientes = Math.max(0, total - 1 - (descarga ? 1 : 0));
  return { cargas, descarga, total, siguientes };
}

/* ========================================================================== */
/* Tipos                                                                        */
/* ========================================================================== */

export type Palanca = "rep" | "minuto" | "dos_minutos";

export interface PasoDeEscalera {
  papel: "descarga" | "base" | "carga";
  texto: string;
  /** Volumen en zona, en su unidad. */
  volumen: number | null;
  /** «+1 rep», «+1’ por rep», «meseta», «forma nueva»… respecto del paso anterior. */
  etiqueta: string | null;
}

export interface EscaleraPropuesta {
  base: string;
  siguientes: readonly string[];
  descarga: string | null;
}

export interface EscaleraVerificada {
  ok: boolean;
  /** Avisos, en sus palabras. No bloquean: quien llama decide. */
  violaciones: string[];
  /** En el orden en que se guardan: descarga, base, +1, +2… */
  orden: PasoDeEscalera[];
}

export type MotivoDeMeseta = "techo" | "umbral" | "cabe" | "minutos_no_enteros" | "sin_palanca";

export interface EscaleraCalculada extends EscaleraPropuesta {
  /** Lo que pide el bloque. */
  pide: PeldanosDelBloque;
  /** En el orden en que se guardan: descarga, base, +1, +2… */
  orden: PasoDeEscalera[];
  /** La palanca de cada paso de `siguientes`. */
  palancas: Palanca[];
  /** Dónde se queda (índice en base+siguientes) y por qué; `null` si llega a todas sus semanas. */
  meseta: { en: number; motivo: MotivoDeMeseta } | null;
}

/* ========================================================================== */
/* Leer y medir                                                                 */
/* ========================================================================== */

function leer(texto: string, disciplina: DisciplineCode, zona: string): SesionLeida | null {
  return leerSesion(texto.trim(), disciplina, { zonaDeCelda: zona });
}

/** La pieza de trabajo, si la serie tiene UNA (`3x5’ Z4 r=2’`, `4x(5’Z4 r=2’Z1)`). */
function piezaUnica(s: SesionLeida): PiezaLeida | null {
  const t = s.piezas.filter((p) => p.trabajo);
  return t.length === 1 ? t[0]! : null;
}

/** ¿Todas sus piezas de trabajo de un minuto o más van en minutos enteros? */
function enMinutosEnteros(s: SesionLeida): boolean {
  if (s.unidad !== "s") return true;
  return s.piezas.every((p) => !p.trabajo || p.valor < 60 || p.valor % 60 === 0);
}

/**
 * El techo de la zona en la unidad de la sesión, por DISCIPLINA y unidad: en
 * segundos, el de siempre; en metros, el de nado solo para nado y el de carrera
 * para carrera. Bici en metros no tiene techo (no escribe así).
 */
function techoDe(zona: string, unidad: "s" | "m", disciplina: DisciplineCode, p: ParametrosDeEscalera): number | null {
  const t =
    unidad === "s" ? p.techoS : disciplina === "natacion" ? p.techoNadoM : disciplina === "carrera" ? p.techoCarreraM : null;
  return t?.[zona.toUpperCase()] ?? null;
}

function parametros(o?: Partial<ParametrosDeEscalera>): ParametrosDeEscalera {
  return { ...PARAMETROS_DE_ESCALERA, ...(o ?? {}) };
}

/* ========================================================================== */
/* Las palancas                                                                 */
/* ========================================================================== */

interface Candidato {
  palanca: Palanca;
  aplicado: Aplicado;
}

/**
 * Las palancas de carga de una sesión, en el orden de SU DEPORTE (regla 1):
 * natación, +1 repetición; bici y carrera, primero alargar el trozo y luego
 * +1 repetición. Ninguna toca el descanso ni acorta.
 */
function palancasDeCarga(s: SesionLeida, p: ParametrosDeEscalera): Candidato[] {
  const minutos: Candidato[] = [];
  const pieza = piezaUnica(s);
  const rep = s.vueltas
    ? cambiarVueltas(s, s.vueltas.valor + 1)
    : pieza?.reps && !pieza.reps.fijo
      ? cambiarReps(s, pieza, pieza.repsValor + 1)
      : null;
  const reps: Candidato[] = rep ? [{ palanca: "rep", aplicado: rep }] : [];
  // Nado: solo +1 repetición (regla 5).
  if (s.disciplina === "natacion") return reps;
  if (s.unidad === "s" && pieza?.dosis && pieza.valor >= 60 && pieza.valor % 60 === 0) {
    const uno = cambiarDosis(s, pieza, pieza.valor + 60);
    if (uno) minutos.push({ palanca: "minuto", aplicado: uno });
    if (pieza.valor >= p.repLargaS) {
      const dos = cambiarDosis(s, pieza, pieza.valor + 120);
      if (dos) minutos.push({ palanca: "dos_minutos", aplicado: dos });
    }
  }
  return [...minutos, ...reps];
}

export interface SiguientePaso {
  texto: string;
  volumen: number;
  palanca: Palanca | null;
  /** Con `palanca: null`, por qué se mantiene. */
  motivo: MotivoDeMeseta | null;
}

/**
 * El paso de carga que sigue a `actual` con su regla (cabecera, 1-3). Sin
 * palanca que valga, la meseta (`palanca: null`, el mismo texto).
 */
export function siguientePaso(
  actual: string,
  disciplina: DisciplineCode,
  zona: string,
  opciones: { cabe?: (texto: string) => boolean; parametros?: Partial<ParametrosDeEscalera> } = {},
): SiguientePaso {
  const p = parametros(opciones.parametros);
  const cabe = opciones.cabe ?? (() => true);
  const s = leer(actual, disciplina, zona);
  const quieto = (motivo: MotivoDeMeseta, volumen = 0): SiguientePaso => ({ texto: actual.trim(), volumen, palanca: null, motivo });
  if (!s || s.dosisSinMedir || !(s.volumen > 0)) return quieto("sin_palanca");
  if (!enMinutosEnteros(s)) return quieto("minutos_no_enteros", s.volumen);
  const techo = techoDe(zona, s.unidad, disciplina, p);
  if (techo != null && s.volumen >= techo - EPS) return quieto("techo", s.volumen);

  const validos: Array<Candidato & { salto: number }> = [];
  let porTecho = false;
  let porCabe = false;
  let porUmbral = false;
  const techoDelPaso = { ...PASO_DE_VOLUMEN, ...p.paso }.techo;
  for (const c of palancasDeCarga(s, p)) {
    const v = c.aplicado.volumen;
    if (!(v > s.volumen)) continue;
    const salto = (v - s.volumen) / s.volumen;
    if (salto > techoDelPaso + EPS) {
      porUmbral = true;
      continue;
    }
    if (techo != null && v > techo + EPS) {
      porTecho = true;
      continue;
    }
    if (!cabe(c.aplicado.texto)) {
      porCabe = true;
      continue;
    }
    validos.push({ ...c, salto });
  }
  const elegido = elegirSalto(validos, p.paso);
  if (elegido) {
    return { texto: elegido.aplicado.texto, volumen: elegido.aplicado.volumen, palanca: elegido.palanca, motivo: null };
  }
  return quieto(porTecho ? "techo" : porCabe ? "cabe" : porUmbral ? "umbral" : "sin_palanca", s.volumen);
}

/**
 * La descarga desde la semana de carga más alta (regla 4). `null` si ninguna
 * versión de la misma sesión cae en la banda por debajo de la base.
 */
export function descargaDesde(
  pico: string,
  cargas: readonly string[],
  disciplina: DisciplineCode,
  zona: string,
  parametrosParciales?: Partial<ParametrosDeEscalera>,
): string | null {
  const p = parametros(parametrosParciales);
  const s = leer(pico, disciplina, zona);
  if (!s || !(s.volumen > 0)) return null;
  const base = cargas.length ? leer(cargas[0]!, disciplina, zona)?.volumen ?? null : null;
  const firmas = new Set(cargas.map((t) => firmaExacta(t.trim(), disciplina, zona)));
  const medio = (p.bandaDeDescarga.min + p.bandaDeDescarga.max) / 2;

  const enLaBanda = (aplicados: ReadonlyArray<Aplicado | null>): Array<{ texto: string; f: number }> => {
    const out: Array<{ texto: string; f: number }> = [];
    for (const a of aplicados) {
      if (!a) continue;
      const f = a.volumen / s.volumen;
      if (f < p.bandaDeDescarga.min - EPS || f > p.bandaDeDescarga.max + EPS) continue;
      if (base != null && !(a.volumen < base - EPS)) continue;
      if (firmas.has(firmaExacta(a.texto, disciplina, zona))) continue;
      out.push({ texto: a.texto, f });
    }
    return out.sort((x, y) => Math.abs(x.f - medio) - Math.abs(y.f - medio) || y.f - x.f);
  };

  const pieza = piezaUnica(s);
  const conReps = (k: number): Aplicado | null =>
    s.vueltas ? cambiarVueltas(s, k) : pieza?.reps && !pieza.reps.fijo ? cambiarReps(s, pieza, k) : null;
  const n = s.vueltas?.valor ?? (pieza?.reps ? pieza.repsValor : 1);

  // 1. Menos repeticiones (mínimo 2).
  const menos: Array<Aplicado | null> = [];
  for (let k = n - 1; k >= 2; k--) menos.push(conReps(k));
  const a = enLaBanda(menos);
  if (a.length) return a[0]!.texto;

  // 2. Repeticiones más cortas, en minutos enteros (no en el agua).
  if (s.disciplina !== "natacion" && s.unidad === "s" && pieza?.dosis && pieza.valor >= 120 && pieza.valor % 60 === 0) {
    const cortas: Array<Aplicado | null> = [];
    for (let m = pieza.valor - 60; m >= 60; m -= 60) cortas.push(cambiarDosis(s, pieza, m));
    const b = enLaBanda(cortas);
    if (b.length) return b[0]!.texto;
  }

  // 3. Una sola repetición, como último recurso.
  const c = enLaBanda(n > 1 ? [conReps(1)] : []);
  return c.length ? c[0]!.texto : null;
}

/* ========================================================================== */
/* La escalera desde la semana 1                                                */
/* ========================================================================== */

const ETIQUETA_PALANCA: Record<Palanca, string> = {
  rep: "+1 rep",
  minuto: "+1’ por rep",
  dos_minutos: "+2’ por rep",
};

const ETIQUETA_OPERADOR: Record<string, string> = {
  ponerRep: "+1 rep",
  quitarRep: "−1 rep",
  ponerVuelta: "+1 vuelta",
  quitarVuelta: "−1 vuelta",
  subirDosis: "pieza más larga",
  bajarDosis: "pieza más corta",
  subirTodas: "piezas más largas",
  bajarTodas: "piezas más cortas",
  menosRecup: "menos recuperación",
  masRecup: "más recuperación",
  trocear: "troceado",
  concentrar: "concentrado",
  cerrarSalida: "salida más corta",
  abrirSalida: "salida más larga",
  quitarUltimaSerie: "−1 serie",
};

function etiquetaDe(desde: string, hacia: string, disciplina: DisciplineCode, zona: string, p: ParametrosDeEscalera): string {
  const palanca = palancaEntre(desde, hacia, disciplina, zona, p);
  if (palanca) return ETIQUETA_PALANCA[palanca];
  const e = explicarTransicion(desde, hacia, disciplina, zona);
  if (e.tipo === "igual") return "meseta";
  if (e.tipo === "operador") return ETIQUETA_OPERADOR[e.operador] ?? e.operador;
  if (e.tipo === "varios") return "varios cambios";
  if (e.tipo === "forma") return "forma nueva";
  return "—";
}

function ordenDeGuardado(
  e: EscaleraPropuesta,
  disciplina: DisciplineCode,
  zona: string,
  p: ParametrosDeEscalera,
): PasoDeEscalera[] {
  const vol = (t: string) => leer(t, disciplina, zona)?.volumen ?? null;
  const cargas = [e.base, ...e.siguientes].map((t) => t.trim()).filter(Boolean);
  const orden: PasoDeEscalera[] = [];
  if (e.descarga?.trim()) orden.push({ papel: "descarga", texto: e.descarga.trim(), volumen: vol(e.descarga), etiqueta: null });
  cargas.forEach((t, i) => {
    orden.push({
      papel: i === 0 ? "base" : "carga",
      texto: t,
      volumen: vol(t),
      etiqueta: i === 0 ? null : etiquetaDe(cargas[i - 1]!, t, disciplina, zona, p),
    });
  });
  return orden;
}

/**
 * LA ESCALERA desde la principal de la semana 1, con su regla (cabecera). El
 * `nivel` no cambia la regla (el nivel lo fija la base que llega); va en la
 * firma para quien llama. `cabe` dice si un paso cabe en lo pedido.
 */
export function escaleraDesdeLaSemana1(a: {
  principal: string;
  disciplina: DisciplineCode;
  zona: string;
  nivel: number;
  semanas: number;
  patron: PatronDeDescarga | string | null;
  cabe?: (texto: string) => boolean;
  parametros?: Partial<ParametrosDeEscalera>;
}): EscaleraCalculada {
  const p = parametros(a.parametros);
  const semanas = semanasDelBloque(a.semanas, (a.patron ?? null) as PatronDeDescarga | null);
  const pide = peldanosDelBloque(semanas);
  const base = a.principal.trim();
  const siguientes: string[] = [];
  const palancas: Palanca[] = [];
  let meseta: EscaleraCalculada["meseta"] = null;

  const sb = leer(base, a.disciplina, a.zona);
  const baseEntera = !!sb && enMinutosEnteros(sb);
  let actual = base;
  for (let i = 0; i < pide.siguientes; i++) {
    const paso = siguientePaso(actual, a.disciplina, a.zona, { cabe: a.cabe, parametros: p });
    if (!paso.palanca) {
      meseta = { en: siguientes.length, motivo: paso.motivo ?? "sin_palanca" };
      break;
    }
    actual = paso.texto;
    siguientes.push(actual);
    palancas.push(paso.palanca);
  }

  const cargas = [base, ...siguientes];
  const vol = (t: string) => leer(t, a.disciplina, a.zona)?.volumen ?? 0;
  // El pico es el de las cargas ANTES de la primera descarga: todas las
  // descargas del bloque bajan al mismo peldaño, que va debajo de la base.
  const primera = semanas.findIndex((s) => s.descarga);
  const delCiclo = cargas.slice(0, primera === -1 ? cargas.length : Math.max(1, primera));
  const pico = delCiclo.reduce((x, y) => (vol(y) >= vol(x) ? y : x), base);
  const descarga = pide.descarga && baseEntera ? descargaDesde(pico, cargas, a.disciplina, a.zona, p) : null;

  const e: EscaleraPropuesta = { base, siguientes, descarga };
  return { ...e, pide, orden: ordenDeGuardado(e, a.disciplina, a.zona, p), palancas, meseta };
}

/* ========================================================================== */
/* Verificar (la misma regla, sobre cualquier escalera)                         */
/* ========================================================================== */

/** ¿`b` es `a` con una palanca suya (regla 1)? Compara por la firma del lector. */
function palancaEntre(a: string, b: string, disciplina: DisciplineCode, zona: string, p: ParametrosDeEscalera): Palanca | null {
  const s = leer(a, disciplina, zona);
  if (!s) return null;
  const fb = firmaExacta(b.trim(), disciplina, zona);
  for (const c of palancasDeCarga(s, p)) {
    if (firmaExacta(c.aplicado.texto, disciplina, zona) === fb) return c.palanca;
  }
  return null;
}

/**
 * Verifica una escalera con su regla (cabecera; cada principal la verifica
 * `verificarPrincipal` aparte) y la pone en su orden de guardado. AVISA, no
 * bloquea. `pide` es lo que necesita el bloque (`peldanosDelBloque`).
 */
export function verificarEscalera(
  e: EscaleraPropuesta,
  pide: PeldanosDelBloque,
  disciplina: DisciplineCode,
  zona: string,
  opciones: { cabe?: (texto: string) => boolean; parametros?: Partial<ParametrosDeEscalera> } = {},
): EscaleraVerificada {
  const p = parametros(opciones.parametros);
  const violaciones: string[] = [];
  const cargas = [e.base, ...e.siguientes].map((t) => t.trim()).filter(Boolean);
  const leidas = cargas.map((t) => leer(t, disciplina, zona));
  const volumenes = leidas.map((s) => s?.volumen ?? null);
  const unidad = leidas.find((s) => s)?.unidad ?? "s";
  const techo = techoDe(zona, unidad, disciplina, p);
  const pct = (x: number) => Math.round(x * 100);

  // Minutos enteros, en todos (también la base y la descarga).
  const textos = e.descarga?.trim() ? [...cargas, e.descarga.trim()] : cargas;
  textos.forEach((t, i) => {
    const s = i < cargas.length ? leidas[i] : leer(t, disciplina, zona);
    if (s && !enMinutosEnteros(s)) {
      const quien = i === 0 ? "la base" : i < cargas.length ? `el paso ${i + 1}` : "la descarga";
      violaciones.push(`${quien} «${t}» no va en minutos enteros: nunca 5’30” ni 3’15”`);
    }
  });

  // Cuántos.
  if (cargas.length > pide.siguientes + 1) {
    violaciones.push(`la escalera trae ${cargas.length} pasos de carga y el bloque pide ${pide.siguientes + 1}`);
  } else if (cargas.length < pide.siguientes + 1) {
    // Menos vale solo si se queda en una meseta de verdad (la meseta no se escribe).
    const ultimo = cargas[cargas.length - 1];
    const sigue = ultimo ? siguientePaso(ultimo, disciplina, zona, opciones) : null;
    if (!sigue || sigue.palanca) {
      violaciones.push(`la escalera trae ${cargas.length} pasos de carga y el bloque pide ${pide.siguientes + 1}`);
    }
  }
  if (pide.descarga && !e.descarga?.trim()) violaciones.push("falta la descarga");

  // Cada paso, con su palanca.
  for (let i = 1; i < cargas.length; i++) {
    const a = volumenes[i - 1];
    const b = volumenes[i];
    if (a == null || b == null) continue;
    const paso = `el paso ${i + 1}`;
    if (firmaExacta(cargas[i - 1]!, disciplina, zona) === firmaExacta(cargas[i]!, disciplina, zona)) {
      violaciones.push(`${paso} repite el anterior: dos semanas de carga iguales solo en el techo, y la meseta no se escribe dos veces`);
      continue;
    }
    if (b < a) {
      violaciones.push(`el paso ${i + 1} baja el volumen en zona (${a} → ${b})`);
      continue;
    }
    if (!palancaEntre(cargas[i - 1]!, cargas[i]!, disciplina, zona, p)) {
      violaciones.push(
        `${paso} no es +1 repetición ni +1’ por repetición${unidad === "s" ? " (o +2’ si son de 8’ o más)" : ""}: el descanso no se toca y ninguna repetición se acorta`,
      );
    }
    const techoDelPaso = { ...PASO_DE_VOLUMEN, ...p.paso }.techo;
    if (a > 0 && (b - a) / a > techoDelPaso + EPS) {
      violaciones.push(`el paso ${i + 1} sube un ${pct((b - a) / a)} % (techo ${pct(techoDelPaso)} % de una semana a otra)`);
    }
    if (techo != null && b > techo + EPS) {
      violaciones.push(`${paso} pasa el techo de ${zona} (${unidad === "s" ? `${Math.round(techo / 60)}’` : `${techo} m`} de trabajo por sesión): alcanzado, se mantiene`);
    }
  }

  // Meseta entera: nada sube y había por dónde.
  const conVolumen = volumenes.filter((v): v is number => v != null);
  if (cargas.length > 1 && conVolumen.length === cargas.length && Math.max(...conVolumen) <= conVolumen[0]!) {
    const desdeLaBase = siguientePaso(cargas[0]!, disciplina, zona, opciones);
    if (desdeLaBase.palanca) violaciones.push("ningún paso sube: es una meseta entera");
  }

  // La descarga.
  const sd = e.descarga?.trim() ? leer(e.descarga, disciplina, zona) : null;
  const vd = sd?.volumen ?? null;
  if (pide.descarga && vd != null && volumenes[0] != null) {
    if (!(vd < volumenes[0]!)) violaciones.push(`la descarga no queda por debajo de la base (${vd} ≥ ${volumenes[0]})`);
    // El pico es el del primer ciclo, que aquí no se sabe (`pide` no lo
    // trae): vale si cae en la banda del pico de ALGÚN ciclo (algún prefijo de
    // las cargas). Si no, se avisa contra la semana más alta.
    const vp = Math.max(...conVolumen);
    const enBanda = (pico: number) => {
      const f = pico > 0 ? vd / pico : 0;
      return f >= p.bandaDeDescarga.min - EPS && f <= p.bandaDeDescarga.max + EPS;
    };
    let picoDelPrefijo = 0;
    const algunCiclo = conVolumen.some((v) => enBanda((picoDelPrefijo = Math.max(picoDelPrefijo, v))));
    if (!algunCiclo) {
      violaciones.push(
        `la descarga deja el ${pct(vp > 0 ? vd / vp : 0)} % del tiempo en zona de la semana más alta: entre el ${pct(p.bandaDeDescarga.min)} y el ${pct(p.bandaDeDescarga.max)} %`,
      );
    }
    // La misma sesión: alguna carga con menos repeticiones o más cortas.
    const misma = cargas.some((c) => {
      const x = explicarTransicion(c, e.descarga!.trim(), disciplina, zona);
      return x.tipo === "operador" && ["quitarRep", "quitarVuelta", "bajarDosis", "bajarTodas"].includes(x.operador);
    });
    if (!misma) violaciones.push("la descarga no es la misma sesión con menos repeticiones o repeticiones más cortas");
  }

  const guardada = pide.descarga ? e : { ...e, descarga: null };
  return { ok: violaciones.length === 0, violaciones, orden: ordenDeGuardado(guardada, disciplina, zona, p) };
}
