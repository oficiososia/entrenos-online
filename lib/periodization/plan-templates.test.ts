/**
 * Tests de la lógica PURA de plantillas de periodización (plan-templates.ts):
 * plan real → plantilla relativa (planToTemplate), plantilla → borrador
 * absoluto con los DOS anclajes (templateToPlanDraft), ida-y-vuelta exacta,
 * saneos defensivos y errores tipados.
 *
 * Fixture base — plan contiguo canónico, como los emite
 * buildAnchoredDefaultMacro (next.start = prev.end + 1, bloques de semanas
 * exactas, alineado a lunes): base 4s → específico 4s → pico 2s → descarga 1s
 * a partir del lunes 2026-01-05 (mismo lunes que usa
 * mesocycle-structure.test.ts).
 */

import { describe, expect, it } from "vitest";

import { periodizationCreateSchema } from "@/lib/schemas";

import { shiftIso } from "./mesocycle-structure";
import {
  MAX_TEMPLATE_BLOCKS,
  MAX_TEMPLATE_BLOCK_WEEKS,
  TEMPLATE_NAME_MAX,
  TEMPLATE_OBJECTIVE_MAX,
  planToTemplate,
  templateToPlanDraft,
  templateTotalWeeks,
  type PlanForTemplate,
  type SourceMesoForTemplate,
  type TemplateForDraft,
} from "./plan-templates";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

const M_BASE: SourceMesoForTemplate = {
  phase_code: "base",
  start_date: "2026-01-05", // lunes
  end_date: "2026-02-01", // 28 días
  order_index: 0,
  loading_pattern: "3+1",
  coach_block_mode: "base",
  coach_block_objective: "Base aeróbica amplia",
  coach_limiter_discipline: "natacion",
};
const M_BUILD: SourceMesoForTemplate = {
  phase_code: "especifico",
  start_date: "2026-02-02",
  end_date: "2026-03-01", // 28 días
  order_index: 1,
  loading_pattern: "3+1",
  coach_block_mode: "calidad",
  coach_block_objective: null,
  coach_limiter_discipline: null,
};
const M_PEAK: SourceMesoForTemplate = {
  phase_code: "pico",
  start_date: "2026-03-02",
  end_date: "2026-03-15", // 14 días
  order_index: 2,
  loading_pattern: null,
  coach_block_mode: "calidad",
  coach_block_objective: "Pico de carga específica",
  coach_limiter_discipline: "ciclismo",
};
const M_TAPER: SourceMesoForTemplate = {
  phase_code: "descarga",
  start_date: "2026-03-16",
  end_date: "2026-03-22", // 7 días
  order_index: 3,
  loading_pattern: null,
  coach_block_mode: "afinamiento",
  coach_block_objective: null,
  coach_limiter_discipline: null,
};

function canonicalPlan(): PlanForTemplate {
  return {
    name: "Ironman Vitoria 2027",
    notes: "Plan de referencia",
    methodology_id: "0b0e846b-4b2e-4b62-9d3f-0b1a4a35a111",
    target_event_distance: "ironman",
    mesocycles: [M_BASE, M_BUILD, M_PEAK, M_TAPER],
    day_preferences: [
      { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 2 },
    ],
  };
}

/** Plantilla relativa canónica equivalente al plan de arriba. */
function canonicalTemplate(): TemplateForDraft {
  return {
    name: "IM base 11 sem",
    notes: "Esqueleto de referencia",
    methodology_id: "0b0e846b-4b2e-4b62-9d3f-0b1a4a35a111",
    target_event_type: "ironman",
    blocks: [
      {
        position: 0,
        phase_code: "base",
        weeks: 4,
        loading_pattern: "3+1",
        coach_block_mode: "base",
        coach_block_objective: "Base aeróbica amplia",
        coach_limiter_discipline: "natacion",
      },
      { position: 1, phase_code: "especifico", weeks: 4, loading_pattern: "3+1" },
      { position: 2, phase_code: "pico", weeks: 2, coach_block_mode: "calidad" },
      { position: 3, phase_code: "descarga", weeks: 1, coach_block_mode: "afinamiento" },
    ],
    week_pattern: [
      { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 2 },
    ],
  };
}

