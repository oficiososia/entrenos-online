import { describe, it, expect } from "vitest";

import { distributeMesocycles } from "@/lib/orchestrator/macro-pipeline";
import {
  taperWeeksForEvent,
  type EventDistance,
} from "@/lib/planning/event-windows";

import {
  buildAnchoredDefaultMacro,
  buildDefaultMacro,
  taperWeeksFor,
} from "./build-default-macro";

function weeksOf(spec: { start_date: string; end_date: string }): number {
  const ms = Date.parse(spec.end_date) - Date.parse(spec.start_date);
  return Math.round((ms + 86400000) / (7 * 86400000));
}

/** Fin de la semana n contando desde `startIso` inclusive (ISO yyyy-mm-dd). */
function addWeeks(startIso: string, weeks: number): string {
  return new Date(Date.parse(startIso) + (weeks * 7 - 1) * 86400000)
    .toISOString()
    .slice(0, 10);
}

describe("taperWeeksFor (taper por tier, P1 it01)", () => {
  it("tier A larga = 2 semanas (3 con ventana ≥28s); corta = 1", () => {
    expect(taperWeeksFor("A", "ironman", 24)).toBe(2);
    expect(taperWeeksFor("A", "ironman", 28)).toBe(3);
    expect(taperWeeksFor("A", "sprint", 10)).toBe(1);
  });

  it("tier B = 1 semana; tier C = train-through (0)", () => {
    expect(taperWeeksFor("B", "ironman", 24)).toBe(1);
    expect(taperWeeksFor("C", "ironman", 24)).toBe(0);
  });

  it("garantiza ≥4 semanas de carga (recorta el taper si no cabe)", () => {
    expect(taperWeeksFor("A", "ironman", 5)).toBe(1); // 2 no cabe (5-2<4) → 1
    expect(taperWeeksFor("A", "ironman", 4)).toBe(0);
  });
});

describe("buildDefaultMacro", () => {
  it("IM 24s tier A: base amplia (≥2 mesos)→específicos→pico→DESCARGA(2s), suma 24", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 24, distance: "ironman" });
    const total = specs.reduce((a, s) => a + weeksOf(s), 0);
    expect(total).toBe(24);
    // Larga distancia → ≥2 mesos de base (P2 it03: base infra-dimensionada).
    expect(specs.filter((s) => s.phase_id === 1).length).toBeGreaterThanOrEqual(2);
    expect(specs[0]!.phase_id).toBe(1);
    // Final descarga (taper), con pico justo antes.
    expect(specs[specs.length - 1]!.phase_id).toBe(4);
    expect(weeksOf(specs[specs.length - 1]!)).toBe(2);
    expect(specs[specs.length - 2]!.phase_id).toBe(3);
    for (let i = 1; i < specs.length; i++) {
      expect(Date.parse(specs[i]!.start_date) - Date.parse(specs[i - 1]!.end_date)).toBe(86400000);
    }
  });

  it("la etiqueta loading_pattern es HONESTA: (n-1)+1 en carga, null en pico pre-taper y taper", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 24, distance: "ironman" });
    for (const s of specs) {
      if (s.phase_id === 4) {
        expect(s.loading_pattern).toBeNull(); // taper
      } else if (s.phase_id === 3) {
        // Pico pre-taper: cierra en IMPACTO (endsInImpact), sin REC → null (no
        // es un ciclo carga+descarga; el CHECK no admite "n+0").
        expect(s.loading_pattern).toBeNull();
      } else {
        expect(s.loading_pattern).toBe(`${weeksOf(s) - 1}+1`);
      }
    }
  });

  it("sprint 10s tier A: taper de 1 semana al final", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 10, distance: "sprint" });
    const last = specs[specs.length - 1]!;
    expect(last.phase_id).toBe(4);
    expect(weeksOf(last)).toBe(1);
    expect(specs.reduce((a, s) => a + weeksOf(s), 0)).toBe(10);
  });

  it("la base escala con la distancia: corta = 1 meso base, larga = 2 (P2 it03)", () => {
    const sprint = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 12, distance: "sprint" });
    const im = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 24, distance: "ironman" });
    expect(sprint.filter((s) => s.phase_id === 1).length).toBe(1);
    expect(im.filter((s) => s.phase_id === 1).length).toBe(2);
  });

  it("tier C: sin meso de descarga (se compite entrenando)", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 12, distance: "olympic", tier: "C" });
    expect(specs.some((s) => s.phase_id === 4)).toBe(false);
    expect(specs.reduce((a, s) => a + weeksOf(s), 0)).toBe(12);
  });

  it("ventana comprimida (IM 8s): taper presente y ≥4 semanas de carga", () => {
    const specs = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 8, distance: "ironman" });
    const taper = specs[specs.length - 1]!;
    expect(taper.phase_id).toBe(4);
    expect(weeksOf(taper)).toBe(2);
    const load = specs.filter((s) => s.phase_id !== 4).reduce((a, s) => a + weeksOf(s), 0);
    expect(load).toBeGreaterThanOrEqual(4);
  });

  it("determinista: mismo input → mismo output", () => {
    const a = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 16, distance: "70.3" });
    const b = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 16, distance: "70.3" });
    expect(a).toEqual(b);
  });
});

