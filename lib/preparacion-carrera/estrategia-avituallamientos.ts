/**
 * ORIGINAL desde el motor único (D9: nace en entrenos-online); `entrenos-atleta/
 * lib/preparacion-carrera/estrategia-avituallamientos.ts` es su ESPEJO idéntico
 * (`npm run espejo:check` del atleta).
 *
 * LA ESTRATEGIA DE AVITUALLAMIENTOS (regla «AV»): cruza los puntos que publica
 * la organización (`carreras_catalogo.avituallamientos`, el km tal cual lo
 * escriben: «5, 10, 15 y meta», «cada 2,5 km») con la banda de hidratos de R1
 * y el tiempo previsto: cuántos minutos hay de un puesto al siguiente, cuántos
 * gramos tocan en ese hueco y qué hueco es el más largo (brief de hidratación
 * §10.e.9: «cruzar avituallamientos con WBGT previsto y señalar tramos largos
 * sin puesto» — logística, no fisiología). La bebida, siempre «según la sed».
 *
 * Y LA TABLA POR KM de lo que da cada puesto (`tablaDeAvituallamientos`, la de
 * la guía): la guarda el motor en `cifras.avituallamientos` para los dos
 * alcances (en el genérico no hay plan personal del que sacarla).
 *
 * `ritmoDeLosTramos` (km ↔ minuto por tramo) y `kmDeLosPuntos` (los km de cada
 * punto publicado, con «desde el 23 (mismos puestos)» desplegado) los usa también
 * `tomas.ts`. `recuentoDePuestos` cuenta por TIPO (juicio de calidad 29-nov: «12
 * puestos con agua» eran 9 de agua y 3 de geles): lo usan los marcadores y los textos.
 * QUÉ ES UN PUESTO DE AGUA lo dice `daAgua` y nadie más (6-dic: las tomas miraban solo
 * «agua» y el recuento contaba también la isotónica): lo piden el recuento,
 * `kmDeLosPuntos` y las tomas de `tomas.ts`.
 *
 * Puro. Lo llaman `informe.ts` y `motor/preparar.ts` (la guía solo pinta la
 * tabla que ya trae la estructura); las pruebas, `plan.test.ts` y
 * `guia-carrera.test.ts`.
 */

import type { Avituallamientos, Recorrido } from "./modelo";
import { tiempoEnElKm, type PlanDeRitmo } from "./plan-de-ritmo";
import {
  ES_TRIATLON,
  distanciaDelMotor,
  type EntradaDeLasReglas,
  type HidratosEnCarrera,
  type Parametros,
  type Rango,
  type RitmoDeCarrera,
  type Traza,
} from "./reglas";

export type TramoConPuestos = "bici" | "carrera";

export interface PuestoDelPlan {
  km: number;
  da: string[];
  /** Da algo con hidratos (gel, barrita, isotónica, fruta…). */
  con_hidratos: boolean;
  /** Desde el puesto anterior (o la salida del tramo). */
  hueco_km: number;
  hueco_min: Rango | null;
  /** Hidratos que tocan en ese hueco, en gramos (banda × horas). */
  hueco_g: Rango | null;
}

export interface PuestosDelTramo {
  tramo: TramoConPuestos;
  /** Los km tal como los publicó la organización. */
  textos: string[];
  puestos: PuestoDelPlan[];
  hueco_mas_largo: { desde_km: number; hasta_km: number; min: Rango | null } | null;
  /** Cuántos puestos dan cada cosa (las versiones de antes no lo traen). */
  recuento?: RecuentoDePuestos;
}

/**
 * Los puestos POR TIPO: `agua`, los que dan agua o isotónica; `geles`, los que
 * dan geles; `solido`, los que dan algo sólido (fruta, barritas…). Un puesto
 * puede contar en varios. `total`, los km distintos con algo.
 */
export interface RecuentoDePuestos {
  agua: number;
  geles: number;
  solido: number;
  total: number;
  /** Los km de cada tipo, ordenados. */
  km_agua: number[];
  km_geles: number[];
  km_solido: number[];
}

