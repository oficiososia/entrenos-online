import { describe, it, expect } from "vitest";
import {
  proposeMesocycleStructure,
  buildMesocycleStructure,
  fromMetaPhase,
  type ProposeInput,
} from "@/lib/methodologies/propose-structure";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Standard set of training_phases as seeded in the actual DB:
 * base, especifico, pico, descarga, transicion
 */
const STANDARD_PHASES = [
  { id: "1", code: "base", name: "Base" },
  { id: "2", code: "especifico", name: "Específico" },
  { id: "3", code: "pico", name: "Pico" },
  { id: "4", code: "descarga", name: "Descarga" },
  { id: "5", code: "transicion", name: "Transición" },
];

/** Alternative phases matching a "preparatorio/competicion" naming convention */
const EXTENDED_PHASES = [
  { id: "1", code: "preparatorio_general", name: "Preparatorio General" },
  { id: "2", code: "preparatorio_especial", name: "Preparatorio Especial" },
  { id: "3", code: "pre_competicion", name: "Pre-Competición" },
  { id: "4", code: "competicion", name: "Competición" },
  { id: "5", code: "transicion", name: "Transición" },
];

/**
 * Builds a ProposeInput with sane defaults and the standard phases.
 * Dates: 2026-01-05 (Monday) + n weeks - 1 days.
 */
function makeInput(
  overrides: Partial<ProposeInput> & { weeks?: number },
): ProposeInput {
  const start = overrides.start_date ?? "2026-01-05"; // Monday
  const end =
    overrides.end_date ??
    (() => {
      const weeks = overrides.weeks ?? 12;
      const d = new Date(
        Date.UTC(
          Number(start.slice(0, 4)),
          Number(start.slice(5, 7)) - 1,
          Number(start.slice(8, 10)),
          12,
        ),
      );
      d.setUTCDate(d.getUTCDate() + weeks * 7 - 1);
      return d.toISOString().slice(0, 10);
    })();
  return {
    methodology_code: overrides.methodology_code ?? "polarized_80_20",
    start_date: start,
    end_date: end,
    event_date: overrides.event_date ?? null,
    available_phases: overrides.available_phases ?? STANDARD_PHASES,
  };
}

/** Sum of all .weeks in the proposal */
function totalProposedWeeks(result: ReturnType<typeof proposeMesocycleStructure>) {
  return result.reduce((acc, m) => acc + m.weeks, 0);
}

// ---------------------------------------------------------------------------
// fromMetaPhase tests
// ---------------------------------------------------------------------------

describe("fromMetaPhase — project DB codes (base/especifico/pico/descarga/transicion)", () => {
  it("base → base", () => {
    expect(fromMetaPhase("base", STANDARD_PHASES)).toBe("base");
  });

  it("build → especifico", () => {
    expect(fromMetaPhase("build", STANDARD_PHASES)).toBe("especifico");
  });

  it("peak → pico", () => {
    expect(fromMetaPhase("peak", STANDARD_PHASES)).toBe("pico");
  });

  it("race → descarga (closest semantic match for taper/race)", () => {
    expect(fromMetaPhase("race", STANDARD_PHASES)).toBe("descarga");
  });

  it("falls back to first phase when no match found", () => {
    const onlyBase = [{ id: "1", code: "only_base", name: "Only Base" }];
    expect(fromMetaPhase("race", onlyBase)).toBe("only_base");
  });

  it("returns meta name when available_phases is empty", () => {
    expect(fromMetaPhase("build", [])).toBe("build");
  });
});

describe("fromMetaPhase — extended phases (preparatorio_general/competicion)", () => {
  it("base → preparatorio_general", () => {
    expect(fromMetaPhase("base", EXTENDED_PHASES)).toBe("preparatorio_general");
  });

  it("build → preparatorio_especial", () => {
    expect(fromMetaPhase("build", EXTENDED_PHASES)).toBe("preparatorio_especial");
  });

  it("peak → pre_competicion", () => {
    expect(fromMetaPhase("peak", EXTENDED_PHASES)).toBe("pre_competicion");
  });

  it("race → competicion (not pre_competicion)", () => {
    expect(fromMetaPhase("race", EXTENDED_PHASES)).toBe("competicion");
  });
});

