/**
 * «MIS SEGMENTOS» EN EL DETALLE DE UNA ACTIVIDAD (paso 2 de
 * `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §5.4, entrenos-online): las dos
 * tablas que salen en la pestaña «Recorrido» de una salida.
 *
 *   · `pasosEnLaActividad` — «Segmentos»: por qué segmentos pasó esa salida
 *     (los del atleta y los de su entrenador), con el tiempo de cada paso, lo que le saca el mejor y su PUESTO
 *     entre todos los pasos de ese segmento. El puesto y el mejor solo cuentan
 *     los pasos `ok` (la regla de `resumen.ts`): un paso con el GPS dudoso o
 *     con una parada se enseña, sin puesto.
 *   · `subidasPropuestas` — «Subidas»: las cuestas que `subidas.ts` encuentra
 *     en el perfil de esa salida, con el tiempo y la potencia de ese día, para
 *     que el atleta guarde la que quiera (decisión D3). Las medidas que se
 *     enseñan (largo, pendiente, desnivel) son las de la forma que se
 *     guardaría (`cortar.ts`), no las del perfil suavizado: lo que ve es lo
 *     que queda. Con muchas, la tabla enseña de entrada las que más suben
 *     (`subidasALaVista`).
 *
 * UNA SUBIDA QUE YA ES UN SEGMENTO NO SE PROPONE. «Ya es un segmento» = uno de
 * los pasos de ESTA salida por un segmento suyo cubre al menos
 * `SUBIDA_YA_GUARDADA.solapeMin` DE LA SUBIDA (en tiempo dentro de la
 * salida): la cuesta entera ya guardada, o un trozo de una guardada más
 * larga. Una subida mucho más larga que solo ARRANCA en una rampa guardada sí
 * se propone: es otro segmento (el puerto entero). Se compara con lo que ya
 * midió el detector (puertas geográficas), nunca un perfil con otro. El
 * diseño pedía mirar si las dos puertas caían a < 50 m de las del segmento:
 * el pie de una subida detectada se mueve más que eso de una salida a otra
 * (depende del perfil de ese día) y la misma cuesta se habría propuesto otra
 * vez (medido: solo el 65 % de los pasos lo cumple).
 *
 * Lo usa la lectura de cada app (`segmentos-queries.ts` en Nexo,
 * `del-entrenador-queries.ts` en la del entrenador) y lo pinta su
 * `components/segmentos/segmentos-de-la-actividad.tsx`. PURO, con su test al
 * lado. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import type { TrazaResumida } from "@/lib/actividades/traza-resumida";

import { cortarLinea, formaDelSegmento, lineaDeLaTraza } from "./cortar";
import { instanteALaDistancia, medidasDelTrozo } from "./medidas";
import { largoCorto, pendienteCorta, type PasoBreve } from "./resumen";
import type { DeporteDeSegmento, PasoPorSegmento, Segmento } from "./segmento";
import { detectarSubidas, UMBRALES_DE_SUBIDA, type UmbralesDeSubida } from "./subidas";

/** Lo que la tabla necesita saber del segmento de cada paso. */
export type SegmentoDelPaso = Pick<Segmento, "id" | "nombre" | "deporte" | "tipo" | "delEntrenador">;

/** Un paso de esta salida por un segmento, con su sitio entre todos los de ese segmento. */
export interface PasoEnLaActividad {
  paso: PasoPorSegmento;
  segmento: SegmentoDelPaso;
  /** Cuántas veces pasó por ese segmento en ESTA salida (con más de una, la fila dice cuál es). */
  enEstaSalida: number;
  /** Es el mejor tiempo de ese segmento (y es `ok`). */
  esElMejor: boolean;
  /** Segundos sobre el mejor (negativo si un paso que no es `ok` fue más rápido); `null` si el segmento no tiene mejor. */
  deltaS: number | null;
  /** Su puesto entre los pasos `ok` del segmento (1 = el mejor); `null` si este no es `ok`. */
  puesto: number | null;
  /** Cuántos pasos `ok` tiene el segmento. */
  de: number;
}

