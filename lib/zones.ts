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

/* ========================================================================== */
/* Las 8 zonas de Cejuela por deporte — espejo de `zone_definitions`           */
/* ========================================================================== */

/** Una fila de `zone_definitions` (los % son fracción del umbral). */
export interface ZonaDefinida {
  zone_code: string;
  label: string;
  pct_low: number;
  pct_high: number;
  order_index: number;
}

/**
 * Nombre de cada zona, IGUAL en los tres deportes (decisión del entrenador,
 * 21-oct-2026). Z2, Z4 y Z6 son los HITOS de Cejuela: Z2 ES el umbral aeróbico
 * (VT1), Z4 ES el umbral anaeróbico (VT2), Z6 ES el VO2max (VAM en carrera, PAM
 * en bici, A3 en natación). Z1 no es «recuperación»: en Cejuela es el grueso
 * del volumen fácil, por debajo de VT1 — el rodaje fácil es Z1.
 * Fuente: Cejuela-Anta & Esteve-Lanao 2011, Tabla 2.
 */
const NOMBRE_DE_LA_ZONA: Readonly<Record<string, string>> = {
  Z1: "Aeróbico extensivo",
  Z2: "Umbral aeróbico",
  Z3: "Entre umbrales",
  Z4: "Umbral anaeróbico",
  Z5: "Supraumbral",
  Z6: "VO2max",
  Z7: "Capacidad láctica",
  Z8: "Potencia láctica",
};

function zonas(
  bordes: readonly (readonly [number, number])[],
): ReadonlyArray<ZonaDefinida> {
  return bordes.map(([pct_low, pct_high], i) => {
    const zone_code = `Z${i + 1}`;
    return {
      zone_code,
      label: NOMBRE_DE_LA_ZONA[zone_code]!,
      pct_low,
      pct_high,
      order_index: i + 1,
    };
  });
}

/**
 * LAS ZONAS DE LA APP, por deporte. Carrera y natación en fracción de la
 * VELOCIDAD de umbral; bici en fracción de la POTENCIA de umbral (FTP). Sin
 * huecos ni solapes: el `pct_high` de cada zona es el `pct_low` de la
 * siguiente.
 *
 * DÓNDE VIVE EL CONCEPTO. La tabla de verdad es `zone_definitions` (la leen la
 * cascada de zonas, la biblioteca, el MCP, el export a TrainingPeaks). Esto es
 * su ESPEJO EN CÓDIGO, y existe por una sola razón: hay quien pinta el % sin
 * ir a la base —el texto de «Copiar a TrainingPeaks» en el navegador, el .zwo
 * y el texto que se publica en intervals.icu (`DEFAULT_ZONE_DEFINITIONS`,
 * `lib/export/trainingpeaks.ts`, que se construye de AQUÍ)— y el IF de cada
 * zona para el TSS planificado (`ifDeLaZona`, abajo). La app del atleta lleva
 * este bloque literal en su `lib/zones.ts` (ESPEJO). Los dos sitios
 * los ata `lib/zones.migracion.test.ts`: lee la migración que siembra la tabla
 * y falla si un solo borde o nombre no coincide con esto. Cambiar una zona es
 * una migración nueva + este bloque, en el mismo paso.
 *
 * FUENTE (brief `docs/investigacion/zonas-cejuela.md`, decisión del entrenador
 * del 21-oct-2026; migración `20261021120000_zonas_cejuela_por_deporte.sql`):
 *   · Z4 = 0,98-1,02 en los tres: cifra del entrenador.
 *   · Carrera y bici: Z2 y Z6 rodean la mediana MEDIDA de VT1 y de
 *     VO2max/PAM en los atletas de su grupo (Cejuela & Sellés-Pérez 2022;
 *     Sellés-Pérez et al. 2024; tesis de Sellés-Pérez 2017).
 *   · Natación: su tabla publicada (tesis de Sellés-Pérez 2017, Tabla 21)
 *     pasada de % de TIEMPO a % de VELOCIDAD; el umbral es la CSS (decisión
 *     del entrenador, no el T800).
 */