// ---------------------------------------------------------------------------
// Polarized 80/20 — 12 weeks
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — polarized_80_20, 12 weeks", () => {
  it("returns 4 phases (base, build, peak, race)", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    const metas = result.map((m) => m.meta_phase);
    expect(metas).toContain("base");
    expect(metas).toContain("build");
    expect(metas).toContain("peak");
    expect(metas).toContain("race");
    expect(result.length).toBe(4);
  });

  it("total weeks == 12", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    expect(totalProposedWeeks(result)).toBe(12);
  });

  it("each phase >= 1 week", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    for (const m of result) {
      expect(m.weeks).toBeGreaterThanOrEqual(1);
    }
  });

  it("uses correct phase_codes from available_phases (project DB codes)", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    const base = result.find((m) => m.meta_phase === "base");
    const race = result.find((m) => m.meta_phase === "race");
    // Uses project DB codes: base → "base", race → "descarga" (taper)
    expect(base?.phase_code).toBe("base");
    expect(race?.phase_code).toBe("descarga");
  });

  it("base weeks ~= 6 (50% of 12)", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    const base = result.find((m) => m.meta_phase === "base");
    // Allow ±1 rounding tolerance
    expect(base?.weeks).toBeGreaterThanOrEqual(5);
    expect(base?.weeks).toBeLessThanOrEqual(7);
  });
});

// ---------------------------------------------------------------------------
// threshold_sweet_spot — 12 weeks
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — threshold_sweet_spot, 12 weeks", () => {
  it("total weeks == 12", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 12, methodology_code: "threshold_sweet_spot" }),
    );
    expect(totalProposedWeeks(result)).toBe(12);
  });

  it("build >= base because sweet_spot is build-heavy", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 12, methodology_code: "threshold_sweet_spot" }),
    );
    const base = result.find((m) => m.meta_phase === "base")!;
    const build = result.find((m) => m.meta_phase === "build")!;
    // Sweet spot: build=45%, base=30%
    expect(build.weeks).toBeGreaterThanOrEqual(base.weeks);
  });
});

// ---------------------------------------------------------------------------
// Friel — 16 weeks
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — friel, 16 weeks", () => {
  it("total weeks == 16", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "friel" }),
    );
    expect(totalProposedWeeks(result)).toBe(16);
  });

  it("base is the longest phase (friel 60%)", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "friel" }),
    );
    const base = result.find((m) => m.meta_phase === "base")!;
    const others = result.filter((m) => m.meta_phase !== "base");
    for (const o of others) {
      expect(base.weeks).toBeGreaterThanOrEqual(o.weeks);
    }
  });
});

// ---------------------------------------------------------------------------
// Block Issurin — 16 weeks (2 cycles)
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — block_issurin, 16 weeks", () => {
  it("total weeks == 16", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "block_issurin" }),
    );
    expect(totalProposedWeeks(result)).toBe(16);
  });

  it("contains accumulation and transmutation notes (block nomenclature)", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "block_issurin" }),
    );
    const notes = result.map((m) => m.notes);
    expect(notes.some((n) => n.includes("Acumulación"))).toBe(true);
    expect(notes.some((n) => n.includes("Transmutación"))).toBe(true);
  });

  it("last block is race", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 16, methodology_code: "block_issurin" }),
    );
    expect(result[result.length - 1].meta_phase).toBe("race");
  });
});

// ---------------------------------------------------------------------------
// Linear Matveyev — 24 weeks
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — linear_matveyev, 24 weeks", () => {
  it("total weeks == 24", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 24, methodology_code: "linear_matveyev" }),
    );
    expect(totalProposedWeeks(result)).toBe(24);
  });
});

// ---------------------------------------------------------------------------
// Short periodizations
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — short periodizations", () => {
  it("4-week: returns base + build + race (no peak)", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 4 }));
    const metas = result.map((m) => m.meta_phase);
    expect(metas).toContain("base");
    expect(metas).toContain("race");
    expect(metas).not.toContain("peak");
    expect(totalProposedWeeks(result)).toBe(4);
  });

  it("2-week ultra-short: returns only base + race", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 2 }));
    expect(result.length).toBeGreaterThanOrEqual(1);
    expect(totalProposedWeeks(result)).toBe(2);
    for (const m of result) {
      expect(m.weeks).toBeGreaterThanOrEqual(1);
    }
  });
});

