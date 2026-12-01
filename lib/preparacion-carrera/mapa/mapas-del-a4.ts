/**
 * LOS MAPAS Y EL VIENTO DEL A4 PERSONAL (juicio 30-nov, el PDF de Carla): el mismo
 * mapa del recorrido que Nexo (`mapasDelInforme`), con las bandas del viento de cara y
 * a favor calculadas para SU salida (la de su oleada) y SU ritmo
 * (`ventanaDeLaPersona`), y ese mismo viento en tramos para «El tiempo y la luz»
 * («km 25–33 con viento de cara ~15 km/h hacia las 11:30»). El cálculo es el de la
 * guía (`vientoEnElRecorrido`), con otro corredor: ella, no el de referencia.
 *
 * Una lectura del catálogo para las dos cosas (`leerLoDelMapa`) y, de paso, los mapas
 * SIN viento, que son los de la pestaña «Nexo» de la revisión (lo que le llega al
 * atleta, tal cual). Lo llaman `/competiciones/[id]` (la revisión) y
 * `/competiciones/[id]/imprimir` (el A4 aprobado). Solo SELECT. Un fallo no tumba la
 * hoja: sin base, sin mapas; sin línea o sin previsión por horas, sin viento.
 */
import type { ClienteDelCatalogo } from "../catalogo-queries";
import type { InformeDeCarrera } from "../modelo";
import { horasDeLaVentana, ventanaDeLaPersona } from "../ventana-del-tiempo";
import { vientoEnElRecorrido, type VientoEnElRecorrido } from "../viento-en-el-recorrido";

import { entradaDeLosMapasDeLaFila, leerLoDelMapa, type LoDelMapa } from "./mapa-base-queries";
import { decodificarTrazado } from "./trazado";
import { lineasDelMapaDe, mapasDelInforme, type PlanoParaPintar } from "./plano";

export interface MapasDelA4 {
  /** Con las bandas del viento de SU carrera: los del A4. */
  a4: PlanoParaPintar[];
  /** Sin viento: los que pinta Nexo (la pestaña «Nexo» de la revisión). */
  nexo: PlanoParaPintar[];
  /** El viento en el recorrido a su paso; null en triatlón, sin línea o sin previsión por horas. */
  viento: VientoEnElRecorrido | null;
}

const NINGUNO: MapasDelA4 = { a4: [], nexo: [], viento: null };

/** El viento a SU paso por el recorrido a pie (no en triatlón: la hora a pie depende de la bici). Puro. */
export function vientoDeLaPersona(extra: unknown, informe: Pick<InformeDeCarrera, "entradas" | "cifras">): VientoEnElRecorrido | null {
  const plan = informe.cifras?.plan ?? null;
  const clima = informe.cifras?.clima ?? null;
  const carrera = informe.entradas.carrera;
  if (!plan || plan.triatlon || !carrera || clima?.origen !== "prevision") return null;
  const ventana = ventanaDeLaPersona(plan);
  const linea = lineasDelMapaDe(extra).carrera;
  if (!ventana || !linea) return null;
  const ficha = carrera.recorrido?.carrera?.distancia_m;
  const distanciaKm =
    (informe.cifras?.avituallamientos ?? []).find((t) => t.tramo === "carrera")?.distancia_km ??
    (typeof ficha === "number" && ficha > 0 ? ficha / 1000 : null) ??
    linea.distancia_km;
  return vientoEnElRecorrido({
    trazado: decodificarTrazado(linea.trazado),
    vueltas: linea.vueltas,
    distanciaKm,
    salida: ventana.salida,
    duracionMin: ventana.duracion_min,
    horas: horasDeLaVentana(clima.horas, ventana),
  });
}

/** Los mapas (con y sin viento) y el viento, de lo ya leído del catálogo. Puro. */
export function mapasDelA4(lo: Pick<LoDelMapa, "extra" | "mapaBase">, informe: Pick<InformeDeCarrera, "entradas" | "cifras">): MapasDelA4 {
  const o = entradaDeLosMapasDeLaFila(informe);
  if (!o || !lo.mapaBase) return NINGUNO;
  const base = { ...o, extra: lo.extra, mapaBase: lo.mapaBase };
  const nexo = mapasDelInforme(base);
  const viento = vientoDeLaPersona(lo.extra, informe);
  const a4 = viento && viento.marcados.length > 0 ? mapasDelInforme({ ...base, viento: { carrera: viento.marcados } }) : nexo;
  return { a4, nexo, viento };
}

/** Lee lo del mapa de SU carrera y edición (una vez) y arma los mapas y el viento. */
export async function leerMapasDelA4(cliente: ClienteDelCatalogo, informe: Pick<InformeDeCarrera, "entradas" | "cifras">): Promise<MapasDelA4> {
  const carrera = informe.entradas.carrera;
  if (!carrera) return NINGUNO;
  try {
    const lo = await leerLoDelMapa(cliente, carrera.clave, carrera.edicion);
    if (lo.error || !lo.mapaBase) return NINGUNO;
    return mapasDelA4(lo, informe);
  } catch {
    return NINGUNO;
  }
}
