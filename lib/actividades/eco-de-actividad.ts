// ESPEJO de entrenos-atleta/lib/actividades/eco-de-actividad.ts — idéntico (28-oct-2026). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LA CARGA DE UNA ACTIVIDAD HECHA, la NUESTRA: su TSS y su ECO con los
 * umbrales del atleta DE ESE DÍA, la misma función para toda fuente
 * (intervals.icu, TrainingPeaks, un .FIT). Decisión del dueño, 28-oct-2026:
 * «los TSS los tenemos que calcular nosotros de todo, igual que los ECOs; no
 * nos fiamos de intervals en los cálculos».
 *
 *   · `computeEco`: el ECO (Cejuela & Esteve-Lanao 2011) = Σ minutos en zona ×
 *     valor de la zona × factor del deporte (`ECO_ZONE_VALUE`,
 *     `ECO_DISCIPLINE_FACTOR`, lib/planning/doctrina-carga.ts) — las MISMAS
 *     tablas que el ECO planificado (lib/planning/eco-load.ts). Las zonas son
 *     las de la app (`ZONAS_POR_DEPORTE`, lib/zones.ts), en fracción del
 *     umbral; la intensidad, la MISMA base que el TSS (potencia, ritmo o
 *     pulso): con streams, el reparto muestra a muestra; sin ellos, todo el
 *     tiempo en la zona del IF de la actividad.
 *   · `cargaDeActividad`: TSS + IF + base + ECO + el motivo cuando no hay TSS
 *     (`motivoSinTss`). Es lo que se GUARDA en la fila de la actividad
 *     (`tss`, `if_factor`, `eco`, `carga_base`, `carga_motivo`).
 *
 * Lo llaman el recálculo (`backfillTssForAthlete`, lib/actividades/metrics-backfill.ts),
 * la traída sin sesión de intervals.icu (lib/intervals/traida-automatica.ts,
 * solo en entrenos-online) y el relleno (scripts/rellenar-carga-nuestra.ts).
 *
 * Puro. ES EL MISMO FICHERO EN LAS DOS APPS.
 */
import {
  ECO_BAJO_Z1,
  ECO_DISCIPLINE_FACTOR,
  ECO_POR_PULSO_CON_LAS_BANDAS_DEL_DEPORTE,
  ECO_ZONE_VALUE,
} from "@/lib/planning/doctrina-carga";
import { ZONAS_POR_DEPORTE } from "@/lib/zones";
import { serieDeIntensidad, type BaseDeStream } from "./carga-de-streams";
import { sportToDiscipline } from "./discipline";
import {
  computeTSS,
  type ActivityForTss,
  type FuenteDeLaCarga,
  type PhysiologyThresholds,
  type TssBasis,
  type TssResult,
} from "./metrics";
import { motivoSinTss } from "./motivo-sin-tss";
import type { StreamsCompactos } from "./streams";

type DeporteConZonas = keyof typeof ZONAS_POR_DEPORTE;

const conZonas = (d: string | null): d is DeporteConZonas =>
  d === "carrera" || d === "ciclismo" || d === "natacion";

/**
 * La zona de una fracción del umbral en un deporte: la banda de
 * `ZONAS_POR_DEPORTE` que la contiene (el borde, a la de arriba); por encima
 * de la Z8, Z8; por debajo de la Z1, `ECO_BAJO_Z1` (Z1 o ninguna). Pura.
 */
export function zonaDeLaFraccion(fraccion: number, deporte: DeporteConZonas): string | null {
  if (!Number.isFinite(fraccion)) return null;
  const zonas = ZONAS_POR_DEPORTE[deporte];
  if (fraccion < zonas[0]!.pct_low) return ECO_BAJO_Z1 === "Z1" ? zonas[0]!.zone_code : null;
  for (const z of zonas) {
    if (fraccion < z.pct_high) return z.zone_code;
  }
  return zonas[zonas.length - 1]!.zone_code;
}

/** El umbral de una base, en la unidad de la serie (W, m/s o lpm); `null` si falta. */
function umbralDeLaBase(base: BaseDeStream, t: PhysiologyThresholds): number | null {
  if (base === "power") return t.ftpWatts;
  if (base === "pace") return t.thresholdPaceSPerKm ? 1000 / t.thresholdPaceSPerKm : null;
  return t.thresholdHr;
}

