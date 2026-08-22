import { describe, it, expect } from "vitest";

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

describe("buildDefaultMacro — ciclo de recuperación del atleta (troceado compatible)", () => {
  it("con recoveryCycleWeeks null/ausente ⇒ IDÉNTICO al troceado de hoy, bit a bit", () => {
    for (const [weeks, distance, tier] of [
      [24, "ironman", "A"],
      [16, "70.3", "A"],
      [10, "sprint", "A"],
      [12, "olympic", "C"],
      [39, "ironman", "A"],
    ] as const) {
      const sinCampo = buildDefaultMacro({ startMonday: "2026-02-02", weeks, distance, tier });
      const conNull = buildDefaultMacro({
        startMonday: "2026-02-02", weeks, distance, tier, recoveryCycleWeeks: null,
      });
      expect(conNull, `${distance} ${weeks}s`).toEqual(sinCampo);
    }
  });

  it("N=2 (ciclo 3): el troceado pasa a bloques de ~3 semanas, donde el ciclo cabe entero", () => {
    // IM 17 semanas tier A → taper 2 → 15 de carga. Hoy: 4 mesos [4,4,4,3].
    // Con descarga cada 2: 5 mesos de 3 — cada bloque es un ciclo 2+1 EXACTO.
    const specs = buildDefaultMacro({
      startMonday: "2026-02-02", weeks: 17, distance: "ironman", recoveryCycleWeeks: 2,
    });
    const carga = specs.filter((s) => s.phase_id !== 4);
    expect(carga.map((s) => weeksOf(s))).toEqual([3, 3, 3, 3, 3]);
    expect(specs.reduce((a, s) => a + weeksOf(s), 0)).toBe(17);
  });

  it("N=3 (ciclo 4): idéntico al troceado de hoy — el 4 de siempre YA es su ciclo", () => {
    const conCiclo = buildDefaultMacro({
      startMonday: "2026-02-02", weeks: 24, distance: "ironman", recoveryCycleWeeks: 3,
    });
    const sinCiclo = buildDefaultMacro({ startMonday: "2026-02-02", weeks: 24, distance: "ironman" });
    expect(conCiclo.map((s) => weeksOf(s))).toEqual(sinCiclo.map((s) => weeksOf(s)));
  });

  it("N=5 (ciclo 6): bloques de 6 — un ciclo completo por bloque", () => {
    // IM 26 semanas tier A → taper 2 → 24 de carga → 4 mesos de 6.
    const specs = buildDefaultMacro({
      startMonday: "2026-02-02", weeks: 26, distance: "ironman", recoveryCycleWeeks: 5,
    });
    const carga = specs.filter((s) => s.phase_id !== 4);
    expect(carga.map((s) => weeksOf(s))).toEqual([6, 6, 6, 6]);
  });

  it("la etiqueta loading_pattern sigue siendo honesta Y dentro del vocabulario con ciclo", () => {
    // N=2, 16 semanas tier C (sin taper) → [4,3,3,3,3]: el 4 es ciclo mixto
    // (2+1 estirado) → "custom"; los 3 son ciclos 2+1 exactos → "2+1".
    const specs = buildDefaultMacro({
      startMonday: "2026-02-02", weeks: 16, distance: "sprint", tier: "C", recoveryCycleWeeks: 2,
    });
    expect(specs.map((s) => s.loading_pattern)).toEqual(["custom", "2+1", "2+1", "2+1", "2+1"]);
    const VOCAB = ["4+1", "3+1", "2+1", "1+1", "custom"];
    // Y en general: con ciclo, ninguna etiqueta se sale del dominio del CHECK
    // de template_blocks (guardar-como-plantilla copia esta columna tal cual).
    for (const ciclo of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const weeks of [10, 17, 24, 39]) {
        const s2 = buildDefaultMacro({
          startMonday: "2026-02-02", weeks, distance: "ironman", recoveryCycleWeeks: ciclo,
        });
        for (const s of s2) {
          if (s.loading_pattern != null) {
            expect(VOCAB, `ciclo=${ciclo} ${weeks}s`).toContain(s.loading_pattern);
          }
        }
      }
    }
  });

  it("buildAnchoredDefaultMacro propaga el ciclo (y con null es el de siempre)", () => {
    // Ventana de 17 semanas: con el ciclo a 2 el troceado cambia de [4,4,4,3]
    // a [3,3,3,3,3]. (En planes muy largos el clamp de 5 mesos puede igualar
    // ambos troceados — ahí decide la ondulación dentro del bloque.)
    const START = "2026-09-01";
    const END = addWeeks(START, 17);
    const base = {
      start_date: START,
      end_date: END,
      event_date: END,
      distance: "ironman",
      tier: "A" as const,
    };
    expect(buildAnchoredDefaultMacro({ ...base, recovery_cycle_weeks: null })).toEqual(
      buildAnchoredDefaultMacro(base),
    );
    const conCiclo = buildAnchoredDefaultMacro({ ...base, recovery_cycle_weeks: 2 });
    expect(conCiclo.mesocycles.map((m) => weeksOf(m))).not.toEqual(
      buildAnchoredDefaultMacro(base).mesocycles.map((m) => weeksOf(m)),
    );
    assertContiguous(conCiclo.mesocycles, START, END);
    expect(conCiclo.mesocycles.filter((m) => m.phase_code === "pico")).toHaveLength(1);
    expect(conCiclo.mesocycles[conCiclo.mesocycles.length - 1]!.phase_code).toBe("descarga");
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
// FUENTE ÚNICA del taper — el formulario materializa lo que dicta
// `taperWeeksForEvent` (lib/planning/event-windows)
//
// Historia: este bloque nació como test de CONVERGENCIA entre los dos caminos
// de alta (formulario vs wizard «Plan IA — fases», cuyo `distributeMesocycles`
// hacía ceil(taper_days/7) → 2 semanas donde el formulario daba 3). El wizard
// y su motor (lib/orchestrator/macro-pipeline.ts) se retiraron en la
// demolición D4 (2026-08-21); queda la mitad viva: verificar que el macro
// anclado convierte la dosis de la fuente única en un mesociclo real.
// ---------------------------------------------------------------------------

describe("FUENTE ÚNICA del taper — el formulario materializa taperWeeksForEvent", () => {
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

  it("Ironman A, ventana 39 semanas: 3 semanas de descarga (ventana ≥28s)", () => {
    const start = "2026-09-01";
    const event = "2027-05-30"; // 39 semanas exactas
    expect(taperFormulario(start, event, "ironman", "A")).toBe(3);
  });

  it("Ironman A, ventana 24 semanas (<28): 2 semanas", () => {
    const start = "2026-01-05";
    const event = "2026-06-21"; // 24 semanas
    expect(taperFormulario(start, event, "ironman", "A")).toBe(2);
  });

  it("materializa la dosis de la fuente única en toda la matriz distancia × ventana", () => {
    const distancias: EventDistance[] = [
      "ironman", "ultra", "marathon", "70.3", "half_marathon",
      "olympic", "sprint", "10k", "5k", "custom",
    ];
    for (const weeks of [16, 24, 32, 39]) {
      const start = "2026-01-05";
      const event = addWeeks(start, weeks);
      for (const distance of distancias) {
        // El formulario y `taperWeeksForEvent` comparten el cálculo; lo que se
        // verifica es que la dosis acaba materializada como mesociclo real.
        const esperado = taperWeeksForEvent({ priority: "A", distance, plan_weeks: weeks });
        expect(
          taperFormulario(start, event, distance, "A"),
          `formulario ${distance} ${weeks}s`,
        ).toBe(esperado);
      }
    }
  });

  it("tier B y C: 1 semana / train-through, alineados con la fuente única", () => {
    const start = "2026-01-05";
    const event = addWeeks(start, 32);
    expect(taperFormulario(start, event, "ironman", "B")).toBe(1);
    expect(taperFormulario(start, event, "ironman", "C")).toBe(0);
    expect(taperWeeksForEvent({ priority: "B", distance: "ironman", plan_weeks: 32 })).toBe(1);
    expect(taperWeeksForEvent({ priority: "C", distance: "ironman", plan_weeks: 32 })).toBe(0);
  });
});
