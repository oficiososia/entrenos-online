/**
 * MEDIR EL DETECTOR DE SUBIDAS SOBRE SALIDAS REALES — las cuentas de
 * `scripts/medir-subidas.ts` (lo que `docs/specs/mis-rutas/MIS-SEGMENTOS.md`
 * §9.7 dejó «NO VERIFICADO»: `UMBRALES_DE_SUBIDA` de `subidas.ts` y
 * `SUBIDA_YA_GUARDADA.solapeMin` de `en-la-actividad.ts`). SOLO MIDE: no lee
 * ni escribe en la base, y de aquí no sale ni un nombre ni una coordenada.
 *
 *   · `subidasDeUnaSalida`: lo que el detector saca de UNA traza — las que
 *     pasan los umbrales (con las medidas del perfil suavizado, que son las
 *     que los umbrales miran), cuántas habría sin el tope por actividad y las
 *     que la pantalla llega a proponer (con las medidas de la forma que se
 *     guardaría);
 *   · `cercaDelUmbral`: si una subida es de las cortas, de las tendidas o de
 *     las de poco desnivel — pegada a su mínimo (`CERCA_DEL_UMBRAL`);
 *   · `laMismaSubidaOtroDia`: una subida de una salida, ya convertida en
 *     segmento EN MEMORIA (`segmentoDeUnTrozo`, de `precision.ts`), buscada
 *     con el detector de pasos en OTRA salida. Por cada vez que esa otra
 *     salida pasó por ahí: cuánto coincide con la subida que el detector de
 *     subidas ve ESE día en el mismo sitio (la misma cuenta que decide «ya es
 *     un segmento, no se propone»), y cuánto se mueven su pie y su cima (m);
 *   · `distribucion` y `resumenDeLaCoherencia`: los números que se imprimen;
 *   · `REGLAS_DE_YA_GUARDADA`, `resumenPorRegla` y `formaDelDesajuste`: la
 *     regla de «ya es un segmento» de la app (`REGLA_DE_LA_APP`), la que tuvo
 *     antes y la que se descartó, medidas sobre los mismos pasos, y de qué
 *     clase es cada desajuste (la de ese día es un trozo de la guardada, la
 *     contiene, va desplazada o solo la roza). Se siguen midiendo las tres:
 *     es la razón de la que hay.
 *
 * Aquí «la misma subida» la decide SIEMPRE la geometría (el detector por
 * puertas, `detectar.ts`), nunca el parecido de dos perfiles.
 *
 * PURO, con su test al lado. Solo en la app del entrenador (como
 * `precision.ts`, de la que toma el segmento en memoria).
 */
import type { TrazaResumida } from "@/lib/actividades/traza-resumida";

import { cajaContiene, detectarPasos, PARAMETROS_DE_DETECCION } from "./detectar";
import { SUBIDA_YA_GUARDADA, subidasPropuestas, type SubidaPropuesta } from "./en-la-actividad";
import { instanteALaDistancia } from "./medidas";
import type { CalidadDelPaso, DeporteDeSegmento, SegmentoParaDetectar } from "./segmento";
import { detectarSubidas, UMBRALES_DE_SUBIDA, type Subida, type UmbralesDeSubida } from "./subidas";

/**
 * Qué es «pegada al umbral» al contar las propuestas dudosas: menos de
 * `largo` × el largo mínimo, menos de `desnivel` × el desnivel mínimo, o a
 * menos de `pendientePts` puntos de la pendiente mínima. Solo para MEDIR:
 * ninguna pantalla lo usa.
 */
export const CERCA_DEL_UMBRAL = { largo: 1.5, desnivel: 1.5, pendientePts: 1 } as const;

