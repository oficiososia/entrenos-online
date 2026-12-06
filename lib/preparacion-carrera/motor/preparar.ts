/**
 * EL MOTOR ÚNICO DE «PREPARAR CARRERA»: de las entradas a la ESTRUCTURA
 * (docs/specs/preparar-carrera/MOTOR-UNICO.md §2). Carrera + destinatario +
 * respuestas + parámetros + clima → `entradas` + `entradas_ia` + `cifras` +
 * `secciones`: la forma que ya tiene la fila de `informes_carrera`. Cada salida
 * (informe, guía, D-7, chat, correo) es un PINTADO de esta estructura.
 *
 * Las capas, de abajo arriba (todas puras):
 *   1. Cifras: `cifrasDelInforme` (informe.ts) con las respuestas y los
 *      parámetros. En el GENÉRICO (la guía) se queda solo con lo que es igual
 *      para todos: sin hidratos, bandas, ritmo, carga ni cafeína, y sin plan
 *      personal (NUTRICION-ESTADO.md §3); el día D va sin la fila de cafeína.
 *   2. Secciones del alcance: `SECCIONES` (motor/secciones.ts).
 *   3. Texto por reglas y 4. la IA opcional: `motor/redaccion.ts`.
 * Las enmiendas del entrenador (5) y la validación final (6) van encima:
 * `motor/enmiendas.ts`.
 *
 * La PREVISIÓN se usa solo dentro del umbral ÚNICO (D8, `usaPrevision`:
 * `R10.horizonte_prevision_dias` de reglas.ts, 15 días, informe y guía); fuera,
 * lo típico del mes. La previsión, el entorno y los PRODUCTOS del catálogo
 * (`productos_nutricion`, los elegidos y los de la carrera, por id) los lee
 * QUIEN LLAMA (`motor/servidor.ts`, la D-7) y llegan como datos; aquí se
 * resuelven (`productosResueltos`, NUTRICION-TOMAS §2): la respuesta
 * `productos` → `ProductoDelPlan[]` en su orden y `avituallamientos.productos_ref`
 * → lo que da cada puesto. Las tomas (`tomas.ts`) deciden qué cuenta: solo lo
 * verificado (o lo que copió de su envase).
 *
 * LA BIBLIOTECA DE IDEAS DE HIDRATOS del entrenador (PLAN-INTEGRACION-PABLO
 * §4 A6) la LEE quien llama (`bibliotecaParaGenerar`, motor/servidor.ts) y
 * llega como dato (`biblioteca`); aquí se COPIA en `entradas.parametros`
 * (`aParametros`: `R3.raciones` y `R3.plantillas`), así lo aprobado no cambia
 * si luego se edita la biblioteca y la D-7 y la D-2, que rehacen con
 * `parametros` de lo aprobado, conservan esa copia. Solo cambia los EJEMPLOS
 * de la carga y del desayuno: los gramos siguen saliendo de R3 y R4. Solo a
 * quien consta adulto (`REPARTO_SOLO_ADULTOS`, VALIDACION-BIBLIOTECAS X9): a un
 * menor o sin constar, ni se copia ni se usa (se queda la del sistema).
 *
 * Puro: sin base, sin red, sin reloj (la fecha de hoy entra como dato) y sin
 * Next. Lo llaman `motor/servidor.ts` (generar una versión) y el cron de D-7
 * (`regenerar-d7.ts`); la guía solo lee la estructura ya aprobada.
 */

