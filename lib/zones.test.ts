import { describe, it, expect } from "vitest";
import {
  computePaceZone,
  computePowerZone,
  computeAthleteZones,
  formatZoneRange,
  type DisciplineKind,
} from "@/lib/zones";

// Definiciones de zonas idénticas al seed de la migración.
const DEFS = [
  { zone_code: "Z1", label: "Recuperación", pct_low: 0.6, pct_high: 0.75, order_index: 1 },
  { zone_code: "Z2", label: "Aeróbico base", pct_low: 0.75, pct_high: 0.85, order_index: 2 },
  { zone_code: "Z3", label: "Tempo", pct_low: 0.85, pct_high: 0.94, order_index: 3 },
  { zone_code: "Z4", label: "Umbral", pct_low: 0.94, pct_high: 1.05, order_index: 4 },
  { zone_code: "Z5", label: "Sobre-umbral", pct_low: 1.05, pct_high: 1.12, order_index: 5 },
  { zone_code: "Z6", label: "VO2max", pct_low: 1.12, pct_high: 1.2, order_index: 6 },
  { zone_code: "Z7", label: "Anaeróbico", pct_low: 1.2, pct_high: 1.35, order_index: 7 },
  { zone_code: "Z8", label: "Neuromuscular", pct_low: 1.35, pct_high: 1.6, order_index: 8 },
];

describe("computePaceZone (dirección inversa del pace)", () => {
  it("carrera umbral 240s, Z2 (0.75-0.85) → 5:20 (lento) a 4:42 (rápido)", () => {
    const { slowest, fastest } = computePaceZone(240, 0.75, 0.85);
    // 240/0.75 = 320s = 5:20/km (más lento que umbral)
    expect(slowest).toBeCloseTo(320, 5);
    // 240/0.85 = 282.35s ≈ 4:42/km
    expect(fastest).toBeCloseTo(282.353, 2);
    // El extremo lento debe tener MÁS segundos que el rápido.
    expect(slowest).toBeGreaterThan(fastest);
  });

  it("carrera umbral 240s, Z6 (1.12-1.20) → 3:34 a 3:20 (más rápido que umbral)", () => {
    const { slowest, fastest } = computePaceZone(240, 1.12, 1.2);
    // 240/1.12 = 214.28s ≈ 3:34
    expect(slowest).toBeCloseTo(214.286, 2);
    // 240/1.20 = 200s = 3:20
    expect(fastest).toBeCloseTo(200, 5);
    expect(slowest).toBeGreaterThan(fastest);
  });
});

describe("computePowerZone (ciclismo, directo)", () => {
  it("FTP 4.0 W/kg, Z6 (1.12-1.20) → 4.48-4.80 W/kg", () => {
    const { low, high } = computePowerZone(4.0, 1.12, 1.2);
    expect(low).toBeCloseTo(4.48, 5);
    expect(high).toBeCloseTo(4.8, 5);
    expect(high).toBeGreaterThan(low);
  });
});

describe("computeAthleteZones", () => {
  it("carrera con umbral 240s devuelve 8 zonas ordenadas y Z6 correcta", () => {
    const zones = computeAthleteZones({
      discipline: "carrera",
      thresholdPaceSeconds: 240,
      definitions: DEFS,
    });
    expect(zones).toHaveLength(8);
    expect(zones.map((z) => z.zoneCode)).toEqual([
      "Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8",
    ]);
    const z6 = zones.find((z) => z.zoneCode === "Z6")!;
    // low = más lento (más segundos), high = más rápido (menos segundos)
    expect(z6.low).toBeCloseTo(214.286, 2);
    expect(z6.high).toBeCloseTo(200, 5);
    expect(z6.low).toBeGreaterThan(z6.high);
  });

  it("ciclismo con FTP 4.0 devuelve W/kg directos (low < high)", () => {
    const zones = computeAthleteZones({
      discipline: "ciclismo",
      thresholdCyclingDecimal: 4.0,
      definitions: DEFS,
    });
    expect(zones).toHaveLength(8);
    const z6 = zones.find((z) => z.zoneCode === "Z6")!;
    expect(z6.low).toBeCloseTo(4.48, 5);
    expect(z6.high).toBeCloseTo(4.8, 5);
    expect(z6.high).toBeGreaterThan(z6.low);
  });

  it("natación usa pace en seg/100m", () => {
    // CSS 90s/100m (1:30). Z4 (0.94-1.05) → 95.7s (lento) a 85.7s (rápido)
    const zones = computeAthleteZones({
      discipline: "natacion",
      thresholdPaceSeconds: 90,
      definitions: DEFS,
    });
    const z4 = zones.find((z) => z.zoneCode === "Z4")!;
    expect(z4.low).toBeCloseTo(90 / 0.94, 2);
    expect(z4.high).toBeCloseTo(90 / 1.05, 2);
    expect(z4.low).toBeGreaterThan(z4.high);
  });

  it("devuelve [] si falta el umbral correspondiente", () => {
    expect(
      computeAthleteZones({
        discipline: "carrera",
        thresholdPaceSeconds: null,
        definitions: DEFS,
      }),
    ).toEqual([]);
    expect(
      computeAthleteZones({
        discipline: "ciclismo",
        thresholdCyclingDecimal: null,
        definitions: DEFS,
      }),
    ).toEqual([]);
  });
});

describe("formatZoneRange", () => {
  it("carrera → 'm:ss–m:ss /km' (rápido a lento)", () => {
    const range = { zoneCode: "Z2", label: "Aeróbico base", low: 320, high: 282.353 };
    expect(formatZoneRange(range, "carrera" as DisciplineKind)).toBe("4:42–5:20 /km");
  });

  it("natación → '/100m'", () => {
    const range = { zoneCode: "Z4", label: "Umbral", low: 90 / 0.94, high: 90 / 1.05 };
    // high = 85.7s ≈ 1:26 ; low = 95.7s ≈ 1:36
    expect(formatZoneRange(range, "natacion" as DisciplineKind)).toBe("1:26–1:36 /100m");
  });

  it("ciclismo → 'W/kg' con COMA decimal", () => {
    const range = { zoneCode: "Z6", label: "VO2max", low: 4.48, high: 4.8 };
    expect(formatZoneRange(range, "ciclismo" as DisciplineKind)).toBe("4,48–4,80 W/kg");
  });

  // Cuando el atleta no tiene umbral, `computePaceZone` propaga 0 a los dos
  // extremos y esto imprimía "—–—": tres rayas que no se leen como "no hay
  // dato" sino como texto roto.
  it("sin dato en un extremo → '—' entero, no un rango de rayas", () => {
    const sinUmbral = { zoneCode: "Z4", label: "Umbral", low: 0, high: 0 };
    expect(formatZoneRange(sinUmbral, "carrera" as DisciplineKind)).toBe("—");
    expect(formatZoneRange(sinUmbral, "natacion" as DisciplineKind)).toBe("—");
    expect(formatZoneRange(sinUmbral, "ciclismo" as DisciplineKind)).toBe("—");
    const medio = { zoneCode: "Z4", label: "Umbral", low: 250, high: Number.NaN };
    expect(formatZoneRange(medio, "carrera" as DisciplineKind)).toBe("—");
  });
});