export interface SubidasDeUnaSalida {
  /** Sin altitud en la traza no hay nada que detectar. */
  conAltitud: boolean;
  /** Las que pasan los umbrales (ya con el tope por actividad), con las medidas del perfil suavizado. */
  detectadas: Subida[];
  /** Cuántas pasarían los umbrales si no hubiera tope por actividad. */
  sinTope: number;
  /** Las que la pantalla propone (una detectada cuya forma no se puede guardar no sale), con las medidas de la forma. */
  propuestas: SubidaPropuesta[];
}

/** Lo que el detector de subidas saca de una traza con los umbrales `u` (los de su deporte, si no se dicen). */
export function subidasDeUnaSalida(traza: TrazaResumida, deporte: DeporteDeSegmento, u: UmbralesDeSubida = UMBRALES_DE_SUBIDA[deporte]): SubidasDeUnaSalida {
  if (!traza.alt_m) return { conAltitud: false, detectadas: [], sinTope: 0, propuestas: [] };
  return {
    conAltitud: true,
    detectadas: detectarSubidas(traza.d_m, traza.alt_m, u),
    sinTope: detectarSubidas(traza.d_m, traza.alt_m, { ...u, maximasPorActividad: Number.POSITIVE_INFINITY }).length,
    propuestas: subidasPropuestas(traza, deporte, [], u),
  };
}

/** Por dónde queda una subida pegada a los mínimos de su deporte. */
export function cercaDelUmbral(s: Pick<Subida, "largoM" | "subidaM" | "pendientePct">, u: UmbralesDeSubida): { corta: boolean; pocoDesnivel: boolean; tendida: boolean } {
  return {
    corta: s.largoM < u.largoMinM * CERCA_DEL_UMBRAL.largo,
    pocoDesnivel: s.subidaM < u.subidaMinM * CERCA_DEL_UMBRAL.desnivel,
    tendida: s.pendientePct < u.pendienteMinPct + CERCA_DEL_UMBRAL.pendientePts,
  };
}

export interface Distribucion {
  n: number;
  min: number | null;
  p10: number | null;
  p25: number | null;
  p50: number | null;
  p75: number | null;
  p90: number | null;
  max: number | null;
  media: number | null;
}

/** Los percentiles (por rango, sin interpolar: cada cifra es un valor que salió) y la media de unos valores. */
export function distribucion(valores: readonly number[]): Distribucion {
  const v = valores.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const n = v.length;
  const p = (q: number) => (n ? v[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))] : null);
  return { n, min: n ? v[0] : null, p10: p(0.1), p25: p(0.25), p50: p(0.5), p75: p(0.75), p90: p(0.9), max: n ? v[n - 1] : null, media: n ? v.reduce((s, x) => s + x, 0) / n : null };
}

/** La distancia recorrida (m) en el instante `t` (s de reloj) de la traza. */
function distanciaAlInstante(traza: TrazaResumida, t: number): number {
  const ts = traza.t_s;
  const n = ts.length;
  if (t <= ts[0]) return traza.d_m[0];
  if (t >= ts[n - 1]) return traza.d_m[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ts[mid] <= t) lo = mid;
    else hi = mid;
  }
  const tramo = ts[hi] - ts[lo];
  return traza.d_m[lo] + (traza.d_m[hi] - traza.d_m[lo]) * (tramo > 0 ? (t - ts[lo]) / tramo : 0);
}

/**
 * LAS REGLAS DE «YA ES UN SEGMENTO» QUE SE MIDEN. Cada una dice qué parte
 * (0-1) comparten una subida de ese día y un paso ya medido; la subida no se
 * propone si esa parte llega a `solapeMin`. Cambian en SOBRE QUÉ se mide lo
 * compartido (segundos): `comparteS`, lo que dura la subida de ese día
 * (`subidaS`) y lo que dura el paso (`pasoS`).
 *
 *   · `elMasLargo` — la de la app HASTA el 20-nov-2026: sobre el más largo de
 *     los dos. Pide que subida y paso sean casi el mismo trozo.
 *   · `laPropuesta` — LA DE LA APP (`subidasPropuestas`, adoptada el
 *     20-nov-2026): sobre la subida de ese día. «El paso por algo ya guardado
 *     cubre la propuesta». Tapa lo mismo que la anterior y, además, la subida
 *     que ese día salió MÁS CORTA y cae dentro de una guardada. La que sale
 *     MÁS LARGA y solo arranca en una rampa guardada se sigue proponiendo (es
 *     otro segmento: el puerto entero).
 *   · `elMasCorto` — DESCARTADA: sobre el más corto de los dos. Tapa también
 *     esa más larga: con una rampa guardada, el puerto que la contiene no se
 *     propondría nunca (medido: 71 puertos, el 14,5 % de los pasos).
 */