import { aParametros } from "../bibliotecas/a-parametros";
import type { Biblioteca } from "../bibliotecas/biblioteca";
import { troteDelCalentamiento } from "../calentamiento";
import { tablaDeAvituallamientos } from "../estrategia-avituallamientos";
import { entornoDelInforme, type EntornoDelInforme, type LugarDelEntorno } from "../entorno-del-informe";
import { hotelDelInforme, type DatosDelHotel, type HotelDelInforme } from "../hotel/hotel-del-informe";
import { mismoPunto } from "../hotel/respuesta";
import { cifrasDelInforme } from "../informe";
import { ventanaDelTiempo } from "../ventana-del-tiempo";
import {
  entradasParaLaIA,
  fotoDeLaCarrera,
  type CifrasDelInforme,
  type ClimaDelInforme,
  type EntradaDelCatalogo,
  type EntradasDelInforme,
  type EntradasParaLaIA,
  type RespuestasDelFormulario,
  type SeccionDelInforme,
} from "../modelo";
import type { ClaveDeAviso } from "../plan";
import { productoDeLaCarreraDelPlan, productoDelPlan, type ProductoDeNutricion, type ProductoDelPlan } from "../productos";
import { diasEntre, parametrosCon, REPARTO_SOLO_ADULTOS, type ParametrosDelEntrenador, type PlantillasDeRaciones, type ProductoDelPuesto, type RacionDeHidratos } from "../reglas";
import { distanciaDeLaCarrera } from "../disciplina-y-distancia";
import { cifrasParaLaIA, rasgosDeLaCarrera, redactar, textosPorReglas, type Redaccion, type Redactor } from "./redaccion";
import type { Alcance } from "./secciones";

/** Sube al cambiar cómo se arma la estructura (`entradas.motor_version`, `informes_carrera_versiones.motor_version`). */
export const MOTOR_VERSION = "pc-motor-1.0";

/** Por debajo del tope de `entradas` en la base (64 KiB): si el entorno lo pasara, se queda fuera antes que perder la versión. */
export const TOPE_DE_LAS_ENTRADAS = 60_000;

/* ── El destinatario y el alcance ────────────────────────────────────────── */

/** A quién va (MOTOR-UNICO.md §2.1). Nunca va a la IA. */
export type Destinatario =
  | { tipo: "atleta"; athlete_id: string }
  | { tipo: "peticion"; peticion_id: string }
  | { tipo: "externo"; etiqueta: string }
  | { tipo: "generico" };

export const alcanceDe = (d: Destinatario): Alcance => (d.tipo === "generico" ? "generico" : "personal");

/* ── El umbral de la previsión (D8) ──────────────────────────────────────── */

/**
 * ¿Se usa la previsión para una carrera del día `fecha` generada `hoy`? Solo
 * si faltan entre 0 y `R10.horizonte_prevision_dias` días (15 por defecto desde
 * el 3-dic: lo que cubre entero Open-Meteo por horas; el mismo para el informe y
 * la guía: decisión D8). Un informe pedido a D-10 sale ya con la previsión; uno a
 * D-30, con lo típico, y la D-7 lo rehace.
 */
export function usaPrevision(fecha: string | null | undefined, hoy: string, parametros?: ParametrosDelEntrenador | null): boolean {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = diasEntre(hoy, fecha);
  return d >= 0 && d <= parametrosCon(parametros).R10.horizonte_prevision_dias.valor;
}

/** Lo que se pide a la previsión de la sede (`PrevisionDeLaSede`, regenerar-d7.ts) al generar. */
export interface PedidoDePrevision {
  lat: number;
  lon: number;
  fecha: string;
  hora: string | null;
  duracionMin: number | null;
}

/**
 * ¿Qué previsión pide una carrera generada `hoy`? La sede y la ventana de la
 * carrera (`ventanaDelTiempo`: de la primera salida a la última oleada) si cae
 * dentro del umbral (`usaPrevision`) y tiene coordenadas; si no, null (lo
 * típico). UN sitio para el motor (`motor/servidor.ts`) y la vista previa por
 * reglas (`scripts/guia-carrera/generar.ts --catalogo`).
 */
export function pedidoDePrevision(
  c: Pick<EntradaDelCatalogo, "fecha" | "hora_salida" | "lat" | "lon"> & Parameters<typeof ventanaDelTiempo>[0],
  hoy: string,
  parametros?: ParametrosDelEntrenador | null,
): PedidoDePrevision | null {
  if (!usaPrevision(c.fecha, hoy, parametros) || c.lat === null || c.lon === null) return null;
  return { lat: c.lat, lon: c.lon, fecha: c.fecha!, ...ventanaDelTiempo(c, null) };
}

