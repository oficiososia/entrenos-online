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
 *     que queda.
 *
 * UNA SUBIDA QUE YA ES UN SEGMENTO NO SE PROPONE. «Ya es un segmento» = uno de
 * los pasos de ESTA salida por un segmento suyo coincide con la subida en al
 * menos `SUBIDA_YA_GUARDADA.solapeMin` del más largo de los dos (en tiempo
 * dentro de la salida). Se compara con lo que ya midió el detector (puertas
 * geográficas), nunca un perfil con otro. El diseño pedía mirar si las dos
 * puertas caían a < 50 m de las del segmento: el pie de una subida detectada
 * se mueve más que eso de una salida a otra (depende del perfil de ese día) y
 * la misma cuesta se habría propuesto otra vez.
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

/** Cuándo una subida detectada ya es un segmento. Valor nuestro, NO VERIFICADO. */
export const SUBIDA_YA_GUARDADA = {
  /** Parte del más largo de los dos (la subida y el paso) que tienen que compartir. */
  solapeMin: 0.6,
} as const;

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
      return comparten >= SUBIDA_YA_GUARDADA.solapeMin * Math.max(dura, m.duracionS, 1);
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
