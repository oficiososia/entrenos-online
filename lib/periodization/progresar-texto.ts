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
 *      un paso por semana de carga desde la base, que cabe en el TECHO medido
 *      de la sesión entera (`caeEnSuTecho`, 2-nov-2026): si la vuelta de más
 *      lo rompe, una repetición más de dentro; si nada cabe, se copia.
 *   3. RODAJES Z1 (todo en Z1 o sin zona): «solo los largos». Un rodaje desde
 *      `RODAJE_LARGO_DESDE_S` de su deporte (bici 130’, carrera 60’, medidos en
 *      su histórico) sube ~+8 % por semana de carga (`SUBIDA_DEL_RODAJE_LARGO`,
 *      banda +5-17 %), en su grano (bici 15’, carrera 5’); los cortos se copian
 *      igual. El nado no sube por duración (no tiene día largo). No se enlazan: sus niveles Z1 son
 *      de un solo peldaño por doctrina (`repite_por_diseno`) y no subirían.
 *   4. IMPACTO (el pico del bloque; SU DECISIÓN del 29-oct-2026, «que suba la
 *      calidad en IMPACTO»): con `impacto`, la calidad (`esCalidad`) sube un
 *      paso por su palanca también donde en CARGA se copia. (a) Las SERIES SIN
 *      ZONA (`esSerieSinZona`: repeticiones de menos de `SERIE_SIN_ZONA_HASTA_S`,
 *      `6x40" Progresivos`, `2x(6x10" ALL OUT)`), que por su zona son
 *      «rodaje» y en CARGA se copian, suben como calidad. (b) Si la sesión
 *      entera no tiene palanca (varias piezas de trabajo, o una cantidad que
 *      el lector no mide), sube su PIEZA de calidad más alta (`subirUnaPieza`,
 *      4-nov-2026: un minuto o una repetición, UN paso) y el resto del texto
 *      igual: `2x(3x100Z8)` → `2x(4x100Z8)`. Lo que ninguna pieza deja subir
 *      se copia con su motivo. (Y su serie no decide la meseta de la calidad
 *      en IMPACTO: `progresionDeTextosDelGrupo`.)
 * La duración y la distancia se mueven con lo que mide el lector
 * (`duracionYDistanciaTras`; en natación, sus METROS a su ritmo).
 * La DESCARGA no se inventa: el texto se copia igual (lo dice `descarga`).
 * Nada de esto toca el descanso ni acorta una pieza.
 *
 * Y los RETOQUES de la vista previa del grupo (al final: `cambiarLaPiezaDelRodaje`,
 * `cambiarLaSerie`, `zonasDelTexto`), que componen `lib/grupos/retoque-de-la-copia.ts`.
 * Lo llama el plan del grupo (`progresionDeTextosDelGrupo`,
 * lib/grupos/duplicar-huecos.ts). Todos los números son PARÁMETROS de
 * doctrina: los calibra él.
 */

import { firmaExacta } from "@/lib/library/firma-exacta";
import { siguientePaso } from "@/lib/library/pedido/escalera-del-bloque";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { zonaPicoDeTextos } from "@/lib/workouts/escalado-nivel";
import { cambiarDosis, cambiarReps, cambiarVueltas, type Aplicado } from "@/lib/workouts/operadores";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { GRANO_DE_SALIDA_S, granoAlEscalar } from "@/lib/workouts/grano";
import { leerSesion, type PiezaLeida, type SesionLeida } from "@/lib/workouts/sesion-leida";
import type { PlanPhase } from "./discipline-volume";
import { zonasDelTexto as zonasMencionadas } from "@/lib/library/warmup-picker";
import {
  caeEnSuTecho,
  medidaDelTexto,
  duracionTrasElCambio,
  medidaPorPartes,
  PARAMETROS_DE_TENDENCIA,
  rodajeEnSuGrano,
  razonPorPartes,
  RITMO_CREIBLE_S_POR_M,
  subeLasVueltasDeMas,
  TECHO_MEDIDO,
  type BandaDeRitmo,
} from "./progresar-por-tendencia";
import { PASO_DE_VOLUMEN } from "./siguiente-peldano";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — desde qué duración (s) un rodaje Z1 es «largo» y
 * sube. MEDIDO el 25-oct-2026 en lo que él planificó (`corpus_sesiones`, solo
 * lo planificado, plan de grupo deduplicado; 4 perfiles, jul-2024 → oct-2026).
 * El corte es el HUECO de la distribución, no un percentil; y es el que mejor
 * separa «el rodaje más largo de la semana» del resto.
 * Natación: `null` = ningún nado sube POR DURACIÓN, porque él no tiene un día
 * largo de nado (ver el comentario de la natación).
 */
export const RODAJE_LARGO_DESDE_S: Readonly<Record<DisciplineCode, number | null>> = Object.freeze({
  // 482 rodajes de bici (dedup): 120’ es SU rodaje normal (137, la moda), hueco
  // 121-149’ (≈5) y otra moda en 150’ (57). Corte 130’: separa el largo de la
  // semana del resto con exactitud equilibrada 0,80 (con 120’, 0,73). S 40 % · D 33 %.
  ciclismo: 7800,
  // 351 rodajes de carrera (dedup): modas 40’ y 50’, hueco en 55-59’, otra en
  // 60’. Corte 60’ (exactitud equilibrada 0,77). Domingo (43 % de los largos).
  carrera: 3600,
  // 1.150 nados suyos (dedup; fuera los 312 que escribió el atleta): el 1º de la
  // semana dura 1,08× el 2º (P50) y solo 1 de cada 5 semanas pasa de 1,2×, en
  // días sueltos. Su Z1 que progresa es la serie continua del MIÉRCOLES
  // (8x500→7x600→6x700→5x800→4x1000; 4x800→4x900→4x1000), y sube el TROZO
  // +100 m, no la duración: no lo alcanza un umbral en segundos.
  natacion: null,
});