const ATHLETE_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

/* -------------------------------------------------------------------------- */
/* planToTemplate                                                             */
/* -------------------------------------------------------------------------- */

describe("planToTemplate", () => {
  it("convierte el plan canónico: semanas derivadas de fechas, fases y posiciones", () => {
    const res = planToTemplate(canonicalPlan());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.blocks.map((b) => b.weeks)).toEqual([4, 4, 2, 1]);
    expect(res.template.blocks.map((b) => b.phase_code)).toEqual([
      "base",
      "especifico",
      "pico",
      "descarga",
    ]);
    expect(res.template.blocks.map((b) => b.position)).toEqual([0, 1, 2, 3]);
    expect(res.template.name).toBe("Ironman Vitoria 2027");
    expect(res.template.methodology_id).toBe("0b0e846b-4b2e-4b62-9d3f-0b1a4a35a111");
    expect(res.template.target_event_type).toBe("ironman");
  });

  it("pasa tal cual patrón de carga, modo, objetivo y limitador (dominios válidos)", () => {
    const res = planToTemplate(canonicalPlan());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const [base, , pico] = res.template.blocks;
    expect(base).toMatchObject({
      loading_pattern: "3+1",
      coach_block_mode: "base",
      coach_block_objective: "Base aeróbica amplia",
      coach_limiter_discipline: "natacion",
    });
    expect(pico).toMatchObject({
      loading_pattern: null,
      coach_block_mode: "calidad",
      coach_limiter_discipline: "ciclismo",
    });
  });

  it("redondea a semanas completas el primer bloque con días absorbidos (26 días → 4 semanas)", () => {
    // buildAnchoredDefaultMacro absorbe en el bloque 1 los días sueltos previos
    // a la rejilla: un "4 semanas" real puede medir 26 días.
    const plan = canonicalPlan();
    plan.mesocycles = [{ ...M_BASE, start_date: "2026-01-07" }, M_BUILD, M_PEAK, M_TAPER];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.blocks[0]!.weeks).toBe(4);
  });

  it("redondea la frontera compartida de la rejilla manual (+1 día → mismas semanas)", () => {
    // new-periodization-dialog produce next.start = prev.end (29 días por
    // bloque de 4 semanas) — la plantilla debe leer 4, no 5.
    const plan = canonicalPlan();
    plan.mesocycles = [
      { ...M_BASE, end_date: "2026-02-02" }, // 29 días
      { ...M_BUILD, start_date: "2026-02-02", end_date: "2026-03-02" }, // 29 días
    ];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.blocks.map((b) => b.weeks)).toEqual([4, 4]);
  });

  it("un bloque de 2 días vale 1 semana (mínimo, nunca 0)", () => {
    const plan = canonicalPlan();
    plan.mesocycles = [{ ...M_BASE, start_date: "2026-03-02", end_date: "2026-03-03" }];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.blocks[0]!.weeks).toBe(1);
  });

  it("ordena por fechas (orden VISUAL), no por order_index", () => {
    // Mismo criterio que sortByVisualOrder en mesocycle-structure.ts:
    // order_index puede estar des-canonizado en BD.
    const plan = canonicalPlan();
    plan.mesocycles = [
      { ...M_PEAK, order_index: 0 },
      { ...M_BASE, order_index: 9 },
      { ...M_BUILD, order_index: 1 },
      { ...M_TAPER, order_index: 2 },
    ];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.blocks.map((b) => b.phase_code)).toEqual([
      "base",
      "especifico",
      "pico",
      "descarga",
    ]);
    expect(res.template.blocks.map((b) => b.position)).toEqual([0, 1, 2, 3]);
  });

  it("degrada a null los escalares de intención fuera de dominio y recorta el objetivo (defensivo)", () => {
    const plan = canonicalPlan();
    plan.mesocycles = [
      {
        ...M_BASE,
        loading_pattern: "5+1", // fuera del CHECK de mesocycles
        coach_block_mode: "fuerte",
        coach_limiter_discipline: "esqui",
        coach_block_objective: "x".repeat(TEMPLATE_OBJECTIVE_MAX + 100),
      },
    ];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const b = res.template.blocks[0]!;
    expect(b.loading_pattern).toBeNull();
    expect(b.coach_block_mode).toBeNull();
    expect(b.coach_limiter_discipline).toBeNull();
    expect(b.coach_block_objective).toHaveLength(TEMPLATE_OBJECTIVE_MAX);
  });

  it("objetivo en blanco → null; notas en blanco → null", () => {
    const plan = canonicalPlan();
    plan.notes = "   ";
    plan.mesocycles = [{ ...M_BASE, coach_block_objective: "   " }];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.blocks[0]!.coach_block_objective).toBeNull();
    expect(res.template.notes).toBeNull();
  });

  it("recorta el nombre al tope de la plantilla (80) y hace trim", () => {
    const plan = canonicalPlan();
    plan.name = `  ${"N".repeat(120)}  `; // periodizations admite 120; plantilla 80
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.name).toBe("N".repeat(TEMPLATE_NAME_MAX));
  });

  it("la distancia usa el vocabulario GoalDistance: 'ironman' pasa, el legado 'iron' → null", () => {
    const ok = planToTemplate({ ...canonicalPlan(), target_event_distance: "ironman" });
    expect(ok.ok && ok.template.target_event_type).toBe("ironman");
    const legacy = planToTemplate({ ...canonicalPlan(), target_event_distance: "iron" });
    expect(legacy.ok && legacy.template.target_event_type).toBeNull();
    const missing = planToTemplate({ ...canonicalPlan(), target_event_distance: undefined });
    expect(missing.ok && missing.template.target_event_type).toBeNull();
  });

  it("acepta la fase 'mantenimiento' (catálogo completo de 6)", () => {
    const plan = canonicalPlan();
    plan.mesocycles = [{ ...M_BASE, phase_code: "mantenimiento" }];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.blocks[0]!.phase_code).toBe("mantenimiento");
  });

  it("semana tipo: copia, dedupe conservando la primera, descarta inválidas y ordena determinista", () => {
    const plan = canonicalPlan();
    plan.day_preferences = [
      { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
      { discipline_id: 2, slot_kind: "larga", day_of_week: 3 }, // 2ª larga → se conserva (hasta 2 por disciplina)
      { discipline_id: 2, slot_kind: "larga", day_of_week: 5 }, // 3ª larga → fuera (tope 2, ganan las primeras)
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 2 },
      { discipline_id: 3, slot_kind: "largo", day_of_week: 1 }, // slot desconocido → fuera
      { discipline_id: 3, slot_kind: "calidad", day_of_week: 9 }, // día fuera de rango → fuera
      { discipline_id: 0, slot_kind: "calidad", day_of_week: 1 }, // disciplina inválida → fuera
    ];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.week_pattern).toEqual([
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 2 },
      { discipline_id: 2, slot_kind: "larga", day_of_week: 3 },
      { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
    ]);
  });

  it("semana tipo MULTI-CALIDAD: conserva varios días de calidad por disciplina (mismo día dedupe, tope 3) y ordena por día", () => {
    const plan = canonicalPlan();
    plan.day_preferences = [
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 4 },
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 2 },
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 2 }, // MISMO día repetido → fuera
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 6 },
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 7 }, // 4º día → fuera (tope 3)
      { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
    ];
    const res = planToTemplate(plan);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.week_pattern).toEqual([
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 2 },
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 4 },
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 6 },
      { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
    ]);
  });

  it("errores tipados: plan vacío", () => {
    const res = planToTemplate({ ...canonicalPlan(), mesocycles: [] });
    expect(res).toMatchObject({ ok: false, reason: "empty_plan" });
  });

  it("errores tipados: demasiados mesociclos (>12)", () => {
    const mesos: SourceMesoForTemplate[] = [];
    for (let i = 0; i <= MAX_TEMPLATE_BLOCKS; i++) {
      const start = shiftIso("2026-01-05", i * 7);
      mesos.push({ ...M_BASE, start_date: start, end_date: shiftIso(start, 6), order_index: i });
    }
    const res = planToTemplate({ ...canonicalPlan(), mesocycles: mesos });
    expect(res).toMatchObject({ ok: false, reason: "too_many_blocks" });
  });

  it("errores tipados: fase desconocida (con el código en el mensaje)", () => {
    const plan = canonicalPlan();
    plan.mesocycles = [{ ...M_BASE, phase_code: "polarizado" }];
    const res = planToTemplate(plan);
    expect(res).toMatchObject({ ok: false, reason: "unknown_phase" });
    if (res.ok) return;
    expect(res.message).toContain("polarizado");
  });

  it("errores tipados: bloque de más de 26 semanas", () => {
    const plan = canonicalPlan();
    plan.mesocycles = [
      {
        ...M_BASE,
        start_date: "2026-01-05",
        end_date: shiftIso("2026-01-05", (MAX_TEMPLATE_BLOCK_WEEKS + 1) * 7 - 1),
      },
    ];
    const res = planToTemplate(plan);
    expect(res).toMatchObject({ ok: false, reason: "weeks_out_of_range" });
  });

  it("errores tipados: fechas incoherentes (fin antes del inicio) y fecha con rollover", () => {
    const backwards = canonicalPlan();
    backwards.mesocycles = [{ ...M_BASE, start_date: "2026-02-01", end_date: "2026-01-05" }];
    expect(planToTemplate(backwards)).toMatchObject({ ok: false, reason: "invalid_window" });

    const rollover = canonicalPlan();
    rollover.mesocycles = [{ ...M_BASE, start_date: "2026-02-30", end_date: "2026-03-15" }];
    expect(planToTemplate(rollover)).toMatchObject({ ok: false, reason: "invalid_window" });
  });
});

