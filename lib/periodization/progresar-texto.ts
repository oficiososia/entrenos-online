/**
 * progresar-texto.ts — «Duplicar y PROGRESAR» para un entreno de TEXTO (el
 * «Libre» que llega de TrainingPeaks, o el hueco fijado del plan del grupo):
 * qué texto le toca en la semana destino. PURO: sin BD, sin fechas, sin LLM.
 *
 * Hasta el 25-oct-2026 la progresión solo sabía mover peldaños de la biblioteca
 * (`proyectarFila`, `progresionPorOrdenDelGrupo`): un texto se copiaba idéntico
 * y la semana duplicada «no progresaba» (en la semana real del grupo, 12 de 14
 * huecos eran texto). SU DECISIÓN de ese día (encuesta):
 *   1. ENLAZAR A LA BIBLIOTECA: si el texto es el MISMO entreno que un peldaño
 *      suyo (`firmaExacta`, la única definición de «es el mismo entreno»), en
 *      una escalera con otro peldaño suyo, sube por SUS peldaños como los demás
 *      (`enlazarTextoASuPeldano`; el paso lo da quien llama, con su política).
 *   2. Si no casa, SUBE POR VOLUMEN EN ZONA con el lector (`progresarTexto`):
 *      las palancas de su deporte del «Pide un entreno» (`siguientePaso`,
 *      escalera-del-bloque.ts: el bloque +20-25 %, la sesión entera +5-10 %),
 *      un paso por semana de carga desde la base.
 *   3. RODAJES Z1 (todo en Z1 o sin zona): «solo los largos de base». Un rodaje
 *      desde `RODAJE_LARGO_DESDE_S` de su deporte sube +5-10 % por semana de
 *      carga (`SUBIDA_DEL_RODAJE_LARGO`, según la fase del bloque), en minutos
 *      redondos; los cortos se copian igual. No se enlazan: sus niveles Z1 son
 *      de un solo peldaño por doctrina (`repite_por_diseno`) y no subirían.
 * La DESCARGA no se inventa: el texto se copia igual (lo dice `descarga`).
 * Nada de esto toca el descanso ni acorta una pieza.
 *
 * Lo llama el plan del grupo (`progresionDeTextosDelGrupo`,
 * lib/grupos/duplicar-huecos.ts). Todos los números son PARÁMETROS de
 * doctrina: los calibra él.
 */

import { firmaExacta } from "@/lib/library/firma-exacta";
import { siguientePaso } from "@/lib/library/pedido/escalera-del-bloque";
import { tiempoDeLaEstructura } from "@/lib/library/tiempo-de-la-sesion";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { zonaPicoDeTextos } from "@/lib/workouts/escalado-nivel";
import { cambiarDosis } from "@/lib/workouts/operadores";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { leerSesion, type SesionLeida } from "@/lib/workouts/sesion-leida";
import type { PlanPhase } from "./discipline-volume";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — desde qué duración (s) un rodaje Z1 es «largo de
 * base» y sube. Propuesta mía del 25-oct-2026, POR VALIDAR con él: en la semana
 * del grupo sube la bici de 170’ y no la de 90’ ni el rodillo de 88’ (umbral
 * 2 h), y sube la carrera de 65’ y no las de 40’ (umbral 1 h). Natación: `null`
 * = ningún nado Z1 sube por largo (sus nados suaves son técnica, no rodaje).
 */
export const RODAJE_LARGO_DESDE_S: Readonly<Record<DisciplineCode, number | null>> = Object.freeze({
  ciclismo: 7200,
  carrera: 3600,
  natacion: null,
});

