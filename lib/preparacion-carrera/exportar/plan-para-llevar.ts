/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/exportar/plan-para-llevar.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta). Un cambio en un lado se lleva al
 * otro en el mismo paso.
 *
 * LO QUE SE LLEVA ENCIMA el día de la carrera (PROPUESTA-MEJORAS-2026-11-30 A1, A2 y
 * A5): de la versión ENTREGADA de un informe personal, lo poco que cabe en una pulsera,
 * en la pantalla de bloqueo y en el reloj. Nada se calcula de nuevo ni se inventa:
 *   · los PASOS son los de `cifras.plan.pasos` (km, tiempo en rango y hora del día
 *     desde SU salida), tal cual los aprobó el entrenador;
 *   · el RITMO por tramo es el del PLAN DE RITMO (`cifras.plan.ritmo_por_tramos`, regla
 *     RD: la meta repartida por desnivel y viento, la misma gráfica del informe), con la
 *     banda de la meta en proporción; en una versión de antes de pc-reglas-1.3, el ritmo
 *     parejo de R7 (`cifras.plan.ritmo.tiempo_s` entre la distancia);
 *   · las TOMAS son las de `cifras.plan.tomas` (km, producto, g, cafeína, agua) y los
 *     PUESTOS, los de `cifras.avituallamientos` (lo que da cada uno, por clases); la
 *     toma de ANTES DE LA SALIDA (`tomas.previa`, D3 6-dic), aparte (`previa`): va antes
 *     del km 0 y cada formato la pone a su manera («−0:10»);
 *   · la MAÑANA (4-dic) es la de `manana.ts`: el día D de la versión, el camino a pie
 *     del hotel ya medido y el margen de cajón de SUS parámetros.
 * Sin `cifras.plan` (una versión sin aprobar no llega aquí: la fila solo trae lo
 * entregado), null: no hay nada que llevar.
 *
 * Puro y serializable (pasa del servidor al botón del cliente). Lo llaman los botones
 * «Para llevar» (Nexo: `components/preparacion-carrera/para-llevar.tsx`; el entrenador:
 * `components/competiciones/exportar-lo-entregado.tsx`); lo pintan `pulsera.ts`,
 * `fondo.ts` y `reloj.ts`. Test al lado.
 */
import type { TramoDeAvituallamientos } from "../estrategia-avituallamientos";
import { mananaDelInforme, type Manana } from "../manana";
import type { CifrasDelInforme, EntradasDelInforme } from "../modelo";
import { fmtKm, fmtMinutos, nombreDelProducto } from "../pintar-tomas";
import type { Rango } from "../reglas";
import type { TipoDeTramo, VientoDelTramo } from "../plan-de-ritmo";

/** Un tiempo o un ritmo en rango (s; `rapido` ≤ `lento`). */
export interface RangoRapidoLento {
  rapido: number;
  lento: number;
}

export interface PasoParaLlevar {
  km: number;
  tipo: "km" | "media" | "meta";
  /** Tiempo de carrera al pasar (s). */
  tiempo_s: RangoRapidoLento;
  /** La hora del día al pasar («HH:MM»), o null. */
  hora: { desde: string; hasta: string } | null;
}

export interface TramoDeRitmoParaLlevar {
  desde_km: number;
  hasta_km: number;
  /** «parejo» = sin perfil: un solo tramo al ritmo medio de R7. */
  tipo: TipoDeTramo | "parejo";
  /** Cómo pega el viento en el tramo (el plan de ritmo con previsión); null sin previsión. */
  viento?: VientoDelTramo | null;
  /** s/km. */
  s_km: RangoRapidoLento;
}

export interface ProductoParaLlevar {
  /** «A», «B»…: la letra con la que va en la pulsera. */
  letra: string;
  nombre: string;
  /** Hidratos y cafeína de una unidad (null = no se sabe). */
  g: number | null;
  cafeina_mg: number | null;
}

export interface TomaParaLlevar {
  tramo: "bici" | "carrera";
  /** El km (en un puesto, el publicado), o null en la bici con lo propio (va por minutos). */
  km: number | null;
  /** «16,2» o «5,5»; null sin km. */
  km_texto: string | null;
  /** Minutos desde el inicio de su tramo (rango). */
  min: Rango;
  letra: string;
  g: number;
  cafeina_mg: number;
  de: "propio" | "carrera";
  /** Con un puesto de agua cerca (true), lejos (false) o no se sabe (null). */
  agua: boolean | null;
}