/* ── Las entradas y la estructura ────────────────────────────────────────── */

export interface EntradasDelMotor {
  /** La ficha del catálogo (una lectura; se congela como foto en la versión). */
  carrera: EntradaDelCatalogo;
  alcance: Alcance;
  /** En tramos, sin salud. En el genérico no se usan. */
  respuestas: RespuestasDelFormulario;
  /** Solo condiciona R11 (la cafeína). En el genérico no se usa. */
  adulto: boolean | null;
  /** Los del entrenador: solo lo que cambia (`parametrosCon`). */
  parametros?: ParametrosDelEntrenador | null;
  /** La previsión de la sede, si quien llama la pidió; solo se usa dentro del umbral (D8). */
  prevision: ClimaDelInforme | null;
  /** Los lugares de `carreras_entorno`; `null` = no se pudieron leer (se conserva `entornoAnterior`). */
  entorno: readonly LugarDelEntorno[] | null;
  /** El entorno de la versión de la que sale (si no se pudo leer el de ahora). */
  entornoAnterior?: EntornoDelInforme | null;
  /**
   * «Mi hotel»: lo de OSM alrededor de `respuestas.hotel` (`hotel/calcular.ts`,
   * lo pide quien llama). Solo cuenta si es del MISMO punto; aquí se le pone
   * el trote de su calentamiento (`troteDelCalentamiento`).
   */
  hotel?: DatosDelHotel | null;
  /** AAAA-MM-DD, del reloj de quien llama. */
  hoy: string;
  /**
   * Los productos de `productos_nutricion` LEÍDOS por id (`idsDeProductos`: los
   * elegidos y los de la carrera). Sin ellos (`undefined`, o un `ref` que no
   * está) ese producto no se resuelve y no entra en las tomas.
   */
  productos?: readonly ProductoDeNutricion[] | null;
  /**
   * La biblioteca de ideas de hidratos del entrenador (YA validada), si la hay;
   * sin ella, la que traigan `parametros` (la copia de lo aprobado, en la D-7)
   * o la del sistema. Ver `conLaBiblioteca`.
   */
  biblioteca?: Biblioteca | null;
}

/* ── La biblioteca de ideas de hidratos (A6) ─────────────────────────────── */

/** ¿Pueden llegarle las ideas del entrenador? Solo si consta adulto (`REPARTO_SOLO_ADULTOS`, X9). */
export const conIdeasDelEntrenador = (adulto: boolean | null | undefined): boolean => !REPARTO_SOLO_ADULTOS || adulto === true;

/**
 * Los parámetros de la versión con la COPIA de la biblioteca (`aParametros`)
 * encima de los del entrenador: `R3.raciones` y `R3.plantillas`, lo demás de
 * R3 se queda. Sin biblioteca, los que llegan (con la copia que ya traigan).
 * A quien no consta adulto se le quita cualquier copia (nunca ve sus ideas).
 */
export function conLaBiblioteca(
  parametros: ParametrosDelEntrenador | null | undefined,
  biblioteca: Biblioteca | null | undefined,
  adulto: boolean | null | undefined,
): ParametrosDelEntrenador | null {
  const base = parametros ?? null;
  if (!conIdeasDelEntrenador(adulto)) {
    if (base?.R3?.raciones === undefined && base?.R3?.plantillas === undefined) return base;
    const limpio = structuredClone(base!);
    delete limpio.R3!.raciones;
    delete limpio.R3!.plantillas;
    if (Object.keys(limpio.R3!).length === 0) delete limpio.R3;
    return Object.keys(limpio).length > 0 ? limpio : null;
  }
  if (!biblioteca) return base;
  const { R3 } = aParametros(biblioteca);
  return { ...(base ?? {}), R3: { ...(base?.R3 ?? {}), raciones: R3.raciones, plantillas: R3.plantillas } };
}

/** La copia de una biblioteca que lleva una versión (`entradas.parametros.R3`); null = la del sistema. */
export function copiaDeLaBiblioteca(parametros: ParametrosDelEntrenador | null | undefined): { raciones: RacionDeHidratos[]; plantillas: PlantillasDeRaciones } | null {
  const r = parametros?.R3;
  return r?.raciones && r.plantillas ? { raciones: r.raciones, plantillas: r.plantillas } : null;
}