/** ¿Es un puesto de AGUA? Da agua o isotónica (`claseDe`). El único criterio: lo piden el recuento, `kmDeLosPuntos` y las tomas. */
export function daAgua(da: readonly string[]): boolean {
  return da.some((x) => esDeAgua(claseDe(x)));
}

const esDeAgua = (k: ClaseDeAvituallamiento) => k === "agua" || k === "isotonica";

export function recuentoDePuestos(puestos: ReadonlyArray<{ km: number; da: readonly string[] }>): RecuentoDePuestos {
  const de = (c: (k: ClaseDeAvituallamiento) => boolean) => puestos.filter((p) => p.da.some((x) => c(claseDe(x)))).map((p) => p.km).sort((a, b) => a - b);
  const km_agua = de(esDeAgua);
  const km_geles = de((k) => k === "gel");
  const km_solido = de((k) => k === "solido");
  return { agua: km_agua.length, geles: km_geles.length, solido: km_solido.length, total: puestos.length, km_agua, km_geles, km_solido };
}

export interface EstrategiaDeAvituallamientos extends Traza {
  /** ¿Publicó la organización los km? Si no, solo los productos. */
  publicados: boolean;
  tramos: PuestosDelTramo[];
  /** Llevar hidratos propios: ningún puesto los da, o hay un hueco más largo que `AV.hueco_largo_min`. */
  llevar_propio: boolean;
  /** POR QUÉ hay que llevarlos (la causa real, para el texto). Las versiones de antes no lo traen. */
  llevar_propio_por?: "sin_puestos" | "sin_hidratos" | "hueco_largo" | null;
  productos: Record<string, string | null> | null;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const CON_HIDRATOS = ["gel", "barrit", "isoton", "fruta", "platan", "naranja", "dulce", "gominola", "cola", "bebida energetica", "energy", "sport drink"];

export function daHidratos(da: readonly string[]): boolean {
  return da.some((x) => CON_HIDRATOS.some((c) => sinTildes(x).includes(c)));
}

/**
 * Los km de un texto publicado, ordenados y sin repetir, dentro de la
 * distancia del tramo. «cada N km» se despliega. La meta no es un puesto.
 * `null` si el texto no da ningún km legible.
 */
export function kmDelTexto(texto: string, distanciaKm: number | null): number[] | null {
  const t = sinTildes(texto);
  const fuera = new Set<number>();
  const cada = /cada\s+(\d+(?:[.,]\d+)?)\s*(?:km|kilometros)/.exec(t);
  if (cada && distanciaKm) {
    const paso = Number(cada[1]!.replace(",", "."));
    if (paso > 0) for (let k = paso; k < distanciaKm - 0.05; k += paso) fuera.add(Math.round(k * 10) / 10);
  }
  // Sin retroceder a medio número: «10:00» no da un «1», ni «7,5» un «7».
  for (const m of t.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?)(?![\d.,]*\d)(?!\s*(?:h\b|:|min\b|%))/g)) {
    const i = m.index ?? 0;
    if (i > 0 && t[i - 1] === ":") continue;
    const n = Number(m[1]!.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) continue;
    if (cada && m[1] === cada[1]) continue;
    if (distanciaKm !== null && n >= distanciaKm) continue;
    fuera.add(Math.round(n * 10) / 10);
  }
  if (fuera.size === 0) return null;
  return [...fuera].sort((a, b) => a - b);
}

/** «desde el 23», «a partir del km 23»: el primer km de lo que se da en todos los puestos desde ahí. */
const DESDE = /\b(?:desde|a partir)(?: del?| el)?(?: km| kilometro)?\s*(\d+(?:[.,]\d+)?)/;

/**
 * Los km de CADA punto publicado de un tramo, en el orden de `puntos`. Un punto
 * «desde el 23 (mismos puestos)» se despliega a los km de los puestos de AGUA del
 * tramo (o, sin ellos, de los otros puntos) desde el 23 (QA 29-nov, Valencia: el
 * plátano salía solo en el km 23). Si no hay otros, se queda en el 23.
 */
