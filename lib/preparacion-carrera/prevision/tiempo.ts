/**
 * EL TIEMPO DE SU VENTANA para la previsión de D-2: qué horas pedir (de SU
 * salida, la de su oleada, a SU llegada con el tiempo más lento y un margen,
 * porque el calor la retrasa), el resumen de esas horas y la tabla antes →
 * ahora que ve el entrenador. Sin plan (la guía, un externo sin marca), la
 * ventana de la carrera (`ventanaDelTiempo`: de la primera salida a la última
 * llegada).
 *
 * Puro. Lo usan el cron (`pasada.ts`) y la tarjeta del entrenador.
 */
import type { ClimaDelInforme } from "../modelo";
import type { PlanDelInforme } from "../plan";
import { horasDeLaVentana, ventanaDeLaPersona, ventanaDelTiempo, type VentanaDeLaPersona } from "../ventana-del-tiempo";

import type { ClaveDelTiempo, FilaDelTiempo, TiempoDeLaVentana } from "./modelo";

/** Lo que se pide de más tras su llegada más lenta (min): con calor llega más tarde que lo entregado. */
export const MARGEN_DE_LLEGADA_MIN = 60;

const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/** Su ventana (o `null`), de lo entregado: `plan.salida` y `plan.ritmo.tiempo_s`. */
export const suVentana = (plan: PlanDelInforme | null | undefined): VentanaDeLaPersona | null => ventanaDeLaPersona(plan ?? null);

/**
 * Las horas que se piden a la previsión: con su ventana, de su salida a su
 * llegada + `MARGEN_DE_LLEGADA_MIN`; sin ella, la de la carrera.
 */
export function ventanaParaPedir(
  v: VentanaDeLaPersona | null,
  carrera: Parameters<typeof ventanaDelTiempo>[0],
  tiempoObjetivoMin: number | null,
): { hora: string | null; duracionMin: number | null } {
  if (!v) return ventanaDelTiempo(carrera, tiempoObjetivoMin);
  let dur = aMin(v.llegada) - aMin(v.salida);
  if (dur <= 0) dur += 24 * 60;
  return { hora: v.salida, duracionMin: dur + MARGEN_DE_LLEGADA_MIN };
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const maximo = (xs: Array<number | null | undefined>): number | null => {
  const n = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return n.length > 0 ? Math.max(...n) : null;
};
const minimo = (xs: Array<number | null | undefined>): number | null => {
  const n = xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return n.length > 0 ? Math.min(...n) : null;
};

/**
 * El tiempo de su ventana: con horas (previsión), las suyas
 * (`horasDeLaVentana`); sin horas (lo típico del mes, o una previsión de
 * antes del 30-nov), los agregados del informe. El WBGT es el del informe
 * (el máximo de la ventana que se pidió).
 */
export function tiempoDeLaVentana(clima: ClimaDelInforme | null | undefined, v: VentanaDeLaPersona | null): TiempoDeLaVentana | null {
  if (!clima) return null;
  const horas = clima.horas && clima.horas.length > 0 ? horasDeLaVentana(clima.horas, v) : [];
  if (horas.length === 0) {
    return {
      horas: 0,
      aire_min_c: clima.aire_min_c,
      aire_max_c: clima.aire_max_c,
      sensacion_max_c: null,
      viento_max_kmh: clima.viento_kmh,
      racha_max_kmh: null,
      lluvia_mm: null,
      lluvia_prob_max: null,
      humedad_max_pct: clima.humedad_pct,
      wbgt_c: clima.wbgt_c,
    };
  }
  const lluvias = horas.map((h) => h.lluvia_mm).filter((x): x is number => typeof x === "number");
  return {
    horas: horas.length,
    aire_min_c: minimo(horas.map((h) => h.temp_c)),
    aire_max_c: maximo(horas.map((h) => h.temp_c)),
    sensacion_max_c: maximo(horas.map((h) => h.sensacion_c)),
    viento_max_kmh: maximo(horas.map((h) => h.viento_kmh)),
    racha_max_kmh: maximo(horas.map((h) => h.racha_kmh)),
    lluvia_mm: lluvias.length > 0 ? r1(lluvias.reduce((a, b) => a + b, 0)) : null,
    lluvia_prob_max: maximo(horas.map((h) => h.lluvia_prob)),
    humedad_max_pct: maximo(horas.map((h) => h.humedad_pct)),
    wbgt_c: clima.wbgt_c,
  };
}

/** Cuánto tiene que moverse cada cosa para contar como cambio (lo que se nota corriendo). */
export const UMBRALES_DEL_TIEMPO: Record<ClaveDelTiempo, number> = {
  aire: 1,
  sensacion: 1,
  wbgt: 1,
  viento: 5,
  racha: 8,
  lluvia: 1,
  lluvia_prob: 20,
  humedad: 10,
};

const DE_LA_CLAVE: Record<ClaveDelTiempo, keyof TiempoDeLaVentana> = {
  aire: "aire_max_c",
  sensacion: "sensacion_max_c",
  wbgt: "wbgt_c",
  viento: "viento_max_kmh",
  racha: "racha_max_kmh",
  lluvia: "lluvia_mm",
  lluvia_prob: "lluvia_prob_max",
  humedad: "humedad_max_pct",
};

const ORDEN: readonly ClaveDelTiempo[] = ["aire", "sensacion", "wbgt", "viento", "racha", "lluvia", "lluvia_prob", "humedad"];

const seMueve = (a: number | null | undefined, b: number | null | undefined, umbral: number) => typeof a === "number" && typeof b === "number" && Math.abs(b - a) >= umbral;

/**
 * La tabla antes → ahora. Una fila por lo que tenga ahora (o tuviera antes);
 * `cambia` solo cuando los dos valores existen y se mueven su umbral (lo
 * típico no tiene sensación, rachas ni lluvia: eso no es «un cambio»).
 */
export function filasDelTiempo(antes: TiempoDeLaVentana | null, ahora: TiempoDeLaVentana | null): FilaDelTiempo[] {
  const fuera: FilaDelTiempo[] = [];
  for (const clave of ORDEN) {
    const k = DE_LA_CLAVE[clave];
    const a = (antes?.[k] as number | null | undefined) ?? null;
    const b = (ahora?.[k] as number | null | undefined) ?? null;
    if (a === null && b === null) continue;
    const umbral = UMBRALES_DEL_TIEMPO[clave];
    if (clave === "aire") {
      const am = antes?.aire_min_c ?? null;
      const bm = ahora?.aire_min_c ?? null;
      fuera.push({ clave, antes: a, ahora: b, antes_min: am, ahora_min: bm, cambia: seMueve(a, b, umbral) || seMueve(am, bm, umbral) });
    } else {
      fuera.push({ clave, antes: a, ahora: b, cambia: seMueve(a, b, umbral) });
    }
  }
  return fuera;
}