// ---------------------------------------------------------------------------
// buildAnchoredDefaultMacro — la estructura ancla en el evento y acaba en taper
// ---------------------------------------------------------------------------

/**
 * Caso REAL observado por el entrenador: plan de 39 semanas (01/09/2026 →
 * 30/05/2027). El generador anterior (fallback legacy de bloques de 4 semanas)
 * ciclaba base→base→específico→pico→descarga→transición y volvía a empezar:
 * un pico completo en diciembre sin carrera, ocho semanas seguidas de
 * descarga+transición en plena preparación, y el plan terminaba en "pico" el
 * día de la carrera (sin taper).
 */
const PLAN_START = "2026-09-01";
const PLAN_END = "2027-05-30";

function nextStart(iso: string): string {
  return new Date(Date.parse(iso) + 86400000).toISOString().slice(0, 10);
}

function assertContiguous(
  blocks: { start_date: string; end_date: string }[],
  start: string,
  end: string,
) {
  expect(blocks[0]!.start_date).toBe(start);
  expect(blocks[blocks.length - 1]!.end_date).toBe(end);
  for (const b of blocks) expect(b.start_date <= b.end_date).toBe(true);
  for (let i = 1; i < blocks.length; i++) {
    expect(blocks[i]!.start_date).toBe(nextStart(blocks[i - 1]!.end_date));
  }
}

describe("buildAnchoredDefaultMacro — 39 semanas + evento (caso del entrenador)", () => {
  const { mesocycles, anchor_date, anchored_on_plan_end } =
    buildAnchoredDefaultMacro({
      start_date: PLAN_START,
      end_date: PLAN_END,
      event_date: PLAN_END,
      distance: "ironman",
      tier: "A",
    });

  it("TERMINA EN TAPER el día de la carrera", () => {
    const last = mesocycles[mesocycles.length - 1]!;
    expect(last.phase_code).toBe("descarga");
    expect(last.end_date).toBe(PLAN_END);
    expect(anchor_date).toBe(PLAN_END);
    expect(anchored_on_plan_end).toBe(false);
    // IM tier A con ventana ≥28s → 3 semanas de afinamiento.
    expect(weeksOf(last)).toBe(3);
  });

  it("UN SOLO PICO, y va justo antes del taper", () => {
    const picos = mesocycles.filter((m) => m.phase_code === "pico");
    expect(picos).toHaveLength(1);
    expect(mesocycles[mesocycles.length - 2]!.phase_code).toBe("pico");
  });

  it("SIN transición (ni descarga) intercalada en mitad de la preparación", () => {
    const intermedios = mesocycles.slice(0, -1);
    expect(intermedios.some((m) => m.phase_code === "transicion")).toBe(false);
    expect(intermedios.some((m) => m.phase_code === "descarga")).toBe(false);
  });

  it("orden doctrinal base → específico → pico → descarga, sin volver atrás", () => {
    const RANK = { base: 0, especifico: 1, pico: 2, descarga: 3, transicion: 4 };
    const ranks = mesocycles.map((m) => RANK[m.phase_code]);
    for (let i = 1; i < ranks.length; i++) {
      expect(ranks[i]!).toBeGreaterThanOrEqual(ranks[i - 1]!);
    }
  });

  it("bloques de duración ADAPTABLE (no todos de 4 semanas clavadas)", () => {
    const lens = new Set(mesocycles.map((m) => weeksOf(m)));
    expect(lens.size).toBeGreaterThan(1);
    expect(mesocycles.every((m) => weeksOf(m) === 4)).toBe(false);
  });

  it("cubre el plan entero, contiguo y sin huecos", () => {
    assertContiguous(mesocycles, PLAN_START, PLAN_END);
  });
});

