import { describe, it, expect } from "vitest";
import {
  blockModeToEngineParams,
  applyBlockMode,
  distanceQualityBand,
  suggestBlockModeByPhase,
  qualityFactorForZone,
  resolveEffectiveBlockMode,
  BLOCK_MODES,
  BASE_HOURS_MULTIPLIER,
  TAPER_HOURS_MULTIPLIER,
  DELOAD_HOURS_MULTIPLIER,
  type BlockMode,
} from "./block-modes";
import {
  applyZoneEmphasis,
  computeLimiterZoneBias,
  DIAL_SCALE,
  DIAL_HARD_CAP,
  ZONE_FLOOR_PCT,
  type ZoneTargetRow,
  type DistanceBand,
  type MethodologyPhaseCode,
} from "./zone-emphasis";

// Vector base con las 3 bandas pobladas por encima del floor (para que los
// desplazamientos sean visibles y no queden enmascarados por el suelo aerobico).
const BASE: ZoneTargetRow[] = [
  { zone_code: "Z1", target_pct: 26 },
  { zone_code: "Z2", target_pct: 34 },
  { zone_code: "Z3", target_pct: 14 },
  { zone_code: "Z4", target_pct: 12 },
  { zone_code: "Z5", target_pct: 9 },
  { zone_code: "Z6", target_pct: 5 },
];

type Band = "low" | "mid" | "high";
const bandOf = (z: string): Band =>
  z === "Z1" || z === "Z2" ? "low" : z === "Z3" || z === "Z4" ? "mid" : "high";
const bandShare = (rows: ZoneTargetRow[], band: Band) =>
  rows.filter((r) => bandOf(r.zone_code) === band).reduce((s, r) => s + r.target_pct, 0);

const baseline = (phase: MethodologyPhaseCode, distanceBand: DistanceBand) =>
  applyZoneEmphasis({ baseZoneTargets: BASE, phase, distanceBand }).zoneTargets;
const applied = (mode: BlockMode, phase: MethodologyPhaseCode, distanceBand: DistanceBand) =>
  applyBlockMode({ baseZoneTargets: BASE, phase, mode, distanceBand }).zoneTargets;

describe("distanceQualityBand — la calidad especifica de cada distancia", () => {
  it("larga -> banda media (Z3-Z4, ritmo de competicion)", () => {
    expect(distanceQualityBand("long")).toBe("mid");
  });
  it("corta/all -> banda alta (Z5+, VO2/anaerobico)", () => {
    expect(distanceQualityBand("short")).toBe("high");
    expect(distanceQualityBand("all")).toBe("high");
  });
});

describe("qualityFactorForZone — pre-multiplicador con el contrato del dial", () => {
  it("banda null -> factor 1 en todas las zonas (el modo no toca la calidad)", () => {
    for (const z of ["Z1", "Z3", "Z6"]) {
      expect(qualityFactorForZone(z, { band: null, strength: 1 })).toBe(1);
    }
  });
  it("solo mueve la banda objetivo; el resto queda x1", () => {
    const bias = { band: "mid" as const, strength: 1 };
    expect(qualityFactorForZone("Z3", bias)).toBeCloseTo(1 + DIAL_SCALE, 6);
    expect(qualityFactorForZone("Z4", bias)).toBeCloseTo(1 + DIAL_SCALE, 6);
    expect(qualityFactorForZone("Z1", bias)).toBe(1);
    expect(qualityFactorForZone("Z6", bias)).toBe(1);
  });
  it("strength negativo baja la banda objetivo; el swing respeta DIAL_HARD_CAP", () => {
    expect(qualityFactorForZone("Z6", { band: "high", strength: -1 })).toBeCloseTo(1 - DIAL_SCALE, 6);
    // strength fuera de rango se clampa y nunca supera el cap.
    expect(qualityFactorForZone("Z6", { band: "high", strength: 9 })).toBeLessThanOrEqual(1 + DIAL_HARD_CAP + 1e-9);
    expect(qualityFactorForZone("Z6", { band: "high", strength: -9 })).toBeGreaterThanOrEqual(1 - DIAL_HARD_CAP - 1e-9);
  });
});