/**
 * Los pasos de la salida, en el orden en que los hizo. `deCadaSegmento` trae
 * TODOS los pasos de cada segmento (también los de esta salida); los pasos por
 * un segmento que no está en `segmentos` (no es suyo) no salen.
 */
export function pasosEnLaActividad(
  deEstaSalida: readonly PasoPorSegmento[],
  segmentos: ReadonlyMap<string, SegmentoDelPaso>,
  deCadaSegmento: ReadonlyMap<string, readonly PasoBreve[]>,
): PasoEnLaActividad[] {
  const veces = new Map<string, number>();
  for (const p of deEstaSalida) veces.set(p.segmentoId, (veces.get(p.segmentoId) ?? 0) + 1);
  const filas: PasoEnLaActividad[] = [];
  for (const paso of [...deEstaSalida].sort((a, b) => a.inicioAt.localeCompare(b.inicioAt) || a.indice - b.indice)) {
    const segmento = segmentos.get(paso.segmentoId);
    if (!segmento) continue;
    const limpios = (deCadaSegmento.get(paso.segmentoId) ?? []).filter((p) => p.calidad === "ok");
    const mejorS = limpios.length > 0 ? Math.min(...limpios.map((p) => p.duracionS)) : null;
    const esLimpio = paso.calidad === "ok";
    filas.push({
      paso,
      segmento,
      enEstaSalida: veces.get(paso.segmentoId) ?? 1,
      esElMejor: esLimpio && mejorS != null && paso.duracionS <= mejorS,
      deltaS: mejorS == null ? null : Math.round(paso.duracionS) - Math.round(mejorS),
      puesto: esLimpio ? 1 + limpios.filter((p) => p.duracionS < paso.duracionS).length : null,
      de: limpios.length,
    });
  }
  return filas;
}

/**
 * Cuándo una subida detectada ya es un segmento. Valor nuestro, configurable.
 * MEDIDO el 20-nov-2026 sobre salidas reales (`scripts/medir-subidas.ts` de
 * entrenos-online; `MIS-SEGMENTOS.md` §9.9): 491 pasos de bici de otros días
 * por 77 subidas guardadas.
 *
 * LA REGLA (adoptada ese día): lo compartido se mide sobre LA SUBIDA de ese
 * día, no sobre el más largo de los dos como al principio. Con 0,6:
 *   · en el 81,5 % de los pasos la subida de ese día queda tapada;
 *   · en el 4,1 % ese día el detector no ve ninguna ahí;
 *   · en el 14,5 % se propone una — y las 71 son subidas que CONTIENEN la
 *     guardada y duran de 1,7 a 15 veces el paso (mediana, 3,4): el puerto
 *     entero cuando lo guardado es una rampa suya. Proponerlo es lo correcto.
 * La regla de antes (sobre el más largo) proponía además 4 trozos de una
 * subida ya guardada: duplicados de verdad, los únicos, y esta los quita.
 * Medir sobre el MÁS CORTO taparía también esos 71 puertos (0 % propuestos):
 * descartada. El valor apenas mueve nada (de 0,5 a 0,8: del 84,9 al 77,6 %
 * tapado). En carrera (40 pasos) nunca se vuelve a proponer.
 */
export const SUBIDA_YA_GUARDADA = {
  /** Parte de la subida propuesta que tiene que cubrir un paso ya medido. */
  solapeMin: 0.6,
} as const;

/**
 * Cuántas subidas propuestas enseña de entrada la tabla «Subidas»; las demás
 * van plegadas tras «Ver las N». Valor nuestro: medido el 20-nov-2026, una
 * salida de bici propone 2 de mediana, 7 en el percentil 90 y hasta 12.
 */
export const SUBIDAS_A_LA_VISTA = 5;

