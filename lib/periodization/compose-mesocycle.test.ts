import { describe, it, expect } from "vitest";
import {
  composeMesocycle,
  inferBlockModeFromObjective,
  resolveBlockMode,
  modeToZonesPhase,
  modeToUndulationPhase,
  easeTowardAerobic,
  DEFAULT_BASE_ZONE_TARGETS,
  RECOVERY_EASE_K,
} from "./compose-mesocycle";
import {
  BASE_HOURS_MULTIPLIER,
  TAPER_HOURS_MULTIPLIER,
  DELOAD_HOURS_MULTIPLIER,
  type BlockMode,
} from "./block-modes";
import { ZONE_FLOOR_PCT, type ZoneTargetRow, type DistanceBand } from "./zone-emphasis";

// ---------------------------------------------------------------------------
// Helpers de banda (low=Z1-Z2, mid=Z3-Z4, high=Z5-Z8)
// ---------------------------------------------------------------------------
type Band = "low" | "mid" | "high";
const bandOf = (z: string): Band =>
  z === "Z1" || z === "Z2" ? "low" : z === "Z3" || z === "Z4" ? "mid" : "high";
const bandShare = (rows: ZoneTargetRow[], band: Band) =>
  rows.filter((r) => bandOf(r.zone_code) === band).reduce((s, r) => s + r.target_pct, 0);
const sum = (rows: ZoneTargetRow[]) => rows.reduce((s, r) => s + r.target_pct, 0);
const lowShare = (rows: ZoneTargetRow[]) => bandShare(rows, "low");