/** La toma de antes de la salida (`TomasDelPlan.previa`): `min_antes` min antes, con agua que lleve. */
export interface PreviaParaLlevar {
  min_antes: number;
  letra: string;
  g: number;
  cafeina_mg: number;
}

export interface PuestoParaLlevar {
  km: number;
  /** Lo que da, corto y sin repetir: «agua», «isotónica», «gel», «sólido». */
  da: Array<"agua" | "isotonica" | "gel" | "solido">;
  /** ¿Va una toma suya en este puesto? */
  con_toma: boolean;
}

export interface PlanParaLlevar {
  carrera: {
    nombre: string;
    /** Para el nombre del fichero y del entreno: «Valencia Trinidad Alfonso Maratón» → «valencia-trinidad-alfonso-maraton». */
    clave: string;
    fecha: string | null;
    /** La distancia del recorrido a pie (km), o null. */
    distancia_km: number | null;
  };
  triatlon: boolean;
  salida: { hora: string | null; oleada: number | null };
  /** Tiempo previsto de la carrera (R7), o null sin ritmo. */
  tiempo_s: RangoRapidoLento | null;
  pasos: PasoParaLlevar[];
  /** Cubren de 0 a `distancia_km` (vacío sin ritmo o sin distancia). */
  tramos: TramoDeRitmoParaLlevar[];
  /** ¿Salen del plan de ritmo (RD: desnivel y viento) o son el ritmo parejo? */
  por_tramos: boolean;
  productos: ProductoParaLlevar[];
  tomas: TomaParaLlevar[];
  /** La toma de antes de la salida, o null. Ausente en lo hecho antes del 6-dic. */
  previa?: PreviaParaLlevar | null;
  puestos: PuestoParaLlevar[];
  /** La mañana de la carrera (`manana.ts`: despertarse → … → salida), o null sin día D. Ausente en lo hecho antes del 4-dic. */
  manana?: Manana | null;
}

/** Lo que hace falta de la fila (la de Nexo, o la del expediente: la misma tras entregar). */
export interface FilaParaLlevar {
  fecha_carrera: string | null;
  entradas: (Pick<EntradasDelInforme, "carrera"> & Partial<Pick<EntradasDelInforme, "entorno" | "parametros">>) | null | undefined;
  cifras: Pick<CifrasDelInforme, "plan" | "avituallamientos" | "dia_d"> | null | undefined;
}

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** «Valencia Trinidad Alfonso Maratón» → «valencia-trinidad-alfonso-maraton». */
export function claveDeFichero(nombre: string): string {
  const c = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return c || "carrera";
}

const CLASES = ["agua", "isotonica", "gel", "solido"] as const;
const redondeo = (x: number) => Math.round(x * 1000) / 1000;