export type ReglaDeYaGuardada = "elMasLargo" | "laPropuesta" | "elMasCorto";
/** La que usa `subidasPropuestas` (hay un test que las ata). */
export const REGLA_DE_LA_APP: ReglaDeYaGuardada = "laPropuesta";
export const REGLAS_DE_YA_GUARDADA: Record<ReglaDeYaGuardada, (comparteS: number, subidaS: number, pasoS: number) => number> = {
  elMasLargo: (comparteS, subidaS, pasoS) => comparteS / Math.max(subidaS, pasoS, 1),
  laPropuesta: (comparteS, subidaS) => comparteS / Math.max(subidaS, 1),
  elMasCorto: (comparteS, subidaS, pasoS) => comparteS / Math.max(Math.min(subidaS, pasoS), 1),
};

/** Una vez que OTRA salida pasó por la subida de la salida de referencia. */
export interface PasoPorLaSubida {
  calidad: CalidadDelPaso;
  /**
   * La parte (0-1, en tiempo) de la subida que el detector ve ESE día en el
   * mismo sitio que cubre el paso: la cuenta de `SUBIDA_YA_GUARDADA.solapeMin`
   * con la regla de la app (`REGLA_DE_LA_APP`). Si varias lo tocan, la que
   * más. 0 si ese día no ve ninguna ahí.
   */
  solape: number;
  /** Cuántas subidas de ese día tocan el paso (2 o más = ese día la partió). */
  subidasQueLoTocan: number;
  /** Lo que duró el paso (s). */
  pasoS: number;
  /** Cada subida de ese día que toca el paso: lo que comparten y lo que dura ella (s). Con ello se mide cualquier regla. */
  tocan: Array<{ comparteS: number; subidaS: number }>;
  /** A cuántos metros del principio y del final del paso empieza y acaba esa subida (con signo; `null` si no hay ninguna). */
  pieM: number | null;
  cimaM: number | null;
}

/**
 * El segmento de una subida (cortado de la salida en la que se detectó),
 * buscado en `otra`: otra salida del mismo atleta y deporte, con las subidas
 * que el detector saca de ELLA (`subidasDeEseDia`). Lista vacía si esa otra
 * salida no pasó por ahí. Si `otra` es la salida de la que se cortó,
 * `anclaM` es el metro del corte (como en la app: ese paso se queda).
 */