/* -------------------------------------------------------------------------- */
/* templateToPlanDraft — anclaje por INICIO                                   */
/* -------------------------------------------------------------------------- */

describe("templateToPlanDraft (anchor: start)", () => {
  it("construye ventanas contiguas exactas de weeks·7 días desde la fecha de inicio", () => {
    const res = templateToPlanDraft(canonicalTemplate(), {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-01-05" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { draft } = res;
    expect(draft.start_date).toBe("2026-01-05");
    expect(draft.end_date).toBe("2026-03-22");
    expect(draft.total_weeks).toBe(11);
    expect(draft.anchored_on).toBe("start");
    expect(draft.anchor_date).toBe("2026-01-05");
    expect(draft.mesocycles.map((m) => [m.phase_code, m.start_date, m.end_date])).toEqual([
      ["base", "2026-01-05", "2026-02-01"],
      ["especifico", "2026-02-02", "2026-03-01"],
      ["pico", "2026-03-02", "2026-03-15"],
      ["descarga", "2026-03-16", "2026-03-22"],
    ]);
    expect(draft.mesocycles.map((m) => m.order_index)).toEqual([0, 1, 2, 3]);
  });

  it("todos los bloques son contiguos (next.start = prev.end + 1, invariante de buildAnchoredDefaultMacro)", () => {
    const res = templateToPlanDraft(canonicalTemplate(), {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-01-07" }, // miércoles: NO se ajusta a lunes (contrato)
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const ms = res.draft.mesocycles;
    expect(ms[0]!.start_date).toBe("2026-01-07");
    for (let i = 1; i < ms.length; i++) {
      expect(ms[i]!.start_date).toBe(shiftIso(ms[i - 1]!.end_date, 1));
    }
  });

  it("targets numéricos y notas de meso van a null (se resiembran para el atleta destino)", () => {
    const res = templateToPlanDraft(canonicalTemplate(), {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-01-05" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    for (const m of res.draft.mesocycles) {
      expect(m.weekly_hours_target).toBeNull();
      expect("notes" in m).toBe(false);
    }
  });

  it("el núcleo del borrador pasa periodizationCreateSchema TAL CUAL (camino A del contrato)", () => {
    const res = templateToPlanDraft(canonicalTemplate(), {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-01-05" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { draft } = res;
    const parsed = periodizationCreateSchema.safeParse({
      athlete_id: draft.athlete_id,
      name: draft.name,
      start_date: draft.start_date,
      end_date: draft.end_date,
      notes: draft.notes,
      methodology_id: draft.methodology_id,
      mesocycles: draft.mesocycles,
      event_sport: null,
      event_distance: draft.event_distance,
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.event_distance).toBe("ironman");
    expect(parsed.data.mesocycles).toHaveLength(4);
    // El zod descarta las claves EXTRA de DraftMesocycle: los extras se aplican
    // después por order_index (contrato documentado en plan-templates.ts).
    expect(parsed.data.mesocycles[0]).not.toHaveProperty("loading_pattern");
    expect(parsed.data.mesocycles[0]).not.toHaveProperty("coach_block_mode");
  });
});

/* -------------------------------------------------------------------------- */
/* templateToPlanDraft — anclaje por EVENTO-A-AL-FINAL                        */
/* -------------------------------------------------------------------------- */

describe("templateToPlanDraft (anchor: event_end)", () => {
  it("el ÚLTIMO bloque termina exactamente el día del evento y el inicio se deriva hacia atrás", () => {
    const res = templateToPlanDraft(canonicalTemplate(), {
      athleteId: ATHLETE_ID,
      anchor: { kind: "event_end", date: "2026-05-31" },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { draft } = res;
    expect(draft.end_date).toBe("2026-05-31"); // taper acaba en el evento
    expect(draft.start_date).toBe("2026-03-16"); // 11·7 − 1 = 76 días antes
    expect(draft.anchored_on).toBe("event_end");
    expect(draft.anchor_date).toBe("2026-05-31");
    expect(draft.mesocycles.map((m) => [m.start_date, m.end_date])).toEqual([
      ["2026-03-16", "2026-04-12"],
      ["2026-04-13", "2026-05-10"],
      ["2026-05-11", "2026-05-24"],
      ["2026-05-25", "2026-05-31"],
    ]);
  });

  it("con un solo bloque de 1 semana, el plan es exactamente [evento−6, evento]", () => {
    const res = templateToPlanDraft(
      { name: "Micro", blocks: [{ phase_code: "descarga", weeks: 1 }] },
      { athleteId: ATHLETE_ID, anchor: { kind: "event_end", date: "2026-05-31" } },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.draft.start_date).toBe("2026-05-25");
    expect(res.draft.end_date).toBe("2026-05-31");
  });

  it("los dos anclajes producen la MISMA estructura desplazada (solo cambia el ancla)", () => {
    const byStart = templateToPlanDraft(canonicalTemplate(), {
      athleteId: ATHLETE_ID,
      anchor: { kind: "start", date: "2026-03-16" },
    });
    const byEvent = templateToPlanDraft(canonicalTemplate(), {
      athleteId: ATHLETE_ID,
      anchor: { kind: "event_end", date: "2026-05-31" },
    });
    expect(byStart.ok && byEvent.ok).toBe(true);
    if (!byStart.ok || !byEvent.ok) return;
    expect(byStart.draft.mesocycles).toEqual(byEvent.draft.mesocycles);
  });
});

/* -------------------------------------------------------------------------- */
/* templateToPlanDraft — orden, saneos y errores                              */
/* -------------------------------------------------------------------------- */

describe("templateToPlanDraft (orden, saneos y errores)", () => {
  it("ordena por position con desempate ESTABLE y re-canoniza order_index (posiciones duplicadas/con huecos)", () => {
    const res = templateToPlanDraft(
      {
        name: "Desordenada",
        blocks: [
          { position: 5, phase_code: "base", weeks: 1 },
          { position: 0, phase_code: "especifico", weeks: 2 },
          { position: 5, phase_code: "pico", weeks: 3 },
        ],
      },
      { athleteId: ATHLETE_ID, anchor: { kind: "start", date: "2026-01-05" } },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.draft.mesocycles.map((m) => m.phase_code)).toEqual(["especifico", "base", "pico"]);
    expect(res.draft.mesocycles.map((m) => m.order_index)).toEqual([0, 1, 2]);
  });

  it("sin position (payload del zod), el orden del array ES la posición", () => {
    const res = templateToPlanDraft(
      {
        name: "Por array",
        blocks: [
          { phase_code: "base", weeks: 2 },
          { phase_code: "descarga", weeks: 1 },
        ],
      },
      { athleteId: ATHLETE_ID, anchor: { kind: "start", date: "2026-01-05" } },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.draft.mesocycles.map((m) => m.phase_code)).toEqual(["base", "descarga"]);
  });

  // Ya sin asterisco: el camino A (createPeriodization) admite `mantenimiento`
  // desde que se amplió el enum `phaseCode` de lib/schemas.ts.
  it("acepta 'mantenimiento' en la capa de plantilla", () => {
    const res = templateToPlanDraft(
      { name: "Offseason", blocks: [{ phase_code: "mantenimiento", weeks: 4 }] },
      { athleteId: ATHLETE_ID, anchor: { kind: "start", date: "2026-01-05" } },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.draft.mesocycles[0]!.phase_code).toBe("mantenimiento");
  });

  it("degrada a null extras fuera de dominio y sanea la semana tipo (mismo criterio defensivo que planToTemplate)", () => {
    const res = templateToPlanDraft(
      {
        name: "Sucia",
        target_event_type: "iron", // legado → null
        blocks: [
          {
            phase_code: "base",
            weeks: 2,
            loading_pattern: "9+1",
            coach_block_mode: "durisimo",
            coach_limiter_discipline: "ajedrez",
            coach_block_objective: "  ",
          },
        ],
        week_pattern: [
          { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
          { discipline_id: 2, slot_kind: "larga", day_of_week: 3 }, // 2ª larga: cabe
          { discipline_id: 2, slot_kind: "larga", day_of_week: 5 }, // 3ª: fuera (tope 2)
          { discipline_id: 9, slot_kind: "sprint", day_of_week: 1 }, // slot inválido
        ],
      },
      { athleteId: ATHLETE_ID, anchor: { kind: "start", date: "2026-01-05" } },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const m = res.draft.mesocycles[0]!;
    expect(m.loading_pattern).toBeNull();
    expect(m.coach_block_mode).toBeNull();
    expect(m.coach_limiter_discipline).toBeNull();
    expect(m.coach_block_objective).toBeNull();
    expect(res.draft.event_distance).toBeNull();
    expect(res.draft.day_preferences).toEqual([
      { discipline_id: 2, slot_kind: "larga", day_of_week: 3 },
      { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
    ]);
  });

  it("errores tipados: plantilla vacía", () => {
    const res = templateToPlanDraft(
      { name: "Vacía", blocks: [] },
      { athleteId: ATHLETE_ID, anchor: { kind: "start", date: "2026-01-05" } },
    );
    expect(res).toMatchObject({ ok: false, reason: "empty_template" });
  });

  it("errores tipados: semanas 0, no enteras o por encima del tope", () => {
    for (const weeks of [0, -1, 2.5, MAX_TEMPLATE_BLOCK_WEEKS + 1]) {
      const res = templateToPlanDraft(
        { name: "Mal", blocks: [{ phase_code: "base", weeks }] },
        { athleteId: ATHLETE_ID, anchor: { kind: "start", date: "2026-01-05" } },
      );
      expect(res).toMatchObject({ ok: false, reason: "invalid_weeks" });
    }
  });

  it("errores tipados: fase desconocida", () => {
    const res = templateToPlanDraft(
      { name: "Mal", blocks: [{ phase_code: "vo2max", weeks: 2 }] },
      { athleteId: ATHLETE_ID, anchor: { kind: "start", date: "2026-01-05" } },
    );
    expect(res).toMatchObject({ ok: false, reason: "unknown_phase" });
  });

  it("errores tipados: más de 12 bloques", () => {
    const blocks = Array.from({ length: MAX_TEMPLATE_BLOCKS + 1 }, () => ({
      phase_code: "base",
      weeks: 1,
    }));
    const res = templateToPlanDraft(
      { name: "Larguísima", blocks },
      { athleteId: ATHLETE_ID, anchor: { kind: "start", date: "2026-01-05" } },
    );
    expect(res).toMatchObject({ ok: false, reason: "too_many_blocks" });
  });

  it("errores tipados: ancla mal formada (formato, rollover, vacía)", () => {
    for (const date of ["31-05-2026", "2026-02-30", ""]) {
      const res = templateToPlanDraft(canonicalTemplate(), {
        athleteId: ATHLETE_ID,
        anchor: { kind: "event_end", date },
      });
      expect(res).toMatchObject({ ok: false, reason: "invalid_anchor" });
    }
  });

  it("errores tipados: atleta vacío", () => {
    const res = templateToPlanDraft(canonicalTemplate(), {
      athleteId: "   ",
      anchor: { kind: "start", date: "2026-01-05" },
    });
    expect(res).toMatchObject({ ok: false, reason: "invalid_athlete" });
  });
});

/* -------------------------------------------------------------------------- */
/* Ida y vuelta — planToTemplate ∘ templateToPlanDraft = identidad            */
/* -------------------------------------------------------------------------- */

describe("ida y vuelta plantilla → plan → plantilla", () => {
  it("recupera EXACTAMENTE las mismas semanas, fases, extras y semana tipo", () => {
    const original = canonicalTemplate();
    const instantiated = templateToPlanDraft(original, {
      athleteId: ATHLETE_ID,
      anchor: { kind: "event_end", date: "2026-05-31" },
    });
    expect(instantiated.ok).toBe(true);
    if (!instantiated.ok) return;

    const roundTrip = planToTemplate({
      name: instantiated.draft.name,
      notes: instantiated.draft.notes,
      methodology_id: instantiated.draft.methodology_id,
      target_event_distance: instantiated.draft.event_distance,
      mesocycles: instantiated.draft.mesocycles,
      day_preferences: instantiated.draft.day_preferences,
    });
    expect(roundTrip.ok).toBe(true);
    if (!roundTrip.ok) return;

    expect(roundTrip.template.blocks).toEqual([
      {
        position: 0,
        phase_code: "base",
        weeks: 4,
        loading_pattern: "3+1",
        coach_block_mode: "base",
        coach_block_objective: "Base aeróbica amplia",
        coach_limiter_discipline: "natacion",
      },
      {
        position: 1,
        phase_code: "especifico",
        weeks: 4,
        loading_pattern: "3+1",
        coach_block_mode: null,
        coach_block_objective: null,
        coach_limiter_discipline: null,
      },
      {
        position: 2,
        phase_code: "pico",
        weeks: 2,
        loading_pattern: null,
        coach_block_mode: "calidad",
        coach_block_objective: null,
        coach_limiter_discipline: null,
      },
      {
        position: 3,
        phase_code: "descarga",
        weeks: 1,
        loading_pattern: null,
        coach_block_mode: "afinamiento",
        coach_block_objective: null,
        coach_limiter_discipline: null,
      },
    ]);
    expect(roundTrip.template.week_pattern).toEqual([
      { discipline_id: 1, slot_kind: "calidad", day_of_week: 2 },
      { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
    ]);
    expect(roundTrip.template.target_event_type).toBe("ironman");
  });
});

/* -------------------------------------------------------------------------- */
/* templateTotalWeeks                                                         */
/* -------------------------------------------------------------------------- */

describe("templateTotalWeeks", () => {
  it("suma las semanas de todos los bloques", () => {
    expect(templateTotalWeeks(canonicalTemplate().blocks)).toBe(11);
    expect(templateTotalWeeks([])).toBe(0);
  });

  it("ignora valores no finitos (defensivo)", () => {
    expect(templateTotalWeeks([{ weeks: 4 }, { weeks: Number.NaN }, { weeks: 2 }])).toBe(6);
  });
});
