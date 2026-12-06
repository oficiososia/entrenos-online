/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/tomas.ts` es su ESPEJO
 * idéntico (`npm run espejo:check` del atleta; lo arrastra `plan.ts`). Un
 * cambio en un lado se lleva al otro en el mismo paso.
 *
 * EL REPARTO EN TOMAS (regla «TM», docs/specs/preparar-carrera/NUTRICION-TOMAS.md
 * §3): la banda de hidratos por hora de R1 se reparte en TOMAS (minuto y km)
 * con los productos que eligió la persona y con los puestos de la carrera.
 * Cada cifra es un valor medido del producto (la FOTO de `ProductoDelPlan`,
 * con su fuente y su fecha) o la salida de una regla. Si lo que lleva no llega
 * a la banda, lo DICE (`no_llega`): no se inventa ningún producto ni media toma.
 *
 * Decisiones del dueño (29-nov) que fija este módulo:
 *   · P1: la bebida no cuenta (H-04: la app nunca empuja a beber); se lista.
 *   · P2: un gel de la carrera cuenta solo si es el MISMO producto del
 *     catálogo que uno de los suyos, `confirmado` y verificado.
 *   · P3/P4: la cafeína de las tomas, solo con las dos respuestas en «sí» y
 *     sin ser menor (R11, `Cafeina.aplica`), desde `TM.cafeina_desde_fraccion`
 *     del tiempo total; el tope de TODA la carrera es `R11.mg_max_toma`, y lo
 *     que queda va a la toma de antes de la salida (`cafeinaConLasTomas`).
 *     Nunca por kilo.
 *   · P13 (juicio de calidad 29-nov): con `C`, en la segunda mitad SU gel con
 *     cafeína va primero, antes que el del puesto y que el suyo sin cafeína,
 *     dentro del techo de R1 y del tope de toda la carrera.
 *   · P7, P9, P10: reserva, punto de la banda y qué tipo va en cada tramo:
 *     parámetros de TM (`reglas.ts`), del entrenador y editables.
 *
 * El algoritmo (§3.3), determinista: recorre el tiempo de cada tramo en pasos
 * de `PASO_MIN`; en cada instante, si en el próximo `intervalo_min` hay un
 * puesto con un producto que le sirve, la toma va EN ESE KM; si no, uno
 * propio, en rotación (los sin cafeína primero; desde `desdeCafe`, con `C`, el suyo
 * con cafeína por delante de todo, P13). Se toma cuando lo que se
 * debe a ese ritmo llega a media unidad. En la carrera a pie, una toma PROPIA se
 * lleva al puesto de AGUA más cercano si cae a `TM.acercar_al_agua_min` o menos
 * y el hueco mínimo, el techo de la banda y el hueco largo lo permiten (juicio
 * de calidad 29-nov: geles en el km 3,5, 21 y 38,5, lejos del agua); cada toma
 * dice si va con agua (`agua`, ±`TM.junto_al_agua_km` o ±`TM.junto_al_agua_min`).
 * El hueco siguiente es
 * `g·60/ritmo` entre `intervalo_min` y `AV.hueco_largo_min`, y nunca tan corto
 * que pase del máximo de la banda (manda el techo de R1: se espera, y sale el
 * aviso `hueco_largo`). Una unidad ENTERA por toma.
 *
 * Decisiones del dueño del 6-dic (Media de Sevilla: las cuatro tomas «lejos del agua»):
 *   · F1: la primera toma no está fija en `TM.primera_toma_min`. Se prueba cada
 *     arranque de 5 en 5 min hasta `TM.primera_toma_max_min`, con y sin acercar al
 *     agua (`acercar_al_agua_min` y su mitad), y vale el reparto que pone MÁS tomas
 *     junto al agua sin perder gramos frente al de siempre (arranque en
 *     `primera_toma_min`, sin acercar); a igualdad, el arranque más temprano y el
 *     acercamiento mayor. Qué es un puesto de agua lo dice `daAgua` (agua o
 *     isotónica), el mismo criterio que el recuento de los puestos.
 *   · D1+D2: la cafeína de las tomas va entre `TM.cafeina_desde_fraccion` del
 *     tiempo total y `TM.cafeina_ultima_antes_de_meta_min` antes de la meta (la
 *     de después no llega a su pico antes de terminar). Una toma con cafeína que
 *     cae más tarde puede adelantarse a un puesto de agua anterior, dentro del
 *     acercamiento; si no, va sin cafeína.
 *   · D3: LA TOMA PREVIA (`previa`): en una carrera a pie (no triatlón) de
 *     `TM.toma_previa_desde_duracion_min` o más, un gel SIN cafeína de los suyos
 *     `TM.toma_previa_min` antes de la salida, con agua que lleve (0 = sin ella).
 *     CUENTA en la banda de g/h: sus gramos se suman a lo tomado desde el minuto 0
 *     (lo que se debe a cada minuto ya los descuenta, así que la siguiente toma
 *     llega más tarde) y al conseguido del tramo, y el techo de R1 (como mucho
 *     `banda.max` g/h, 90 en lo más alto) la incluye: con ella nunca se pasa del
 *     máximo. Por qué cuenta: lo que entra 10 min antes se absorbe en los primeros
 *     minutos de carrera (Moseley 2003; Jeukendrup & Killer 2010), y no contarla
 *     sumaría un gel de más por encima de lo que pide la banda. Entra en la
 *     rotación y en lo que se lleva; el hueco mínimo y el techo de la banda
 *     también corren desde ella.
 *
 * Puro: sin red, sin base, sin reloj. Lo llama `plan.ts` (`planDelInforme`);
 * sus ayudantes (`marcasDeLasTomas`, `tomasParaLaIA`,
 * `resumenMaterialDeLasTomas`) los usan las enmiendas, la redacción y el ciclo
 * del motor, y el chat de Nexo.
 */

import { daAgua, kmDeLosPuntos, ritmoDeLosTramos } from "./estrategia-avituallamientos";
import { kmEnElTiempo, tiempoEnElKm, type PlanDeRitmo } from "./plan-de-ritmo";
import type { Certeza, ProductoDeLaCarrera, ProductoDelPlan, TipoDeProducto } from "./productos";
import {
  distanciaDelMotor,
  ES_TRIATLON,
  METROS_DE_CARRERA,
  traza,
  type Cafeina,
  type EntradaDeLasReglas,
  type HidratosEnCarrera,
  type MotivoSinCafeina,
  type Parametro,
  type Parametros,
  type PuntoParaLasReglas,
  type Rango,
  type RitmoDeCarrera,
  type Traza,
} from "./reglas";

/* ── La salida (en `cifras.plan.tomas`, con traza `TM`) ──────────────────── */

export type TramoDeTomas = "bici" | "carrera";

export const ESTADOS_DE_LAS_TOMAS = ["plan", "nada", "poco", "sin_datos", "sin_tiempo", "sin_productos"] as const;
export type EstadoDeLasTomas = (typeof ESTADOS_DE_LAS_TOMAS)[number];

export const AVISOS_DE_LAS_TOMAS = [
  "no_llega",
  "hueco_largo",
  "cafeina_por_encima_del_tope",
  "cafeina_sin_dato",
  "producto_sin_verificar",
  "producto_con_cafeina_sin_permiso",
  "bebida_no_cuenta",
] as const;
export type AvisoDeLasTomas = (typeof AVISOS_DE_LAS_TOMAS)[number];

export interface Toma {
  /**
   * Minutos desde el INICIO DE SU TRAMO (en asfalto, la hora de carrera; en
   * triatlón, minutos de bici o de carrera a pie), redondeados a 5 y en rango
   * por el rango de ritmo. Uno solo si los dos extremos coinciden.
   */
  min: Rango;
  /** El km, a 0,5 (en un puesto, el suyo). En la bici, solo en un puesto (las propias van en minutos). */
  km: number | null;
  /** En un puesto: su km tal cual se publicó («16,2»). */
  km_publicado: string | null;
  tramo: TramoDeTomas;
  /** Índice en `productos`. */
  producto: number;
  de: "propio" | "carrera";
  /** Hidratos de esa unidad (los de la ficha o los de su envase). */
  g: number;
  cafeina_mg: number;
  /**
   * En la carrera a pie: el puesto de AGUA con el que va (a ±`TM.junto_al_agua_km`
   * o ±`TM.junto_al_agua_min`), o null = lejos del agua («lleva agua o tómalo sin
   * prisa»). En la bici, y en las versiones de antes, no viene.
   */
  agua?: { km: number; km_publicado: string } | null;
}

export interface TramoConTomas {
  tramo: TramoDeTomas;
  /** La banda de R1 de este tramo. */
  banda_g_h: Rango;
  /** El punto de la banda al que se apunta (`TM.punto_de_la_banda`), a 5 g/h. */
  ritmo_objetivo_g_h: number;
  /** La banda × las horas del tramo, a 5 g. */
  objetivo_g: Rango;
  /** Lo que sale con las tomas, en g/h del tramo (al gramo). */
  conseguido_g_h: number;
  tomas: Toma[];
}

/**
 * Lo que da la carrera frente a lo suyo («te sirve / no te sirve», claves
 * fijas, sin prosa). `sin_comparar`: tiene cifras, pero no lleva nada suyo con
 * qué compararlo (no está en el contrato de §3.6: añadido por el trabajo B).
 */
export const ESTADOS_DE_LA_COMPARACION = ["es_el_tuyo", "da_lo_mismo_o_mas", "da_menos", "sin_cifras", "sin_comparar", "con_cafeina_segunda_mitad", "con_cafeina_no"] as const;
export type EstadoDeLaComparacion = (typeof ESTADOS_DE_LA_COMPARACION)[number];

export interface ComparacionDeLaCarrera {
  tramo: TramoDeTomas;
  /** Los km donde lo dan, ordenados. */
  km: number[];
  texto_oficial: string;
  /** Índice en `productos`; `null` si la organización no dice cuál (o no está en el catálogo). */
  producto: number | null;
  certeza: Certeza;
  estado: EstadoDeLaComparacion;
  /** El suyo con el que se compara: el más parecido por tipo y por cafeína. */
  frente_a: number | null;
  /** ¿Entra en el reparto? Solo si es el suyo, confirmado y verificado (P2). */
  cuenta: boolean;
}

export interface CafeinaDeLasTomas {
  aplica: boolean;
  motivo: MotivoSinCafeina | null;
  /** Desde qué minuto del total (y en qué km, si cae en la carrera a pie) puede ir en las tomas. */
  desde_min: number | null;
  desde_km: number | null;
  /** La de todas las tomas. */
  total_mg: number;
}

/**
 * La toma de antes de la salida (D3, 6-dic): un gel suyo sin cafeína, `min_antes`
 * minutos antes de la salida, con agua que lleve. Cuenta en la banda del tramo.
 */
export interface TomaPrevia {
  min_antes: number;
  /** Índice en `productos`. */
  producto: number;
  g: number;
  cafeina_mg: number;
}

export interface TomasDelPlan extends Traza {
  estado: EstadoDeLasTomas;
  /** La toma de antes de la salida, o null. Las versiones de antes del 6-dic no la traen. */
  previa?: TomaPrevia | null;
  /** FOTO: primero los suyos (en su orden) y luego los de la carrera. */
  productos: ProductoDelPlan[];
  tramos: TramoConTomas[];
  /** Lo que se lleva de cada producto propio usado: las tomas + `TM.reserva_unidades`. */
  llevar: Array<{ producto: number; unidades: number }>;
  /** Los suyos que no entran en el reparto: bebidas, barritas en la carrera a pie, sin verificar, sin cifra… */
  tambien_llevas: number[];
  carrera: ComparacionDeLaCarrera[];
  cafeina: CafeinaDeLasTomas;
  avisos: AvisoDeLasTomas[];
}

/* ── Redondeos y paso (resolución del cálculo y del pintado, no doctrina) ── */

const PASO_MIN = 5;
const A_G_H = 5;
const A_G = 5;
const A_MIN = 5;
const A_KM = 0.5;
const EPS = 1e-6;

const redondear = (x: number, paso: number) => Math.round(x / paso) * paso;
const entre = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
/** 16.2 → «16,2»; 34 → «34». */
const kmPublicado = (km: number) => km.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/* ── Las piezas ──────────────────────────────────────────────────────────── */

interface Ventana {
  tramo: TramoDeTomas;
  /** Minutos del total: el tramo entero y donde caben tomas. */
  inicio: number;
  fin: number;
  desde: number;
  /** Lo más tarde que puede arrancar la primera toma (F1: se busca entre `desde` y esto). */
  desde_max: number;
  hasta: number;
  km: number | null;
  s_km: Rango | null;
  /** s/km medio del tramo (la duración prevista entre los km): pasa del minuto al km y al revés. */
  s_medio: number | null;
  /**
   * Con el PLAN DE RITMO (la carrera a pie de asfalto): el minuto (desde el inicio de la
   * ventana) al pasar por un km, a la meta, y su rango (la banda de la meta, en proporción).
   * Sin él, a `s_medio` y `s_km`.
   */
  plan?: { minEnKm: (km: number) => number; kmEnMin: (min: number) => number; rango: (km: number) => Rango };
  banda: Rango;
}

interface ProductoDeLaCarreraEnElPlan {
  ref: ProductoDeLaCarrera;
  producto: ProductoDelPlan | null;
  /** Índice en `productos` (solo si hay producto). */
  idx: number | null;
  km: Map<TramoDeTomas, Set<number>>;
}

interface Puesto {
  item: ProductoDeLaCarreraEnElPlan;
  km: number;
  /** Minuto del total en que se pasa (al ritmo medio). */
  ts: number;
  usado: boolean;
}

const conCafeina = (p: ProductoDelPlan) => (p.cafeina_mg ?? 0) > 0;

/** Los km de cada punto publicado (con «desde el 23» desplegado: `kmDeLosPuntos`), tramo a tramo. */
function kmsPorPunto(e: EntradaDeLasReglas, kmDelTramo: Record<TramoDeTomas, number | null>): Map<PuntoParaLasReglas, number[]> {
  const fuera = new Map<PuntoParaLasReglas, number[]>();
  for (const tramo of ["bici", "carrera"] as const) {
    const suyos = e.puntos.filter((x) => (x.tramo ?? "carrera") === tramo);
    const kms = kmDeLosPuntos(suyos, kmDelTramo[tramo]);
    suyos.forEach((x, i) => fuera.set(x, kms[i]!));
  }
  return fuera;
}

/** Los puestos de AGUA de la carrera a pie (km ordenados, sin repetir). */
function puestosDeAgua(e: EntradaDeLasReglas, porPunto: Map<PuntoParaLasReglas, number[]>): number[] {
  const fuera = new Set<number>();
  for (const x of e.puntos) {
    if ((x.tramo ?? "carrera") !== "carrera" || !daAgua(x.da)) continue;
    for (const k of porPunto.get(x) ?? []) fuera.add(k);
  }
  return [...fuera].sort((a, b) => a - b);
}

/** Los productos de la carrera, sin repetir (el mismo producto, o el mismo texto si no dice cuál), con sus km por tramo. */
function productosDeLaCarrera(e: EntradaDeLasReglas, porPunto: Map<PuntoParaLasReglas, number[]>): ProductoDeLaCarreraEnElPlan[] {
  const fuera: ProductoDeLaCarreraEnElPlan[] = [];
  for (const punto of e.puntos) {
    const tramo = punto.tramo ?? "carrera";
    if (tramo === "natacion" || !punto.productos?.length) continue;
    const kms = porPunto.get(punto) ?? [];
    for (const pp of punto.productos) {
      const clave = pp.producto?.producto_id ? `id:${pp.producto.producto_id.toLowerCase()}` : `texto:${sinTildes(pp.ref.texto_oficial)}`;
      let item = fuera.find((x) => (x.producto?.producto_id ? `id:${x.producto.producto_id.toLowerCase()}` : `texto:${sinTildes(x.ref.texto_oficial)}`) === clave);
      if (!item) {
        item = { ref: pp.ref, producto: pp.producto, idx: null, km: new Map() };
        fuera.push(item);
      }
      const s = item.km.get(tramo) ?? new Set<number>();
      for (const k of kms) s.add(k);
      item.km.set(tramo, s);
    }
  }
  return fuera;
}

/** Los km de la carrera a pie: los del tramo, o los del recorrido, o los de la distancia de asfalto. */
function kmDeLaCarreraAPie(e: EntradaDeLasReglas, delTramo: number | null): number | null {
  if (delTramo) return delTramo;
  if (e.metros.carrera) return e.metros.carrera / 1000;
  const d = distanciaDelMotor(e.distancia);
  const m = d ? METROS_DE_CARRERA[d] : undefined;
  return m ? m / 1000 : null;
}

/** Las ventanas de las tomas (§3.3 paso 2). Asfalto: una; triatlón: bici y carrera a pie. */
function ventanasDelPlan(e: EntradaDeLasReglas, T: number, h: HidratosEnCarrera, ritmo: RitmoDeCarrera, P: Parametros, plan: PlanDeRitmo | null): Ventana[] {
  const d = distanciaDelMotor(e.distancia);
  const tri = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  const rit = ritmoDeLosTramos(e, T, h, ritmo, P);
  const primera = P.TM.primera_toma_min.valor;
  const primeraMax = Math.max(primera, P.TM.primera_toma_max_min.valor);
  const ultima = P.TM.ultima_toma_antes_de_meta_min.valor;
  const medio = (km: number | null, dur: number, s: Rango | null) => (km && km > 0 && dur > 0 ? (dur * 60) / km : s ? (s.min + s.max) / 2 : null);
  const fuera: Ventana[] = [];
  if (!tri) {
    // Sin marca ni objetivo, el ritmo no da los km: los de la distancia, al tiempo previsto.
    const km = kmDeLaCarreraAPie(e, rit.carrera.km);
    const s_km = rit.carrera.s_km ?? (km ? { min: (T * 60) / km, max: (T * 60) / km } : null);
    const conPlan = plan?.aplica && plan.tramos.length > 0 && plan.objetivo_s ? plan : null;
    const delPlan: Ventana["plan"] = conPlan
      ? {
          minEnKm: (k) => (tiempoEnElKm(conPlan, k) ?? 0) / 60,
          kmEnMin: (m) => kmEnElTiempo(conPlan, m * 60) ?? 0,
          rango: (k) => {
            const t = (tiempoEnElKm(conPlan, k) ?? 0) / 60;
            const f = conPlan.banda_s / conPlan.objetivo_s!;
            return { min: t * (1 - f), max: t * (1 + f) };
          },
        }
      : undefined;
    if (h.g_h) fuera.push({ tramo: "carrera", inicio: 0, fin: T, desde: primera, desde_max: primeraMax, hasta: T - ultima, km, s_km, s_medio: medio(km, T, s_km), banda: h.g_h, ...(delPlan ? { plan: delPlan } : {}) });
  } else {
    const reparto = d === "sprint" || d === "olympic" || d === "70.3" || d === "ironman" ? P.duracion.reparto_triatlon.valor[d] : null;
    if (!reparto) return [];
    const iniBici = T * reparto.natacion;
    const finBici = T * (reparto.natacion + reparto.bici);
    const bandaBici = h.por_tramo?.bici ?? h.g_h;
    const bandaCarrera = h.por_tramo?.carrera ?? h.g_h;
    if (bandaBici) fuera.push({ tramo: "bici", inicio: iniBici, fin: finBici, desde: iniBici + primera, desde_max: iniBici + primera, hasta: finBici, km: rit.bici.km, s_km: rit.bici.s_km, s_medio: medio(rit.bici.km, finBici - iniBici, rit.bici.s_km), banda: bandaBici });
    if (bandaCarrera) fuera.push({ tramo: "carrera", inicio: finBici, fin: T, desde: finBici, desde_max: finBici, hasta: T - ultima, km: rit.carrera.km, s_km: rit.carrera.s_km, s_medio: medio(rit.carrera.km, T - finBici, rit.carrera.s_km), banda: bandaCarrera });
  }
  return fuera.filter((v) => v.hasta >= v.desde - EPS && v.fin > v.inicio);
}

/** El suyo más parecido a uno de la carrera: mismo tipo (+2), misma cafeína sí/no (+1); a igualdad, el primero que eligió. */
function masParecido(p: ProductoDelPlan | null, ref: ProductoDeLaCarrera, propios: readonly ProductoDelPlan[]): number | null {
  let mejor: number | null = null;
  let puntos = -1;
  const suCafeina = p ? conCafeina(p) : ref.cafeina === true;
  propios.forEach((o, i) => {
    if (o.tipo === "bebida" || o.hidratos_g === null) return;
    const s = (p && o.tipo === p.tipo ? 2 : !p && o.tipo === "gel" ? 2 : 0) + (conCafeina(o) === suCafeina ? 1 : 0);
    if (s > puntos) {
      puntos = s;
      mejor = i;
    }
  });
  return mejor;
}

/* ── El reparto ──────────────────────────────────────────────────────────── */

/**
 * Las tomas del plan. `cafe` es la salida de R11 (`cafeina`, reglas.ts): su
 * `aplica` ya mira las dos respuestas y la edad.
 */
export function tomasDelPlan(e: EntradaDeLasReglas, T: number | null, h: HidratosEnCarrera, ritmo: RitmoDeCarrera, cafe: Cafeina, P: Parametros, plan: PlanDeRitmo | null = null): TomasDelPlan {
  const TM = P.TM;
  const tope = P.R11.mg_max_toma.valor;
  const C = cafe.aplica;
  const propios = e.productos ?? [];
  const avisos = new Set<AvisoDeLasTomas>();
  const d = distanciaDelMotor(e.distancia);
  const tri = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  const usados: Array<Parametro<unknown>> = [
    TM.primera_toma_min,
    TM.primera_toma_max_min,
    TM.intervalo_min_min,
    TM.ultima_toma_antes_de_meta_min,
    TM.punto_de_la_banda,
    TM.reserva_unidades,
    P.AV.hueco_largo_min,
    TM.acercar_al_agua_min,
    TM.junto_al_agua_km,
    TM.junto_al_agua_min,
    TM.toma_previa_min,
    TM.toma_previa_desde_duracion_min,
  ];
  if (C) usados.push(TM.cafeina_desde_fraccion, TM.cafeina_ultima_antes_de_meta_min, P.R11.mg_max_toma);

  // La FOTO: los suyos y, detrás, los de la carrera que tienen producto.
  const productos: ProductoDelPlan[] = [...propios];
  const rit = T !== null ? ritmoDeLosTramos(e, T, h, ritmo, P) : null;
  const porPunto = kmsPorPunto(e, { bici: rit?.bici.km ?? null, carrera: kmDeLaCarreraAPie(e, rit?.carrera.km ?? null) });
  const deLaCarrera = productosDeLaCarrera(e, porPunto);
  const aguas = puestosDeAgua(e, porPunto);
  for (const item of deLaCarrera) {
    if (item.producto) {
      item.idx = productos.length;
      productos.push(item.producto);
    }
  }

  // Qué tramos tiene esta carrera (para saber si un tipo cabe en alguno).
  const tramosDeLaCarrera: TramoDeTomas[] = tri ? ["bici", "carrera"] : ["carrera"];
  const tiposDe = (t: TramoDeTomas): readonly TipoDeProducto[] => (t === "bici" ? TM.tipos_en_bici.valor : TM.tipos_en_carrera_a_pie.valor);
  const cabeEn = (tipo: TipoDeProducto, t: TramoDeTomas) => tipo !== "bebida" && tiposDe(t).includes(tipo);

  // Los suyos: cuáles pueden entrar en el reparto y cuáles van a «también llevas», con su aviso.
  const usables: number[] = [];
  const tambien_llevas: number[] = [];
  propios.forEach((p, i) => {
    const fuera = (a: AvisoDeLasTomas | null) => {
      if (a) avisos.add(a);
      tambien_llevas.push(i);
    };
    if (p.tipo === "bebida") return fuera("bebida_no_cuenta");
    if (!p.verificado) return fuera("producto_sin_verificar");
    if (p.hidratos_g === null || p.hidratos_g <= 0) return fuera(null);
    if (p.cafeina_mg === null) return fuera("cafeina_sin_dato");
    if (p.cafeina_mg > tope) return fuera("cafeina_por_encima_del_tope");
    if (p.cafeina_mg > 0 && !C) return fuera("producto_con_cafeina_sin_permiso");
    if (!tramosDeLaCarrera.some((t) => cabeEn(p.tipo, t))) return fuera(null);
    usables.push(i);
  });

  // La cafeína: desde qué minuto (del total) y en qué km.
  const desdeCafe = C && T !== null ? redondear(TM.cafeina_desde_fraccion.valor * T, A_MIN) : null;
  /** Y hasta qué minuto (del total): `cafeina_ultima_antes_de_meta_min` antes de la meta (D1). */
  const hastaCafe = C && T !== null ? T - TM.cafeina_ultima_antes_de_meta_min.valor : null;
  const ventanas = T !== null && h.tipo === "gramos" ? ventanasDelPlan(e, T, h, ritmo, P, plan) : [];
  const kmDe = (v: Ventana, t: number) => (v.plan ? v.plan.kmEnMin(t - v.inicio) : v.s_medio ? ((t - v.inicio) * 60) / v.s_medio : null);
  /** El minuto del total al pasar por el km `km` de la ventana. */
  const minDe = (v: Ventana, km: number) => v.inicio + (v.plan ? v.plan.minEnKm(km) : (km * v.s_medio!) / 60);
  let desdeKm: number | null = null;
  if (desdeCafe !== null) {
    const v = ventanas.find((x) => x.tramo === "carrera" && desdeCafe >= x.inicio - EPS && desdeCafe <= x.fin + EPS);
    const k = v ? kmDe(v, desdeCafe) : null;
    desdeKm = k !== null ? redondear(k, A_KM) : null;
  }

  // Lo que da la carrera frente a lo suyo (se pinta siempre, aunque no haya reparto).
  const idsPropios = new Set(propios.filter((p) => p.producto_id).map((p) => p.producto_id!.toLowerCase()));
  const sirveDeLaCarrera = (item: ProductoDeLaCarreraEnElPlan) => {
    const p = item.producto;
    return (
      !!p &&
      !!p.producto_id &&
      idsPropios.has(p.producto_id.toLowerCase()) &&
      item.ref.certeza === "confirmado" &&
      p.verificado &&
      p.hidratos_g !== null &&
      p.hidratos_g > 0 &&
      p.cafeina_mg !== null &&
      p.cafeina_mg <= tope &&
      (p.cafeina_mg === 0 || C)
    );
  };
  const carrera: ComparacionDeLaCarrera[] = [];
  for (const item of deLaCarrera) {
    const p = item.producto;
    const mg = p?.cafeina_mg ?? null;
    const lleva = (mg !== null && mg > 0) || item.ref.cafeina === true;
    const noSeSabe = mg === null && item.ref.cafeina === null;
    const mismo = !!p?.producto_id && idsPropios.has(p.producto_id.toLowerCase());
    const frente_a = masParecido(p, item.ref, propios);
    const suyo = frente_a !== null ? propios[frente_a]! : null;
    let estado: EstadoDeLaComparacion;
    if (lleva && !C) estado = "con_cafeina_no";
    else if (mismo) estado = "es_el_tuyo";
    else if (lleva) estado = "con_cafeina_segunda_mitad";
    else if (!p || !p.verificado || p.hidratos_g === null || noSeSabe) estado = "sin_cifras";
    else if (!suyo || suyo.hidratos_g === null) estado = "sin_comparar";
    else estado = p.hidratos_g >= suyo.hidratos_g ? "da_lo_mismo_o_mas" : "da_menos";
    for (const [tramo, kms] of item.km) {
      if (kms.size === 0) continue;
      carrera.push({
        tramo,
        km: [...kms].sort((a, b) => a - b),
        texto_oficial: item.ref.texto_oficial,
        producto: item.idx,
        certeza: item.ref.certeza,
        estado,
        frente_a,
        cuenta: sirveDeLaCarrera(item) && !!p && cabeEn(p.tipo, tramo),
      });
    }
  }

  const base = {
    productos,
    tambien_llevas,
    carrera,
    ...traza("TM", ...usados),
  };
  const cafeinaDe = (total_mg: number): CafeinaDeLasTomas => ({ aplica: C, motivo: cafe.motivo ?? null, desde_min: desdeCafe, desde_km: desdeKm, total_mg });
  const sinReparto = (estado: EstadoDeLasTomas): TomasDelPlan => ({ estado, ...base, previa: null, tramos: [], llevar: [], cafeina: cafeinaDe(0), avisos: AVISOS_DE_LAS_TOMAS.filter((a) => avisos.has(a)) });

  // 1. La puerta.
  if (T === null) return sinReparto("sin_tiempo");
  if (h.tipo !== "gramos") return sinReparto(h.tipo);
  if (ventanas.length === 0) return sinReparto("sin_tiempo");
  if (!ventanas.some((v) => usables.some((i) => cabeEn(propios[i]!.tipo, v.tramo)))) return sinReparto("sin_productos");

  // 4. El recorrido del tiempo, tramo a tramo (la cafeína y la rotación son de toda la carrera).
  const imin = TM.intervalo_min_min.valor;
  const hlargo = P.AV.hueco_largo_min.valor;
  const veces = new Map<number, number>();
  let cafeTotal = 0;
  let rotacion = 0;
  // D3: la toma previa. Solo a pie (no triatlón), con tiempo para ella y un gel suyo sin cafeína que quepa en el techo.
  const minPrevia = TM.toma_previa_min.valor;
  const vPrevia = !tri && minPrevia > 0 && T >= TM.toma_previa_desde_duracion_min.valor - EPS ? ventanas.find((v) => v.tramo === "carrera" && v.inicio <= EPS) : undefined;
  const gelPrevio = vPrevia
    ? usables.find((i) => propios[i]!.tipo === "gel" && cabeEn("gel", "carrera") && propios[i]!.cafeina_mg === 0 && propios[i]!.hidratos_g! <= (vPrevia.banda.max * (vPrevia.fin - vPrevia.inicio)) / 60 + EPS)
    : undefined;
  const previa: TomaPrevia | null = gelPrevio !== undefined ? { min_antes: minPrevia, producto: gelPrevio, g: propios[gelPrevio]!.hidratos_g!, cafeina_mg: 0 } : null;
  if (previa) {
    rotacion = 1;
    veces.set(previa.producto, 1);
  }
  const tramos: TramoConTomas[] = [];
  for (const v of ventanas) {
    const banda = v.banda;
    const r = Math.max(A_G_H, redondear(banda.min + TM.punto_de_la_banda.valor * (banda.max - banda.min), A_G_H));
    const dur = v.fin - v.inicio;
    const techo = (banda.max * dur) / 60;
    /** Lo que ya lleva al empezar la ventana: la toma previa, si es la suya. */
    const deLaPrevia = previa && v === vPrevia ? previa.g : 0;
    /** Y lo antes que puede ir la primera después de ella: el hueco mínimo y el techo de R1 desde −`min_antes`. */
    const minimoTrasPrevia = previa && v === vPrevia ? v.inicio - previa.min_antes + Math.max(imin, (previa.g * 60) / banda.max) : -Infinity;
    const puestos: Puesto[] = [];
    // Los puestos de agua de esta ventana, en minutos del total (solo la carrera a pie).
    const aguasDeLaVentana = v.tramo === "carrera" && (v.s_medio || v.plan) ? aguas.map((km) => ({ km, ts: minDe(v, km) })) : [];
    if (v.s_medio || v.plan) {
      for (const item of deLaCarrera) {
        if (!sirveDeLaCarrera(item) || !cabeEn(item.producto!.tipo, v.tramo)) continue;
        for (const km of item.km.get(v.tramo) ?? []) puestos.push({ item, km, ts: minDe(v, km), usado: false });
      }
      puestos.sort((a, b) => a.ts - b.ts || a.item.idx! - b.item.idx!);
    }
    /**
     * Un reparto de la ventana arrancando en `desde` con `W` minutos para llevar las
     * tomas propias al agua (null = sin acercarlas). Trabaja sobre COPIAS del estado de
     * toda la carrera: se prueban los arranques y los acercamientos (F1), y vale el que
     * pone más tomas junto al agua sin perder hidratos (la banda manda sobre el agua).
     */
    const intento = (W: number | null, desde: number) => {
      let cafeT = cafeTotal;
      let rot = rotacion;
      const vec = new Map(veces);
      const av = new Set<AvisoDeLasTomas>();
      for (const x of puestos) x.usado = false;
      /** La cafeína cabe en el minuto `t`: desde `desdeCafe`, hasta `hastaCafe` y dentro del tope de toda la carrera. */
      const cabeLaCafeina = (mg: number, t: number) => mg === 0 || (C && desdeCafe !== null && hastaCafe !== null && t >= desdeCafe - EPS && t <= hastaCafe + EPS && cafeT + mg <= tope);
      const tomas: Toma[] = [];
      let acumulado = deLaPrevia;
      let anterior: number | null = null;
      /** Lo antes que puede ir la siguiente: el hueco mínimo y el techo de R1 tras la anterior (o tras la previa). */
      let minimo = Math.max(desde, minimoTrasPrevia);
      let t = desde;
      /**
       * Dónde puede ir una toma propia decidida en `t` (lo que dejan el acercamiento, el hueco mínimo,
       * el techo, el hueco largo y, con cafeína, su ventana). Una con cafeína que cae tras `hastaCafe`
       * puede adelantarse hasta ella dentro del acercamiento; si no hay hueco (`lo > hi`), no cabe.
       */
      const margen = (mg: number) => {
        const conCafe = mg > 0 && desdeCafe !== null && hastaCafe !== null;
        const lo = Math.max(t - (W ?? 0), minimo, v.desde, conCafe ? desdeCafe! : -Infinity);
        const hi = Math.min(t + (W ?? 0), v.hasta, anterior === null ? Infinity : anterior + hlargo, conCafe ? hastaCafe! : Infinity);
        return { lo, hi };
      };
      /** ¿Cabe uno propio decidido en `t`? Sin cafeína, siempre; con ella, en su ventana (`margen`) y en el tope. */
      const cabeElPropio = (mg: number) => mg === 0 || (C && desdeCafe !== null && cafeT + mg <= tope && (() => { const m = margen(mg); return m.lo <= m.hi + EPS; })());
      while (t <= v.hasta + EPS) {
        // Candidato de puesto: el más cercano a ahora dentro de ±intervalo_min, nunca antes de `minimo`
        // ni más allá del hueco largo, dentro de la ventana. (El diseño dice [t, t + intervalo_min);
        // solo hacia delante, con el tope del hueco largo, casi nunca caía un puesto: trabajo B.)
        const delPuesto = puestos
          .filter(
            (x) =>
              !x.usado &&
              x.ts >= Math.max(t - imin, minimo) - EPS &&
              x.ts < t + imin - EPS &&
              x.ts <= v.hasta + EPS &&
              (anterior === null || x.ts - anterior <= hlargo + EPS) &&
              cabeLaCafeina(x.item.producto!.cafeina_mg!, x.ts),
          )
          .sort((a, b) => Math.abs(a.ts - t) - Math.abs(b.ts - t) || a.ts - b.ts)[0];
        // P13 (dueño, 29-nov): si la QUIERE y ya la PROBÓ (`C`), en la segunda mitad su gel con cafeína
        // va PRIMERO: antes que el del puesto y que el suyo sin cafeína, mientras quepa en el techo de
        // R1 y en el tope de toda la carrera (`cabeLaCafeina`; lo de antes de la salida es lo que deje).
        const conCafe = C
          ? usables.filter((i) => conCafeina(propios[i]!) && cabeEn(propios[i]!.tipo, v.tramo) && cabeElPropio(propios[i]!.cafeina_mg!) && acumulado + propios[i]!.hidratos_g! <= techo + EPS)
          : [];
        const cafePrimero = conCafe.length > 0 ? conCafe[rot % conCafe.length]! : null;
        const puesto = cafePrimero === null ? delPuesto : undefined;
        let idx: number;
        let cuando: number;
        if (puesto) {
          idx = puesto.item.idx!;
          cuando = puesto.ts;
        } else {
          // Uno propio: el de cafeína si va primero (P13); si no, los sin cafeína primero, en el orden en que los eligió.
          const elegibles = usables.filter((i) => cabeEn(propios[i]!.tipo, v.tramo) && cabeElPropio(propios[i]!.cafeina_mg!));
          elegibles.sort((a, b) => Number(conCafeina(propios[a]!)) - Number(conCafeina(propios[b]!)) || a - b);
          if (cafePrimero === null && elegibles.length === 0) {
            t += PASO_MIN;
            continue;
          }
          idx = cafePrimero ?? elegibles[rot % elegibles.length]!;
          cuando = t;
          // Al puesto de agua más cercano, si cae dentro de lo que dejan el hueco mínimo, el techo y el hueco largo.
          const mgP = propios[idx]!.cafeina_mg ?? 0;
          const { lo, hi } = margen(mgP);
          // Con cafeína y más tarde de `hastaCafe`, al menos hasta ella (luego, si hay, al agua).
          if (mgP > 0 && cuando > hi) cuando = hi;
          // Un puesto un poco fuera de lo permitido también vale: la toma va al borde, a ±junto_al_agua_min de él.
          const J = TM.junto_al_agua_min.valor;
          const agua =
            W !== null && lo <= hi + EPS
              ? aguasDeLaVentana
                  .filter((a) => a.ts >= lo - J - EPS && a.ts <= hi + J + EPS)
                  .map((a) => ({ a, en: entre(a.ts, lo, hi) }))
                  .sort((x, y) => Math.abs(x.en - x.a.ts) - Math.abs(y.en - y.a.ts) || Math.abs(x.en - t) - Math.abs(y.en - t))[0]
              : undefined;
          if (agua) cuando = agua.en;
        }
        const prod = productos[idx]!;
        const g = prod.hidratos_g!;
        const mg = prod.cafeina_mg ?? 0;
        // ¿Toca ya? Lo que se debe AHORA (en un puesto, la toma se mueve a su km, no el momento de decidir).
        const debe = (r * (t - v.inicio)) / 60 - acumulado;
        if (debe < g / 2 - EPS || acumulado + g > techo + EPS) {
          t += PASO_MIN;
          continue;
        }
        if (anterior !== null && cuando - anterior > hlargo + EPS) av.add("hueco_largo");
        const kmCrudo = puesto ? puesto.km : kmDe(v, cuando);
        const rel = cuando - v.inicio;
        // ¿Con agua? El puesto de agua a ±junto_al_agua_km o ±junto_al_agua_min (solo la carrera a pie).
        const conAgua =
          v.tramo === "carrera" && kmCrudo !== null
            ? (aguasDeLaVentana
                .filter((a) => Math.abs(a.km - kmCrudo) <= TM.junto_al_agua_km.valor + EPS || Math.abs(a.ts - cuando) <= TM.junto_al_agua_min.valor + EPS)
                .sort((a, b) => Math.abs(a.km - kmCrudo) - Math.abs(b.km - kmCrudo))[0] ?? null)
            : null;
        const enElAgua = !puesto && conAgua !== null && Math.abs(conAgua.ts - cuando) <= TM.junto_al_agua_min.valor + EPS;
        const enRango = kmCrudo !== null && v.plan ? v.plan.rango(kmCrudo) : null;
        const min = enRango
          ? { min: redondear(enRango.min, A_MIN), max: redondear(enRango.max, A_MIN) }
          : kmCrudo !== null && v.s_km
            ? { min: redondear((kmCrudo * v.s_km.min) / 60, A_MIN), max: redondear((kmCrudo * v.s_km.max) / 60, A_MIN) }
            : { min: redondear(rel, A_MIN), max: redondear(rel, A_MIN) };
        tomas.push({
          min,
          km: puesto ? puesto.km : enElAgua ? conAgua!.km : v.tramo === "bici" || kmCrudo === null ? null : redondear(kmCrudo, A_KM),
          km_publicado: puesto ? kmPublicado(puesto.km) : enElAgua ? kmPublicado(conAgua!.km) : null,
          tramo: v.tramo,
          producto: idx,
          de: puesto ? "carrera" : "propio",
          g,
          cafeina_mg: mg,
          ...(v.tramo === "carrera" && aguas.length > 0 ? { agua: conAgua ? { km: conAgua.km, km_publicado: kmPublicado(conAgua.km) } : null } : {}),
        });
        acumulado += g;
        cafeT += mg;
        if (puesto) puesto.usado = true;
        else {
          rot += 1;
          vec.set(idx, (vec.get(idx) ?? 0) + 1);
        }
        // El hueco siguiente: al ritmo objetivo, entre el mínimo y el largo, y nunca por encima del máximo de la banda.
        const hueco = Math.max(entre((g * 60) / r, imin, hlargo), (g * 60) / banda.max);
        anterior = cuando;
        minimo = cuando + Math.max(imin, (g * 60) / banda.max);
        t = cuando + hueco;
      }
      return { tomas, acumulado, cafeT, rot, vec, av };
    };
    // F1: acercar al agua y retrasar la primera toma no pueden costar hidratos. Frente al reparto de siempre
    // (arranque en `desde`, sin acercar), vale el que pone más tomas junto al agua con los mismos gramos o más;
    // a igualdad, el arranque más temprano y el acercamiento mayor.
    const W0 = TM.acercar_al_agua_min.valor;
    const sinAcercar = intento(null, v.desde);
    let elegido = sinAcercar;
    if (aguasDeLaVentana.length > 0) {
      const junto = (x: ReturnType<typeof intento>) => x.tomas.filter((m) => !!m.agua).length;
      let mejor: ReturnType<typeof intento> | null = null;
      for (let s = v.desde; s <= v.desde_max + EPS; s += PASO_MIN) {
        for (const W of [W0, Math.round(W0 / 2), null]) {
          const otro = intento(W, s);
          if (otro.acumulado < sinAcercar.acumulado - EPS) continue;
          if (!mejor || junto(otro) > junto(mejor)) mejor = otro;
        }
      }
      if (mejor) elegido = mejor;
    }
    // Los puestos de la carrera usados son los del reparto elegido.
    const usadosDelElegido = new Set(elegido.tomas.filter((x) => x.de === "carrera").map((x) => x.km));
    for (const x of puestos) x.usado = usadosDelElegido.has(x.km);
    const { tomas, acumulado } = elegido;
    cafeTotal = elegido.cafeT;
    rotacion = elegido.rot;
    veces.clear();
    for (const [k, n] of elegido.vec) veces.set(k, n);
    for (const a of elegido.av) avisos.add(a);
    const conseguido_g_h = Math.round((acumulado * 60) / dur);
    if (conseguido_g_h < banda.min) avisos.add("no_llega");
    tramos.push({
      tramo: v.tramo,
      banda_g_h: banda,
      ritmo_objetivo_g_h: r,
      objetivo_g: { min: redondear((banda.min * dur) / 60, A_G), max: redondear((banda.max * dur) / 60, A_G) },
      conseguido_g_h,
      tomas,
    });
  }

  const llevar = [...veces.entries()].sort(([a], [b]) => a - b).map(([producto, n]) => ({ producto, unidades: n + TM.reserva_unidades.valor }));
  return {
    estado: "plan",
    ...base,
    previa,
    tramos,
    llevar,
    cafeina: cafeinaDe(cafeTotal),
    avisos: AVISOS_DE_LAS_TOMAS.filter((a) => avisos.has(a)),
  };
}

/* ── Lo que sale de las tomas hacia otros sitios ─────────────────────────── */

/**
 * P3 + P4: la cafeína de antes de la salida (R11) se queda, con lo que deja
 * el tope de toda la carrera después de las tomas. 0 = no queda nada.
 */
export function cafeinaConLasTomas(c: Cafeina, t: Pick<TomasDelPlan, "cafeina">, propios: readonly ProductoDelPlan[] = []): Cafeina {
  const queda = c.aplica ? Math.max(0, c.mg_max_toma - t.cafeina.total_mg) : 0;
  // D5 (6-dic): si lo que queda no llega ni al producto con cafeína más pequeño que lleva, nada antes de la salida.
  const conCafeina = propios.map((p) => p.cafeina_mg ?? 0).filter((mg) => mg > 0);
  const menor = conCafeina.length > 0 ? Math.min(...conCafeina) : 0;
  return { ...c, antes_mg_max: queda < menor ? 0 : queda };
}

/** Cuántas tomas hay en total (con la de antes de la salida). */
export const numeroDeTomas = (t: Pick<TomasDelPlan, "tramos" | "previa"> | null | undefined): number => (t?.previa ? 1 : 0) + (t?.tramos ?? []).reduce((n, x) => n + x.tomas.length, 0);

/**
 * Las marcas que puede nombrar un texto del chat o del entrenador
 * (`ContextoDelValidador.marcasPermitidas`, NUTRICION-TOMAS §7): solo las que
 * están en los datos de este informe (los productos suyos y los de la carrera).
 */
export function marcasDeLasTomas(t: Pick<TomasDelPlan, "productos"> | null | undefined): string[] {
  const fuera = new Set<string>();
  for (const p of t?.productos ?? []) if (p.marca && p.marca.trim()) fuera.add(p.marca.trim());
  return [...fuera].sort((a, b) => a.localeCompare(b, "es"));
}

/**
 * Lo que ve la IA de las tomas (§6): sin nombres (ni el producto ni el sabor), ni marcas, ni la entrada
 * libre, ni los textos oficiales ni las fuentes. Quedan las cifras (tipo,
 * gramos y cafeína por unidad), el estado, los avisos y la cafeína.
 */
export function tomasParaLaIA(t: TomasDelPlan): TomasDelPlan {
  return {
    ...t,
    productos: t.productos.map((p) => ({ ...p, producto_id: null, marca: null, nombre: null, producto: null, sabor: null, fuente_url: null })),
    carrera: t.carrera.map((c) => ({ ...c, texto_oficial: "" })),
  };
}

/**
 * Lo MATERIAL de las tomas para la D-7 (§8, `cambioMaterial`): cuántas tomas
 * de cada producto, lo que se lleva, la cafeína, si llega a la banda y lo que
 * da la carrera (producto y certeza). Los minutos NO (los mueve la previsión).
 * Los productos van por su clave, no por su índice (un orden distinto no es un cambio).
 */
export function resumenMaterialDeLasTomas(t: TomasDelPlan | null | undefined) {
  if (!t) return null;
  const clave = (i: number | null) => {
    if (i === null) return null;
    const p = t.productos[i];
    if (!p) return null;
    return p.producto_id ? `id:${p.producto_id.toLowerCase()}` : `libre:${p.tipo}:${p.hidratos_g}:${p.cafeina_mg}`;
  };
  const porProducto = new Map<string, number>();
  for (const x of t.tramos) for (const m of x.tomas) porProducto.set(`${x.tramo}|${clave(m.producto)}`, (porProducto.get(`${x.tramo}|${clave(m.producto)}`) ?? 0) + 1);
  if (t.previa) porProducto.set(`previa|${clave(t.previa.producto)}`, 1);
  return {
    estado: t.estado,
    tomas: [...porProducto.entries()].sort(([a], [b]) => a.localeCompare(b)),
    llevar: t.llevar.map((l) => [clave(l.producto), l.unidades] as const).sort(([a], [b]) => String(a).localeCompare(String(b))),
    cafeina: { aplica: t.cafeina.aplica, total_mg: t.cafeina.total_mg },
    no_llega: t.avisos.includes("no_llega"),
    carrera: t.carrera.map((c) => [c.tramo, c.texto_oficial, clave(c.producto), c.certeza] as const).sort((a, b) => a.join("|").localeCompare(b.join("|"))),
  };
}