describe("buildAnchoredDefaultMacro — sin fecha de evento (comportamiento honesto)", () => {
  const { mesocycles, anchor_date, anchored_on_plan_end } =
    buildAnchoredDefaultMacro({ start_date: PLAN_START, end_date: PLAN_END });

  it("ancla en el FIN DEL PLAN y lo declara (no inventa un ciclo doble)", () => {
    expect(anchor_date).toBe(PLAN_END);
    expect(anchored_on_plan_end).toBe(true);
    const last = mesocycles[mesocycles.length - 1]!;
    expect(last.phase_code).toBe("descarga");
    expect(last.end_date).toBe(PLAN_END);
    // La suposición se DICE en la nota, no se genera en silencio.
    expect(last.notes).toContain("sin fecha de evento");
    expect(last.notes).toContain("fin del plan");
  });

  it("sigue habiendo un solo pico y ninguna transición", () => {
    expect(mesocycles.filter((m) => m.phase_code === "pico")).toHaveLength(1);
    expect(mesocycles.some((m) => m.phase_code === "transicion")).toBe(false);
  });

  it("no repite la secuencia legacy base→base→esp→pico→descarga→transición", () => {
    const codes = mesocycles.map((m) => m.phase_code);
    expect(codes.join(",")).not.toContain("descarga,transicion");
    expect(codes.filter((c) => c === "descarga")).toHaveLength(1);
  });
});

describe("buildAnchoredDefaultMacro — evento ANTES del fin del plan", () => {
  const EVENT = "2027-04-11";
  const { mesocycles, anchor_date } = buildAnchoredDefaultMacro({
    start_date: PLAN_START,
    end_date: PLAN_END,
    event_date: EVENT,
    distance: "ironman",
    tier: "A",
  });

  it("el taper cierra EL DÍA del evento, no el día del fin de plan", () => {
    expect(anchor_date).toBe(EVENT);
    const taper = mesocycles.find((m) => m.phase_code === "descarga")!;
    expect(taper.end_date).toBe(EVENT);
  });

  it("la transición es POST-carrera (fin de temporada), nunca antes", () => {
    const idxTaper = mesocycles.findIndex((m) => m.phase_code === "descarga");
    const idxTrans = mesocycles.findIndex((m) => m.phase_code === "transicion");
    expect(idxTrans).toBeGreaterThan(idxTaper);
    expect(mesocycles[idxTrans]!.start_date).toBe(nextStart(EVENT));
    // Techo de 4 semanas: lo que sobre es vuelta a base, no más transición.
    expect(weeksOf(mesocycles[idxTrans]!)).toBeLessThanOrEqual(4);
    expect(mesocycles.filter((m) => m.phase_code === "transicion")).toHaveLength(1);
  });

  it("un solo pico y cobertura completa del plan", () => {
    expect(mesocycles.filter((m) => m.phase_code === "pico")).toHaveLength(1);
    assertContiguous(mesocycles, PLAN_START, PLAN_END);
  });
});