export function kmDeLosPuntos(puntos: ReadonlyArray<{ km: string; da?: readonly string[] }>, distanciaKm: number | null): number[][] {
  const base = puntos.map((x) => kmDelTexto(x.km, distanciaKm) ?? []);
  const sinDesde = base.filter((_, i) => !DESDE.test(sinTildes(puntos[i]!.km)));
  const deAgua = base.filter((_, i) => !DESDE.test(sinTildes(puntos[i]!.km)) && daAgua(puntos[i]!.da ?? []));
  const fijos = [...new Set((deAgua.length > 0 ? deAgua : sinDesde).flat())];
  return puntos.map((x, i) => {
    const m = DESDE.exec(sinTildes(x.km));
    if (!m) return base[i]!;
    const desde = Number(m[1]!.replace(",", "."));
    const siguientes = fijos.filter((k) => k >= desde - 1e-9).sort((a, b) => a - b);
    return siguientes.length > 0 ? siguientes : base[i]!;
  });
}

/** Lo que se sabe de un tramo para pasar de km a minuto: su distancia, el ritmo previsto y la banda de R1. */
export interface RitmoDelTramo {
  km: number | null;
  /** Segundos por km previstos: rango. */
  s_km: Rango | null;
  g_h: Rango | null;
}

/**
 * El km ↔ minuto de cada tramo (el único lector de los km y del reparto del
 * triatlón): lo usan los puestos (aquí) y las tomas (`tomas.ts`).
 */
export function ritmoDeLosTramos(e: EntradaDeLasReglas, T: number | null, h: HidratosEnCarrera, ritmo: RitmoDeCarrera, P: Parametros): Record<TramoConPuestos, RitmoDelTramo> {
  const d = distanciaDelMotor(e.distancia);
  const tri = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  const kmCarrera = e.metros.carrera ? e.metros.carrera / 1000 : ritmo.tramos.at(-1)?.hasta_km ?? null;
  const kmBici = e.metros.bici ? e.metros.bici / 1000 : null;
  if (!tri) {
    const s_km = ritmo.tramos[0]?.s_km
      ? { min: ritmo.tramos[0].s_km.rapido, max: ritmo.tramos[0].s_km.lento }
      : T !== null && kmCarrera
        ? { min: (T * 60) / kmCarrera, max: (T * 60) / kmCarrera }
        : null;
    return { carrera: { km: kmCarrera, s_km, g_h: h.g_h }, bici: { km: null, s_km: null, g_h: null } };
  }
  const reparto = d && d !== "5k" && d !== "10k" && d !== "half_marathon" && d !== "marathon" ? P.duracion.reparto_triatlon.valor[d] : null;
  const s = (frac: number | undefined, km: number | null): Rango | null =>
    T !== null && frac && km ? { min: (T * 60 * frac) / km, max: (T * 60 * frac) / km } : null;
  return {
    bici: { km: kmBici, s_km: s(reparto?.bici, kmBici), g_h: h.por_tramo?.bici ?? h.g_h },
    carrera: { km: kmCarrera, s_km: s(reparto?.carrera, kmCarrera), g_h: h.por_tramo?.carrera ?? h.g_h },
  };
}