/** La estructura: lo que se guarda en la versión y, aprobada, en la fila de `informes_carrera`. */
export interface EstructuraDelInforme {
  entradas: EntradasDelInforme;
  entradas_ia: EntradasParaLaIA;
  cifras: CifrasDelInforme;
  secciones: SeccionDelInforme[];
}

/** Los avisos que valen igual para todos (los demás hablan de las respuestas o de los hidratos de alguien). */
const AVISOS_DEL_GENERICO: ReadonlySet<string> = new Set<ClaveDeAviso>([
  "sin_clima",
  "calor_tipico",
  "calor_previsto",
  "carrera_en_menos_de_28_dias",
  "sin_puestos_publicados",
  "fecha_pasada",
  "sin_coordenadas",
]);

/**
 * Capa 1 en el genérico: lo que es igual para todos. Sin plan personal (lleva
 * hidratos, carga, ritmo y cafeína), sin bandas ni hidratos y sin la fila de
 * cafeína del día D. «Prueba de menos de una hora» sí se dice (no es de nadie).
 */
function cifrasDelGenerico(c: CifrasDelInforme): CifrasDelInforme {
  const corta = c.hidratacion.motivo === "menos_de_60_min" ? ("menos_de_60_min" as const) : null;
  return {
    duracion_estimada_min: c.duracion_estimada_min,
    hidratos_g_h: null,
    hidratacion: { banda: null, motivo: corta },
    sodio: { banda: null, motivo: corta },
    clima: c.clima,
    avisos: c.avisos.filter((a) => AVISOS_DEL_GENERICO.has(a)),
    dia_d: c.dia_d ? { ...c.dia_d, filas: c.dia_d.filas.filter((f) => f.clave !== "cafeina") } : null,
    luz: c.luz ?? null,
    material: c.material ?? null,
    plan: null,
    rasgos: c.rasgos ?? null,
    avituallamientos: c.avituallamientos ?? null,
  };
}

/**
 * Lo que eligió la persona y lo que da la carrera, resuelto contra el catálogo
 * leído: los elegidos en su orden (un `ref` que no está se cae) y cada
 * `productos_ref` con su producto (`null` si la organización no dice cuál o
 * no está). Verificado o no: las tomas deciden qué cuenta.
 */
export function productosResueltos(
  carrera: Pick<EntradaDelCatalogo, "avituallamientos">,
  respuestas: Pick<RespuestasDelFormulario, "productos">,
  catalogo: readonly ProductoDeNutricion[],
): { productos: ProductoDelPlan[]; productos_de_la_carrera: ProductoDelPuesto[] } {
  const productos = (respuestas.productos ?? []).map((x) => productoDelPlan(x, catalogo)).filter((p): p is ProductoDelPlan => p !== null);
  const productos_de_la_carrera = (carrera.avituallamientos?.productos_ref ?? []).map((ref) => ({ ref, producto: productoDeLaCarreraDelPlan(ref, catalogo) }));
  return { productos, productos_de_la_carrera };
}

/** «Mi hotel» de esta versión: lo de OSM del MISMO punto que la respuesta, con el trote de su calentamiento. */
function hotelDeLaVersion(e: EntradasDelMotor, respuestas: RespuestasDelFormulario, plan: ReturnType<typeof cifrasDelInforme>["plan"]): HotelDelInforme | null {
  if (!e.hotel || !respuestas.hotel || !mismoPunto(e.hotel.punto, respuestas.hotel)) return null;
  const trote = troteDelCalentamiento(plan.ritmo, parametrosCon(e.parametros));
  return hotelDelInforme(e.hotel, trote ? { s_km: trote.s_km, suave_min: plan.calentamiento?.suave_min ?? null } : null);
}