export function laMismaSubidaOtroDia(
  segmento: SegmentoParaDetectar,
  otra: TrazaResumida,
  subidasDeEseDia: ReadonlyArray<Pick<Subida, "desdeM" | "hastaM">>,
  anclaM: number | null = null,
): PasoPorLaSubida[] {
  if (!cajaContiene(otra.caja, segmento.caja, segmento.toleranciaM)) return [];
  const pasos = detectarPasos(segmento, otra, PARAMETROS_DE_DETECCION, anclaM);
  if (pasos.length === 0) return [];
  // Las subidas de ESE día, cada una entre los dos instantes que mira la pantalla (`subidasPropuestas`).
  const deEseDia = subidasDeEseDia.map((s) => ({ s, sale: instanteALaDistancia(otra, s.desdeM, "sale").t_s, llega: instanteALaDistancia(otra, s.hastaM, "llega").t_s }));
  return pasos.map((paso) => {
    const t0 = paso.t_inicio_s;
    const t1 = t0 + paso.duracion_s;
    let mejor: { solape: number; s: Pick<Subida, "desdeM" | "hastaM"> } | null = null;
    const tocan: PasoPorLaSubida["tocan"] = [];
    for (const x of deEseDia) {
      const comparten = Math.min(x.llega, t1) - Math.max(x.sale, t0);
      if (!(comparten > 0)) continue;
      tocan.push({ comparteS: comparten, subidaS: x.llega - x.sale });
      const solape = REGLAS_DE_YA_GUARDADA[REGLA_DE_LA_APP](comparten, x.llega - x.sale, paso.duracion_s);
      if (!mejor || solape > mejor.solape) mejor = { solape, s: x.s };
    }
    return {
      calidad: paso.calidad,
      solape: mejor ? mejor.solape : 0,
      subidasQueLoTocan: tocan.length,
      pasoS: paso.duracion_s,
      tocan,
      pieM: mejor ? mejor.s.desdeM - distanciaAlInstante(otra, t0) : null,
      cimaM: mejor ? mejor.s.hastaM - distanciaAlInstante(otra, t1) : null,
    };
  });
}

/** Lo que el diseño proponía antes del solape: las dos puertas a menos de esto (m). Solo para medirlo. */
export const PUERTAS_CERCA_M = 50;

export interface ResumenDeLaCoherencia {
  pasos: number;
  /** Partes (0-1) de esos pasos: la subida de ese día TAPA la guardada (no se volvería a proponer)… */
  tapada: number;
  /** …ese día sale una subida ahí, pero coincide menos que `solapeMin`: SE VOLVERÍA A PROPONER… */
  repetida: number;
  /** …o ese día el detector no ve ninguna ahí (no se propone nada). */
  sinSubida: number;
  /** Parte de los pasos en los que ese día la subida salió partida en dos o más. */
  partida: number;
  /** El solape, entre los pasos en los que ese día hay subida. */
  solape: Distribucion;
  /** Lo que se mueven el pie y la cima (m, en valor absoluto), entre esos mismos. */
  pieM: Distribucion;
  cimaM: Distribucion;
  /** Parte de esos mismos con el pie Y la cima a menos de `PUERTAS_CERCA_M`. */
  puertasCerca: number;
  /** Parte de TODOS los pasos que quedaría tapada con cada `solapeMin`. */
  tapadaCon: Array<{ solapeMin: number; parte: number }>;
}

const SOLAPES_A_PROBAR = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

export function resumenDeLaCoherencia(pasos: readonly PasoPorLaSubida[], solapeMin: number = SUBIDA_YA_GUARDADA.solapeMin): ResumenDeLaCoherencia {
  const n = pasos.length;
  const parte = (k: number, de = n) => (de ? k / de : 0);
  const conSubida = pasos.filter((p) => p.solape > 0);
  return {
    pasos: n,
    tapada: parte(pasos.filter((p) => p.solape >= solapeMin).length),
    repetida: parte(pasos.filter((p) => p.solape > 0 && p.solape < solapeMin).length),
    sinSubida: parte(n - conSubida.length),
    partida: parte(pasos.filter((p) => p.subidasQueLoTocan >= 2).length),
    solape: distribucion(conSubida.map((p) => p.solape)),
    pieM: distribucion(conSubida.map((p) => Math.abs(p.pieM ?? NaN))),
    cimaM: distribucion(conSubida.map((p) => Math.abs(p.cimaM ?? NaN))),
    puertasCerca: parte(conSubida.filter((p) => Math.abs(p.pieM ?? Infinity) < PUERTAS_CERCA_M && Math.abs(p.cimaM ?? Infinity) < PUERTAS_CERCA_M).length, conSubida.length),
    tapadaCon: SOLAPES_A_PROBAR.map((s) => ({ solapeMin: s, parte: parte(pasos.filter((p) => p.solape >= s).length) })),
  };
}

