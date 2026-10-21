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
 *   - Ciclismo trabaja en VATIOS por defecto (decisión del entrenador, 21-oct):
 *     zona_W = pct * FTP_W (sin invertir). El peso NO es requisito. Los W/kg
 *     (zona_wkg = pct * ftp_wkg) son la moneda de reserva —cuando solo hay un
 *     ancla de nivel en W/kg y no hay vatios— y el dato secundario si hay peso.
 */

import { formatNumber, formatPace, formatPaceValue } from "@/lib/format";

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
   * Moneda de `low`/`high` en ciclismo: `"W"` = vatios absolutos (la de por
   * defecto); ausente o `"W/kg"` = W/kg. Natación y carrera no la llevan.
   */
  unit?: "W" | "W/kg";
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
  /** Ciclismo: FTP en VATIOS. Si llega, manda sobre `thresholdCyclingDecimal`. */
  thresholdCyclingWatts?: number | null;
  definitions: ReadonlyArray<ZoneDefinitionInput>;
}): ZoneRange[] {
  const {
    discipline,
    thresholdPaceSeconds,
    thresholdCyclingDecimal,
    thresholdCyclingWatts,
  } = input;

  const defs = [...input.definitions].sort(
    (a, b) => a.order_index - b.order_index,
  );

  if (discipline === "ciclismo") {
    if (thresholdCyclingWatts != null && thresholdCyclingWatts > 0) {
      return defs.map((d) => {
        const { low, high } = computePowerZone(
          thresholdCyclingWatts,
          d.pct_low,
          d.pct_high,
        );
        return {
          zoneCode: d.zone_code,
          label: d.label ?? d.zone_code,
          low,
          high,
          unit: "W" as const,
        };
      });
    }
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
 *   ciclismo → "152–210 W" (`unit: "W"`) o "3,80–4,10 W/kg"
 *
 * Para pace mostramos del más rápido al más lento (high→low en segundos),
 * que es el orden natural de lectura "X a Y".
 *
 * Los W/kg salen de `formatNumber` — la MISMA fuente que `formatCyclingPower`
 * en `lib/format.ts`. Antes esta función se formateaba los suyos por su cuenta
 * con `.toFixed(2)`, así que la ficha del atleta podía enseñar el rango de la
 * zona en inglés (`3.80–4.10`) y la potencia de esa misma zona en castellano
 * dos líneas más abajo.
 *
 * Un extremo que no sea un número positivo devuelve `"—"` ENTERO, no un rango
 * de guiones: cuando el atleta no tiene umbral, `computePaceZone` propaga 0 y
 * esto imprimía `"—–—"` — tres rayas seguidas que no se leen como "no hay
 * dato" sino como texto roto.
 */
export function formatZoneRange(
  range: ZoneRange,
  discipline: DisciplineKind,
): string {
  const missing = (v: number) => !Number.isFinite(v) || v <= 0;
  if (missing(range.low) || missing(range.high)) return "—";

  if (discipline === "ciclismo") {
    if (range.unit === "W") {
      return `${Math.round(range.low)}–${Math.round(range.high)} W`;
    }
    return `${formatNumber(range.low, 2)}–${formatNumber(range.high, 2)} W/kg`;
  }

  const unit = discipline === "natacion" ? "100m" : "km";
  // El extremo rápido va SIN unidad para no repetirla; el lento la lleva.
  // `formatPaceValue` da ese número desnudo — antes se obtenía partiendo la
  // salida de `formatPace` por el espacio, una ida y vuelta que se rompía en
  // silencio si cambiaba el separador.
  const fastest = formatPaceValue(range.high); // "4:05"
  const slowest = formatPace(range.low, unit); // "4:18 /km"
  return `${fastest}–${slowest}`; // "4:05–4:18 /km"
}

/* ========================================================================== */
/* Lectura del CÓDIGO de zona — fuente única                                   */
/* ========================================================================== */

/**
 * Número de zona de un código: `"Z4"` → 4, `"z4"` → 4, `"Z4-Z5"` → **5**.
 * `null` si no hay ningún dígito.
 *
 * **De un RANGO se toma el EXTREMO ALTO.** Es la lectura conservadora: una
 * serie que llega a Z5 es de Z5 aunque arranque en Z3, y todas las decisiones
 * que cuelgan de aquí (vuelta a la calma, tope de tramo continuo, tope de
 * técnica, cap por lesión) deben mirar al pico, no al arranque.
 *
 * FUENTE ÚNICA. Antes vivían CUATRO lecturas distintas del mismo concepto y
 * las cuatro respondían cosas diferentes a `"Z3-Z5"`:
 *   - `lib/workouts/warmup-ramp.ts`  → 5   (máximo — la que gana)
 *   - `lib/ai/swim-generator.ts`     → 3   (primer número)
 *   - `lib/ai/swim/technique-block.ts` → null (regex estricta `^z(\d)$`,
 *     que además no sabía leer zonas de dos dígitos)
 *   - `lib/athletes/injuries.ts` y `lib/periodization/plan-warnings.ts` → **35**
 *     (concatenaban los dígitos con `replace(/\D/g, "")` — avería, no criterio)
 */
export function zoneNumber(zone: string | null | undefined): number | null {
  if (!zone) return null;
  const nums = zone.match(/\d+/g);
  if (!nums || nums.length === 0) return null;
  return Math.max(...nums.map(Number));
}

/**
 * Zona de ALTA intensidad = Z4+ (umbral/VO2). Acepta `"Z4"`, `"z4"`, `"Z4-Z5"`.
 * Deriva de `zoneNumber`, así que un rango se juzga por su extremo alto.
 */
export function isHighIntensityZone(zone: string | null | undefined): boolean {
  const n = zoneNumber(zone);
  return n !== null && n >= 4;
}