describe("blockModeToEngineParams — traduccion de cada modo a los knobs existentes", () => {
  it("cubre exactamente los 4 modos", () => {
    expect(BLOCK_MODES).toEqual(["base", "calidad", "descarga", "afinamiento"]);
  });

  it("base: horas ↑ y dial de volumen que sube Z1/Z2 (sin perseguir calidad)", () => {
    const p = blockModeToEngineParams("base", "all");
    expect(p.hoursMultiplier).toBe(BASE_HOURS_MULTIPLIER);
    expect(p.hoursMultiplier).toBeGreaterThan(1);
    expect(p.dials.volume_vs_intensity).toBeGreaterThan(0);
    expect(p.qualityBias.band).toBeNull();
  });

  it("calidad: horas ~normal y qualityBias +1 en la banda de SU distancia", () => {
    const long = blockModeToEngineParams("calidad", "long");
    const short = blockModeToEngineParams("calidad", "short");
    expect(long.hoursMultiplier).toBe(1);
    expect(long.qualityBias).toEqual({ band: "mid", strength: 1 });
    expect(short.qualityBias).toEqual({ band: "high", strength: 1 });
  });

  it("descarga: horas ↓↓ (mas profundo que el taper) y qualityBias +1 (CONSERVA la calidad, P8)", () => {
    const p = blockModeToEngineParams("descarga", "long");
    expect(p.hoursMultiplier).toBe(DELOAD_HOURS_MULTIPLIER);
    expect(p.hoursMultiplier).toBeLessThan(1);
    expect(p.hoursMultiplier).toBeLessThan(TAPER_HOURS_MULTIPLIER); // descarga ↓↓ < afinamiento ↓
    // Doctrina MEDIDA (P8, metodologia-destilada.md): en descarga NO se baja la
    // intensidad para bajar la carga — el recorte cae sobre el volumen aerobico.
    // Este assert era `toBeLessThan(0)` y codificaba justo lo contrario.
    expect(p.qualityBias.strength).toBeGreaterThan(0);
    expect(p.qualityBias.band).toBe("mid"); // distance-aware
    // Y ya no empuja a Z1/Z2: el aerobico es exactamente lo que se recorta.
    expect(p.dials).toEqual({});
  });

  it("afinamiento: horas ↓ pero qualityBias +1 en la banda de su distancia (mantiene calidad)", () => {
    const long = blockModeToEngineParams("afinamiento", "long");
    const short = blockModeToEngineParams("afinamiento", "short");
    expect(long.hoursMultiplier).toBe(TAPER_HOURS_MULTIPLIER);
    expect(long.hoursMultiplier).toBeLessThan(1);
    expect(long.qualityBias).toEqual({ band: "mid", strength: 1 });
    expect(short.qualityBias).toEqual({ band: "high", strength: 1 });
  });
});

