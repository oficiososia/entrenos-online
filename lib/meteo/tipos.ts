// ESPEJO de entrenos-atleta/lib/meteo/tipos.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
/**
 * Modelo de una condición meteorológica horaria, tal y como la sirve el
 * proveedor (hoy Open-Meteo) y tal y como la consume el resto de la app.
 *
 * Deliberadamente NO lleva el instante que describe (`validoEn`). El
 * llamante que pide una condición para un instante concreto —
 * `obtenerCondicionEn`, o `calcularWbgt`— ya conoce ese instante porque es
 * quien lo pidió; duplicarlo aquí solo crearía una segunda fuente de verdad
 * que podría desincronizarse de la real. `capturadoEn` es otra cosa: cuándo
 * NOSOTROS hicimos la petición, útil para saber cuánto ha envejecido la
 * previsión en caché.
 */
export interface CondicionMeteo {
  temperaturaC: number;
  /** 0–100. */
  humedadPct: number;
  puntoRocioC: number;
  vientoKmh: number;
  /** De dónde VIENE el viento, convención meteorológica (0°=norte, 90°=este…). */
  vientoDirGrados: number;
  rachaKmh: number | null;
  /** Global sobre plano horizontal (directa + difusa). */
  radiacionGlobalWm2: number | null;
  radiacionDirectaWm2: number | null;
  radiacionDifusaWm2: number | null;
  presionHpa: number;
  /** 0–100. */
  nubosidadPct: number | null;
  /**
   * Lluvia (mm) de la hora ANTERIOR: Open-Meteo la da como «suma de la hora
   * previa», así que el valor de las 10:00 es lo que cae de 9 a 10 (verificado
   * contra `open-meteo.com/en/docs` el 2026-10-31). `null` si no viene.
   */
  precipitacionMm: number | null;
  /**
   * 0–100. Probabilidad de más de 0,1 mm en la hora ANTERIOR (misma
   * convención que `precipitacionMm`). `null` si no viene: el archivo
   * histórico no la trae.
   */
  probPrecipitacionPct: number | null;
  /** Código WMO del tiempo en ese instante (0 despejado … 95-99 tormenta). `null` si no viene. */
  codigoTiempo: number | null;
  /** Sensación térmica (°C, `apparent_temperature` de Open-Meteo); no viene en el histórico. */
  sensacionC?: number | null;
  /** ISO. Cuándo se hizo LA PETICIÓN, no el instante que describe el dato. */
  capturadoEn: string;
  /**
   * Qué modelo respondió. OJO: el API de Open-Meteo NO devuelve en el JSON
   * qué modelo concreto contestó — ni siquiera con `models=best_match`, que
   * es una mezcla automática por país sin desglose en la respuesta
   * (verificado con una petición real el 2026-08-15). Este campo guarda,
   * pues, el valor que NOSOTROS pedimos (el parámetro `models` de la
   * petición), no un dato confirmado por la respuesta.
   */
  modelo: string;
}
