/**
 * Cálculo puro de zonas: traduce el umbral de un atleta + las definiciones de
 * zona estándar (% del umbral) a rangos de ritmo/potencia reales.
 *
 * Sin imports de servidor — reutilizable en cliente y servidor.
 *
 * Modelo:
 *   - Las `zone_definitions` guardan el rango como fracción de la VELOCIDAD
 *     umbral (natación/carrera) o del FTP en W/kg (ciclismo).
 *   - Natación/carrera trabajan en PACE (segundos por unidad de distancia).
 *     Como velocidad = distancia / tiempo, a más velocidad → menos tiempo:
 *       pace_zona = pace_umbral / pct_velocidad
 *     Por tanto el pct_high (más rápido) da MENOS segundos y el pct_low
 *     (más lento) da MÁS segundos. La dirección se invierte respecto al %.
 *   - Ciclismo trabaja en W/kg directos: zona_wkg = pct * ftp_wkg (sin invertir).
 */

import { formatPace, formatCyclingPower } from "@/lib/format";

export type DisciplineKind = "natacion" | "ciclismo" | "carrera";

/**
 * De dónde sale el rango de una zona concreta:
 *   - "level": derivado del nivel del atleta (level_thresholds).
 *   - "athlete_threshold": derivado del umbral manual del atleta.
 *   - "override": valor manual editado para esa zona concreta.
 */
export type ZoneSource = "level" | "athlete_threshold" | "override";

/** Origen del umbral efectivo de una disciplina (cascada de precedencia). */
export type ThresholdSource = "athlete" | "level" | "none";

/** Mapa de discipline_id (DB) → kind. natacion=1, ciclismo=2, carrera=3. */
export const DISCIPLINE_KIND_BY_ID: Record<number, DisciplineKind> = {
  1: "natacion",
  2: "ciclismo",
  3: "carrera",
};

export interface ZoneRange {
  zoneCode: string; // "Z4"
  label: string;
  // Para pace: low/high en segundos (low = más lento = nº mayor; high = más
  // rápido = nº menor). Para W/kg: low/high en W/kg (low < high).
  low: number;
  high: number;
  /**
   * De dónde sale este rango concreto. Opcional para no romper consumidores
   * que solo leen low/high (p.ej. TP-export). Cuando lo rellena la cascada de
   * `getAthleteZones`, indica el nivel de precedencia que ganó esta zona.
   */
  source?: ZoneSource;
}

interface ZoneDefinitionInput {
  zone_code: string;
  label: string | null;
  pct_low: number;
  pct_high: number;
  order_index: number;
}

/**
 * Natación/carrera: convierte umbral (seg) + % de velocidad → rango de pace (seg).
 *
 * pace = pace_umbral / pct_velocidad. El pct_high (más rápido) produce el pace
 * MÁS RÁPIDO (menos segundos) y el pct_low produce el MÁS LENTO (más segundos).
 *
 * @returns slowest (más segundos, pct_low) y fastest (menos segundos, pct_high).
 */
export function computePaceZone(
  thresholdSeconds: number,
  pctLow: number,
  pctHigh: number,
): { slowest: number; fastest: number } {
  return {
    slowest: thresholdSeconds / pctLow,
    fastest: thresholdSeconds / pctHigh,
  };
}

/**
 * Ciclismo: zona en W/kg = pct * FTP (W/kg). Directo, sin inversión.
 *
 * @returns low (pct_low * ftp) y high (pct_high * ftp), con low <= high.
 */
export function computePowerZone(
  ftpWkg: number,
  pctLow: number,
  pctHigh: number,
): { low: number; high: number } {
  return {
    low: ftpWkg * pctLow,
    high: ftpWkg * pctHigh,
  };
}

/**
 * Dado el umbral del atleta + las zone_definitions de su disciplina, devuelve
 * los 8 ZoneRange ordenados por `order_index`.
 *
 * Si falta el umbral correspondiente a la disciplina, devuelve [].
 */
export function computeAthleteZones(input: {
  discipline: DisciplineKind;
  thresholdPaceSeconds?: number | null;
  thresholdCyclingDecimal?: number | null;
  definitions: ReadonlyArray<ZoneDefinitionInput>;
}): ZoneRange[] {
  const { discipline, thresholdPaceSeconds, thresholdCyclingDecimal } = input;

  const defs = [...input.definitions].sort(
    (a, b) => a.order_index - b.order_index,
  );

  if (discipline === "ciclismo") {
    if (thresholdCyclingDecimal == null || thresholdCyclingDecimal <= 0) {
      return [];
    }
    return defs.map((d) => {
      const { low, high } = computePowerZone(
        thresholdCyclingDecimal,
        d.pct_low,
        d.pct_high,
      );
      return {
        zoneCode: d.zone_code,
        label: d.label ?? d.zone_code,
        low,
        high,
      };
    });
  }

  // natacion | carrera → pace
  if (thresholdPaceSeconds == null || thresholdPaceSeconds <= 0) {
    return [];
  }
  return defs.map((d) => {
    const { slowest, fastest } = computePaceZone(
      thresholdPaceSeconds,
      d.pct_low,
      d.pct_high,
    );
    // Para pace: low = extremo más lento (más segundos), high = más rápido.
    return {
      zoneCode: d.zone_code,
      label: d.label ?? d.zone_code,
      low: slowest,
      high: fastest,
    };
  });
}

/**
 * Formato legible de un ZoneRange reusando lib/format.
 *   natación → "1:25–1:32 /100m"
 *   carrera  → "4:05–4:18 /km"
 *   ciclismo → "3.80–4.10 W/kg"
 *
 * Para pace mostramos del más rápido al más lento (high→low en segundos),
 * que es el orden natural de lectura "X a Y".
 */
export function formatZoneRange(
  range: ZoneRange,
  discipline: DisciplineKind,
): string {
  if (discipline === "ciclismo") {
    return `${range.low.toFixed(2)}–${range.high.toFixed(2)} W/kg`;
  }

  const unit = discipline === "natacion" ? "100m" : "km";
  // formatPace devuelve "m:ss /unit"; extraemos solo el "m:ss" del primero
  // para no repetir la unidad en ambos extremos.
  const fastest = formatPace(range.high, unit); // "4:05 /km"
  const slowest = formatPace(range.low, unit); // "4:18 /km"
  const fastestValue = fastest.split(" ")[0]; // "4:05"
  return `${fastestValue}–${slowest}`; // "4:05–4:18 /km"
}

/**
 * Helper de formato directo de potencia (re-export semántico).
 * Útil cuando solo se quiere un valor puntual de W/kg.
 */
export function formatPowerValue(v: number | null | undefined): string {
  return formatCyclingPower(v);
}