export function estrategiaDeAvituallamientos(
  e: EntradaDeLasReglas,
  T: number | null,
  h: HidratosEnCarrera,
  ritmo: RitmoDeCarrera,
  P: Parametros,
  productos: Record<string, string | null> | null,
  /** El plan de ritmo (la carrera a pie): los minutos entre puestos salen de él. */
  deRitmo: PlanDeRitmo | null = null,
): EstrategiaDeAvituallamientos {
  const plan = ritmoDeLosTramos(e, T, h, ritmo, P);
  const conPlan = deRitmo?.aplica && deRitmo.tramos.length > 0 && deRitmo.objetivo_s ? deRitmo : null;
  /** Los minutos de un hueco de `desde` a `hasta` km: del plan de ritmo (la carrera a pie) o a ritmo parejo. */
  const minutos = (tramo: TramoConPuestos, s_km: Rango | null, desde: number, hasta: number): Rango | null => {
    if (tramo === "carrera" && conPlan) {
      const t = ((tiempoEnElKm(conPlan, hasta) ?? 0) - (tiempoEnElKm(conPlan, desde) ?? 0)) / 60;
      const f = conPlan.banda_s / conPlan.objetivo_s!;
      return { min: Math.round(t * (1 - f)), max: Math.round(t * (1 + f)) };
    }
    return s_km ? { min: Math.round(((hasta - desde) * s_km.min) / 60), max: Math.round(((hasta - desde) * s_km.max) / 60) } : null;
  };
  const tramos: PuestosDelTramo[] = [];
  for (const tramo of ["bici", "carrera"] as const) {
    const t = plan[tramo];
    const suyos = e.puntos.filter((x) => (x.tramo ?? "carrera") === tramo);
    if (suyos.length === 0) continue;
    const porKm = new Map<number, Set<string>>();
    const kmsDe = kmDeLosPuntos(suyos, t.km);
    for (const [i, x] of suyos.entries()) {
      for (const k of kmsDe[i]!) {
        const s = porKm.get(k) ?? new Set<string>();
        for (const cosa of x.da) s.add(cosa);
        porKm.set(k, s);
      }
    }
    const kms = [...porKm.keys()].sort((a, b) => a - b);
    let anterior = 0;
    let mayor: PuestosDelTramo["hueco_mas_largo"] = null;
    const puestos: PuestoDelPlan[] = kms.map((km) => {
      const hueco_km = Math.round((km - anterior) * 10) / 10;
      const hueco_min = minutos(tramo, t.s_km, anterior, km);
      const hueco_g = hueco_min && t.g_h && h.tipo === "gramos" ? { min: Math.round((t.g_h.min * hueco_min.min) / 60 / 5) * 5, max: Math.round((t.g_h.max * hueco_min.max) / 60 / 5) * 5 } : null;
      if (!mayor || hueco_km > mayor.hasta_km - mayor.desde_km) mayor = { desde_km: anterior, hasta_km: km, min: hueco_min };
      anterior = km;
      const da = [...(porKm.get(km) ?? [])];
      return { km, da, con_hidratos: daHidratos(da), hueco_km, hueco_min, hueco_g };
    });
    // El último hueco, hasta la meta del tramo.
    if (t.km && kms.length > 0 && t.km - anterior > 0) {
      const hueco_km = t.km - anterior;
      const min = minutos(tramo, t.s_km, anterior, anterior + hueco_km);
      const m = mayor as PuestosDelTramo["hueco_mas_largo"];
      if (!m || hueco_km > m.hasta_km - m.desde_km) mayor = { desde_km: anterior, hasta_km: Math.round(t.km * 10) / 10, min };
    }
    tramos.push({ tramo, textos: suyos.map((x) => x.km), puestos, hueco_mas_largo: puestos.length > 0 ? mayor : null, recuento: recuentoDePuestos(puestos) });
  }
  const conPuestos = tramos.filter((t) => t.puestos.length > 0);
  const largo = P.AV.hueco_largo_min.valor;
  const llevar_propio_por: EstrategiaDeAvituallamientos["llevar_propio_por"] =
    h.tipo !== "gramos"
      ? null
      : conPuestos.length === 0
        ? "sin_puestos"
        : conPuestos.some((t) => !t.puestos.some((x) => x.con_hidratos))
          ? "sin_hidratos"
          : conPuestos.some((t) => (t.hueco_mas_largo?.min?.max ?? 0) > largo)
            ? "hueco_largo"
            : null;
  return {
    publicados: conPuestos.length > 0,
    tramos,
    llevar_propio: llevar_propio_por !== null,
    llevar_propio_por,
    productos,
    regla: "AV",
    grado: P.AV.hueco_largo_min.grado,
    propuesta: true,
  };
}