describe("applyBlockMode — efecto aplicado, distance-aware (el nucleo del task)", () => {
  it("calidad @ LARGA sube Z3-Z4 y NO sube Z5+ (arregla el hallazgo del especifico ciego)", () => {
    const base = baseline("build", "long");
    const mode = applied("calidad", "build", "long");
    expect(bandShare(mode, "mid")).toBeGreaterThan(bandShare(base, "mid"));
    // La calidad de larga NO es Z5+: la banda alta no debe subir respecto al neutro.
    expect(bandShare(mode, "high")).toBeLessThanOrEqual(bandShare(base, "high") + 1e-9);
  });

  it("calidad @ CORTA sube Z5+ (la calidad de corta es VO2/anaerobico)", () => {
    const base = baseline("build", "short");
    const mode = applied("calidad", "build", "short");
    expect(bandShare(mode, "high")).toBeGreaterThan(bandShare(base, "high"));
  });

  it("calidad @ 'all' se comporta como corta (sube Z5+)", () => {
    const base = baseline("build", "all");
    const mode = applied("calidad", "build", "all");
    expect(bandShare(mode, "high")).toBeGreaterThan(bandShare(base, "high"));
  });

  it("base: horas ↑ y distribucion hacia Z1/Z2 (low sube, high baja)", () => {
    const base = baseline("build", "short");
    const res = applyBlockMode({ baseZoneTargets: BASE, phase: "build", mode: "base", distanceBand: "short" });
    expect(res.hoursMultiplier).toBeGreaterThan(1);
    expect(bandShare(res.zoneTargets, "low")).toBeGreaterThan(bandShare(base, "low"));
    expect(bandShare(res.zoneTargets, "high")).toBeLessThan(bandShare(base, "high"));
  });

  it("descarga: baja horas y CONSERVA la calidad de su distancia (corta -> high arriba; larga -> mid arriba)", () => {
    // ANTES este test exigia que la calidad BAJARA. El histórico del entrenador
    // (P8) dice lo contrario: en 10 de 11 semanas de descarga sigue prescribiendo
    // Z4+ (en 6 hasta Z8) y el % de tiempo en zonas altas SUBE +2,6pp — porque lo
    // que desaparece de la semana es el rodaje, no las series.
    const resShort = applyBlockMode({ baseZoneTargets: BASE, phase: "build", mode: "descarga", distanceBand: "short" });
    expect(resShort.hoursMultiplier).toBeLessThan(1);
    expect(bandShare(resShort.zoneTargets, "high")).toBeGreaterThan(bandShare(baseline("build", "short"), "high"));

    const resLong = applyBlockMode({ baseZoneTargets: BASE, phase: "build", mode: "descarga", distanceBand: "long" });
    expect(resLong.hoursMultiplier).toBeLessThan(1);
    expect(bandShare(resLong.zoneTargets, "mid")).toBeGreaterThan(bandShare(baseline("build", "long"), "mid"));
  });

  it("afinamiento: baja horas pero MANTIENE la calidad (no la baja) — larga sostiene Z3-Z4, corta Z5+", () => {
    // Larga: horas abajo, mid NO baja respecto al neutro (de hecho la sostiene arriba).
    const resLong = applyBlockMode({ baseZoneTargets: BASE, phase: "build", mode: "afinamiento", distanceBand: "long" });
    expect(resLong.hoursMultiplier).toBeLessThan(1);
    expect(bandShare(resLong.zoneTargets, "mid")).toBeGreaterThanOrEqual(bandShare(baseline("build", "long"), "mid") - 1e-9);
    // Y no sube Z5+ en larga (la calidad de larga es Z3-Z4).
    expect(bandShare(resLong.zoneTargets, "high")).toBeLessThanOrEqual(bandShare(baseline("build", "long"), "high") + 1e-9);

    // Corta: sostiene Z5+.
    const resShort = applyBlockMode({ baseZoneTargets: BASE, phase: "build", mode: "afinamiento", distanceBand: "short" });
    expect(resShort.hoursMultiplier).toBeLessThan(1);
    expect(bandShare(resShort.zoneTargets, "high")).toBeGreaterThanOrEqual(bandShare(baseline("build", "short"), "high") - 1e-9);
  });

  it("descarga y afinamiento comparten POSTURA (ambos sostienen la calidad); se diferencian en las HORAS", () => {
    // ANTES el contraste era "afinamiento mantiene / descarga baja". Con P8 los
    // dos hacen lo mismo con la DISTRIBUCION (recortar volumen sosteniendo la
    // intensidad) y lo que los separa es la PROFUNDIDAD del recorte de horas.
    const afin = applied("afinamiento", "build", "long");
    const deload = applied("descarga", "build", "long");
    expect(bandShare(deload, "mid")).toBeCloseTo(bandShare(afin, "mid"), 6);

    const afinS = applied("afinamiento", "build", "short");
    const deloadS = applied("descarga", "build", "short");
    expect(bandShare(deloadS, "high")).toBeCloseTo(bandShare(afinS, "high"), 6);

    // La diferencia REAL entre los dos modos (0,67 vs 0,88).
    expect(blockModeToEngineParams("descarga", "long").hoursMultiplier).toBeLessThan(
      blockModeToEngineParams("afinamiento", "long").hoursMultiplier,
    );
  });

  it("descarga vs afinamiento: descarga recorta MAS horas que afinamiento", () => {
    const deload = applyBlockMode({ baseZoneTargets: BASE, phase: "build", mode: "descarga", distanceBand: "long" });
    const afin = applyBlockMode({ baseZoneTargets: BASE, phase: "build", mode: "afinamiento", distanceBand: "long" });
    expect(deload.hoursMultiplier).toBeLessThan(afin.hoursMultiplier);
  });
});