/**
 * Los MINUTOS en cada zona de una actividad, con la misma base y la misma
 * fuente que su TSS (`tss`). El total es su tiempo en movimiento; con
 * streams, repartido según las muestras; sin ellos, todo en la zona de su IF.
 * `null` si no hay TSS, el deporte no tiene zonas o la base es el pulso y
 * `ECO_POR_PULSO_CON_LAS_BANDAS_DEL_DEPORTE` está apagado.
 */
export function minutosPorZona(
  a: ActivityForTss,
  t: PhysiologyThresholds,
  tss: TssResult,
  streams?: StreamsCompactos | null,
): Record<string, number> | null {
  const deporte = sportToDiscipline(a.sportType);
  if (!conZonas(deporte) || tss.basis === "none" || tss.ifFactor == null) return null;
  if (tss.basis === "hr" && !ECO_POR_PULSO_CON_LAS_BANDAS_DEL_DEPORTE) return null;
  const minutos = (a.movingTimeS ?? 0) / 60;
  if (!(minutos > 0)) return null;

  const fracciones =
    tss.fuente === "streams"
      ? serieDeIntensidad(streams, tss.basis, umbralDeLaBase(tss.basis, t))?.fracciones ?? null
      : null;

  const porZona: Record<string, number> = {};
  if (fracciones && fracciones.length > 0) {
    const n = fracciones.length;
    for (const f of fracciones) {
      const z = zonaDeLaFraccion(f, deporte);
      if (z) porZona[z] = (porZona[z] ?? 0) + minutos / n;
    }
  } else {
    const z = zonaDeLaFraccion(tss.ifFactor, deporte);
    if (z) porZona[z] = minutos;
  }
  return porZona;
}

/** El ECO de unos minutos por zona en un deporte, redondeado al entero (como `ecoLoad`). Pura. */
export function ecoDeMinutos(porZona: Readonly<Record<string, number>>, deporte: string): number {
  const factor = ECO_DISCIPLINE_FACTOR[deporte] ?? 1.0;
  let eco = 0;
  for (const [z, min] of Object.entries(porZona)) eco += min * (ECO_ZONE_VALUE[z] ?? 0) * factor;
  return Math.round(eco);
}

/** El ECO de una actividad (ver `minutosPorZona`); `null` si no se puede. */
export function computeEco(
  a: ActivityForTss,
  t: PhysiologyThresholds,
  tss: TssResult,
  streams?: StreamsCompactos | null,
): number | null {
  const porZona = minutosPorZona(a, t, tss, streams);
  const deporte = sportToDiscipline(a.sportType);
  if (!porZona || !deporte) return null;
  return ecoDeMinutos(porZona, deporte);
}

/** Lo que se guarda de la carga de una actividad. */
export interface CargaDeActividad {
  tss: number | null;
  ifFactor: number | null;
  eco: number | null;
  basis: TssBasis;
  fuente: FuenteDeLaCarga | null;
  /** `carga_base` de la fila: «power·streams», «hr·agregados»… `null` sin TSS. */
  etiquetaBase: string | null;
  /** Por qué no hay TSS (`motivoSinTss`); `null` si lo hay. */
  motivo: string | null;
}

/** TSS, IF, ECO, base y motivo de UNA actividad con los umbrales de su día. Pura. */
export function cargaDeActividad(
  a: ActivityForTss,
  t: PhysiologyThresholds,
  streams?: StreamsCompactos | null,
): CargaDeActividad {
  const tss = computeTSS(a, t, streams);
  const eco = tss.tss != null ? computeEco(a, t, tss, streams) : null;
  return {
    tss: tss.tss,
    ifFactor: tss.ifFactor,
    eco,
    basis: tss.basis,
    fuente: tss.fuente,
    etiquetaBase: tss.tss != null && tss.fuente ? `${tss.basis}·${tss.fuente}` : null,
    motivo: tss.tss != null ? null : motivoSinTss(a, t) ?? "no se puede calcular",
  };
}