/** Cuánto sube un rodaje largo por semana de carga. */
export interface SubidaDelRodaje {
  /** La banda por semana de carga, sobre la duración de la pieza. */
  min: number;
  max: number;
  /** A qué se apunta dentro de la banda, según la fase del bloque (0 = no sube). */
  porFase: Readonly<Record<PlanPhase, number>>;
  /** El grano del minuto redondo (s), por deporte. Si ninguno cae en la banda, el minuto entero. */
  granoS: Readonly<Record<DisciplineCode, number>>;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — MEDIDO el 25-oct-2026 (mismo corpus): el largo
 * de la semana frente al de la anterior, dos semanas de carga seguidas
 * (bici n=50 transiciones dedup, carrera n=26; jul-2024 → oct-2026). Sube en el
 * 46 % (bici) y el 62 % (carrera) de las semanas; cuando sube:
 *   bici    P25/P50/P75 = +6,7 / +8,3 / +17,6 %   — casi siempre +15’ (150→165→180→195→210→225)
 *   carrera P25/P50/P75 = +6,7 / +7,7 / +16,7 %   — casi siempre +5’ (60→70→75→80→85→90)
 * Banda = de +5 % (por debajo del P25) al P75; objetivo = la mediana (+8 %).
 * POR FASE no hay señal: sin etiqueta de fase en el corpus, y por meses la
 * mediana es la misma (+7-8 % en carrera; en bici nov-feb sale +17 % con solo 7
 * subidas). Por eso todas las fases de carga apuntan a +8 %. El afinamiento y la
 * transición NO se pudieron medir: siguen a 0 (lo de antes).
 */
export const SUBIDA_DEL_RODAJE_LARGO: Readonly<SubidaDelRodaje> = Object.freeze({
  min: 0.05,
  max: 0.17,
  porFase: Object.freeze({ base: 0.08, build: 0.08, peak: 0.08, maintenance: 0.08, taper: 0, transition: 0 }),
  // Bici: 20 de 26 subidas son múltiplo de 15’. Carrera: 19 de 23, múltiplo de 5’.
  // Natación: sin medir (no sube por duración); se queda el grano de antes.
  granoS: Object.freeze({ ciclismo: 900, carrera: 300, natacion: 300 }),
});

/**
 * ⚠️ PARÁMETRO — cómo nombra él un TEST en TrainingPeaks (su título o su texto):
 * «PRUEBA 3», «Natación · prueba 1», «test». La ÚNICA definición de «es un
 * test» (4-nov-2026): la usan el volumen de la semana (no se duplica ni se
 * quita) y la progresión de los textos (no se repite ni progresa).
 */
export const SESION_DE_TEST = /\b(?:test|prueba)\b/i;

/** ¿Es un TEST (`SESION_DE_TEST`, sobre el texto entero del hueco, con su cabecera)? PURA. */
export function esSesionDeTest(titulo: string | null | undefined): boolean {
  return titulo != null && SESION_DE_TEST.test(titulo);
}

/** ⚠️ PARÁMETRO — la zona más alta de un rodaje (todo en ella, o sin zona): Z1. */
export const ZONA_MAXIMA_DE_RODAJE = 1;

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — ronda 4 (7-nov-2026): SUS palabras de calidad que
 * no escriben una `Zn` que el lector lea (`2x10' entreumbrales`, `3x8' RP`,
 * `4x(60"/40"/20" PZ6)`). Una sesión que las lleva no es un rodaje (`esRodaje`):
 * es calidad, y en IMPACTO sube un paso por su palanca (los jueces ciegos del
 * AJUSTE: C4 y C8 se copiaban como «rodaje corto»). Sus sprints sin zona
 * (`al 100%`, `ALL OUT`) no van aquí: son series sin zona (`esSerieSinZona`).
 */
export const PALABRAS_DE_CALIDAD: readonly RegExp[] = Object.freeze([
  /entre\s*umbrales/i,
  /(?<![A-Za-zÁÉÍÓÚáéíóúÑñ])RP(?![A-Za-zÁÉÍÓÚáéíóúÑñ])/,
  /(?<![A-Za-z])PZ[3-8](?!\d)/i,
]);

/** ¿Escribe una de sus palabras de calidad (`PALABRAS_DE_CALIDAD`)? PURA. */
export function tienePalabraDeCalidad(texto: string, p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO): boolean {
  return p.palabrasDeCalidad.some((r) => r.test(texto));
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — hasta qué duración (s, sin llegar) una repetición
 * SIN ZONA es una serie de calidad y no un rodaje partido. Propuesta del
 * 29-oct-2026 (A CALIBRAR POR ÉL), leída en la semana del 26-oct de Adarraga:
 * sus series sin zona son de segundos (`6x40" Progresivos`, `2x(6x10" ALL
 * OUT)`, `4x30" Progresivos`) y su rodaje partido es de minutos (`4x22’
 * fáciles`). Con 60 s, un minuto entero ya es rodaje. Solo bici y carrera
 * (un nado se escribe en metros).
 */
export const SERIE_SIN_ZONA_HASTA_S = 60;

/** Cuánto sube una pieza de calidad en IMPACTO (`subirUnaPieza`). */
export interface PalancaDeLaPieza {
  /** Lo que se alarga (s) una pieza en tiempo (bici y carrera)… */
  minutoS: number;
  /** …si dura al menos esto (s) y va en minutos enteros. */
  desdeS: number;
  /** Lo que puede crecer la PIEZA en un paso (+50 %: 1’ → 2’ no; 2’ → 3’ sí). */
  saltoMaximo: number;
  /** En bici y carrera, una pieza en METROS se alarga desde esto (`1000` → `1100`); las de pista, más cortas, suben repeticiones. */
  alargarDesdeM: number;
}

/**
 * ⚠️ PARÁMETRO — la palanca de una pieza de calidad en IMPACTO (4-nov-2026):
 * un minuto (el grano del «Pide un entreno»), en piezas de un minuto o más,
 * mientras la pieza no salte más que el techo del paso de su escalera
 * (`PASO_DE_VOLUMEN.techo`, +50 %). Si no cabe, una repetición; si tampoco, meseta.
 * En metros (ronda 4), las piezas desde 400 m se alargan en su grano (`2x 1000` →
 * `2x 1100`, el C5); las de pista (`8x200`) suben repeticiones, como él.
 */
export const PALANCA_DE_LA_PIEZA: Readonly<PalancaDeLaPieza> = Object.freeze({
  minutoS: 60,
  desdeS: 60,
  saltoMaximo: PASO_DE_VOLUMEN.techo,
  alargarDesdeM: 400,
});

/** Qué pieza es la PRINCIPAL de una sesión (`piezasPorPrincipal`). */
export interface PiezaPrincipal {
  /** En bici y carrera, una pieza de menos de esto (s) es una zancada o un sprint: nunca la principal. */
  cortaHastaS: number;
  /** Y en metros, por deporte (la recta de 100 m sí; la serie de 200 m ya no es corta). */
  cortaHastaM: Readonly<Record<DisciplineCode, number>>;
  /** El ritmo (s/m) con el que se comparan piezas en metros con piezas en tiempo de una misma sesión. */
  ritmoDeReferenciaSPorM: Readonly<Record<DisciplineCode, number>>;
  /** La serie principal de un nado: la de más metros desde esta zona (Z2); si no hay, la de Z1 que es el nado (`serieZ1DelNadoDesde`). */
  serieDelNadoDesdeZona: number;
  /** Una serie Z1 es la principal de su nado si lleva al menos esta parte de sus metros (un `8x500 Z1`; no un calentamiento). */
  serieZ1DelNadoDesde: number;
  /** En IMPACTO, la serie de calidad de un nado (la que sube aunque mida menos): desde esta zona (Z5). */
  calidadDelNadoDesdeZona: number;
  /** La primera pieza Z1 de un nado es su calentamiento si no llega a esta vez la siguiente con zona (1,5: `8x150` de 1200 frente a 600 no lo es). */
  calentamientoMenorQue: number;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — ronda 4 (7-nov-2026), lo que pidieron los tres
 * jueces ciegos (C5, C6, C7): la principal es la de más VOLUMEN en zona de
 * calidad (desde `ZONA_DE_CALIDAD_DESDE`), no la de zona más alta; las
 * zancadas y los sprints (menos de 1’ o de 200 m en carrera) nunca lo son.
 * Para comparar `2x 1000/1' Z6` con `6x2' Z5`, los metros a 4’10”/km en
 * carrera y a 36 km/h en bici (solo ordena: no mide nada).
 */
export const PIEZA_PRINCIPAL: Readonly<PiezaPrincipal> = Object.freeze({
  cortaHastaS: 60,
  cortaHastaM: Object.freeze({ carrera: 200, ciclismo: 0, natacion: 0 }),
  ritmoDeReferenciaSPorM: Object.freeze({ carrera: 0.25, ciclismo: 0.1, natacion: 1 }),
  serieDelNadoDesdeZona: 2,
  serieZ1DelNadoDesde: 0.5,
  calidadDelNadoDesdeZona: 5,
  calentamientoMenorQue: 1.5,
});

export interface ParametrosDelTexto {
  rodajeLargoDesdeS: Readonly<Record<DisciplineCode, number | null>>;
  subidaDelRodaje: SubidaDelRodaje;
  zonaMaximaDeRodaje: number;
  serieSinZonaHastaS: number;
  ritmoCreible: Readonly<Record<DisciplineCode, BandaDeRitmo>>;
  /** La palanca de una PIEZA en IMPACTO (`subirUnaPieza`). */
  palancaDeLaPieza: PalancaDeLaPieza;
  /** Qué pieza es la principal (`piezasPorPrincipal`). */
  piezaPrincipal: PiezaPrincipal;
  /** Sus palabras de calidad sin `Zn` (`PALABRAS_DE_CALIDAD`). */
  palabrasDeCalidad: readonly RegExp[];
}

export const PARAMETROS_DEL_TEXTO: Readonly<ParametrosDelTexto> = Object.freeze({
  rodajeLargoDesdeS: RODAJE_LARGO_DESDE_S,
  subidaDelRodaje: SUBIDA_DEL_RODAJE_LARGO,
  zonaMaximaDeRodaje: ZONA_MAXIMA_DE_RODAJE,
  serieSinZonaHastaS: SERIE_SIN_ZONA_HASTA_S,
  ritmoCreible: RITMO_CREIBLE_S_POR_M,
  palancaDeLaPieza: PALANCA_DE_LA_PIEZA,
  piezaPrincipal: PIEZA_PRINCIPAL,
  palabrasDeCalidad: PALABRAS_DE_CALIDAD,
});

/* -------------------------------------------------------------------------- */
/* Leer el texto                                                               */
/* -------------------------------------------------------------------------- */

/** La zona más alta que declara el texto ("Z4"), o `null` si no declara ninguna. */
export function zonaDelTexto(texto: string, disciplina: DisciplineCode): string | null {
  const pico = zonaPicoDeTextos([texto], disciplina);
  return pico == null ? null : `Z${pico}`;
}

/** ¿Es un rodaje (todo en Z1 o sin zona, y sin sus palabras de calidad: `PALABRAS_DE_CALIDAD`)? */
export function esRodaje(texto: string, disciplina: DisciplineCode, p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO): boolean {
  const pico = zonaPicoDeTextos([texto], disciplina);
  return (pico == null || pico <= p.zonaMaximaDeRodaje) && !tienePalabraDeCalidad(texto, p);
}

/**
 * ¿Una SERIE SIN ZONA? (rectas, sprints: `6x40" Progresivos`, `2x(6x10" ALL
 * OUT)`): rodaje por su zona (no declara ninguna por encima de Z1), pero todo
 * su trabajo son repeticiones de menos de `serieSinZonaHastaS`. Bici y carrera.
 * Para `esRodaje` sigue siendo un rodaje (así lo trata la CARGA); en IMPACTO
 * es calidad (`esCalidad`).
 */
export function esSerieSinZona(texto: string, disciplina: DisciplineCode, p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO): boolean {
  if (disciplina === "natacion" || !esRodaje(texto, disciplina, p)) return false;
  const s = leerSesion(texto.trim(), disciplina, { zonaDeCelda: zonaDelTexto(texto, disciplina) });
  if (!s || s.unidad !== "s") return false;
  const trabajo = s.piezas.filter((x) => x.trabajo);
  return trabajo.length > 0 && trabajo.every((x) => x.multiplicador > 1 && x.valor > 0 && x.valor < p.serieSinZonaHastaS);
}

/** ¿Calidad? Lo que no es rodaje, y las series sin zona (`esSerieSinZona`). Lo que sube en IMPACTO. */
export function esCalidad(texto: string, disciplina: DisciplineCode, p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO): boolean {
  return !esRodaje(texto, disciplina, p) || esSerieSinZona(texto, disciplina, p);
}

/**
 * Las zonas que escribe un texto («Z1», «Z5»…), sin repetir y ordenadas, con
 * la lectura de la notación de la biblioteca (`zonasDelTexto` de
 * warmup-picker.ts: también las pegadas a los metros, «25Z2»). PURA.
 */
export function zonasEscritas(texto: string): string[] {
  return [...new Set(zonasMencionadas(texto).map((z) => z.toUpperCase()))].sort();
}

/**
 * ¿`despues` respeta las zonas de `antes`? Una sesión SUAVE (no es calidad,
 * `esCalidad`) nunca cambia sus zonas (doctrina: «nado suave: Z1 es la
 * sesión»; 2-nov-2026, el banco cazó técnicas Z1-Z2 que «otra forma» dejaba en
 * Z1). La calidad sí puede cambiar de forma, pero no de FUNCIÓN: sus zonas de
 * calidad (desde `ZONA_DE_CALIDAD_DESDE`) se quedan — el juez ciego del mismo
 * día cazó una bici de IMPACTO Z4-Z5-Z6 que pasaba a «5x5' Z4» y nados que
 * perdían su única serie Z4/Z6. PURA.
 */
export function respetaSusZonas(antes: string, despues: string, disciplina: DisciplineCode, p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO): boolean {
  const clave = (t: string, desde: number) => zonasEscritas(t).filter((z) => Number(z.slice(1)) >= desde).join(",");
  const desde = esCalidad(antes, disciplina, p) ? ZONA_DE_CALIDAD_DESDE : 0;
  return clave(antes, desde) === clave(despues, desde);
}

/** ⚠️ PARÁMETRO — desde qué zona una zona escrita es de CALIDAD (la función que otra forma no cambia): Z3. */
export const ZONA_DE_CALIDAD_DESDE = 3;

/**
 * LA DOCTRINA DE UNA COPIA, sobre la sesión FINAL contra la de ORIGEN: cabe en
 * su techo medido (`caeEnSuTecho`, en `pasos` semanas de carga desde su base:
 * a cero, «igual»; con `duracionS`, la de origen, el techo de su tamaño aunque
 * el lector no la mida entera) y, si era suave, no cambia sus zonas
 * (`respetaSusZonas`). La miran las etapas que proponen un texto (la palanca,
 * otra forma, el volumen de la semana) y `planDeDuplicarHuecos` sobre lo
 * compuesto. PURA.
 */
export function respetaLaDoctrina(
  antes: string,
  despues: string,
  disciplina: DisciplineCode,
  pasos = 1,
  p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO,
  duracionS: number | null = null,
): boolean {
  if (antes.trim() === despues.trim()) return true;
  return caeEnSuTecho(antes, despues, disciplina, pasos, TECHO_MEDIDO, duracionS) && respetaSusZonas(antes, despues, disciplina, p);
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
  /** Rodaje largo: ~+8 % por semana de carga, en el grano de su deporte. */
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
  | "base"
  /** El volumen de la semana (`volumen-de-la-semana.ts`): un rodaje que sube o baja para llegar a su objetivo. */
  | "volumen"
  /** Un TEST (`esSesionDeTest`): vuelve a su sesión de entrenamiento de la semana de antes. */
  | "test"
  /** Un TEST sin sesión de antes (ni ese día ni ese deporte): el rodaje de su semana a su duración o, sin él, no entra (fuera, con «Poner»). */
  | "test_sin_sesion";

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
export function duracionDelRodajeLargo(valorS: number, pasos: number, objetivo: number, s: SubidaDelRodaje, granoS: number): number {
  const lo = valorS * (1 + pasos * s.min);
  const hi = valorS * (1 + pasos * s.max);
  const meta = Math.min(hi, Math.max(lo, valorS * (1 + pasos * objetivo)));
  const enGrano = (g: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(lo / g) * g; v <= hi + 1e-9; v += g) out.push(v);
    return out;
  };
  const cerca = (xs: number[]) => [...xs].sort((a, b) => Math.abs(a - meta) - Math.abs(b - meta) || a - b)[0];
  return cerca(enGrano(granoS)) ??cerca(enGrano(60)) ?? Math.ceil(lo / 60) * 60;
}

function escalarDistancia(distanciaM: number | null, factor: number): number | null {
  if (distanciaM == null || !(factor > 0)) return distanciaM;
  return Math.round((distanciaM * factor) / 10) * 10;
}

/** La duración y la distancia tras un cambio: la de `duracionTrasElCambio` (progresar-por-tendencia.ts), con su banda de ritmo. */
function duracionYDistanciaTras(args: {
  antes: string;
  despues: string;
  disciplina: DisciplineCode;
  duracionS: number | null;
  distanciaM: number | null;
  entera?: string;
  p?: ParametrosDelTexto;
}): { duracionS: number | null; distanciaM: number | null } {
  return duracionTrasElCambio({ ...args, ritmoCreible: (args.p ?? PARAMETROS_DEL_TEXTO).ritmoCreible });
}

/**
 * `pasos` palancas de su deporte sobre `texto` (`siguientePaso`), hasta su
 * meseta. Cada paso tiene que caber en el TECHO medido de la sesión entera
 * (`caeEnSuTecho`, el de su tamaño `duracionS` aunque el lector no la mida
 * entera): si la palanca que toca lo rompe, se prueba otra; si ninguna cabe,
 * ahí se queda (2-nov-2026: «2X 1400» → «3X 1400» era +50 % en un nado). Y las
 * VUELTAS de un bloque entero suben solo si su propia razón cabe en el techo
 * (`subeLasVueltasDeMas`, 4-nov-2026: 3→4 vueltas es +33 %); si no, una
 * repetición más dentro (`unaRepeticionDentro`).
 */
function subirPorPalanca(
  texto: string,
  disciplina: DisciplineCode,
  zona: string | null,
  pasos: number,
  duracionS: number | null,
  p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO,
): string {
  let actual = texto;
  for (let k = 0; k < pasos; k++) {
    const antes = actual;
    const cabe = (t: string) =>
      caeEnSuTecho(antes, t, disciplina, 1, TECHO_MEDIDO, duracionS) && !subeLasVueltasDeMas(antes, t, disciplina, duracionS);
    const sig = siguientePaso(actual, disciplina, zona ?? "Z1", { cabe });
    if (sig.palanca != null) {
      actual = sig.texto;
      continue;
    }
    // La palanca de su deporte (una vuelta más) rompe el techo: una repetición más dentro.
    const dentro = sig.motivo === "cabe" ? unaRepeticionDentro(actual, disciplina, zona, cabe, p) : null;
    if (dentro == null) break;
    actual = dentro;
  }
  return actual;
}

/**
 * Cuando la vuelta de más rompe su techo (`2x(6x10")` → `3x(…)` es +50 %): una
 * repetición más en una pieza de trabajo de DENTRO de esas vueltas
 * (`2x(7x10")`), la principal primero (`piezasPorPrincipal`), si cabe. Solo de dentro
 * (4-nov-2026): en `16'Z1 4x40" PROG 3x1'Z5/…` la pieza con repeticiones era
 * la de los progresivos de calentar, y subía la que no es el estímulo. null si
 * ninguna.
 */
function unaRepeticionDentro(
  texto: string,
  disciplina: DisciplineCode,
  zona: string | null,
  cabe: (t: string) => boolean,
  p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO,
): string | null {
  const s = leerSesion(texto, disciplina, { zonaDeCelda: zona });
  if (!s) return null;
  const dentro = (x: PiezaLeida) => !s.vueltas || s.vueltas.rutas.some((r) => x.ruta.startsWith(`${r}.`));
  // Por orden de principal (`piezasPorPrincipal`); si hay piezas de verdad, las zancadas no se tocan (ronda 4, C5:
  // `2x 1000/1' Z6 800/1' Z6 600/1' Z6 … 6x30"Z8` subía a `7x30"Z8`). Y su palanca: alargarla o una repetición.
  const todas = piezasPorPrincipal(s, dentro, p);
  const hayLargas = todas.some((x) => !esPiezaCorta(x, disciplina, p));
  for (const pieza of todas.filter((x) => !hayLargas || !esPiezaCorta(x, disciplina, p))) {
    for (const { aplicado, salto } of palancasDeLaPieza(s, pieza, p)) {
      if (!aplicado || aplicado.texto === texto || salto > p.palancaDeLaPieza.saltoMaximo + 1e-9) continue;
      if (cabe(aplicado.texto)) return aplicado.texto;
    }
  }
  return null;
}

/**
 * Las palancas de UNA pieza, en el orden de su deporte (doctrina #5): en bici y carrera, alargarla (un minuto si
 * va en minutos enteros desde 1’; en metros, su grano, `granoAlEscalar`: 1000 → 1100) y, si no, una repetición
 * más; en natación, una repetición más. `salto`: lo que crece la pieza (lo acota `palancaDeLaPieza.saltoMaximo`).
 */
function palancasDeLaPieza(s: SesionLeida, x: PiezaLeida, p: ParametrosDelTexto): Array<{ aplicado: Aplicado | null; salto: number }> {
  const pl = p.palancaDeLaPieza;
  const out: Array<{ aplicado: Aplicado | null; salto: number }> = [];
  if (s.disciplina !== "natacion" && x.dosis) {
    if (x.unidad === "s" && x.valor >= pl.desdeS && x.valor % pl.minutoS === 0) out.push({ aplicado: cambiarDosis(s, x, x.valor + pl.minutoS), salto: pl.minutoS / x.valor });
    if (x.unidad === "m" && x.valor >= pl.alargarDesdeM) {
      const g = granoAlEscalar(x.valor);
      out.push({ aplicado: cambiarDosis(s, x, x.valor + g), salto: g / x.valor });
    }
  }
  if (x.reps && !x.reps.fijo && x.repsValor >= 1) out.push({ aplicado: cambiarReps(s, x, x.repsValor + 1), salto: 1 / x.repsValor });
  return out;
}

/** Una línea que solo separa las partes de su sesión (`-----`). */
const SEPARADOR_DE_PARTES = /^\s*-{3,}\s*$/;
/** Una línea que solo abre una serie (`3x`): sola no es nada. */
const CABECERA_DE_SERIE = /^\s*\d+\s*x\s*$/i;

/** Una parte de la sesión: sus líneas `[desde, hasta)`. */
interface Parte {
  desde: number;
  hasta: number;
  texto: string;
  /** La zona más alta que declara (0 = una serie sin zona). */
  pico: number;
  bloque: boolean;
}

/**
 * Las partes de CALIDAD de una sesión de texto, de la que más sube a la que
 * menos: sus BLOQUES (lo que separan sus `-----`, si hay más de uno) y sus
 * LÍNEAS, que declaren una zona por encima de la de rodaje o sean una serie sin
 * zona. Orden: la zona más alta; a igualdad, el bloque antes que la línea (el
 * bloque lleva su `3x` delante); después, el orden del texto.
 */
function partesDeCalidad(texto: string, disciplina: DisciplineCode, p: ParametrosDelTexto): Parte[] {
  const lineas = texto.split("\n");
  const rangos: Array<[number, number, boolean]> = [];
  const cortes = lineas.flatMap((l, i) => (SEPARADOR_DE_PARTES.test(l) ? [i] : []));
  if (cortes.length > 0) {
    let desde = 0;
    for (const c of [...cortes, lineas.length]) {
      if (c > desde) rangos.push([desde, c, true]);
      desde = c + 1;
    }
  }
  lineas.forEach((l, i) => {
    if (l.trim() && !SEPARADOR_DE_PARTES.test(l) && !CABECERA_DE_SERIE.test(l)) rangos.push([i, i + 1, false]);
  });
  const out: Parte[] = [];
  for (const [desde, hasta, bloque] of rangos) {
    const t = lineas.slice(desde, hasta).join("\n").trim();
    if (!t || t === texto.trim()) continue;
    const z = zonaPicoDeTextos([t], disciplina);
    const pico = z != null && z > p.zonaMaximaDeRodaje ? z : esSerieSinZona(t, disciplina, p) ? 0 : null;
    if (pico != null) out.push({ desde, hasta, texto: t, pico, bloque });
  }
  return out.sort((a, b) => b.pico - a.pico || Number(b.bloque) - Number(a.bloque) || a.desde - b.desde);
}

/**
 * IMPACTO, cuando la sesión entera no tiene palanca (varias piezas de trabajo,
 * o una cantidad que el lector no mide: casi todos sus nados de técnica): la
 * palanca de su deporte en su PIEZA PRINCIPAL de calidad (`piezasPorPrincipal`: la
 * de más volumen desde `ZONA_DE_CALIDAD_DESDE`, nunca una Z2 de calentar ni una
 * zancada; después, una serie sin zona) y el resto del texto
 * igual: en bici y carrera, alargarla un minuto y, si no, una repetición más;
 * en natación, una repetición más (`3x\n4x25/15"Z8` → `5x25/15"Z8` en cada
 * vuelta). Si la más alta no tiene palanca, la siguiente. La pieza no salta
 * más que `palancaDeLaPieza.saltoMaximo` (`4x1'Z6` no pasa a `4x2'`, +100 %:
 * a `5x1'`) y la sesión entera cabe en su techo. `reescribir` (sesion-leida.ts)
 * comprueba que solo se mueve ese número. Hasta el 4-nov-2026 se buscaba la
 * PARTE por líneas y por `-----`, y sus textos de TP llegan en UNA línea: en el
 * banco, ningún nado de IMPACTO subía. `null` si ninguna pieza sube.
 */
function subirUnaPieza(texto: string, disciplina: DisciplineCode, duracionS: number | null, p: ParametrosDelTexto): string | null {
  const s = leerSesion(texto, disciplina, { zonaDeCelda: zonaDelTexto(texto, disciplina) });
  if (!s) return null;
  // Calidad: desde `ZONA_DE_CALIDAD_DESDE` (Z3; una Z2 es de calentar), y la serie sin zona, por debajo de todas.
  const porPalabra = tienePalabraDeCalidad(texto, p);
  const picoDe = (x: PiezaLeida): number | null => {
    const z = numeroDeZona(x.zona);
    if (z >= ZONA_DE_CALIDAD_DESDE) return z;
    // Sus palabras de calidad (`entreumbrales`, `RP`): la pieza sin zona escrita es la de calidad.
    if (porPalabra && x.zona == null) return ZONA_DE_CALIDAD_DESDE;
    const sinZona =
      disciplina !== "natacion" && x.zona == null && x.unidad === "s" && x.multiplicador > 1 && x.valor > 0 && x.valor < p.serieSinZonaHastaS;
    return sinZona ? 0 : null;
  };
  // Las de calidad (o series sin zona), por orden de principal: la de más volumen en calidad primero, las zancadas al final.
  const todas = piezasPorPrincipal(s, (x) => picoDe(x) != null, p);
  const sinProg = disciplina === "natacion" ? todas.filter((x) => !esProgresivoDelNado(texto, s, x)) : todas;
  const piezas = sinProg.map((x) => ({ x }));
  const cabe = (t: string) =>
    caeEnSuTecho(texto, t, disciplina, 1, TECHO_MEDIDO, duracionS) && !subeLasVueltasDeMas(texto, t, disciplina, duracionS);
  const pl = p.palancaDeLaPieza;
  const hayLargas = piezas.some(({ x }) => !esPiezaCorta(x, disciplina, p));
  for (const { x } of piezas) {
    if (hayLargas && esPiezaCorta(x, disciplina, p)) continue;
    for (const { aplicado, salto } of palancasDeLaPieza(s, x, p)) {
      if (!aplicado || aplicado.texto === texto || salto > pl.saltoMaximo + 1e-9) continue;
      if (cabe(aplicado.texto)) return aplicado.texto;
    }
  }
  return null;
}

/**
 * El texto de la semana destino (ver la cabecera). `texto` es el CUERPO, sin la
 * cabecera del Libre («Carrera», «Ciclismo · RODILLO»: `partirLibre`).
 * `pasos` son los de su política (`pasosRelativosDesdeLaBase`). Con `impacto`
 * (la semana destino es de IMPACTO, `esSemanaDeImpacto`) la calidad sube
 * también por su parte y las series sin zona suben. Nunca lanza: lo que no
 * sabe subir se copia igual, con su motivo.
 */
export function progresarTexto(args: {
  texto: string;
  disciplina: DisciplineCode;
  pasos: number;
  descarga: boolean;
  fase: PlanPhase;
  /** La semana destino es de IMPACTO (el pico del bloque). */
  impacto?: boolean;
  /** La zona de la sesión que dice su cabecera de TP (`Natación · Z6`), si la dice: la de su serie de calidad sin zona escrita. */
  zonaDeLaSesion?: string | null;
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

  const impacto = args.impacto === true;
  if (esRodaje(texto, disciplina, p) && !(impacto && esSerieSinZona(texto, disciplina, p))) {
    const r = rodaje(s, args, p, pasos, igual);
    // El largo sube en su banda (+5-17 %), que en carrera larga pasa su techo (+10 %): manda el techo.
    return r.cambia && !caeEnSuTecho(texto, r.texto, disciplina, pasos, TECHO_MEDIDO, duracionS) ? igual("meseta") : r;
  }

  // La palanca mueve el volumen en la zona de su pieza PRINCIPAL (no en la más alta: las zancadas Z8 de `6x30"Z8`).
  const principal = piezasPorPrincipal(s, () => true, p)[0];
  const zonaDeLaPalanca = principal?.zona && numeroDeZona(principal.zona) >= ZONA_DE_CALIDAD_DESDE ? principal.zona.toUpperCase() : zona;
  // ── IMPACTO de un NADO con una serie de CALIDAD (ronda 4d, el C3): ESA es la que sube, aunque mida menos que su Z1/Z2 ──
  if (impacto && disciplina === "natacion") {
    const q = serieDeCalidadDelNado(texto, s, args.zonaDeLaSesion ?? null, p);
    const r = q && q.reps && !q.reps.fijo ? cambiarReps(s, q, q.repsValor + 1) : null;
    if (r && r.texto !== texto && caeEnSuTecho(texto, r.texto, "natacion", 1, TECHO_MEDIDO, duracionS)) {
      return { texto: r.texto, cambia: true, motivo: "sube_palanca", ...duracionYDistanciaTras({ antes: texto, despues: r.texto, disciplina, duracionS, distanciaM, p }) };
    }
  }
  const actual = s.dosisSinMedir ? texto : subirPorPalanca(texto, disciplina, zonaDeLaPalanca, pasos, duracionS, p);
  // ── IMPACTO: si la sesión entera no tiene palanca, la calidad sube por su pieza más alta (UN paso) ──
  const subido = actual !== texto ? actual : impacto ? subirUnaPieza(texto, disciplina, duracionS, p) : null;
  if (subido != null) {
    return { texto: subido, cambia: true, motivo: "sube_palanca", ...duracionYDistanciaTras({ antes: texto, despues: subido, disciplina, duracionS, distanciaM, p }) };
  }
  return igual(s.dosisSinMedir ? "dosis_sin_medir" : "meseta");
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
  const nuevo = duracionDelRodajeLargo(pieza.valor, pasos, objetivo, p.subidaDelRodaje, p.subidaDelRodaje.granoS[args.disciplina]);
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

/**
 * Un RODAJE (todo en Z1 o sin zona, una sola pieza de tiempo) con `deltaS`
 * segundos más (o menos) en su pieza: lo que usa el volumen de la semana
 * (`lib/grupos/volumen-de-la-semana.ts`) para subir los rodajes cortos o, en
 * la descarga, bajar los rodajes. La duración y la distancia de la sesión se
 * mueven con la pieza. `null` si no es un rodaje de una pieza o la pieza
 * quedaría por debajo de un minuto. PURA.
 */
export function cambiarRodaje(args: {
  texto: string;
  disciplina: DisciplineCode;
  deltaS: number;
  duracionS?: number | null;
  distanciaM?: number | null;
  parametros?: Partial<ParametrosDelTexto>;
}): TextoProgresado | null {
  const p: ParametrosDelTexto = { ...PARAMETROS_DEL_TEXTO, ...(args.parametros ?? {}) };
  const texto = args.texto.trim();
  if (!texto || !Number.isFinite(args.deltaS) || args.deltaS === 0) return null;
  if (!esRodaje(texto, args.disciplina, p)) return null;
  const s = leerSesion(texto, args.disciplina, { zonaDeCelda: zonaDelTexto(texto, args.disciplina) });
  if (!s || s.unidad !== "s") return null;
  // Que lo escrito sea el rodaje entero (`4x30"PROG5x2'Z5+1'Z1` no: el lector solo ve su `1'Z1`, y el volumen
  // escribía `+21'Z1`, el C33).
  if (medidaDelTexto(texto, args.disciplina) == null) return null;
  const trabajo = s.piezas.filter((x) => x.trabajo);
  const pieza = trabajo.length === 1 ? trabajo[0]! : null;
  if (!pieza || !pieza.dosis || pieza.multiplicador !== 1) return null;
  // Un registro (`58'46"Z1`, lo que duró un entreno hecho) se escribe limpio, en su grano (`rodajeEnSuGrano`); su
  // cambio de verdad es el que escribe (quien llama cuenta `duracionS`, no el `deltaS` pedido).
  const t = PARAMETROS_DE_TENDENCIA;
  const pedido = pieza.valor + args.deltaS;
  const nuevo = pieza.valor % t.minutoS !== 0 ? rodajeEnSuGrano(pedido, args.deltaS > 0 ? 1 : -1) : pedido;
  if (nuevo < t.minutoS || nuevo === pieza.valor) return null;
  const aplicado = cambiarDosis(s, pieza, nuevo);
  if (!aplicado) return null;
  const deltaS = nuevo - pieza.valor;
  const duracionS = args.duracionS != null ? args.duracionS + deltaS : null;
  const factor = args.duracionS != null && args.duracionS > 0 && duracionS != null ? duracionS / args.duracionS : nuevo / pieza.valor;
  return { texto: aplicado.texto, cambia: true, motivo: "volumen", duracionS, distanciaM: escalarDistancia(args.distanciaM ?? null, factor) };
}

/**
 * Un RODAJE escrito como un REGISTRO (`36'24"Z1`, `58'46"Z1`: lo que duró un entreno hecho, con sus segundos),
 * limpio: su pieza hacia arriba en su grano (`rodajeEnSuGrano`: 5’, o el minuto si es corta) y su duración y distancia con
 * ella (ronda 4, 7-nov-2026; los jueces ciegos del C8, C28 y C29: una sesión nueva o un rodaje alargado nunca se
 * prescribe con los segundos de un registro). null si no es un rodaje de una pieza o ya está limpio. PURA.
 */
export function limpiarRodaje(args: { texto: string; disciplina: DisciplineCode; duracionS?: number | null; distanciaM?: number | null }): TextoProgresado | null {
  const texto = args.texto.trim();
  if (args.disciplina === "natacion" || !texto || !esRodaje(texto, args.disciplina)) return null;
  const s = leerSesion(texto, args.disciplina, { zonaDeCelda: zonaDelTexto(texto, args.disciplina) });
  const trabajo = s?.unidad === "s" ? s.piezas.filter((x) => x.trabajo) : [];
  const pieza = trabajo.length === 1 ? trabajo[0]! : null;
  if (!s || !pieza || !pieza.dosis || pieza.multiplicador !== 1 || pieza.valor % PARAMETROS_DE_TENDENCIA.minutoS === 0) return null;
  // Hacia arriba, en su grano: limpiar no recorta un rodaje ni infla uno corto (`3'30"` → `4'`).
  const nuevo = rodajeEnSuGrano(pieza.valor, 1);
  const aplicado = cambiarDosis(s, pieza, nuevo);
  if (!aplicado) return null;
  const deltaS = nuevo - pieza.valor;
  const duracionS = args.duracionS != null ? args.duracionS + deltaS : null;
  const factor = args.duracionS != null && args.duracionS > 0 && duracionS != null ? duracionS / args.duracionS : nuevo / pieza.valor;
  return { texto: aplicado.texto, cambia: true, motivo: "volumen", duracionS, distanciaM: escalarDistancia(args.distanciaM ?? null, factor) };
}

/**
 * El NADO cuando a la semana le faltan horas de nado (el volumen de la semana,
 * `volumen-de-la-semana.ts`; 4-nov-2026, el juez ciego: «la natación tenía que
 * crecer ~10’»): una repetición más de su SERIE PRINCIPAL (la de
 * `piezaPrincipal`: la de zona más alta y, a igualdad, más metros, entre las
 * que tienen repeticiones; caso 6: `2x200 Z2`, no el `8x50 prog`), y su
 * duración y su distancia con ella, a
 * su ritmo. También en un nado con cantidades que el lector no mide (sus nados
 * de técnica): `reescribir` comprueba que solo se mueve ese número. Si esa no
 * puede, la siguiente. El techo lo mira quien llama, contra la sesión de
 * ORIGEN. null si ninguna serie sube. PURA.
 */
/**
 * ¿Una pieza de un nado es un PROGRESIVO? Lo dice SU trozo de texto (de su número hasta la pieza siguiente): «4x50/20"
 * prog Z3», «8x25 PROG 1-4». PURA.
 */
function esProgresivoDelNado(texto: string, s: SesionLeida, x: PiezaLeida): boolean {
  const inicio = (y: PiezaLeida) => y.reps?.inicio ?? y.dosis?.inicio ?? null;
  const desde = inicio(x);
  if (desde == null) return false;
  const despues = s.piezas.map(inicio).filter((i): i is number => i != null && i > desde).sort((a, b) => a - b)[0] ?? texto.length;
  return /\bprog/i.test(texto.slice(desde, despues));
}

/**
 * ¿Una pieza de un nado va DENTRO de otra (`5x800/40" 1º 8x100/10" Z1`: la del 1º es la primera de las 800)? PURA.
 */
function vaDentroDeOtra(texto: string, x: PiezaLeida): boolean {
  const i = x.reps?.inicio ?? x.dosis?.inicio;
  return i != null && /\d\s*[ºª]\.?\s*$/.test(texto.slice(0, i));
}

/**
 * Cómo busca su serie `unaRepeticionMasDelNado`:
 *   · «principal» — su serie principal (ver abajo);
 *   · «amplia» — la natación sigue corta tras subir las principales (ronda 4d, IMPACTO: C4, C6): cualquier serie con
 *     zona del nado, la de más metros primero (también la Z1 que no es medio nado), nunca técnica ni PROG ni de dentro.
 */
export type BusquedaDeLaSerie = "principal" | "trabajo" | "amplia";

/**
 * ¿Una pieza Z1 de un nado es su CALENTAMIENTO? La de su primera parte cuando el nado tiene partes (`8x100/10" Z1 ----
 * …`), o la primera del texto que no es claramente su serie (no llega a `calentamientoMenorQue` veces la siguiente). PURA.
 */
function esCalentamientoDelNado(texto: string, x: PiezaLeida, conZona: readonly PiezaLeida[]): boolean {
  const i = x.reps?.inicio ?? x.dosis?.inicio ?? 0;
  const corte = texto.search(/-{3,}/);
  if (corte >= 0 && i < corte) return true;
  const metros = (y: PiezaLeida) => y.valor * y.multiplicador;
  const primera = [...conZona].sort((a, b) => (a.reps?.inicio ?? 0) - (b.reps?.inicio ?? 0))[0];
  if (primera !== x) return false;
  const otra = Math.max(0, ...conZona.filter((y) => y !== x).map(metros));
  return metros(x) < PARAMETROS_DEL_TEXTO.piezaPrincipal.calentamientoMenorQue * otra;
}

export function unaRepeticionMasDelNado(args: {
  texto: string;
  duracionS?: number | null;
  distanciaM?: number | null;
  busqueda?: BusquedaDeLaSerie;
}): TextoProgresado | null {
  const texto = args.texto.trim();
  const s = leerSesion(texto, "natacion", { zonaDeCelda: zonaDelTexto(texto, "natacion") });
  if (!s) return null;
  // SOLO su serie principal (ronda 4c, los jueces: subía calentamientos, técnica, un `9x25 PROG` o un `9x100 Z1` metido
  // dentro de un `5x800`): LA serie principal del nado, la de más METROS entre las que escriben zona de trabajo (desde
  // `serieDelNadoDesdeZona`, Z2: el `22x100 BR PA Z2`, no el `1-PROG Z3` de un 75 de calentar) y, si no hay, entre las de
  // Z1 (un `8x500 Z1`); con sus repeticiones. Si esa no puede, ninguna.
  const pp = PARAMETROS_DEL_TEXTO.piezaPrincipal;
  const metros = (y: PiezaLeida) => y.valor * y.multiplicador;
  // Ni una pieza de DENTRO de otra (`5x800/40" 1º 8x100/10" Z1`: la del 1º es la primera de las 800) ni un progresivo.
  const valida = (y: PiezaLeida) => y.trabajo && y.reps != null && !vaDentroDeOtra(texto, y) && !esProgresivoDelNado(texto, s, y);
  const conZona = s.piezas.filter((y) => valida(y) && numeroDeZona(y.zona) >= 1);
  const deTrabajo = conZona.filter((y) => numeroDeZona(y.zona) >= pp.serieDelNadoDesdeZona);
  const total = medidaDelTexto(texto, "natacion") ?? args.distanciaM ?? 0;
  // En Z1, solo si es EL nado (la mayor parte de sus metros: `8x500/30" Z1`), nunca un calentamiento (`8x100/10" Z1 ----`).
  const enZ1 = conZona.filter((y) => total > 0 && metros(y) >= pp.serieZ1DelNadoDesde * total);
  const porMetros = (xs: readonly PiezaLeida[]) => [...xs].sort((a, b) => metros(b) - metros(a) || a.indice - b.indice);
  const candidatas =
    args.busqueda === "trabajo"
      ? porMetros(deTrabajo)
      : args.busqueda === "amplia"
        ? [...porMetros(deTrabajo), ...porMetros(conZona.filter((y) => !deTrabajo.includes(y) && !esCalentamientoDelNado(texto, y, conZona)))]
        : porMetros(deTrabajo.length > 0 ? deTrabajo : enZ1).slice(0, 1);
  const x = candidatas.find((y) => y.reps && !y.reps.fijo && y.repsValor >= 1 && (() => { const t = cambiarReps(s, y, y.repsValor + 1); return t != null && t.texto !== texto; })());
  if (!x || !x.reps) return null;
  const r = cambiarReps(s, x, x.repsValor + 1);
  if (!r || r.texto === texto) return null;
  const tras = duracionYDistanciaTras({ antes: texto, despues: r.texto, disciplina: "natacion", duracionS: args.duracionS ?? null, distanciaM: args.distanciaM ?? null });
  return { texto: r.texto, cambia: true, motivo: "volumen", ...tras };
}

/* -------------------------------------------------------------------------- */
/* Los retoques rápidos de la vista previa (29-oct-2026)                       */
/* -------------------------------------------------------------------------- */
/*
 * Lo que tocan los controles de una copia en la vista previa de «Duplicar
 * semana» del grupo (`lib/grupos/retoque-de-la-copia.ts` los compone): cada uno
 * reescribe SU texto con los operadores de siempre (`lib/workouts/operadores.ts`)
 * y el lector comprueba que solo ha cambiado eso. Ninguno inventa notación: lo
 * que el lector no mide no se toca (devuelven `null`). `texto` es el CUERPO
 * (sin la cabecera del Libre, `partirLibre`). PURAS.
 */

/**
 * Un RODAJE de una pieza (todo en Z1 o sin zona, sin repeticiones) con `delta`
 * más (o menos) en su pieza, en la unidad del lector: segundos en bici y
 * carrera (y un nado escrito en tiempo), METROS en un nado escrito en metros.
 * La duración y la distancia de la sesión se mueven con la pieza. `null` si no
 * es un rodaje de una pieza, o quedaría por debajo de un minuto (o de 100 m).
 */
export function cambiarLaPiezaDelRodaje(args: {
  texto: string;
  disciplina: DisciplineCode;
  delta: number;
  duracionS?: number | null;
  distanciaM?: number | null;
  parametros?: Partial<ParametrosDelTexto>;
}): TextoProgresado | null {
  const p: ParametrosDelTexto = { ...PARAMETROS_DEL_TEXTO, ...(args.parametros ?? {}) };
  const texto = args.texto.trim();
  if (!texto || !Number.isFinite(args.delta) || args.delta === 0) return null;
  if (!esRodaje(texto, args.disciplina, p)) return null;
  const s = leerSesion(texto, args.disciplina, { zonaDeCelda: zonaDelTexto(texto, args.disciplina) });
  if (!s || s.dosisSinMedir) return null;
  if (s.unidad === "s") {
    return cambiarRodaje({
      texto,
      disciplina: args.disciplina,
      deltaS: args.delta,
      duracionS: args.duracionS,
      distanciaM: args.distanciaM,
      parametros: args.parametros,
    });
  }
  const trabajo = s.piezas.filter((x) => x.trabajo);
  const pieza = trabajo.length === 1 ? trabajo[0]! : null;
  if (!pieza || !pieza.dosis || pieza.multiplicador !== 1) return null;
  const nuevo = pieza.valor + args.delta;
  if (nuevo < 100) return null;
  const aplicado = cambiarDosis(s, pieza, nuevo);
  if (!aplicado) return null;
  return {
    texto: aplicado.texto,
    cambia: true,
    motivo: "volumen",
    ...duracionYDistanciaTras({ antes: texto, despues: aplicado.texto, disciplina: args.disciplina, duracionS: args.duracionS ?? null, distanciaM: args.distanciaM ?? null, p }),
  };
}

/** El número de una zona (`Z4` → 4; sin zona, 0). */
function numeroDeZona(z: string | null | undefined): number {
  return Number(/^Z(\d+)/i.exec(z ?? "")?.[1] ?? 0);
}

/**
 * Las piezas de trabajo de una sesión leída por orden de PRINCIPAL (ronda 4,
 * `PIEZA_PRINCIPAL`): primero las de CALIDAD (desde `ZONA_DE_CALIDAD_DESDE`)
 * por su VOLUMEN (repeticiones × lo que mide cada una; en una sesión que mezcla
 * metros y tiempo, los metros a su ritmo de referencia), a igualdad la de zona
 * más alta; después las demás por zona y volumen (la que no escribe zona —un
 * progresivo, una técnica— va detrás). En bici y carrera, las zancadas y los
 * sprints (piezas de menos de 1’ o de 200 m) van al final: `2x(1000/1' Z6 …)
 * 6x30"Z8` sube la de 1000, no las zancadas. `filtro`: solo las que valen para
 * quien pregunta (las que tienen repeticiones que subir). PURA.
 */
function piezasPorPrincipal(s: SesionLeida, filtro: (x: PiezaLeida) => boolean = () => true, p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO): PiezaLeida[] {
  const pp = p.piezaPrincipal;
  const d = s.disciplina;
  const corta = (x: PiezaLeida) => esPiezaCorta(x, d, p);
  const porPalabra = tienePalabraDeCalidad(s.texto, p);
  const calidad = (x: PiezaLeida) => numeroDeZona(x.zona) >= ZONA_DE_CALIDAD_DESDE || (porPalabra && x.zona == null);
  const volumen = (x: PiezaLeida) => x.valor * x.multiplicador * (x.unidad === "m" ? (pp.ritmoDeReferenciaSPorM[d] ?? 1) : 1);
  // En natación, un PROGRESIVO nunca es la principal (ronda 4d, el C3: `4x50/20" prog Z3`).
  const prog = (x: PiezaLeida) => d === "natacion" && esProgresivoDelNado(s.texto, s, x);
  return [...s.piezas]
    .filter((x) => x.trabajo && filtro(x))
    .sort(
      (a, b) =>
        Number(prog(a)) - Number(prog(b)) ||
        Number(corta(a)) - Number(corta(b)) ||
        Number(calidad(b)) - Number(calidad(a)) ||
        (calidad(a) && calidad(b) ? volumen(b) - volumen(a) : 0) ||
        numeroDeZona(b.zona) - numeroDeZona(a.zona) ||
        volumen(b) - volumen(a) ||
        a.indice - b.indice,
    );
}

/**
 * La serie de CALIDAD de un nado (ronda 4d): la de zona escrita más alta desde `calidadDelNadoDesdeZona` (Z5), o la que
 * marcan sus palabras de calidad; y si no escribe ninguna pero su cabecera de TP dice esa zona (`Natación · Z6`), su serie
 * a salida fija sin zona (`2x 9x50 C/50"`). Nunca un PROG ni una de dentro de otra. null si no tiene. PURA.
 */
function serieDeCalidadDelNado(texto: string, s: SesionLeida, zonaDeLaSesion: string | null, p: ParametrosDelTexto): PiezaLeida | null {
  const desde = p.piezaPrincipal.calidadDelNadoDesdeZona;
  const validas = s.piezas.filter((x) => x.trabajo && x.reps != null && !esProgresivoDelNado(texto, s, x) && !vaDentroDeOtra(texto, x));
  const escritas = validas.filter((x) => numeroDeZona(x.zona) >= desde).sort((a, b) => numeroDeZona(b.zona) - numeroDeZona(a.zona) || a.indice - b.indice);
  if (escritas.length > 0) return escritas[0]!;
  if (tienePalabraDeCalidad(texto, p)) return validas.find((x) => x.zona == null) ?? null;
  if (numeroDeZona(zonaDeLaSesion) >= desde) return validas.find((x) => x.zona == null && x.salida != null) ?? null;
  return null;
}

/** ¿Una zancada o un sprint (bici y carrera, `PIEZA_PRINCIPAL`)? Nunca la principal si hay otras. PURA. */
function esPiezaCorta(x: PiezaLeida, d: DisciplineCode, p: ParametrosDelTexto = PARAMETROS_DEL_TEXTO): boolean {
  const pp = p.piezaPrincipal;
  return d !== "natacion" && (x.unidad === "s" ? x.valor < pp.cortaHastaS : x.valor < (pp.cortaHastaM[d] ?? 0));
}

/** La pieza de trabajo PRINCIPAL de una sesión leída (`piezasPorPrincipal`). */
function piezaPrincipal(s: SesionLeida): PiezaLeida | null {
  return piezasPorPrincipal(s)[0] ?? null;
}

/** Las repeticiones de SU serie principal: las vueltas que la envuelven o las suyas. */
function repeticionesDeLaPrincipal(s: SesionLeida): { pieza: PiezaLeida; vueltas: boolean; valor: number } | null {
  const pieza = piezaPrincipal(s);
  if (!pieza) return null;
  // Envuelta en un `Nx(…)`: lo que sube es la vuelta (`2x(3x100Z8)` → `3x(3x100Z8)`).
  if (s.vueltas && !s.vueltas.fijo && pieza.multiplicador === s.vueltas.valor * pieza.repsValor) return { pieza, vueltas: true, valor: s.vueltas.valor };
  if (pieza.reps && !pieza.reps.fijo && pieza.repsValor > 1) return { pieza, vueltas: false, valor: pieza.repsValor };
  return null;
}

/** Las repeticiones de la serie principal de un texto que se lee entero; `null` = no hay serie que medir. */
function serieDelTexto(texto: string, disciplina: DisciplineCode, delta: number): { valor: number; texto: string | null } | null {
  const s = leerSesion(texto, disciplina, { zonaDeCelda: zonaDelTexto(texto, disciplina) });
  if (!s || s.dosisSinMedir) return null;
  const r = repeticionesDeLaPrincipal(s);
  if (!r) return null;
  const n = r.valor + delta;
  const aplicado = n < 1 ? null : r.vueltas ? cambiarVueltas(s, n) : cambiarReps(s, r.pieza, n);
  if (!aplicado) return { valor: r.valor, texto: null };
  // Que lo tocado sea de verdad su serie principal: su multiplicador se mueve en proporción.
  const releida = leerSesion(aplicado.texto, disciplina, { zonaDeCelda: zonaDelTexto(aplicado.texto, disciplina) });
  const tras = releida?.piezas[r.pieza.indice];
  if (!tras || tras.multiplicador * r.valor !== r.pieza.multiplicador * n) return { valor: r.valor, texto: null };
  return { valor: r.valor, texto: aplicado.texto };
}

/**
 * Las repeticiones de la SERIE PRINCIPAL (la pieza de trabajo de zona más alta)
 * con `delta` más o menos: la vuelta que la envuelve si la hay
 * (`2x(3x100Z8)` → `3x(3x100Z8)`), si no las suyas (`3x10'Z3` → `4x10'Z3`). Si
 * la sesión entera no se lee, la de su parte de calidad más alta que el lector
 * lea entera (`partesDeCalidad`), y el resto del texto igual. `valor` = las
 * repeticiones que lleva; `cambio` null = ese paso no se puede (por debajo de 1,
 * o el lector no lo acepta). `null` = no hay serie que el lector mida.
 */
export function cambiarLaSerie(args: {
  texto: string;
  disciplina: DisciplineCode;
  delta: number;
  duracionS?: number | null;
  distanciaM?: number | null;
  parametros?: Partial<ParametrosDelTexto>;
}): { valor: number; cambio: TextoProgresado | null } | null {
  const p: ParametrosDelTexto = { ...PARAMETROS_DEL_TEXTO, ...(args.parametros ?? {}) };
  const texto = args.texto.trim();
  if (!texto || !Number.isInteger(args.delta) || args.delta === 0) return null;
  const { disciplina } = args;
  const duracionS = args.duracionS ?? null;
  const distanciaM = args.distanciaM ?? null;
  const entera = serieDelTexto(texto, disciplina, args.delta);
  if (entera) {
    if (!entera.texto) return { valor: entera.valor, cambio: null };
    // Un nado sin distancia planificada: su duración, a lo que mide entero.
    const tras = duracionYDistanciaTras({ antes: texto, despues: entera.texto, disciplina, duracionS, distanciaM, p });
    return { valor: entera.valor, cambio: { texto: entera.texto, cambia: true, motivo: "sube_palanca", ...tras } };
  }
  // La sesión entera no la mide: su parte de calidad más alta que sí.
  const leidaEntera = leerSesion(texto, disciplina, { zonaDeCelda: zonaDelTexto(texto, disciplina) }) != null;
  const lineas = texto.split("\n");
  for (const parte of partesDeCalidad(texto, disciplina, p)) {
    const r = serieDelTexto(parte.texto, disciplina, args.delta);
    if (!r) continue;
    if (!r.texto) return { valor: r.valor, cambio: null };
    const nuevo = [...lineas.slice(0, parte.desde), r.texto, ...lineas.slice(parte.hasta)].join("\n");
    if (leidaEntera && !leerSesion(nuevo, disciplina, { zonaDeCelda: zonaDelTexto(nuevo, disciplina) })) return { valor: r.valor, cambio: null };
    const tras = duracionYDistanciaTras({ antes: parte.texto, despues: r.texto, disciplina, duracionS, distanciaM, entera: texto, p });
    return { valor: r.valor, cambio: { texto: nuevo, cambia: true, motivo: "sube_palanca", ...tras } };
  }
  return null;
}

/** El trozo de la serie principal de un texto que se lee entero, un grano arriba o abajo; `null` = no hay trozo en metros que medir. */
function trozoDelTexto(texto: string, disciplina: DisciplineCode, sentido: 1 | -1): { valor: number; texto: string | null } | null {
  const s = leerSesion(texto, disciplina, { zonaDeCelda: zonaDelTexto(texto, disciplina) });
  if (!s || s.dosisSinMedir) return null;
  const pieza = piezaPrincipal(s);
  // Una serie en metros: lo de una pieza (sin repeticiones) es el rodaje, y tiene su − / +.
  if (!pieza?.dosis || pieza.unidad !== "m" || pieza.multiplicador < 2) return null;
  // Bajando, el grano del trozo que queda (de 400 a 350, no a 300).
  const nuevo = pieza.valor + sentido * (sentido > 0 ? granoAlEscalar(pieza.valor) : granoAlEscalar(pieza.valor - 1));
  if (nuevo < 25) return { valor: pieza.valor, texto: null };
  // Con salida (`C/1'30`), la salida en proporción y en su grano: la densidad no cambia.
  const salida =
    pieza.salida && pieza.salidaValor != null
      ? Math.max(GRANO_DE_SALIDA_S, Math.round((pieza.salidaValor * nuevo) / pieza.valor / GRANO_DE_SALIDA_S) * GRANO_DE_SALIDA_S)
      : null;
  const aplicado = cambiarDosis(s, pieza, nuevo, salida);
  if (!aplicado) return { valor: pieza.valor, texto: null };
  // Que lo tocado sea de verdad su trozo: las mismas repeticiones y el trozo nuevo.
  const releida = leerSesion(aplicado.texto, disciplina, { zonaDeCelda: zonaDelTexto(aplicado.texto, disciplina) });
  const tras = releida?.piezas[pieza.indice];
  if (!tras || tras.valor !== nuevo || tras.multiplicador !== pieza.multiplicador) return { valor: pieza.valor, texto: null };
  return { valor: pieza.valor, texto: aplicado.texto };
}

/**
 * El TROZO de la serie principal de un nado en metros, un grano más o menos
 * (`granoAlEscalar`: `5x400/20"` → `5x500/20"` / `5x300/20"`; desde 400 de 100
 * en 100, por debajo de 50 en 50): las mismas repeticiones, y su salida, si la
 * lleva, en proporción. Si la sesión entera no se lee, la de su parte de
 * calidad más alta que el lector lea entera (como `cambiarLaSerie`). `valor` =
 * los metros del trozo que lleva; `cambio` null = ese paso no se puede. `null`
 * = no hay serie en metros que el lector mida (un rodaje de una pieza tiene su
 * − / + en `cambiarLaPiezaDelRodaje`).
 */
export function cambiarElTrozo(args: {
  texto: string;
  disciplina: DisciplineCode;
  sentido: 1 | -1;
  duracionS?: number | null;
  distanciaM?: number | null;
  parametros?: Partial<ParametrosDelTexto>;
}): { valor: number; cambio: TextoProgresado | null } | null {
  const p: ParametrosDelTexto = { ...PARAMETROS_DEL_TEXTO, ...(args.parametros ?? {}) };
  const texto = args.texto.trim();
  if (!texto) return null;
  const { disciplina, sentido } = args;
  const duracionS = args.duracionS ?? null;
  const distanciaM = args.distanciaM ?? null;
  const entera = trozoDelTexto(texto, disciplina, sentido);
  if (entera) {
    if (!entera.texto) return { valor: entera.valor, cambio: null };
    const tras = duracionYDistanciaTras({ antes: texto, despues: entera.texto, disciplina, duracionS, distanciaM, p });
    return { valor: entera.valor, cambio: { texto: entera.texto, cambia: true, motivo: "volumen", ...tras } };
  }
  const leidaEntera = leerSesion(texto, disciplina, { zonaDeCelda: zonaDelTexto(texto, disciplina) }) != null;
  const lineas = texto.split("\n");
  for (const parte of partesDeCalidad(texto, disciplina, p)) {
    const r = trozoDelTexto(parte.texto, disciplina, sentido);
    if (!r) continue;
    if (!r.texto) return { valor: r.valor, cambio: null };
    const nuevo = [...lineas.slice(0, parte.desde), r.texto, ...lineas.slice(parte.hasta)].join("\n");
    if (leidaEntera && !leerSesion(nuevo, disciplina, { zonaDeCelda: zonaDelTexto(nuevo, disciplina) })) return { valor: r.valor, cambio: null };
    const tras = duracionYDistanciaTras({ antes: parte.texto, despues: r.texto, disciplina, duracionS, distanciaM, entera: texto, p });
    return { valor: r.valor, cambio: { texto: nuevo, cambia: true, motivo: "volumen", ...tras } };
  }
  return null;
}

/** Una zona escrita en su texto (`Z4`, `z1`; no `PZ5` ni `C3`). */
const ZONA_ESCRITA = /(?<![A-Za-zÁÉÍÓÚáéíóúÑñ])([Zz])(\d)(?!\d)/g;

/** Las zonas del selector. */
export const ZONAS_DEL_SELECTOR: readonly string[] = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"];

/**
 * La ZONA de trabajo de su texto, para su selector: la única que escribe (todas
 * sus `Zn` iguales: se cambian todas, `45'Z1` → `45'Z2`) o, si escribe varias,
 * la de su pieza PRINCIPAL (la que va detrás de su dosis: `3x10'Z3/3'Z1` →
 * `3x10'Z4/3'Z1`). `actual` = la que lleva; `opciones` = cada zona a la que se
 * puede pasar (el lector lo tiene que medir igual, con la zona pedida donde
 * tocaba). `null` = no escribe zona o el lector no la sitúa: no hay selector.
 */
export function zonasDelTexto(
  texto: string,
  disciplina: DisciplineCode,
  zonas: readonly string[] = ZONAS_DEL_SELECTOR,
): { actual: string; opciones: Array<{ zona: string; texto: string }> } | null {
  const t = texto.trim();
  if (!t) return null;
  const marcas = [...t.matchAll(ZONA_ESCRITA)].map((m) => ({ inicio: m.index!, letra: m[1]!, n: Number(m[2]) }));
  if (marcas.length === 0) return null;
  const leida = leerSesion(t, disciplina, { zonaDeCelda: zonaDelTexto(t, disciplina) });
  const medida = medidaDelTexto(t, disciplina);
  let aCambiar = marcas;
  let principal: PiezaLeida | null = null;
  if (new Set(marcas.map((m) => m.n)).size > 1) {
    principal = leida ? piezaPrincipal(leida) : null;
    if (!principal?.dosis || !principal.zona) return null;
    const fin = principal.dosis.fin;
    // La suya: la primera zona tras su dosis, sin otro número por medio.
    const suya = marcas.find((m) => m.inicio >= fin && !/\d/.test(t.slice(fin, m.inicio)));
    if (!suya || `Z${suya.n}` !== principal.zona.toUpperCase()) return null;
    aCambiar = [suya];
  }
  const actual = `Z${aCambiar[0]!.n}`;
  const opciones: Array<{ zona: string; texto: string }> = [];
  for (const zona of zonas) {
    const n = Number(/^Z(\d)$/.exec(zona)?.[1]);
    if (!Number.isInteger(n)) continue;
    if (zona === actual) {
      opciones.push({ zona, texto: t });
      continue;
    }
    let nuevo = t;
    for (const m of [...aCambiar].sort((a, b) => b.inicio - a.inicio)) {
      nuevo = `${nuevo.slice(0, m.inicio)}${m.letra}${n}${nuevo.slice(m.inicio + 2)}`;
    }
    // El lector lo mide igual, y la zona pedida está donde tocaba.
    if (medidaDelTexto(nuevo, disciplina) !== medida) continue;
    const releida = leerSesion(nuevo, disciplina, { zonaDeCelda: zonaDelTexto(nuevo, disciplina) });
    if (leida && !releida) continue;
    if (principal) {
      if (releida?.piezas[principal.indice]?.zona?.toUpperCase() !== zona) continue;
    } else if (zonaDelTexto(nuevo, disciplina) !== zona) continue;
    opciones.push({ zona, texto: nuevo });
  }
  return opciones.length > 1 ? { actual, opciones } : null;
}