export interface ResumenPorRegla {
  pasos: number;
  /** Partes (0-1): todas las subidas de ese día que tocan el paso quedan tapadas (ninguna se propone)… */
  tapada: number;
  /** …alguna no queda tapada: SE PROPONDRÍA… */
  repetida: number;
  /** …o ese día no hay ninguna ahí. */
  sinSubida: number;
}

/** Lo que pasaría con esos pasos si «ya es un segmento» fuera la regla `regla` con ese `solapeMin`. */
export function resumenPorRegla(pasos: readonly PasoPorLaSubida[], regla: ReglaDeYaGuardada, solapeMin: number = SUBIDA_YA_GUARDADA.solapeMin): ResumenPorRegla {
  const n = pasos.length;
  const cubre = REGLAS_DE_YA_GUARDADA[regla];
  let repetida = 0;
  let sinSubida = 0;
  for (const p of pasos) {
    if (p.tocan.length === 0) sinSubida++;
    else if (p.tocan.some((x) => cubre(x.comparteS, x.subidaS, p.pasoS) < solapeMin)) repetida++;
  }
  return { pasos: n, tapada: n ? (n - repetida - sinSubida) / n : 0, repetida: n ? repetida / n : 0, sinSubida: n ? sinSubida / n : 0 };
}

/**
 * De qué clase es el desajuste entre una subida de ese día y el paso que toca
 * (solo para MEDIR): `dentro` es la parte de uno que tiene que caer en el otro
 * para decir que lo contiene; por debajo de `roce` del más corto, solo se rozan
 * (son dos subidas vecinas: que se proponga es lo correcto).
 */
export const FORMA_DEL_DESAJUSTE = { dentro: 0.8, roce: 0.2 } as const;

export type Desajuste = "igual" | "trozo" | "contiene" | "roce" | "desplazada";

/**
 * Cómo es la subida de ese día frente al paso: `igual` (cada una cae dentro de
 * la otra), `trozo` (es un trozo del paso: salió más corta), `contiene` (lo
 * contiene: salió más larga), `roce` (apenas se tocan) o `desplazada`.
 */
export function formaDelDesajuste(comparteS: number, subidaS: number, pasoS: number): Desajuste {
  const deLaSubida = comparteS / Math.max(subidaS, 1);
  const delPaso = comparteS / Math.max(pasoS, 1);
  if (deLaSubida >= FORMA_DEL_DESAJUSTE.dentro && delPaso >= FORMA_DEL_DESAJUSTE.dentro) return "igual";
  if (deLaSubida >= FORMA_DEL_DESAJUSTE.dentro) return "trozo";
  if (delPaso >= FORMA_DEL_DESAJUSTE.dentro) return "contiene";
  return Math.max(deLaSubida, delPaso) < FORMA_DEL_DESAJUSTE.roce ? "roce" : "desplazada";
}

export interface SubidaQueSePropondria {
  desajuste: Desajuste;
  /** Cuántas veces el paso dura la subida de ese día (> 1: salió más larga). */
  vecesElPaso: number;
}

/** Las subidas de ese día que, con esa regla, se propondrían aunque tocan un paso ya medido: de qué clase es cada una. */
export function lasQueSePropondrian(pasos: readonly PasoPorLaSubida[], regla: ReglaDeYaGuardada, solapeMin: number = SUBIDA_YA_GUARDADA.solapeMin): SubidaQueSePropondria[] {
  const cubre = REGLAS_DE_YA_GUARDADA[regla];
  return pasos.flatMap((p) =>
    p.tocan
      .filter((x) => cubre(x.comparteS, x.subidaS, p.pasoS) < solapeMin)
      .map((x) => ({ desajuste: formaDelDesajuste(x.comparteS, x.subidaS, p.pasoS), vecesElPaso: x.subidaS / Math.max(p.pasoS, 1) })),
  );
}