/**
 * Cuáles de las subidas propuestas se ven de entrada: las `cuantas` que MÁS
 * SUBEN (a igual desnivel, la que se subió antes). Una marca por subida, a la
 * par y en su orden. Si solo quedaría UNA plegada se ven todas: el control
 * ocuparía lo mismo que su fila.
 */
export function subidasALaVista(subidas: ReadonlyArray<Pick<SubidaPropuesta, "subidaM">>, cuantas: number = SUBIDAS_A_LA_VISTA): boolean[] {
  if (subidas.length <= cuantas + 1) return subidas.map(() => true);
  const lasQueMasSuben = new Set(
    subidas
      .map((s, i) => ({ i, subidaM: s.subidaM }))
      .sort((a, b) => b.subidaM - a.subidaM || a.i - b.i)
      .slice(0, cuantas)
      .map((x) => x.i),
  );
  return subidas.map((_, i) => lasQueMasSuben.has(i));
}

/** Un paso ya medido de esta salida: cuándo empezó dentro de ella y cuánto duró (s). */
export interface TramoMedido {
  tInicioS: number;
  duracionS: number;
}

/** Una subida de la salida que aún no es un segmento, con lo que se guardaría y lo de ese día. */
export interface SubidaPropuesta {
  /** Entre qué dos distancias de la salida está (lo único que viaja al guardar). */
  desdeM: number;
  hastaM: number;
  largoM: number;
  pendientePct: number;
  /** Desnivel positivo acumulado (m). */
  subidaM: number;
  /** El tiempo de ese día y sus medias. */
  duracionS: number | null;
  potenciaW: number | null;
  velocidadMs: number | null;
}

/** Las subidas de la salida que se proponen, en el orden en que se subieron. Sin altitud, ninguna. */
export function subidasPropuestas(
  traza: TrazaResumida,
  deporte: DeporteDeSegmento,
  yaMedidos: readonly TramoMedido[],
  umbrales: UmbralesDeSubida = UMBRALES_DE_SUBIDA[deporte],
): SubidaPropuesta[] {
  if (!traza.alt_m) return [];
  const linea = lineaDeLaTraza(traza);
  const propuestas: SubidaPropuesta[] = [];
  for (const s of detectarSubidas(traza.d_m, traza.alt_m, umbrales)) {
    const r = formaDelSegmento(cortarLinea(linea, s.desdeM, s.hastaM), "subida");
    if (!r.ok) continue;
    const sale = instanteALaDistancia(traza, s.desdeM, "sale");
    const llega = instanteALaDistancia(traza, s.hastaM, "llega");
    const dura = llega.t_s - sale.t_s;
    const yaEsUnSegmento = yaMedidos.some((m) => {
      const comparten = Math.min(llega.t_s, m.tInicioS + m.duracionS) - Math.max(sale.t_s, m.tInicioS);
      // Sobre lo que dura la SUBIDA: un paso más largo que la contiene la tapa; uno corto dentro de ella, no.
      return comparten >= SUBIDA_YA_GUARDADA.solapeMin * Math.max(dura, 1);
    });
    if (yaEsUnSegmento) continue;
    const medidas = medidasDelTrozo(sale, llega);
    propuestas.push({
      desdeM: s.desdeM,
      hastaM: s.hastaM,
      largoM: r.forma.largoM,
      pendientePct: r.forma.pendientePct,
      subidaM: r.forma.subidaM,
      duracionS: medidas?.duracion_s ?? null,
      potenciaW: medidas?.potencia_w ?? null,
      velocidadMs: medidas?.velocidad_ms ?? null,
    });
  }
  return propuestas;
}

/** El nombre con el que se abre el de una subida al guardarla: «Subida de 1,8 km al 6,4 %». El atleta lo cambia. */
export function nombreDeLaSubida(s: Pick<SubidaPropuesta, "largoM" | "pendientePct">): string {
  return `Subida de ${largoCorto(s.largoM)} al ${pendienteCorta(s.pendientePct)}`;
}