/** Cuánto sube un rodaje largo por semana de carga. */
export interface SubidaDelRodaje {
  /** La banda por semana de carga: +5 % a +10 % (su decisión). */
  min: number;
  max: number;
  /** A qué se apunta dentro de la banda, según la fase del bloque (0 = no sube). */
  porFase: Readonly<Record<PlanPhase, number>>;
  /** El grano del minuto redondo (s): 5’. Si ninguno cae en la banda, el minuto entero. */
  granoS: number;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — propuesta mía del 25-oct-2026, POR VALIDAR: en
 * base, lo justo (+5 %); específico, +7,5 %; pico, +10 %; mantenimiento +5 %;
 * en el afinamiento y la transición no sube.
 */
export const SUBIDA_DEL_RODAJE_LARGO: Readonly<SubidaDelRodaje> = Object.freeze({
  min: 0.05,
  max: 0.1,
  porFase: Object.freeze({ base: 0.05, build: 0.075, peak: 0.1, maintenance: 0.05, taper: 0, transition: 0 }),
  granoS: 300,
});

/** ⚠️ PARÁMETRO — la zona más alta de un rodaje (todo en ella, o sin zona): Z1. */
export const ZONA_MAXIMA_DE_RODAJE = 1;

export interface ParametrosDelTexto {
  rodajeLargoDesdeS: Readonly<Record<DisciplineCode, number | null>>;
  subidaDelRodaje: SubidaDelRodaje;
  zonaMaximaDeRodaje: number;
}

export const PARAMETROS_DEL_TEXTO: Readonly<ParametrosDelTexto> = Object.freeze({
  rodajeLargoDesdeS: RODAJE_LARGO_DESDE_S,
  subidaDelRodaje: SUBIDA_DEL_RODAJE_LARGO,
  zonaMaximaDeRodaje: ZONA_MAXIMA_DE_RODAJE,
});

/* -------------------------------------------------------------------------- */
/* Leer el texto                                                               */
/* -------------------------------------------------------------------------- */

/** La zona más alta que declara el texto ("Z4"), o `null` si no declara ninguna. */
export function zonaDelTexto(texto: string, disciplina: DisciplineCode): string | null {
  const pico = zonaPicoDeTextos([texto], disciplina);
  return pico == null ? null : `Z${pico}`;
}

/** ¿Es un rodaje (todo en Z1 o sin zona)? */
export function esRodaje(texto: string, disciplina: DisciplineCode, p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO): boolean {
  const pico = zonaPicoDeTextos([texto], disciplina);
  return pico == null || pico <= p.zonaMaximaDeRodaje;
}

/* -------------------------------------------------------------------------- */
/* 1. Enlazar a la biblioteca                                                  */
/* -------------------------------------------------------------------------- */

/** Un peldaño de la biblioteca con su texto, candidato a ser el mismo entreno. */
export interface PeldanoConTexto {
  workoutId: number;
  texto: string;
  source?: string | null;
  familyId?: string | null;
  levelId: number;
  /** Cuántos peldaños SUYOS tiene su escalera (la de su familia × nivel). */
  suyosEnSuEscalera: number;
}

/**
 * El peldaño SUYO que es el mismo entreno que `texto` (misma `firmaExacta` en
 * esa disciplina y zona), en una escalera con al menos otro peldaño suyo (si
 * no, no hay a dónde subir). Entre varios: la escalera con más peldaños suyos,
 * y luego el nivel más bajo y el id (determinista). `null` si no casa.
 */
export function enlazarTextoASuPeldano(
  texto: string,
  disciplina: DisciplineCode,
  zona: string,
  candidatos: readonly PeldanoConTexto[],
): PeldanoConTexto | null {
  const firma = firmaExacta(texto, disciplina, zona);
  if (!firma) return null;
  const iguales = candidatos.filter(
    (c) => c.familyId != null && esDelEntrenador(c.source) && c.suyosEnSuEscalera >= 2 && firmaExacta(c.texto, disciplina, zona) === firma,
  );
  return (
    [...iguales].sort(
      (a, b) => b.suyosEnSuEscalera - a.suyosEnSuEscalera || a.levelId - b.levelId || a.workoutId - b.workoutId,
    )[0] ?? null
  );
}

/* -------------------------------------------------------------------------- */
/* 2 y 3. Subir el texto                                                       */
/* -------------------------------------------------------------------------- */

/** Por qué el texto acaba como acaba. Vocabulario cerrado. */
export type MotivoDelTexto =
  /** Rodaje largo de base: +5-10 % por semana de carga. */
  | "sube_rodaje_largo"
  /** Una palanca de su deporte (más repeticiones o el trozo más largo). */
  | "sube_palanca"
  /** Rodaje por debajo del umbral de largo (o de un deporte sin umbral): se copia. */
  | "rodaje_corto"
  /** La fase del bloque no sube los rodajes (afinamiento, transición). */
  | "fase_sin_subida"
  /** Rodaje largo que no es una sola pieza en minutos: no se sabe qué alargar. */
  | "rodaje_sin_pieza"
  /** El lector no lo lee entero (una cantidad que no mide): ningún operador lo toca. */
  | "dosis_sin_medir"
  /** El lector no lo lee. */
  | "no_se_lee"
  /** Ninguna palanca vale (techo de zona, salto excesivo, minutos no enteros). */
  | "meseta"
  /** Semana de descarga: se copia igual (no se inventa la bajada). */
  | "descarga"
  /** Cero pasos desde la base (primera semana de un bloque nuevo, o de ENTRADA). */
  | "base";

export interface TextoProgresado {
  texto: string;
  cambia: boolean;
  motivo: MotivoDelTexto;
  /** La duración de la sesión destino (s), si se sabe; la de origen si no cambia. */
  duracionS: number | null;
  /** La distancia destino (m), escalada con la duración; la de origen si no cambia. */
  distanciaM: number | null;
}

/** Dentro de la banda, la duración de minuto redondo (grano) más cerca del objetivo. */
export function duracionDelRodajeLargo(valorS: number, pasos: number, objetivo: number, s: SubidaDelRodaje): number {
  const lo = valorS * (1 + pasos * s.min);
  const hi = valorS * (1 + pasos * s.max);
  const meta = Math.min(hi, Math.max(lo, valorS * (1 + pasos * objetivo)));
  const enGrano = (g: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(lo / g) * g; v <= hi + 1e-9; v += g) out.push(v);
    return out;
  };
  const cerca = (xs: number[]) => [...xs].sort((a, b) => Math.abs(a - meta) - Math.abs(b - meta) || a - b)[0];
  return cerca(enGrano(s.granoS)) ?? cerca(enGrano(60)) ?? Math.ceil(lo / 60) * 60;
}