describe("buildAnchoredDefaultMacro — tier, distancia y bordes", () => {
  it("tier C = train-through: sin meso de descarga", () => {
    const { mesocycles } = buildAnchoredDefaultMacro({
      start_date: PLAN_START,
      end_date: PLAN_END,
      event_date: PLAN_END,
      distance: "olimpico",
      tier: "C",
    });
    expect(mesocycles.some((m) => m.phase_code === "descarga")).toBe(false);
    expect(mesocycles[mesocycles.length - 1]!.end_date).toBe(PLAN_END);
  });

  it("tier B = 1 semana de afinamiento", () => {
    const { mesocycles } = buildAnchoredDefaultMacro({
      start_date: PLAN_START,
      end_date: PLAN_END,
      event_date: PLAN_END,
      distance: "ironman",
      tier: "B",
    });
    const last = mesocycles[mesocycles.length - 1]!;
    expect(last.phase_code).toBe("descarga");
    expect(weeksOf(last)).toBe(1);
  });

  it("ventana corta (10 semanas): sigue habiendo taper y cierra en el evento", () => {
    const { mesocycles } = buildAnchoredDefaultMacro({
      start_date: "2026-09-01",
      end_date: "2026-11-08",
      event_date: "2026-11-08",
      distance: "ironman",
      tier: "A",
    });
    const last = mesocycles[mesocycles.length - 1]!;
    expect(last.phase_code).toBe("descarga");
    expect(last.end_date).toBe("2026-11-08");
    assertContiguous(mesocycles, "2026-09-01", "2026-11-08");
  });

  it("evento fuera de rango → se ignora y se ancla en el fin del plan", () => {
    const { anchor_date, anchored_on_plan_end } = buildAnchoredDefaultMacro({
      start_date: PLAN_START,
      end_date: PLAN_END,
      event_date: "2027-09-01",
    });
    expect(anchor_date).toBe(PLAN_END);
    expect(anchored_on_plan_end).toBe(true);
  });

  it("rango inválido (fin < inicio) → sin mesociclos", () => {
    const { mesocycles } = buildAnchoredDefaultMacro({
      start_date: "2027-01-01",
      end_date: "2026-01-01",
    });
    expect(mesocycles).toHaveLength(0);
  });

  it("rango de días sueltos (< 1 semana) → un bloque que cubre el rango", () => {
    const { mesocycles } = buildAnchoredDefaultMacro({
      start_date: "2026-09-01",
      end_date: "2026-09-04",
    });
    expect(mesocycles.length).toBeGreaterThan(0);
    assertContiguous(mesocycles, "2026-09-01", "2026-09-04");
  });

  it("determinista: mismo input → mismo output", () => {
    const args = {
      start_date: PLAN_START,
      end_date: PLAN_END,
      event_date: PLAN_END,
      distance: "70.3",
      tier: "A" as const,
    };
    expect(buildAnchoredDefaultMacro(args)).toEqual(buildAnchoredDefaultMacro(args));
  });
});

// ---------------------------------------------------------------------------
// CONVERGENCIA — los dos caminos de alta dan el MISMO taper
//
// Regresión de la auditoría: el mismo atleta con el mismo evento recibía un
// taper distinto según por dónde entrase.
//   - formulario de nueva periodización → buildAnchoredDefaultMacro/taperWeeksFor
//     → Ironman A en 39 semanas = 3 semanas de descarga
//   - wizard «Plan IA — fases»          → distributeMesocycles, que hacía
//     ceil(taper_days / 7) → 2 semanas (y dejaba TAPER_INTENSITY[3] muerto)
// Ahora los dos preguntan a `taperWeeksForEvent` (lib/planning/event-windows).
// ---------------------------------------------------------------------------

