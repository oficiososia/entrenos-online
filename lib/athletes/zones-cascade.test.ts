import { describe, it, expect } from "vitest";

import { formatZoneRange } from "@/lib/zones";

import { resolveAthleteZones, type ZonesCascadeInput } from "./zones-cascade";

/**
 * La cascada ÚNICA de zonas. Los datos son los del atleta real f9c8… el
 * 2026-10-11: umbral propio solo en natación (70 s/100 m) y nivel N8 en las
 * tres disciplinas. La app del atleta tiene una copia literal de este módulo
 * y de este test (`entrenos-atleta/lib/athlete/zones-cascade.test.ts`): si
 * los dos dejan de dar lo mismo, las dos apps vuelven a enseñar zonas
 * distintas al mismo atleta.
 */

function defs(disciplineId: number) {
  return [
    { discipline_id: disciplineId, zone_code: "Z2", label: "Z2", pct_low: 0.8, pct_high: 0.9, order_index: 2 },
    { discipline_id: disciplineId, zone_code: "Z4", label: "Z4", pct_low: 0.95, pct_high: 1.0, order_index: 4 },
  ];
}

const BASE: ZonesCascadeInput = {
  thresholds: [
    {
      discipline_id: 1,
      threshold_pace_seconds: 70,
      threshold_cycling_decimal: null,
      updated_at: "2026-05-29T16:36:05.803+00:00",
    },
  ],
  levels: [
    { discipline_id: 1, level_id: 8 },
    { discipline_id: 2, level_id: 8 },
    { discipline_id: 3, level_id: 8 },
  ],
  levelThresholds: [
    { discipline_id: 1, level_id: 8, z4_pace_seconds: 75, z4_cycling_decimal: null },
    { discipline_id: 2, level_id: 8, z4_pace_seconds: null, z4_cycling_decimal: 5.2 },
    { discipline_id: 3, level_id: 8, z4_pace_seconds: 200, z4_cycling_decimal: null },
  ],
  definitions: [...defs(1), ...defs(2), ...defs(3)],
  overrides: [],
};

describe("resolveAthleteZones — umbral del atleta, después nivel, después retoques", () => {
  it("el umbral propio manda sobre el nivel; sin él, el Z4 del nivel", () => {
    const [nado, bici, carrera] = resolveAthleteZones(BASE);

    expect(nado).toMatchObject({
      disciplineKind: "natacion",
      thresholdPaceSeconds: 70,
      thresholdSource: "athlete",
      thresholdUpdatedAt: "2026-05-29T16:36:05.803+00:00",
    });
    expect(bici).toMatchObject({
      disciplineKind: "ciclismo",
      thresholdCyclingDecimal: 5.2,
      thresholdSource: "level",
      thresholdUpdatedAt: null,
    });
    expect(carrera).toMatchObject({
      thresholdPaceSeconds: 200,
      thresholdSource: "level",
    });
    // Cada zona calculada dice de qué escalón viene.
    expect(nado.zones.every((z) => z.source === "athlete_threshold")).toBe(true);
    expect(bici.zones.every((z) => z.source === "level")).toBe(true);
  });

  it("un retoque manda sobre su zona campo a campo; uno vacío no cuenta como retoque", () => {
    const [, , carrera] = resolveAthleteZones({
      ...BASE,
      overrides: [
        { discipline_id: 3, zone_code: "Z4", low_value: 215, high_value: null },
        { discipline_id: 3, zone_code: "Z2", low_value: null, high_value: null },
      ],
    });
    const z4 = carrera.zones.find((z) => z.zoneCode === "Z4")!;
    const z2 = carrera.zones.find((z) => z.zoneCode === "Z2")!;

    expect(z4.source).toBe("override");
    expect(z4.low).toBe(215);
    expect(z4.high).toBe(200); // el alto calculado se conserva
    expect(z2.source).toBe("level");
  });

  it("sin umbral ni nivel: la disciplina sale, sin zonas y con origen «none»", () => {
    const [, bici] = resolveAthleteZones({ ...BASE, levels: [] });
    expect(bici).toMatchObject({ thresholdSource: "none", zones: [] });
  });

  it("basta el umbral: sin nivel en ninguna disciplina, un umbral propio saca las zonas (el caso del atleta importado)", () => {
    const [nado, bici, carrera] = resolveAthleteZones({
      ...BASE,
      levels: [],
      thresholds: [
        { discipline_id: 1, threshold_pace_seconds: 90, threshold_cycling_decimal: null, updated_at: "2026-10-20T10:00:00Z" },
        { discipline_id: 2, threshold_pace_seconds: null, threshold_cycling_decimal: 3.5, updated_at: "2026-10-20T10:00:00Z" },
        { discipline_id: 3, threshold_pace_seconds: 250, threshold_cycling_decimal: null, updated_at: "2026-10-20T10:00:00Z" },
      ],
    });
    for (const d of [nado, bici, carrera]) {
      expect(d.thresholdSource).toBe("athlete");
      expect(d.zones.length).toBeGreaterThan(0);
    }
  });

  it("la bici pinta en W/kg: sin umbral en W/kg (solo vatios en la fisiología) no hay zonas", () => {
    const [, bici] = resolveAthleteZones({ ...BASE, levels: [], thresholds: [] });
    expect(bici).toMatchObject({ thresholdSource: "none", zones: [] });
  });

  it("un umbral propio a cero no tapa al nivel", () => {
    const [, , carrera] = resolveAthleteZones({
      ...BASE,
      thresholds: [
        {
          discipline_id: 3,
          threshold_pace_seconds: 0,
          threshold_cycling_decimal: null,
          updated_at: "2026-10-01T00:00:00Z",
        },
      ],
    });
    expect(carrera).toMatchObject({ thresholdPaceSeconds: 200, thresholdSource: "level" });
  });
});