export const ZONAS_POR_DEPORTE: Readonly<
  Record<DisciplineKind, ReadonlyArray<ZonaDefinida>>
> = {
  carrera: zonas([
    [0.6, 0.86],
    [0.86, 0.9],
    [0.9, 0.98],
    [0.98, 1.02],
    [1.02, 1.11],
    [1.11, 1.16],
    [1.16, 1.3],
    [1.3, 1.6],
  ]),
  ciclismo: zonas([
    [0.6, 0.73],
    [0.73, 0.78],
    [0.78, 0.98],
    [0.98, 1.02],
    [1.02, 1.23],
    [1.23, 1.29],
    [1.29, 1.5],
    [1.5, 2.0],
  ]),
  natacion: zonas([
    [0.6, 0.82],
    [0.82, 0.85],
    [0.85, 0.98],
    [0.98, 1.02],
    [1.02, 1.22],
    [1.22, 1.28],
    [1.28, 1.38],
    [1.38, 1.6],
  ]),
};

/**
 * IF (intensity factor) representativo de una zona: el CENTRO de su banda en
 * `ZONAS_POR_DEPORTE` (Z4 = 1,00 en los tres deportes). Es LA ÚNICA tabla de IF
 * por zona: la usan el TSS planificado desde el reparto de zonas
 * (`computeZoneWeightedTss`, lib/periodization/target-tss.ts), el peso de cada
 * sesión en el reparto del TSS semanal (`zoneIfForSessionWeight`) y el TSS
 * planificado de una estructura (`estimatePlannedTss`, lib/actividades/metrics.ts).
 * El exponente (IF² o IF³ en natación) NO va aquí: es `exponenteDelIf`
 * (lib/planning/doctrina-carga.ts).
 *
 * Decisión del entrenador, 21-oct-2026. Sustituye a dos tablas a mano que no
 * salían de las zonas y se contradecían (Z4 = 0,88 en una y 0,92 en la otra; Z1
 * = 0,55 en las dos).
 *
 * Sin deporte (una mezcla de varios, o un deporte sin zonas como el gimnasio):
 * la media de los centros de los tres. Un rango (`"Z3-Z4"`) se lee por su zona
 * más alta, como `zoneNumber`. `null` si el código no es Z1..Z8.
 */
export function ifDeLaZona(
  zone: string | null | undefined,
  discipline?: string | null,
): number | null {
  if (!zone) return null;
  const nums = zone.match(/\d+/g);
  if (!nums || nums.length === 0) return null;
  const n = Math.max(...nums.map(Number));
  if (!(n >= 1 && n <= 8)) return null;
  const centro = (kind: DisciplineKind) => {
    const z = ZONAS_POR_DEPORTE[kind][n - 1]!;
    return (z.pct_low + z.pct_high) / 2;
  };
  if (discipline === "carrera" || discipline === "ciclismo" || discipline === "natacion") {
    return centro(discipline);
  }
  return (centro("carrera") + centro("ciclismo") + centro("natacion")) / 3;
}

/**
 * Las 8 zonas de un deporte en una línea por zona, para un prompt de IA:
 * `Z4 Umbral anaeróbico: 98-102% de la velocidad de umbral`. Sale de
 * `ZONAS_POR_DEPORTE` —un prompt no puede llevar su propia tabla de %—.
 */
export function zonasParaPrompt(discipline: DisciplineKind): string {
  const de =
    discipline === "ciclismo"
      ? "de la potencia de umbral (FTP)"
      : discipline === "natacion"
        ? "de la velocidad de la CSS"
        : "de la velocidad de umbral";
  return ZONAS_POR_DEPORTE[discipline]
    .map(
      (z) =>
        `${z.zone_code} ${z.label}: ${Math.round(z.pct_low * 100)}-${Math.round(z.pct_high * 100)}% ${de}`,
    )
    .join("\n");
}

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