function duracionDeLaEstructura(texto: string, disciplina: DisciplineCode): number | null {
  const p = parseWorkoutDescription(texto, disciplina);
  if (!p.structure || p.status === "unparsed") return null;
  return tiempoDeLaEstructura(p.structure, disciplina, null).segundos;
}

function escalarDistancia(distanciaM: number | null, factor: number): number | null {
  if (distanciaM == null || !(factor > 0)) return distanciaM;
  return Math.round((distanciaM * factor) / 10) * 10;
}

/**
 * El texto de la semana destino (ver la cabecera). `texto` es el CUERPO, sin la
 * cabecera del Libre («Carrera», «Ciclismo · RODILLO»: `partirLibre`).
 * `pasos` son los de su política (`pasosRelativosDesdeLaBase`). Nunca lanza:
 * lo que no sabe subir se copia igual, con su motivo.
 */
export function progresarTexto(args: {
  texto: string;
  disciplina: DisciplineCode;
  pasos: number;
  descarga: boolean;
  fase: PlanPhase;
  /** La duración de la sesión origen (s), si se sabe (la del hueco o la planificada). */
  duracionS?: number | null;
  distanciaM?: number | null;
  parametros?: Partial<ParametrosDelTexto>;
}): TextoProgresado {
  const p: ParametrosDelTexto = { ...PARAMETROS_DEL_TEXTO, ...(args.parametros ?? {}) };
  const { disciplina } = args;
  const texto = args.texto.trim();
  const duracionS = args.duracionS ?? null;
  const distanciaM = args.distanciaM ?? null;
  const igual = (motivo: MotivoDelTexto): TextoProgresado => ({ texto: args.texto, cambia: false, motivo, duracionS, distanciaM });
  const pasos = Number.isFinite(args.pasos) ? Math.max(0, Math.floor(args.pasos)) : 0;
  if (args.descarga) return igual("descarga");
  if (pasos === 0) return igual("base");

  const zona = zonaDelTexto(texto, disciplina);
  const s = leerSesion(texto, disciplina, { zonaDeCelda: zona });
  if (!s) return igual("no_se_lee");

  if (esRodaje(texto, disciplina, p)) return rodaje(s, args, p, pasos, igual);

  if (s.dosisSinMedir) return igual("dosis_sin_medir");
  let actual = texto;
  for (let k = 0; k < pasos; k++) {
    const sig = siguientePaso(actual, disciplina, zona ?? "Z1");
    if (sig.palanca == null) break;
    actual = sig.texto;
  }
  if (actual === texto) return igual("meseta");
  const antes = duracionDeLaEstructura(texto, disciplina);
  const despues = duracionDeLaEstructura(actual, disciplina);
  const delta = antes != null && despues != null ? despues - antes : null;
  const nuevaDuracion = duracionS != null && delta != null ? duracionS + delta : duracionS;
  const factor = duracionS != null && nuevaDuracion != null && duracionS > 0 ? nuevaDuracion / duracionS : 1;
  return { texto: actual, cambia: true, motivo: "sube_palanca", duracionS: nuevaDuracion, distanciaM: escalarDistancia(distanciaM, factor) };
}

function rodaje(
  s: SesionLeida,
  args: { disciplina: DisciplineCode; fase: PlanPhase; duracionS?: number | null; distanciaM?: number | null },
  p: ParametrosDelTexto,
  pasos: number,
  igual: (m: MotivoDelTexto) => TextoProgresado,
): TextoProgresado {
  const umbral = p.rodajeLargoDesdeS[args.disciplina];
  const duracion = args.duracionS ?? (s.unidad === "s" ? s.volumen : null);
  if (umbral == null || duracion == null || duracion < umbral) return igual("rodaje_corto");
  const objetivo = p.subidaDelRodaje.porFase[args.fase] ?? 0;
  if (!(objetivo > 0)) return igual("fase_sin_subida");
  const trabajo = s.piezas.filter((x) => x.trabajo);
  const pieza = trabajo.length === 1 ? trabajo[0]! : null;
  if (!pieza || s.unidad !== "s" || !pieza.dosis || pieza.multiplicador !== 1 || pieza.valor < 60) return igual("rodaje_sin_pieza");
  const nuevo = duracionDelRodajeLargo(pieza.valor, pasos, objetivo, p.subidaDelRodaje);
  const aplicado = cambiarDosis(s, pieza, nuevo);
  if (!aplicado) return igual("rodaje_sin_pieza");
  const delta = nuevo - pieza.valor;
  const duracionS = args.duracionS != null ? args.duracionS + delta : null;
  const factor = args.duracionS != null && args.duracionS > 0 && duracionS != null ? duracionS / args.duracionS : nuevo / pieza.valor;
  return {
    texto: aplicado.texto,
    cambia: true,
    motivo: "sube_rodaje_largo",
    duracionS,
    distanciaM: escalarDistancia(args.distanciaM ?? null, factor),
  };
}