// ---------------------------------------------------------------------------
// event_date anchor
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — event_date", () => {
  it("race block end_date == event_date", () => {
    // 12-week plan starting 2026-01-05, event on last week (2026-03-29)
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 12, event_date: "2026-03-26" }),
    );
    const race = result.find((m) => m.meta_phase === "race");
    expect(race?.end_date).toBe("2026-03-26");
  });

  it("each block has >= 1 week even when event anchors race", () => {
    const result = proposeMesocycleStructure(
      makeInput({ weeks: 12, event_date: "2026-03-26" }),
    );
    for (const m of result) {
      expect(m.weeks).toBeGreaterThanOrEqual(1);
    }
  });
});

// ---------------------------------------------------------------------------
// start_date not on Monday → adjusts to next Monday
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — start_date alignment", () => {
  it("start_date on Wednesday adjusts first block to next Monday", () => {
    // 2026-01-07 is Wednesday — next Monday is 2026-01-12
    const result = proposeMesocycleStructure(
      makeInput({ start_date: "2026-01-07", end_date: "2026-03-29" }),
    );
    if (result.length > 0) {
      // First block should start on a Monday (day=1 in UTC)
      const firstStart = new Date(result[0].start_date + "T12:00:00Z");
      expect(firstStart.getUTCDay()).toBe(1); // Monday
    }
  });
});

// ---------------------------------------------------------------------------
// Consecutive dates — no gaps between mesocycles
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — consecutive dates", () => {
  it("each mesocycle starts the day after the previous one ends", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    for (let i = 1; i < result.length; i++) {
      const prevEnd = new Date(result[i - 1].end_date + "T12:00:00Z");
      const currStart = new Date(result[i].start_date + "T12:00:00Z");
      const diffDays = (currStart.getTime() - prevEnd.getTime()) / 86_400_000;
      expect(diffDays).toBe(1);
    }
  });
});