describe("applyBlockMode — invariantes heredados de applyZoneEmphasis (no se rompen)", () => {
  it("todo modo/fase/distancia mantiene suma ~100 y floor aerobico Z1/Z2 >= 2%", () => {
    for (const mode of BLOCK_MODES as BlockMode[]) {
      for (const phase of ["base", "build", "peak", "race"] as MethodologyPhaseCode[]) {
        for (const db of ["short", "long", "all"] as DistanceBand[]) {
          const rows = applied(mode, phase, db);
          const sum = rows.reduce((s, r) => s + r.target_pct, 0);
          expect(sum).toBeCloseTo(100, 0);
          for (const r of rows) {
            if (r.zone_code === "Z1" || r.zone_code === "Z2") {
              expect(r.target_pct).toBeGreaterThanOrEqual(ZONE_FLOOR_PCT - 0.01);
            }
          }
        }
      }
    }
  });

  it("array vacio no revienta (hereda el guard de applyZoneEmphasis) y adjunta el hoursMultiplier del modo", () => {
    const res = applyBlockMode({ baseZoneTargets: [], phase: "build", mode: "base", distanceBand: "long" });
    expect(res.zoneTargets).toEqual([]);
    expect(res.hoursMultiplier).toBe(BASE_HOURS_MULTIPLIER);
  });

  it("el limiterBias externo (control SEPARADO) se compone: sube Z2 sin romper el modo", () => {
    const bias = computeLimiterZoneBias(BASE, true, 0.7, 0.1);
    const withLimiter = applyBlockMode({
      baseZoneTargets: BASE,
      phase: "build",
      mode: "calidad",
      distanceBand: "short",
      limiterBias: bias,
    }).zoneTargets;
    const without = applied("calidad", "build", "short");
    const z2With = withLimiter.find((z) => z.zone_code === "Z2")?.target_pct ?? 0;
    const z2Without = without.find((z) => z.zone_code === "Z2")?.target_pct ?? 0;
    expect(z2With).toBeGreaterThan(z2Without);
    const sum = withLimiter.reduce((s, r) => s + r.target_pct, 0);
    expect(sum).toBeCloseTo(100, 0);
  });

  it("no muta el array de entrada (baseZoneTargets intacto)", () => {
    const input: ZoneTargetRow[] = [
      { zone_code: "Z1", target_pct: 40 },
      { zone_code: "Z3", target_pct: 30 },
      { zone_code: "Z6", target_pct: 30 },
    ];
    const snapshot = JSON.stringify(input);
    applyBlockMode({ baseZoneTargets: input, phase: "peak", mode: "calidad", distanceBand: "long" });
    expect(JSON.stringify(input)).toBe(snapshot);
  });
});