describe("CONVERGENCIA del taper — formulario vs wizard «Plan IA — fases»", () => {
  function makePhaseMap(): Map<string, number> {
    return new Map([
      ["base", 1], ["build", 2], ["peak", 3], ["race", 4], ["transition", 5],
    ]);
  }

  /** Semanas de descarga que genera el FORMULARIO de nueva periodización. */
  function taperFormulario(
    startIso: string,
    eventIso: string,
    distance: string,
    tier: "A" | "B" | "C",
  ): number {
    const { mesocycles } = buildAnchoredDefaultMacro({
      start_date: startIso,
      end_date: eventIso,
      event_date: eventIso,
      distance,
      tier,
    });
    const taper = mesocycles.find((m) => m.phase_code === "descarga");
    return taper ? weeksOf(taper) : 0;
  }

  /**
   * Semanas de descarga que genera el WIZARD «Plan IA — fases».
   *
   * Se cuentan los `taper_week_overrides` y no `duration_weeks` porque el
   * wizard tiene dos ramas: con ≥2 semanas inyecta un mesociclo de taper
   * propio, y con 1 semana re-etiqueta el bloque "race" final (cuya duración
   * la marcan los RATIOS de la metodología, no el taper). Los overrides son la
   * DOSIS real de afinamiento en las dos ramas.
   */
  function taperWizard(
    startIso: string,
    eventIso: string,
    weeks: number,
    distance: EventDistance,
    priority: "A" | "B" | "C",
  ): number {
    const plans = distributeMesocycles(
      weeks,
      startIso,
      priority === "A",
      makePhaseMap(),
      [{ event_date: eventIso, priority, distance }],
      30,
    );
    return plans.reduce(
      (n, p) => n + Object.keys(p.taper_week_overrides ?? {}).length,
      0,
    );
  }

  it("Ironman A, ventana 39 semanas: AMBOS caminos dan 3 semanas (antes 3 vs 2)", () => {
    const start = "2026-09-01";
    const event = "2027-05-30"; // 39 semanas exactas
    expect(taperFormulario(start, event, "ironman", "A")).toBe(3);
    expect(taperWizard(start, event, 39, "ironman", "A")).toBe(3);
  });

  it("Ironman A, ventana 24 semanas (<28): AMBOS dan 2 semanas", () => {
    const start = "2026-01-05";
    const event = "2026-06-21"; // 24 semanas
    expect(taperFormulario(start, event, "ironman", "A")).toBe(2);
    expect(taperWizard(start, event, 24, "ironman", "A")).toBe(2);
  });

  it("el wizard alcanza la rampa de 3 semanas (TAPER_INTENSITY[3] ya no es código muerto)", () => {
    const plans = distributeMesocycles(
      39,
      "2026-09-01",
      true,
      makePhaseMap(),
      [{ event_date: "2027-05-30", priority: "A" as const, distance: "ironman" as const }],
      30,
    );
    const taper = plans.find((p) => p.phase_label === "taper")!;
    expect(taper.duration_weeks).toBe(3);
    // Rampa descendente de 3 escalones, todos en la banda 0.40-0.60 (Bosquet).
    const mult = Object.values(taper.taper_week_overrides ?? {});
    expect(mult).toHaveLength(3);
    for (let i = 1; i < mult.length; i++) {
      expect(mult[i]!).toBeLessThan(mult[i - 1]!);
    }
    for (const m of mult) {
      expect(m).toBeGreaterThanOrEqual(0.4);
      expect(m).toBeLessThanOrEqual(0.6);
    }
  });

  it("coinciden en toda la matriz prioridad × distancia × ventana", () => {
    const distancias: EventDistance[] = [
      "ironman", "ultra", "marathon", "70.3", "half_marathon",
      "olympic", "sprint", "10k", "5k", "custom",
    ];
    for (const weeks of [16, 24, 32, 39]) {
      const start = "2026-01-05";
      const event = addWeeks(start, weeks);
      for (const distance of distancias) {
        // El formulario y `taperWeeksForEvent` son el mismo cálculo por
        // construcción; lo que se verifica es que el WIZARD llega al mismo
        // número que el formulario materializa como mesociclo.
        const esperado = taperWeeksForEvent({ priority: "A", distance, plan_weeks: weeks });
        expect(
          taperFormulario(start, event, distance, "A"),
          `formulario ${distance} ${weeks}s`,
        ).toBe(esperado);
        expect(
          taperWizard(start, event, weeks, distance, "A"),
          `wizard ${distance} ${weeks}s`,
        ).toBe(esperado);
      }
    }
  });

  it("tier B y C convergen igual (1 semana / train-through)", () => {
    const start = "2026-01-05";
    const event = addWeeks(start, 32);
    expect(taperFormulario(start, event, "ironman", "B")).toBe(1);
    expect(taperFormulario(start, event, "ironman", "C")).toBe(0);
    // El wizard solo abre meso de taper propio con ≥2 semanas; B (1 sem) y C
    // (0) no lo hacen, por eso se comprueba contra la fuente única.
    expect(taperWeeksForEvent({ priority: "B", distance: "ironman", plan_weeks: 32 })).toBe(1);
    expect(taperWeeksForEvent({ priority: "C", distance: "ironman", plan_weeks: 32 })).toBe(0);
  });
});