// ---------------------------------------------------------------------------
// Notes in Spanish
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — notes", () => {
  it("each mesocycle has a non-empty notes string", () => {
    const result = proposeMesocycleStructure(makeInput({ weeks: 12 }));
    for (const m of result) {
      expect(m.notes.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// buildMesocycleStructure — lo que ve el entrenador en el paso 2 del formulario
// ---------------------------------------------------------------------------

const METHODOLOGIES = [
  { id: "m-cejuela", code: "cejuela" as const },
  { id: "m-polar", code: "polarized_80_20" as const },
];

/** Caso REAL reportado: plan 01/09/2026 → 30/05/2027 (39 semanas). */
const OBSERVED = { start: "2026-09-01", end: "2027-05-30" };

function codesOf(rows: { phase_code: string }[]) {
  return rows.map((r) => r.phase_code);
}

describe("buildMesocycleStructure — regresión del caso observado (sin metodología)", () => {
  const draft = buildMesocycleStructure({
    start_date: OBSERVED.start,
    end_date: OBSERVED.end,
    event_date: null,
    methodology_id: null,
    methodologies: METHODOLOGIES,
    trainingPhases: STANDARD_PHASES,
  });

  it("YA NO produce la secuencia legacy de bloques de 4 semanas", () => {
    // El fallback legacy daba exactamente 10 bloques ciclando
    // base,base,especifico,pico,descarga,transicion,base,base,especifico,pico.
    expect(codesOf(draft).join(",")).not.toBe(
      "base,base,especifico,pico,descarga,transicion,base,base,especifico,pico",
    );
  });

  it("YA NO lleva texto de plantilla en notes (fusión Objetivo del bloque: la sugerencia por fase vive en la UI, no se guarda)", () => {
    expect(draft.every((m) => m.notes === "")).toBe(true);
  });

  it("un solo pico: sin doble periodización inventada", () => {
    expect(draft.filter((m) => m.phase_code === "pico")).toHaveLength(1);
  });

  it("sin descarga + transición encadenadas en mitad de la preparación", () => {
    expect(draft.some((m) => m.phase_code === "transicion")).toBe(false);
    expect(draft.filter((m) => m.phase_code === "descarga")).toHaveLength(1);
  });

  it("termina en taper el último día del plan (ancla honesta)", () => {
    const last = draft[draft.length - 1];
    expect(last.phase_code).toBe("descarga");
    expect(last.end_date).toBe(OBSERVED.end);
    // Ya no "lo dice" en notes (fusión Objetivo del bloque): la ausencia de
    // evento se sigue pudiendo derivar de anchored_on_plan_end en
    // buildAnchoredDefaultMacro; aquí solo importa que no quede texto de
    // plantilla en el draft que ven los diálogos de alta.
    expect(last.notes).toBe("");
  });

  it("bloques de duración adaptable, no todos de 4 semanas", () => {
    const spans = draft.map(
      (m) => (Date.parse(m.end_date) - Date.parse(m.start_date)) / (7 * 86400000),
    );
    expect(spans.every((s) => Math.round(s) === 4)).toBe(false);
  });

  it("empieza el día que dice el entrenador y cubre el plan sin huecos", () => {
    expect(draft[0].start_date).toBe(OBSERVED.start);
    for (let i = 1; i < draft.length; i++) {
      const prevEnd = Date.parse(draft[i - 1].end_date);
      expect(draft[i].start_date).toBe(
        new Date(prevEnd + 86400000).toISOString().slice(0, 10),
      );
    }
  });
});

describe("buildMesocycleStructure — con fecha de evento", () => {
  it("sin metodología: la última fase es el taper y cierra el día de la carrera", () => {
    const draft = buildMesocycleStructure({
      start_date: OBSERVED.start,
      end_date: OBSERVED.end,
      event_date: OBSERVED.end,
      methodology_id: null,
      methodologies: METHODOLOGIES,
      trainingPhases: STANDARD_PHASES,
      event_distance: "ironman",
      event_tier: "A",
    });
    const last = draft[draft.length - 1];
    expect(last.phase_code).toBe("descarga");
    expect(last.end_date).toBe(OBSERVED.end);
    expect(draft.filter((m) => m.phase_code === "pico")).toHaveLength(1);
    expect(draft.some((m) => m.phase_code === "transicion")).toBe(false);
  });

  it("con metodología: también acaba en taper el día de la carrera, un solo pico", () => {
    const draft = buildMesocycleStructure({
      start_date: OBSERVED.start,
      end_date: OBSERVED.end,
      event_date: OBSERVED.end,
      methodology_id: "m-cejuela",
      methodologies: METHODOLOGIES,
      trainingPhases: STANDARD_PHASES,
      event_distance: "ironman",
      event_tier: "A",
    });
    const last = draft[draft.length - 1];
    expect(last.phase_code).toBe("descarga");
    expect(last.end_date).toBe(OBSERVED.end);
    expect(draft.filter((m) => m.phase_code === "pico")).toHaveLength(1);
    expect(draft.some((m) => m.phase_code === "transicion")).toBe(false);
  });

  it("evento antes del fin: la transición va DESPUÉS de competir, nunca antes", () => {
    for (const methodology_id of [null, "m-cejuela"]) {
      const draft = buildMesocycleStructure({
        start_date: OBSERVED.start,
        end_date: OBSERVED.end,
        event_date: "2027-04-11",
        methodology_id,
        methodologies: METHODOLOGIES,
        trainingPhases: STANDARD_PHASES,
        event_distance: "ironman",
        event_tier: "A",
      });
      const idxTaper = draft.findIndex((m) => m.phase_code === "descarga");
      const idxTrans = draft.findIndex((m) => m.phase_code === "transicion");
      expect(draft[idxTaper].end_date).toBe("2027-04-11");
      expect(idxTrans).toBeGreaterThan(idxTaper);
      expect(draft[idxTrans].start_date).toBe("2027-04-12");
      // El plan se cubre entero: nada de mesociclos que dejen semanas huérfanas.
      expect(draft[draft.length - 1].end_date).toBe(OBSERVED.end);
      expect(draft.filter((m) => m.phase_code === "pico")).toHaveLength(1);
    }
  });
});

describe("buildMesocycleStructure — catálogos de fases alternativos", () => {
  it("mapea los códigos canónicos a la nomenclatura preparatorio/competición", () => {
    const draft = buildMesocycleStructure({
      start_date: OBSERVED.start,
      end_date: OBSERVED.end,
      event_date: OBSERVED.end,
      methodology_id: null,
      methodologies: METHODOLOGIES,
      trainingPhases: EXTENDED_PHASES,
      event_distance: "ironman",
      event_tier: "A",
    });
    const available = new Set(EXTENDED_PHASES.map((p) => p.code));
    for (const m of draft) expect(available.has(m.phase_code)).toBe(true);
    expect(draft[0].phase_code).toBe("preparatorio_general");
    expect(draft[draft.length - 1].phase_code).toBe("competicion");
  });

  it("sin fases en BD devuelve los códigos canónicos del proyecto", () => {
    const draft = buildMesocycleStructure({
      start_date: OBSERVED.start,
      end_date: OBSERVED.end,
      event_date: OBSERVED.end,
      methodology_id: null,
      methodologies: METHODOLOGIES,
      trainingPhases: [],
    });
    expect(draft.length).toBeGreaterThan(0);
    expect(draft[draft.length - 1].phase_code).toBe("descarga");
  });
});

// ---------------------------------------------------------------------------
// Taper por distancia — MANDA LA DISTANCIA sobre el ratio de la metodología.
// Decisión del coach (auditoría audit/plan-olimpico-revision): el bloque
// "race"/taper con metodología seleccionada dejó de salir SIEMPRE del ratio
// (~7-10% de las semanas) y ahora sale de `taperWeeksForEvent` cuando se
// conocen fecha Y distancia del evento. Caso real que lo destapó: un plan
// OLÍMPICO de 38 semanas con metodología heredaba el taper de un IRONMAN
// (~3 semanas) porque el ratio no distingue distancias.
// ---------------------------------------------------------------------------

describe("proposeMesocycleStructure — taper por distancia manda sobre el ratio", () => {
  /**
   * Ancla el evento en el ÚLTIMO día del plan generado por `makeInput`. Como
   * ese fixture arranca en Lunes y dura N*7 días exactos, el fin de plan cae
   * siempre en Domingo — el reparto hacia atrás (`raceStartMonday`) no sufre
   * ningún ajuste de "siguiente lunes" y las semanas devueltas son EXACTAS,
   * no aproximadas (ver comentario en `proposeMesocycleStructure` sobre el
   * anclaje). Permite comparar cifras exactas de taperWeeksForEvent sin
   * ruido de redondeo de fechas.
   */
  function raceBlockFor(
    weeks: number,
    distance: string | null,
    opts?: {
      methodology_code?: ProposeInput["methodology_code"];
      event_tier?: ProposeInput["event_tier"];
      withEvent?: boolean;
    },
  ) {
    const input = makeInput({
      weeks,
      methodology_code: opts?.methodology_code ?? "polarized_80_20",
    });
    const result = proposeMesocycleStructure({
      ...input,
      event_date: opts?.withEvent === false ? null : input.end_date,
      event_distance: distance,
      event_tier: opts?.event_tier,
    });
    return result.find((m) => m.meta_phase === "race")!;
  }

  it("olímpico 38 semanas: taper de 1 semana (A_TAPER_DAYS.olympic = 7 días), no ~3 del ratio", () => {
    expect(raceBlockFor(38, "olympic").weeks).toBe(1);
  });

  it("ironman 38 semanas: taper de 3 semanas (14 días + 3ª semana por ventana >=28 sem, doctrina ya existente en taperWeeksForEvent)", () => {
    expect(raceBlockFor(38, "ironman").weeks).toBe(3);
  });

  it("misma duración de plan (38 semanas): olímpico e ironman YA NO comparten taper", () => {
    const olympic = raceBlockFor(38, "olympic");
    const ironman = raceBlockFor(38, "ironman");
    expect(olympic.weeks).toBeLessThan(ironman.weeks);
  });

  it("plan corto (16 semanas), olímpico: taper de 1 semana", () => {
    expect(raceBlockFor(16, "olympic").weeks).toBe(1);
  });

  it("plan corto (16 semanas), ironman: taper de 2 semanas (14 días, SIN bonus de 3ª — plan <28 semanas)", () => {
    expect(raceBlockFor(16, "ironman").weeks).toBe(2);
  });

  it("el resto de fases absorbe la diferencia: la suma total sigue cuadrando y ninguna fase queda en 0", () => {
    const cases: Array<[number, string]> = [
      [38, "olympic"],
      [38, "ironman"],
      [16, "olympic"],
      [16, "ironman"],
    ];
    for (const [weeks, distance] of cases) {
      const input = makeInput({ weeks, methodology_code: "polarized_80_20" });
      const result = proposeMesocycleStructure({
        ...input,
        event_date: input.end_date,
        event_distance: distance,
        event_tier: "A",
      });
      expect(totalProposedWeeks(result)).toBe(weeks);
      for (const m of result) {
        expect(m.weeks).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("sin evento: se conserva el ratio de la metodología (comportamiento previo intacto)", () => {
    // race = round(38 * ratios.polarized_80_20.race) = round(38*0.08) = 3
    expect(raceBlockFor(38, "olympic", { withEvent: false }).weeks).toBe(3);
  });

  it("con evento pero SIN distancia conocida: también se conserva el ratio — no se inventa una distancia", () => {
    const withoutDistance = raceBlockFor(38, null);
    const withoutEvent = raceBlockFor(38, "olympic", { withEvent: false });
    expect(withoutDistance.weeks).toBe(withoutEvent.weeks); // ambos caen al mismo ratio (3)
  });

  it("distancia 'custom'/desconocida en la tabla: taperWeeksForEvent la trata como genérica (7 días), no rompe", () => {
    // 'no-existe' no está en A_TAPER_DAYS → normalizeDistance la mapea a 'custom' (7 días, igual que sprint/olympic)
    expect(raceBlockFor(38, "no-existe-en-la-tabla").weeks).toBe(1);
  });

  it("tier B: taper más corto que tier A para la misma distancia larga", () => {
    const tierA = raceBlockFor(38, "ironman", { event_tier: "A" });
    const tierB = raceBlockFor(38, "ironman", { event_tier: "B" });
    expect(tierB.weeks).toBeLessThan(tierA.weeks);
  });

  it("block_issurin también obedece a la distancia cuando se conoce (mismo mecanismo que RATIOS)", () => {
    const olympic = raceBlockFor(38, "olympic", { methodology_code: "block_issurin" });
    const ironman = raceBlockFor(38, "ironman", { methodology_code: "block_issurin" });
    expect(olympic.weeks).toBe(1);
    expect(ironman.weeks).toBe(3);
  });
});

describe("buildMesocycleStructure — el taper con metodología ahora respeta la distancia (audit/plan-olimpico-revision)", () => {
  // Reutiliza el mismo patrón lunes→domingo exacto que el resto del fichero
  // (ver raceBlockFor) para que las fechas devueltas sean exactas.
  const fixture38 = makeInput({ weeks: 38 });

  function taperSpanDays(draft: ReturnType<typeof buildMesocycleStructure>): number {
    const taper = draft.find((m) => m.phase_code === "descarga")!;
    return (Date.parse(taper.end_date) - Date.parse(taper.start_date)) / 86_400_000 + 1;
  }

  it("plan olímpico de 38 semanas CON metodología: taper de 7 días (1 semana), ya no ~21 (3 semanas) del ratio", () => {
    const draft = buildMesocycleStructure({
      start_date: fixture38.start_date,
      end_date: fixture38.end_date,
      event_date: fixture38.end_date,
      methodology_id: "m-cejuela",
      methodologies: METHODOLOGIES,
      trainingPhases: STANDARD_PHASES,
      event_distance: "olympic",
      event_tier: "A",
    });
    expect(taperSpanDays(draft)).toBe(7);
  });

  it("plan ironman de 38 semanas, MISMA metodología y duración: taper de 21 días (3 semanas) — ya no coincide con el olímpico", () => {
    const draft = buildMesocycleStructure({
      start_date: fixture38.start_date,
      end_date: fixture38.end_date,
      event_date: fixture38.end_date,
      methodology_id: "m-cejuela",
      methodologies: METHODOLOGIES,
      trainingPhases: STANDARD_PHASES,
      event_distance: "ironman",
      event_tier: "A",
    });
    expect(taperSpanDays(draft)).toBe(21);
  });
});