describe("resolveEffectiveBlockMode — increment 2: el modo por-mesociclo (BD) manda sobre el fallback plano", () => {
  it("mapa ausente (undefined) -> usa el fallback plano", () => {
    expect(resolveEffectiveBlockMode("meso-1", undefined, "calidad")).toBe("calidad");
  });

  it("mapa presente pero sin entrada para este mesociclo -> usa el fallback plano", () => {
    const map = new Map<string, BlockMode | null>([["meso-2", "base"]]);
    expect(resolveEffectiveBlockMode("meso-1", map, "calidad")).toBe("calidad");
  });

  it("mapa con modo propio para este mesociclo -> gana sobre el fallback (BD manda)", () => {
    const map = new Map<string, BlockMode | null>([["meso-1", "afinamiento"]]);
    expect(resolveEffectiveBlockMode("meso-1", map, "calidad")).toBe("afinamiento");
  });

  it("entrada explicita null en el mapa (mesociclo sin modo declarado en BD) -> cae al fallback, NO se bloquea en null", () => {
    const map = new Map<string, BlockMode | null>([["meso-1", null]]);
    expect(resolveEffectiveBlockMode("meso-1", map, "descarga")).toBe("descarga");
  });

  it("sin mapa Y sin fallback -> null (comportamiento identico a antes de it17)", () => {
    expect(resolveEffectiveBlockMode("meso-1", undefined, undefined)).toBeNull();
    expect(resolveEffectiveBlockMode("meso-1", null, null)).toBeNull();
  });

  it("mapa con null Y fallback ausente -> null", () => {
    const map = new Map<string, BlockMode | null>([["meso-1", null]]);
    expect(resolveEffectiveBlockMode("meso-1", map, undefined)).toBeNull();
  });
});

describe("suggestBlockModeByPhase — el copiloto propone el modo por fase", () => {
  it("mapea cada fase canonica (training_phases.code, ES) a su modo", () => {
    expect(suggestBlockModeByPhase("base")).toBe("base");
    expect(suggestBlockModeByPhase("especifico")).toBe("calidad");
    expect(suggestBlockModeByPhase("pico")).toBe("calidad");
    expect(suggestBlockModeByPhase("descarga")).toBe("afinamiento");
    expect(suggestBlockModeByPhase("transicion")).toBe("descarga");
    expect(suggestBlockModeByPhase("mantenimiento")).toBe("base");
  });

  it("acepta tambien los codigos ingleses del motor/metodologia", () => {
    expect(suggestBlockModeByPhase("build")).toBe("calidad");
    expect(suggestBlockModeByPhase("peak")).toBe("calidad");
    expect(suggestBlockModeByPhase("taper")).toBe("afinamiento");
    expect(suggestBlockModeByPhase("race")).toBe("afinamiento");
    expect(suggestBlockModeByPhase("recovery")).toBe("descarga");
  });

  it("es case-insensitive y tolera espacios", () => {
    expect(suggestBlockModeByPhase("  ESPECIFICO ")).toBe("calidad");
    expect(suggestBlockModeByPhase("Pico")).toBe("calidad");
  });

  it("codigo desconocido -> base (fallback seguro)", () => {
    expect(suggestBlockModeByPhase("")).toBe("base");
    expect(suggestBlockModeByPhase("no-existe")).toBe("base");
  });

  it("isDeload TIENE PRECEDENCIA: cualquier fase marcada deload -> descarga", () => {
    expect(suggestBlockModeByPhase("base", "long", true)).toBe("descarga");
    expect(suggestBlockModeByPhase("especifico", "short", true)).toBe("descarga");
    expect(suggestBlockModeByPhase("pico", "all", true)).toBe("descarga");
    // isDeload=false / undefined -> se ignora, manda la fase.
    expect(suggestBlockModeByPhase("base", "long", false)).toBe("base");
  });

  it("la banda de distancia NO cambia el modo elegido (solo como se expande, aguas abajo)", () => {
    for (const band of ["long", "short", "all"] as const) {
      expect(suggestBlockModeByPhase("base", band)).toBe("base");
      expect(suggestBlockModeByPhase("especifico", band)).toBe("calidad");
      expect(suggestBlockModeByPhase("descarga", band)).toBe("afinamiento");
    }
  });

  it("siempre devuelve un BlockMode valido para las fases canonicas", () => {
    for (const phase of ["base", "especifico", "pico", "descarga", "transicion", "mantenimiento"]) {
      expect(BLOCK_MODES).toContain(suggestBlockModeByPhase(phase));
    }
  });
});