// ---------------------------------------------------------------------------
// inferBlockModeFromObjective — texto libre del coach -> modo
// ---------------------------------------------------------------------------
describe("inferBlockModeFromObjective", () => {
  it("reconoce cada uno de los 4 modos por su lenguaje natural", () => {
    expect(inferBlockModeFromObjective("bloque de base aerobica para el invierno")).toBe("base");
    expect(inferBlockModeFromObjective("toca meter calidad de umbral")).toBe("calidad");
    expect(inferBlockModeFromObjective("semana de descarga para asimilar")).toBe("descarga");
    expect(inferBlockModeFromObjective("afinar para el campeonato")).toBe("afinamiento");
  });

  it("es insensible a acentos y mayusculas", () => {
    expect(inferBlockModeFromObjective("DESCARGA y recuperación")).toBe("descarga");
    expect(inferBlockModeFromObjective("trabajo específico de VO2")).toBe("calidad");
    expect(inferBlockModeFromObjective("Construir base AERÓBICA")).toBe("base");
    expect(inferBlockModeFromObjective("puesta a punto")).toBe("afinamiento");
  });

  it("respeta la precedencia afinamiento > descarga > calidad > base ante solapes", () => {
    // "afinar" gana a un "ritmo" (calidad) incidental
    expect(inferBlockModeFromObjective("afinar manteniendo el ritmo de carrera")).toBe("afinamiento");
    // "descarga" gana a un "base" incidental
    expect(inferBlockModeFromObjective("descarga sobre la base construida")).toBe("descarga");
    // "calidad" gana a un "volumen/base" incidental
    expect(inferBlockModeFromObjective("meter calidad sobre el volumen de base")).toBe("calidad");
  });

  it("devuelve null cuando ninguna palabra clave casa (o texto vacio)", () => {
    expect(inferBlockModeFromObjective("organizar el proximo mesociclo del atleta")).toBeNull();
    expect(inferBlockModeFromObjective("   ")).toBeNull();
    expect(inferBlockModeFromObjective("")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// resolveBlockMode — precedencia texto > explicito > default
// ---------------------------------------------------------------------------
describe("resolveBlockMode", () => {
  it("el texto del objetivo tiene prioridad sobre el modo explicito", () => {
    expect(resolveBlockMode("meter calidad", "base")).toEqual({ mode: "calidad", source: "objective_text" });
  });
  it("usa el modo explicito cuando el texto no sugiere nada", () => {
    expect(resolveBlockMode("organizar el proximo mesociclo", "afinamiento")).toEqual({
      mode: "afinamiento",
      source: "explicit",
    });
  });
  it("cae a 'base' (default) sin texto ni modo explicito", () => {
    expect(resolveBlockMode("zzz sin pistas", undefined)).toEqual({ mode: "base", source: "default" });
    expect(resolveBlockMode("zzz sin pistas", null)).toEqual({ mode: "base", source: "default" });
  });
});

// ---------------------------------------------------------------------------
// modeTo*Phase — mapeos de fase
// ---------------------------------------------------------------------------
describe("modeToZonesPhase / modeToUndulationPhase", () => {
  it("mapea el modo a la fase de ZONAS (MethodologyPhaseCode)", () => {
    expect(modeToZonesPhase("base")).toBe("base");
    expect(modeToZonesPhase("calidad")).toBe("build");
    expect(modeToZonesPhase("descarga")).toBe("base");
    expect(modeToZonesPhase("afinamiento")).toBe("race");
  });
  it("mapea el modo a la fase de ONDULACION (PlanPhase)", () => {
    expect(modeToUndulationPhase("base")).toBe("base");
    expect(modeToUndulationPhase("calidad")).toBe("build");
    expect(modeToUndulationPhase("descarga")).toBe("transition");
    expect(modeToUndulationPhase("afinamiento")).toBe("taper");
  });
});

// ---------------------------------------------------------------------------
// easeTowardAerobic — trasvase monotono a Z1/Z2, preserva la suma
// ---------------------------------------------------------------------------
describe("easeTowardAerobic", () => {
  const rows: ZoneTargetRow[] = [
    { zone_code: "Z1", target_pct: 20 },
    { zone_code: "Z2", target_pct: 30 },
    { zone_code: "Z3", target_pct: 20 },
    { zone_code: "Z5", target_pct: 30 },
  ];
  it("mueve peso de mid+high hacia low y preserva la suma", () => {
    const out = easeTowardAerobic(rows, 0.25);
    expect(lowShare(out)).toBeGreaterThan(lowShare(rows));
    expect(bandShare(out, "mid") + bandShare(out, "high")).toBeLessThan(
      bandShare(rows, "mid") + bandShare(rows, "high"),
    );
    expect(sum(out)).toBeCloseTo(100, 1);
  });
  it("k=0 no cambia nada (copia); no muta la entrada", () => {
    const snapshot = JSON.stringify(rows);
    const out = easeTowardAerobic(rows, 0);
    expect(out).toEqual(rows);
    expect(JSON.stringify(rows)).toBe(snapshot);
  });
  it("sin zonas aerobicas devuelve el reparto intacto (no inventa base)", () => {
    const noLow: ZoneTargetRow[] = [
      { zone_code: "Z3", target_pct: 50 },
      { zone_code: "Z5", target_pct: 50 },
    ];
    expect(easeTowardAerobic(noLow, 0.3)).toEqual(noLow);
  });
});

// ---------------------------------------------------------------------------
// composeMesocycle — la rejilla ENTERA
// ---------------------------------------------------------------------------
describe("composeMesocycle — estructura de la rejilla", () => {
  it("produce exactamente `weeks` microciclos, indexados 1..N", () => {
    for (const weeks of [2, 3, 4, 6, 8]) {
      const g = composeMesocycle({ weeks, mode: "base" });
      expect(g.microcycles).toHaveLength(weeks);
      expect(g.microcycles.map((w) => w.weekIndex)).toEqual(
        Array.from({ length: weeks }, (_, i) => i + 1),
      );
      expect(g.weeks).toBe(weeks);
    }
  });

  it("weeks=0 -> rejilla vacia (guard); no revienta", () => {
    const g = composeMesocycle({ weeks: 0, mode: "base" });
    expect(g.microcycles).toEqual([]);
    expect(g.weeks).toBe(0);
  });

  it("TODA semana de TODO modo/banda tiene zonas que suman ~100 y respetan el suelo Z1/Z2", () => {
    for (const mode of ["base", "calidad", "descarga", "afinamiento"] as BlockMode[]) {
      for (const db of ["long", "short", "all"] as DistanceBand[]) {
        const g = composeMesocycle({ weeks: 5, mode, distanceBand: db });
        for (const w of g.microcycles) {
          expect(sum(w.zoneTargets)).toBeCloseTo(100, 0);
          for (const z of w.zoneTargets) {
            if (z.zone_code === "Z1" || z.zone_code === "Z2") {
              expect(z.target_pct).toBeGreaterThanOrEqual(ZONE_FLOOR_PCT - 0.01);
            }
          }
        }
      }
    }
  });
});

describe("composeMesocycle — ondulacion de carga presente", () => {
  it("un bloque de carga (base 4 sem) ondula: rampa -> IMPACTO (pico) -> REC (valle)", () => {
    const g = composeMesocycle({ weeks: 4, mode: "base" });
    const types = g.microcycles.map((w) => w.type);
    const factors = g.microcycles.map((w) => w.loadFactor);
    // No es plano: hay mas de un valor de carga.
    expect(new Set(factors).size).toBeGreaterThan(1);
    // Contiene un pico de IMPACTO y un valle de REC.
    expect(types).toContain("IMPACTO");
    expect(types).toContain("REC");
    // El pico > 1 (semana de mayor carga) y el valle < 1 (descarga real).
    const impacto = g.microcycles.find((w) => w.type === "IMPACTO")!;
    const rec = g.microcycles.find((w) => w.type === "REC")!;
    expect(impacto.loadFactor).toBeGreaterThan(1);
    expect(rec.loadFactor).toBeLessThan(1);
    // relative_volume = hoursMultiplier(base>1) x loadFactor, tambien ondula.
    expect(new Set(g.microcycles.map((w) => w.relativeVolume)).size).toBeGreaterThan(1);
  });

  it("afinamiento ondula DESCENDENTE hacia la competicion (taper), semanas AJUSTE", () => {
    const g = composeMesocycle({ weeks: 4, mode: "afinamiento" });
    const factors = g.microcycles.map((w) => w.loadFactor);
    for (let i = 1; i < factors.length; i++) {
      expect(factors[i]).toBeLessThan(factors[i - 1]!); // estrictamente descendente
    }
    expect(g.microcycles.every((w) => w.type === "AJUSTE")).toBe(true);
  });

  it("descarga es un bloque de recuperacion plano y bajo (todas REC, volumen relativo < 1)", () => {
    const g = composeMesocycle({ weeks: 4, mode: "descarga" });
    expect(g.microcycles.every((w) => w.type === "REC")).toBe(true);
    expect(g.microcycles.every((w) => w.isDeload)).toBe(true);
    expect(g.microcycles.every((w) => w.relativeVolume < 1)).toBe(true);
  });
});

describe("composeMesocycle — el MODO mueve la distribucion como toca", () => {
  it("calidad @ LARGA sube la CALIDAD DE SU DISTANCIA (Z3-Z4) frente a base", () => {
    const calidad = composeMesocycle({ weeks: 4, mode: "calidad", distanceBand: "long" });
    const base = composeMesocycle({ weeks: 4, mode: "base", distanceBand: "long" });
    expect(bandShare(calidad.blockZoneTargets, "mid")).toBeGreaterThan(
      bandShare(base.blockZoneTargets, "mid"),
    );
  });

  it("calidad @ CORTA y @ 'all' suben la CALIDAD DE SU DISTANCIA (Z5+) frente a base", () => {
    for (const db of ["short", "all"] as DistanceBand[]) {
      const calidad = composeMesocycle({ weeks: 4, mode: "calidad", distanceBand: db });
      const base = composeMesocycle({ weeks: 4, mode: "base", distanceBand: db });
      expect(bandShare(calidad.blockZoneTargets, "high")).toBeGreaterThan(
        bandShare(base.blockZoneTargets, "high"),
      );
    }
  });

  it("base empuja hacia Z1/Z2 (mas base aerobica que calidad) y sube las horas del bloque", () => {
    const base = composeMesocycle({ weeks: 4, mode: "base", distanceBand: "all" });
    const calidad = composeMesocycle({ weeks: 4, mode: "calidad", distanceBand: "all" });
    expect(bandShare(base.blockZoneTargets, "low")).toBeGreaterThan(
      bandShare(calidad.blockZoneTargets, "low"),
    );
    expect(base.hoursMultiplier).toBe(BASE_HOURS_MULTIPLIER);
    expect(base.hoursMultiplier).toBeGreaterThan(1);
  });

  it("afinamiento MANTIENE la calidad; descarga la BAJA (misma distancia, contraste directo)", () => {
    // Larga: la calidad es la banda media (Z3-Z4).
    const afinL = composeMesocycle({ weeks: 4, mode: "afinamiento", distanceBand: "long" });
    const deloadL = composeMesocycle({ weeks: 4, mode: "descarga", distanceBand: "long" });
    expect(bandShare(afinL.blockZoneTargets, "mid")).toBeGreaterThan(
      bandShare(deloadL.blockZoneTargets, "mid"),
    );
    // Corta: la calidad es la banda alta (Z5+).
    const afinS = composeMesocycle({ weeks: 4, mode: "afinamiento", distanceBand: "short" });
    const deloadS = composeMesocycle({ weeks: 4, mode: "descarga", distanceBand: "short" });
    expect(bandShare(afinS.blockZoneTargets, "high")).toBeGreaterThan(
      bandShare(deloadS.blockZoneTargets, "high"),
    );
  });

  it("los multiplicadores de horas del modo son coherentes (base>1>afinamiento>descarga)", () => {
    const base = composeMesocycle({ weeks: 3, mode: "base" });
    const calidad = composeMesocycle({ weeks: 3, mode: "calidad" });
    const afin = composeMesocycle({ weeks: 3, mode: "afinamiento" });
    const deload = composeMesocycle({ weeks: 3, mode: "descarga" });
    expect(base.hoursMultiplier).toBe(BASE_HOURS_MULTIPLIER);
    expect(calidad.hoursMultiplier).toBe(1);
    expect(afin.hoursMultiplier).toBe(TAPER_HOURS_MULTIPLIER);
    expect(deload.hoursMultiplier).toBe(DELOAD_HOURS_MULTIPLIER);
    expect(base.hoursMultiplier).toBeGreaterThan(1);
    expect(afin.hoursMultiplier).toBeLessThan(1);
    expect(deload.hoursMultiplier).toBeLessThan(afin.hoursMultiplier); // deload mas profundo que taper
  });
});

describe("composeMesocycle — zonas por semana (recuperacion se suaviza, taper mantiene)", () => {
  it("en un bloque de carga, la semana REC es MAS aerobica que una semana de trabajo", () => {
    const g = composeMesocycle({ weeks: 4, mode: "calidad", distanceBand: "short" });
    const work = g.microcycles.find((w) => w.type === "CARGA" || w.type === "IMPACTO")!;
    const rec = g.microcycles.find((w) => w.type === "REC")!;
    expect(lowShare(rec.zoneTargets)).toBeGreaterThan(lowShare(work.zoneTargets));
    // La semana de trabajo lleva el caracter del bloque (sin suavizar).
    expect(work.zoneTargets).toEqual(g.blockZoneTargets);
  });

  it("afinamiento NO suaviza sus semanas (mantiene la calidad = caracter del bloque)", () => {
    const g = composeMesocycle({ weeks: 3, mode: "afinamiento", distanceBand: "long" });
    for (const w of g.microcycles) {
      expect(w.zoneTargets).toEqual(g.blockZoneTargets);
    }
  });

  it("inyectar una plantilla base propia se respeta (no usa el default)", () => {
    const custom: ZoneTargetRow[] = [
      { zone_code: "Z1", target_pct: 50 },
      { zone_code: "Z2", target_pct: 30 },
      { zone_code: "Z4", target_pct: 20 },
    ];
    const g = composeMesocycle({ weeks: 3, mode: "calidad", distanceBand: "long", baseZoneTargets: custom });
    // El default tiene Z5/Z6; esta plantilla no -> el bloque no debe introducir Z5/Z6.
    expect(g.blockZoneTargets.some((z) => z.zone_code === "Z5" || z.zone_code === "Z6")).toBe(false);
    expect(DEFAULT_BASE_ZONE_TARGETS.some((z) => z.zone_code === "Z5")).toBe(true);
  });
});

describe("composeMesocycle — metadatos del brief", () => {
  it("propaga banda de distancia (default 'all'), disciplina y fases derivadas del modo", () => {
    const g = composeMesocycle({ weeks: 4, mode: "afinamiento", discipline: "natacion" });
    expect(g.distanceBand).toBe("all");
    expect(g.discipline).toBe("natacion");
    expect(g.zonesPhase).toBe("race");
    expect(g.undulationPhase).toBe("taper");
    expect(RECOVERY_EASE_K).toBeGreaterThan(0);
  });
});