/** El entorno con el hotel de ESTA versión (nunca el de otra: el de `entornoAnterior` se quita). */
function conElHotel(entorno: EntornoDelInforme | null, hotel: HotelDelInforme | null, fecha: string | null): EntornoDelInforme | null {
  const { hotel: _otro, ...sinHotel } = entorno ?? entornoDelInforme([], fecha);
  void _otro;
  if (hotel) return { ...sinHotel, hotel };
  return entorno ? sinHotel : null;
}

/** Capas 1 y 2 (las cifras y lo que entra en la versión), sin textos. */
export function prepararCifras(e: EntradasDelMotor): Omit<EstructuraDelInforme, "secciones"> {
  const generico = e.alcance === "generico";
  const respuestas: RespuestasDelFormulario = generico ? {} : e.respuestas;
  const adulto = generico ? null : e.adulto;
  // La guía no lleva carga de nadie: ni biblioteca ni copia.
  const parametros = generico ? (e.parametros ?? null) : conLaBiblioteca(e.parametros, e.biblioteca, adulto);
  const prevision = e.prevision && usaPrevision(e.carrera.fecha, e.hoy, parametros) ? e.prevision : null;
  // El genérico no tiene plan de nadie (`cifrasDelGenerico` lo quita): sin productos.
  const resueltos = generico ? null : productosResueltos(e.carrera, respuestas, e.productos ?? []);
  const { cifras, plan, clima } = cifrasDelInforme({ carrera: e.carrera, respuestas, prevision, adulto, hoy: e.hoy, parametros, ...(resueltos ?? {}) });
  const avituallamientos = tablaDeAvituallamientos(e.carrera, plan.avituallamientos.tramos, distanciaDeLaCarrera(e.carrera).km);
  const rasgos = rasgosDeLaCarrera(e.carrera, { clima, luz: cifras.luz ?? null, avituallamientos });
  const completas: CifrasDelInforme = { ...cifras, rasgos, avituallamientos };
  const finales = generico ? cifrasDelGenerico(completas) : completas;

  const delCatalogo = Array.isArray(e.entorno) ? (e.entorno.length > 0 ? entornoDelInforme(e.entorno, e.carrera.fecha) : null) : (e.entornoAnterior ?? null);
  const entorno = conElHotel(delCatalogo, generico ? null : hotelDeLaVersion({ ...e, parametros }, respuestas, plan), e.carrera.fecha);
  const entradas: EntradasDelInforme = {
    respuestas,
    carrera: fotoDeLaCarrera(e.carrera),
    ...(clima ? { clima } : {}),
    atleta: { adulto },
    ...(entorno ? { entorno } : {}),
    alcance: e.alcance,
    parametros,
    motor_version: MOTOR_VERSION,
  };
  if (entradas.entorno && new TextEncoder().encode(JSON.stringify(entradas)).length > TOPE_DE_LAS_ENTRADAS) {
    // Lo primero que sobra son los lugares del catálogo; el hotel (pequeño y suyo) se queda.
    if (entradas.entorno.hotel) entradas.entorno = { ...entradas.entorno, lugares: [] };
    if (new TextEncoder().encode(JSON.stringify(entradas)).length > TOPE_DE_LAS_ENTRADAS) delete entradas.entorno;
  }
  return { entradas, entradas_ia: entradasParaLaIA(e.carrera, respuestas, cifrasParaLaIA(finales), clima), cifras: finales };
}

/** Capas 1–3: la estructura por reglas, sin IA (síncrona). */
export function prepararPorReglas(e: EntradasDelMotor): EstructuraDelInforme {
  const base = prepararCifras(e);
  return { ...base, secciones: textosPorReglas(base) };
}

export interface Preparada extends Omit<Redaccion, "secciones"> {
  estructura: EstructuraDelInforme;
}

/** Capas 1–4: la estructura con la IA encima si hay redactor (una llamada). Nunca lanza por la IA. */
export async function preparar(e: EntradasDelMotor, redactor: Redactor | null): Promise<Preparada> {
  const base = prepararCifras(e);
  const r = await redactar(base, base.entradas_ia, redactor);
  return { estructura: { ...base, secciones: r.secciones }, uso: r.uso, rechazos: r.rechazos, conIa: r.conIa };
}