describe("resolveAthleteZones — la bici va en vatios, el peso no es requisito", () => {
  // Zonas de bici con las dos del test (Z2 80–90 %, Z4 95–100 %) del FTP.
  const SOLO_BICI: ZonesCascadeInput = {
    ...BASE,
    thresholds: [],
    levels: [],
    levelThresholds: [],
    definitions: defs(2),
  };

  it("FTP 283 W SIN peso → zonas en W (Z2 226–255 W), sin W/kg", () => {
    const [bici] = resolveAthleteZones({ ...SOLO_BICI, ftpWatts: 283, bodyWeightKg: null });

    expect(bici.thresholdCyclingWatts).toBe(283);
    expect(bici.thresholdSource).toBe("athlete");
    expect(bici.zones).toHaveLength(2);
    expect(bici.zones.every((z) => z.unit === "W")).toBe(true);
    const z2 = bici.zones.find((z) => z.zoneCode === "Z2")!;
    expect(z2.low).toBeCloseTo(226.4, 5);
    expect(z2.high).toBeCloseTo(254.7, 5);
    expect(formatZoneRange(z2, "ciclismo")).toBe("226–255 W");
    expect(bici.wkgZones).toEqual([]);
    expect(bici.wattsPerKg).toBeNull();
  });

  it("FTP 283 W CON peso → las mismas zonas en W, y los W/kg como dato secundario", () => {
    const sin = resolveAthleteZones({ ...SOLO_BICI, ftpWatts: 283, bodyWeightKg: null })[0];
    const [bici] = resolveAthleteZones({ ...SOLO_BICI, ftpWatts: 283, bodyWeightKg: 70.75 });

    expect(bici.zones).toEqual(sin.zones);
    expect(bici.wattsPerKg).toBe(4);
    expect(bici.wkgZones).toHaveLength(2);
    expect(formatZoneRange(bici.wkgZones.find((z) => z.zoneCode === "Z4")!, "ciclismo")).toBe(
      "3,80–4,00 W/kg",
    );
  });

  it("sin vatios, el W/kg propio × peso da los vatios (mismo FTP)", () => {
    const [bici] = resolveAthleteZones({
      ...SOLO_BICI,
      thresholds: [
        { discipline_id: 2, threshold_pace_seconds: null, threshold_cycling_decimal: 4, updated_at: "2026-10-20T10:00:00Z" },
      ],
      bodyWeightKg: 70,
    });
    expect(bici.thresholdCyclingWatts).toBe(280);
    expect(bici.thresholdCyclingDecimal).toBe(4);
    expect(bici.zones.every((z) => z.unit === "W")).toBe(true);
  });

  it("los vatios mandan sobre el W/kg propio y sobre el nivel; el ancla del nivel no se arrastra", () => {
    const [bici] = resolveAthleteZones({ ...BASE, ftpWatts: 283, bodyWeightKg: null }).filter(
      (d) => d.disciplineKind === "ciclismo",
    );
    expect(bici.thresholdSource).toBe("athlete");
    expect(bici.thresholdCyclingDecimal).toBeNull();
    expect(bici.thresholdCyclingWatts).toBe(283);
  });

  it("ancla de nivel en W/kg y sin peso ni vatios: las zonas quedan en W/kg", () => {
    const [bici] = resolveAthleteZones(BASE).filter((d) => d.disciplineKind === "ciclismo");
    expect(bici.thresholdCyclingWatts).toBeNull();
    expect(bici.zones.every((z) => z.unit == null)).toBe(true);
    expect(formatZoneRange(bici.zones[0], "ciclismo")).toContain("W/kg");
  });

  it("un retoque de bici (W/kg) se aplica a las zonas en W solo si hay peso", () => {
    const retoque = [{ discipline_id: 2, zone_code: "Z4", low_value: 3, high_value: 4 }];
    const [con] = resolveAthleteZones({ ...SOLO_BICI, ftpWatts: 283, bodyWeightKg: 70, overrides: retoque });
    const z4 = con.zones.find((z) => z.zoneCode === "Z4")!;
    expect(z4).toMatchObject({ source: "override", low: 210, high: 280 });

    const [sin] = resolveAthleteZones({ ...SOLO_BICI, ftpWatts: 283, bodyWeightKg: null, overrides: retoque });
    expect(sin.zones.find((z) => z.zoneCode === "Z4")!.source).toBe("athlete_threshold");
  });
});