/* ── La tabla por km (lo que da cada puesto; la pinta la guía) ───────────── */

export type ClaseDeAvituallamiento = "agua" | "isotonica" | "gel" | "solido" | "otro";

export interface PuestoDeLaGuia {
  km: number;
  da: string[];
  clases: ClaseDeAvituallamiento[];
  hueco_km: number;
}

export interface TramoDeAvituallamientos {
  tramo: "bici" | "carrera";
  puestos: PuestoDeLaGuia[];
  /** Lo que publica la organización sin km legible («meta», «cada puesto»). */
  sin_km: Array<{ texto: string; da: string[] }>;
  distancia_km: number | null;
  /** Cuántos puestos de cada tipo (para «9 de agua, 3 de geles»; las versiones de antes no lo traen). */
  recuento?: RecuentoDePuestos;
}

/**
 * Los puestos de AGUA de la tabla (los que dan agua o isotónica), lo que cuentan las
 * portadas de la guía y del A4 (juicio de calidad 29-nov: «12 avituallamientos» eran
 * 9 de agua y 3 de geles). Del `recuento`; una versión de antes, por las clases.
 */
export function puestosDeAguaDe(tramos: ReadonlyArray<Pick<TramoDeAvituallamientos, "puestos" | "recuento">>): number {
  return tramos.reduce((n, t) => n + (t.recuento?.agua ?? t.puestos.filter((p) => p.clases.includes("agua") || p.clases.includes("isotonica")).length), 0);
}

/** Qué clase de cosa da un puesto (para los iconos de la tabla). */
export function claseDe(cosa: string): ClaseDeAvituallamiento {
  const t = sinTildes(cosa);
  if (/gel/.test(t)) return "gel";
  if (/isoton|bebida|sport|electrolit/.test(t)) return "isotonica";
  if (/agua/.test(t)) return "agua";
  if (/barrit|fruta|platan|naranja|orejon|frutos secos|dulce|gominola|sandia|solid/.test(t)) return "solido";
  return "otro";
}

const ORDEN_DE_CLASE: ClaseDeAvituallamiento[] = ["agua", "isotonica", "gel", "solido", "otro"];

/**
 * La tabla por km de una carrera, a partir de los tramos con puestos de la
 * estrategia (`plan.avituallamientos.tramos`): las clases de cada puesto y lo
 * publicado sin km. `distanciaKm`: la de la carrera a pie si el recorrido no la trae.
 */
export function tablaDeAvituallamientos(
  c: { avituallamientos: Avituallamientos | null; recorrido: Recorrido },
  tramos: ReadonlyArray<{ tramo: TramoConPuestos; puestos: ReadonlyArray<{ km: number; da: string[]; hueco_km: number }> }>,
  distanciaKm: number | null,
): TramoDeAvituallamientos[] {
  const puntos = c.avituallamientos?.puntos ?? [];
  return tramos.map((t) => {
    const puestos: PuestoDeLaGuia[] = t.puestos.map((p) => ({
      km: p.km,
      da: p.da,
      clases: [...new Set(p.da.map(claseDe))].sort((a, b) => ORDEN_DE_CLASE.indexOf(a) - ORDEN_DE_CLASE.indexOf(b)),
      hueco_km: p.hueco_km,
    }));
    const sin_km = puntos.filter((x) => (x.tramo ?? "carrera") === t.tramo && !/\d/.test(x.km)).map((x) => ({ texto: x.km, da: x.da ?? [] }));
    const tramoM = t.tramo === "bici" ? (c.recorrido.bici?.distancia_m ?? null) : (c.recorrido.carrera?.distancia_m ?? null);
    return { tramo: t.tramo, puestos, sin_km, distancia_km: tramoM ? tramoM / 1000 : t.tramo === "carrera" ? distanciaKm : null, recuento: recuentoDePuestos(puestos) };
  });
}