export function planParaLlevar(fila: FilaParaLlevar): PlanParaLlevar | null {
  const plan = fila.cifras?.plan;
  if (!plan) return null;
  const carrera = fila.entradas?.carrera;
  const nombre = carrera?.nombre?.trim() || "Carrera";
  const av = (fila.cifras?.avituallamientos ?? []) as TramoDeAvituallamientos[];
  const aPie = av.find((t) => t.tramo === "carrera") ?? null;

  const ritmo = plan.ritmo;
  const tiempo = ritmo?.aplica && ritmo.tiempo_s ? { rapido: ritmo.tiempo_s.rapido, lento: ritmo.tiempo_s.lento } : null;
  const pasos: PasoParaLlevar[] = (plan.pasos ?? []).map((p) => ({ km: p.km, tipo: p.tipo, tiempo_s: { ...p.tiempo_s }, hora: p.hora ? { ...p.hora } : null }));
  const distancia = aPie?.distancia_km ?? ritmo?.tramos?.at(-1)?.hasta_km ?? pasos.at(-1)?.km ?? null;

  // El ritmo por tramo: el del plan de ritmo (el mismo que pinta el informe) o, sin él, el parejo.
  const rd = plan.ritmo_por_tramos;
  let tramos: TramoDeRitmoParaLlevar[] = [];
  let porTramos = false;
  if (!plan.triatlon && tiempo && distancia && distancia > 0) {
    if (rd?.aplica && rd.tramos.length > 0 && rd.objetivo_s) {
      const f = rd.banda_s / rd.objetivo_s;
      tramos = rd.tramos.map((t) => ({ desde_km: t.desde_km, hasta_km: t.hasta_km, tipo: t.tipo, viento: t.viento, s_km: { rapido: Math.round(t.s_km * (1 - f)), lento: Math.round(t.s_km * (1 + f)) } }));
      porTramos = true;
    } else {
      tramos = [{ desde_km: 0, hasta_km: distancia, tipo: "parejo", s_km: { rapido: Math.round(tiempo.rapido / distancia), lento: Math.round(tiempo.lento / distancia) } }];
    }
  }

  // Los productos de las tomas, con su letra por orden de aparición (la de antes de la salida, la primera).
  const t = plan.tomas;
  const todas = (t?.tramos ?? []).flatMap((x) => x.tomas);
  const letraDe = new Map<number, string>();
  const productos: ProductoParaLlevar[] = [];
  for (const i of [...(t?.previa ? [t.previa.producto] : []), ...todas.map((m) => m.producto)]) {
    if (letraDe.has(i)) continue;
    const p = t!.productos[i];
    const letra = LETRAS[productos.length] ?? String(productos.length + 1);
    letraDe.set(i, letra);
    productos.push({ letra, nombre: p ? nombreDelProducto(p) : "—", g: p?.hidratos_g ?? null, cafeina_mg: p?.cafeina_mg ?? null });
  }
  const previa: PreviaParaLlevar | null = t?.previa
    ? { min_antes: t.previa.min_antes, letra: letraDe.get(t.previa.producto) ?? "?", g: t.previa.g, cafeina_mg: t.previa.cafeina_mg }
    : null;
  const tomas: TomaParaLlevar[] = todas.map((m) => ({
    tramo: m.tramo,
    km: m.km,
    km_texto: m.km_publicado ?? (m.km !== null ? fmtKm(m.km) : null),
    min: { min: m.min.min, max: m.min.max },
    letra: letraDe.get(m.producto) ?? "?",
    g: m.g,
    cafeina_mg: m.cafeina_mg,
    de: m.de,
    agua: m.agua === undefined ? null : m.agua !== null,
  }));

  const kmConToma = new Set(tomas.filter((m) => m.tramo === "carrera" && m.km !== null).map((m) => redondeo(m.km!)));
  const puestos: PuestoParaLlevar[] = (aPie?.puestos ?? [])
    .map((p) => ({ km: p.km, da: CLASES.filter((c) => p.clases.includes(c)), con_toma: kmConToma.has(redondeo(p.km)) }))
    .sort((a, b) => a.km - b.km);

  return {
    carrera: { nombre, clave: claveDeFichero(nombre), fecha: carrera?.fecha ?? fila.fecha_carrera ?? null, distancia_km: distancia },
    triatlon: plan.triatlon,
    salida: { hora: plan.salida?.hora ?? fila.cifras?.dia_d?.hora_salida ?? null, oleada: plan.salida?.oleada?.n ?? null },
    tiempo_s: tiempo,
    pasos,
    tramos,
    por_tramos: porTramos,
    productos,
    tomas,
    previa,
    puestos,
    manana: mananaDelInforme({ entradas: fila.entradas, cifras: { dia_d: fila.cifras?.dia_d ?? null, plan: { triatlon: plan.triatlon } } }),
  };
}

/** ¿Hay algo que llevar? Ritmo (pasos) o tomas (con la de antes de la salida). */
export const hayAlgoQueLlevar = (p: PlanParaLlevar | null): p is PlanParaLlevar => !!p && (p.pasos.length > 0 || p.tomas.length > 0 || !!p.previa);

/** «−0:10»: la hora de la toma de antes de la salida, como la pinta el informe (`pintar-tomas.ts`). */
export const horaDeLaPrevia = (p: Pick<PreviaParaLlevar, "min_antes">): string => `−${fmtMinutos(p.min_antes)}`;

/** ¿Se puede mandar al reloj? Hace falta el ritmo por tramos (no en triatlón: R7 no da ritmo). */
export const vaAlReloj = (p: PlanParaLlevar | null): p is PlanParaLlevar => !!p && !p.triatlon && p.tramos.length > 0 && (p.carrera.distancia_km ?? 0) > 0;
