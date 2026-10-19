import { describe, it, expect } from "vitest";

import {
  remapPlanDates,
  correlateInsertedRows,
  microcycleKey,
  buildClonedMesocycleRows,
  buildClonedMicrocycleRows,
  buildClonedAssignmentRows,
  assignmentNaturalKey,
  buildClonedDayPreferenceRows,
  buildClonedManualZoneTargetRows,
  buildClonedManualPlanVolumeRows,
  buildClonedStrengthItemRows,
  buildClonedDisciplineIntentRows,
  buildClonedMiniSemanas,
  countUnavailableDayAssignments,
  type SourceMesocycleRow,
  type SourceMicrocycleRow,
  type SourceAssignmentRow,
} from "./clone-periodization";

/**
 * Tests de la lógica PURA de "Clonar periodización a otro atleta" (F1,
 * docs/specs/autoria-directa-entrenador/auditoria-plantillas-ui.md §3).
 * Fechas verificadas contra el calendario real (`date -d`): 2026-07-06,
 * 2026-08-03, 2026-09-14 y 2026-01-05 son lunes; 2025-12-29 es lunes (última
 * semana ISO de 2025).
 */

describe("remapPlanDates", () => {
  it("maps the plan's own start date to the target start when weekdays match", () => {
    // Ambos lunes: no hay desajuste de día de semana que documentar aquí.
    expect(remapPlanDates("2026-07-06", "2026-09-14", ["2026-07-06"])).toEqual([
      "2026-09-14",
    ]);
  });

  it("preserves day-of-week and week-distance for dates spread across many weeks", () => {
    const sourceStart = "2026-07-06"; // lunes, semana 0
    const targetStart = "2026-09-14"; // lunes, muchas semanas después
    const dates = [
      "2026-07-06", // semana 0, lunes
      "2026-07-09", // semana 0, jueves
      "2026-07-13", // semana 1, lunes
      "2026-07-20", // semana 2, lunes
      "2026-08-15", // semana 6, sábado
    ];
    expect(remapPlanDates(sourceStart, targetStart, dates)).toEqual([
      "2026-09-14", // semana 0, lunes
      "2026-09-17", // semana 0, jueves
      "2026-09-21", // semana 1, lunes
      "2026-09-28", // semana 2, lunes
      "2026-10-24", // semana 6, sábado
    ]);
  });

  it("handles a target that crosses a year boundary without an off-by-one", () => {
    const sourceStart = "2025-12-29"; // lunes, última semana ISO de 2025
    const targetStart = "2026-01-05"; // lunes, semana siguiente
    expect(remapPlanDates(sourceStart, targetStart, ["2025-12-29", "2026-01-04"])).toEqual([
      "2026-01-05", // lunes
      "2026-01-11", // domingo
    ]);
  });

  it("DOCUMENTED edge case: when targetStart falls on a different weekday than sourceStart, week 0 anchors to targetStart's ISO Monday — every date still keeps its OWN day-of-week", () => {
    const sourceStart = "2026-07-06"; // lunes
    const targetStart = "2026-09-16"; // miércoles (semana ISO que empieza el lunes 2026-09-14)
    // El propio sourceStart (lunes, offset 0 en su semana) se remapea al
    // LUNES de la semana de targetStart (2026-09-14), NO al miércoles
    // 2026-09-16 que el coach tecleó — es la consecuencia documentada en el
    // docblock de la función. La server action usa `targetStart` TAL CUAL
    // para `periodizations.start_date` precisamente para no exponer esta
    // discrepancia como una sorpresa.
    expect(remapPlanDates(sourceStart, targetStart, [sourceStart])).toEqual(["2026-09-14"]);
    // Un jueves (offset 3) en el origen sigue siendo jueves en el destino.
    expect(remapPlanDates(sourceStart, targetStart, ["2026-07-09"])).toEqual(["2026-09-17"]);
  });

  it("is independent per date — each keeps its own day-of-week regardless of the others", () => {
    const tuesday = remapPlanDates("2026-07-06", "2026-08-03", ["2026-07-07"])[0];
    const saturday = remapPlanDates("2026-07-06", "2026-08-03", ["2026-07-11"])[0];
    expect(tuesday).toBe("2026-08-04");
    expect(saturday).toBe("2026-08-08");
  });

  it("returns an empty array for an empty input", () => {
    expect(remapPlanDates("2026-07-06", "2026-09-14", [])).toEqual([]);
  });
});

describe("correlateInsertedRows", () => {
  it("correlates by natural key regardless of the order Postgres returns rows in", () => {
    const sourceIdsAndKeys = [
      { sourceId: "src-A", key: "0" },
      { sourceId: "src-B", key: "1" },
      { sourceId: "src-C", key: "2" },
    ];
    // Orden de retorno DELIBERADAMENTE distinto del orden de inserción.
    const insertedRows = [
      { id: "new-C", order_index: 2 },
      { id: "new-A", order_index: 0 },
      { id: "new-B", order_index: 1 },
    ];
    const map = correlateInsertedRows(
      sourceIdsAndKeys,
      insertedRows,
      (r) => String(r.order_index),
      (r) => r.id,
    );
    expect(map.get("src-A")).toBe("new-A");
    expect(map.get("src-B")).toBe("new-B");
    expect(map.get("src-C")).toBe("new-C");
  });

  it("omits a source row whose key never comes back (defensive, should not happen)", () => {
    const map = correlateInsertedRows(
      [{ sourceId: "src-A", key: "missing" }],
      [{ id: "new-X", order_index: 99 }],
      (r) => String(r.order_index),
      (r) => r.id,
    );
    expect(map.has("src-A")).toBe(false);
    expect(map.size).toBe(0);
  });
});

describe("microcycleKey", () => {
  it("is unique per (mesocycle, week_start) pair", () => {
    expect(microcycleKey("meso-1", "2026-07-06")).toBe("meso-1|2026-07-06");
    expect(microcycleKey("meso-1", "2026-07-06")).not.toBe(microcycleKey("meso-2", "2026-07-06"));
    expect(microcycleKey("meso-1", "2026-07-06")).not.toBe(microcycleKey("meso-1", "2026-07-13"));
  });
});

describe("buildClonedMesocycleRows", () => {
  const sourceMesocycles: SourceMesocycleRow[] = [
    {
      id: "meso-src-1",
      phase_id: 1,
      start_date: "2026-07-06",
      end_date: "2026-08-02",
      order_index: 0,
      coach_block_mode: "base",
      coach_block_objective: "Construir aeróbico",
      coach_limiter_discipline: "natacion",
      loading_pattern: "3:1",
    },
    {
      id: "meso-src-2",
      phase_id: 2,
      start_date: "2026-08-03",
      end_date: "2026-08-30",
      order_index: 1,
      coach_block_mode: "calidad",
      coach_block_objective: null,
      coach_limiter_discipline: null,
      loading_pattern: null,
    },
  ];

  it("remaps dates, copies structural fields, and ALWAYS resets weekly_hours_target to null", () => {
    const built = buildClonedMesocycleRows({
      sourceMesocycles,
      newPeriodizationId: "perio-new",
      sourcePlanStart: "2026-07-06",
      targetPlanStart: "2026-09-14",
    });
    expect(built).toHaveLength(2);
    expect(built[0]!.sourceId).toBe("meso-src-1");
    expect(built[0]!.key).toBe("0");
    expect(built[0]!.row).toEqual({
      periodization_id: "perio-new",
      phase_id: 1,
      start_date: "2026-09-14",
      end_date: "2026-10-11",
      order_index: 0,
      coach_block_mode: "base",
      coach_block_objective: "Construir aeróbico",
      coach_limiter_discipline: "natacion",
      loading_pattern: "3:1",
      weekly_hours_target: null,
    });
    expect(built[1]!.key).toBe("1");
    expect(built[1]!.row.weekly_hours_target).toBeNull();
  });

  it("returns an empty array when there are no source mesocycles", () => {
    expect(
      buildClonedMesocycleRows({
        sourceMesocycles: [],
        newPeriodizationId: "perio-new",
        sourcePlanStart: "2026-07-06",
        targetPlanStart: "2026-09-14",
      }),
    ).toEqual([]);
  });
});

describe("buildClonedMicrocycleRows", () => {
  const sourceMicrocycles: SourceMicrocycleRow[] = [
    {
      id: "micro-src-1",
      mesocycle_id: "meso-src-1",
      week_start: "2026-07-06",
      microcycle_type: "CARGA",
      notes: "Semana 1",
    },
    {
      id: "micro-src-2",
      mesocycle_id: "meso-src-1",
      week_start: "2026-07-13",
      microcycle_type: "IMPACTO",
      notes: null,
    },
  ];
  const oldMesoIdToNewMesoId = new Map([["meso-src-1", "meso-new-1"]]);

  it("maps mesocycle_id via the provided map and remaps week_start, dropping target_tss entirely", () => {
    const built = buildClonedMicrocycleRows({
      sourceMicrocycles,
      oldMesoIdToNewMesoId,
      sourcePlanStart: "2026-07-06",
      targetPlanStart: "2026-09-14",
    });
    expect(built).toHaveLength(2);
    expect(built[0]!.sourceId).toBe("micro-src-1");
    expect(built[0]!.row).toEqual({
      mesocycle_id: "meso-new-1",
      week_start: "2026-09-14",
      microcycle_type: "CARGA",
      notes: "Semana 1",
    });
    expect(built[0]!.key).toBe(microcycleKey("meso-new-1", "2026-09-14"));
    expect("target_tss" in built[0]!.row).toBe(false);
    expect(built[1]!.row.week_start).toBe("2026-09-21");
  });

  it("omits microcycles whose source mesocycle was not cloned (defensive)", () => {
    const built = buildClonedMicrocycleRows({
      sourceMicrocycles: [
        { id: "orphan", mesocycle_id: "meso-does-not-exist", week_start: "2026-07-06", microcycle_type: null, notes: null },
      ],
      oldMesoIdToNewMesoId,
      sourcePlanStart: "2026-07-06",
      targetPlanStart: "2026-09-14",
    });
    expect(built).toEqual([]);
  });
});

describe("buildClonedAssignmentRows", () => {
  const oldMicroIdToNewMicroId = new Map([["micro-src-1", "micro-new-1"]]);

  it("maps microcycle_id, remaps scheduled_date, forces status='planned' + generated_status=null + is_manual_override=true, and carries sourceId+key for correlation", () => {
    const sourceAssignments: SourceAssignmentRow[] = [
      {
        id: "assign-src-1",
        microcycle_id: "micro-src-1",
        scheduled_date: "2026-07-07", // martes
        scheduled_time: "07:00",
        workout_id: 42,
        session_id: null,
        custom_description: null,
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
      },
      {
        id: "assign-src-2",
        microcycle_id: "micro-src-1",
        scheduled_date: "2026-07-11", // sábado
        scheduled_time: null,
        workout_id: null,
        session_id: "session-1",
        custom_description: "Rodaje largo",
        override_warmup_session_id: "warmup-1",
        override_cooldown_session_id: "cooldown-1",
      },
    ];
    const built = buildClonedAssignmentRows({
      sourceAssignments,
      oldMicroIdToNewMicroId,
      sourcePlanStart: "2026-07-06",
      targetPlanStart: "2026-09-14",
    });
    expect(built.map((b) => b.sourceId)).toEqual(["assign-src-1", "assign-src-2"]);
    expect(built.map((b) => b.row)).toEqual([
      {
        microcycle_id: "micro-new-1",
        scheduled_date: "2026-09-15", // martes de la semana destino
        scheduled_time: "07:00",
        workout_id: 42,
        session_id: null,
        custom_description: null,
        status: "planned",
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
        generated_status: null,
        is_manual_override: true,
      },
      {
        microcycle_id: "micro-new-1",
        scheduled_date: "2026-09-19", // sábado de la semana destino
        scheduled_time: null,
        workout_id: null,
        session_id: "session-1",
        custom_description: "Rodaje largo",
        status: "planned",
        override_warmup_session_id: "warmup-1",
        override_cooldown_session_id: "cooldown-1",
        generated_status: null,
        is_manual_override: true,
      },
    ]);
    // La key es exactamente assignmentNaturalKey(row) — es lo que la action
    // usará para correlacionar tras el INSERT (ver correlateInsertedRows).
    expect(built[0]!.key).toBe(assignmentNaturalKey(built[0]!.row));
    expect(built[1]!.key).toBe(assignmentNaturalKey(built[1]!.row));
    expect(built[0]!.key).not.toBe(built[1]!.key);
  });

  it("clones a COMPLETED assignment's content but strips execution data and resets status to 'planned'", () => {
    // El tipo SourceAssignmentRow (== CopyableAssignmentFields + id) ni
    // siquiera acepta athlete_feedback/athlete_rpe/actual_tss/completed_at
    // como input — así que "no copiarlos" no es un filtro en runtime, es que
    // el tipo no los deja entrar. Este test documenta esa garantía.
    const built = buildClonedAssignmentRows({
      sourceAssignments: [
        {
          id: "assign-src-3",
          microcycle_id: "micro-src-1",
          scheduled_date: "2026-07-09",
          scheduled_time: null,
          workout_id: 7,
          session_id: null,
          custom_description: null,
          override_warmup_session_id: null,
          override_cooldown_session_id: null,
        },
      ],
      oldMicroIdToNewMicroId,
      sourcePlanStart: "2026-07-06",
      targetPlanStart: "2026-09-14",
    });
    expect(built[0]!.row.status).toBe("planned");
    expect(built[0]!.row.is_manual_override).toBe(true);
    expect(Object.keys(built[0]!.row).sort()).toEqual(
      [
        "custom_description",
        "generated_status",
        "is_manual_override",
        "microcycle_id",
        "override_cooldown_session_id",
        "override_warmup_session_id",
        "scheduled_date",
        "scheduled_time",
        "session_id",
        "status",
        "workout_id",
      ].sort(),
    );
  });

  it("omits assignments whose source microcycle was not cloned (defensive)", () => {
    const built = buildClonedAssignmentRows({
      sourceAssignments: [
        {
          id: "assign-orphan",
          microcycle_id: "does-not-exist",
          scheduled_date: "2026-07-09",
          scheduled_time: null,
          workout_id: 1,
          session_id: null,
          custom_description: null,
          override_warmup_session_id: null,
          override_cooldown_session_id: null,
        },
      ],
      oldMicroIdToNewMicroId,
      sourcePlanStart: "2026-07-06",
      targetPlanStart: "2026-09-14",
    });
    expect(built).toEqual([]);
  });

  it("returns an empty array for an empty source plan", () => {
    expect(
      buildClonedAssignmentRows({
        sourceAssignments: [],
        oldMicroIdToNewMicroId,
        sourcePlanStart: "2026-07-06",
        targetPlanStart: "2026-09-14",
      }),
    ).toEqual([]);
  });
});

describe("assignmentNaturalKey", () => {
  const base = {
    microcycle_id: "micro-1",
    scheduled_date: "2026-07-07",
    scheduled_time: null,
    workout_id: 42,
    session_id: null,
    custom_description: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
  };

  it("es estable para el mismo contenido", () => {
    expect(assignmentNaturalKey(base)).toBe(assignmentNaturalKey({ ...base }));
  });

  it("cambia si cambia CUALQUIER campo copiable", () => {
    const k0 = assignmentNaturalKey(base);
    expect(assignmentNaturalKey({ ...base, scheduled_date: "2026-07-08" })).not.toBe(k0);
    expect(assignmentNaturalKey({ ...base, workout_id: 43 })).not.toBe(k0);
    expect(assignmentNaturalKey({ ...base, scheduled_time: "07:00" })).not.toBe(k0);
    expect(assignmentNaturalKey({ ...base, custom_description: "Fuerza" })).not.toBe(k0);
  });
});

describe("buildClonedStrengthItemRows", () => {
  const oldAssignmentIdToNewAssignmentId = new Map([["assign-src-1", "assign-new-1"]]);

  it("remaps assignment_id and copies the full dose (sets/reps/carga/descanso/nota)", () => {
    const rows = buildClonedStrengthItemRows(
      [
        {
          assignment_id: "assign-src-1",
          exercise_id: 12,
          ord: 1,
          sets: 4,
          reps: 8,
          duration_s: null,
          pct_1rm: 75,
          rest_s: 90,
          principal: true,
          note: "Cuidado con la rodilla",
        },
      ],
      oldAssignmentIdToNewAssignmentId,
    );
    expect(rows).toEqual([
      {
        assignment_id: "assign-new-1",
        exercise_id: 12,
        ord: 1,
        sets: 4,
        reps: 8,
        duration_s: null,
        pct_1rm: 75,
        rest_s: 90,
        principal: true,
        note: "Cuidado con la rodilla",
      },
    ]);
  });

  it("omits items whose source assignment did not get correlated (defensive)", () => {
    const rows = buildClonedStrengthItemRows(
      [
        {
          assignment_id: "does-not-exist",
          exercise_id: 12,
          ord: 1,
          sets: 4,
          reps: 8,
          duration_s: null,
          pct_1rm: null,
          rest_s: 60,
          principal: false,
          note: null,
        },
      ],
      oldAssignmentIdToNewAssignmentId,
    );
    expect(rows).toEqual([]);
  });

  it("returns an empty array for an empty source list", () => {
    expect(buildClonedStrengthItemRows([], oldAssignmentIdToNewAssignmentId)).toEqual([]);
  });
});

describe("buildClonedDisciplineIntentRows", () => {
  const oldMesoIdToNewMesoId = new Map([["meso-src-1", "meso-new-1"]]);

  it("maps mesocycle_id and copies discipline_code/intent_text/quality_emphasis/quality_band", () => {
    const rows = buildClonedDisciplineIntentRows(
      [
        {
          mesocycle_id: "meso-src-1",
          discipline_code: "natacion",
          intent_text: "Prioriza técnica sobre volumen",
          quality_emphasis: 1,
          quality_band: "mid",
        },
      ],
      oldMesoIdToNewMesoId,
    );
    expect(rows).toEqual([
      {
        mesocycle_id: "meso-new-1",
        discipline_code: "natacion",
        intent_text: "Prioriza técnica sobre volumen",
        quality_emphasis: 1,
        quality_band: "mid",
      },
    ]);
  });

  it("omits rows whose mesocycle was not cloned (defensive)", () => {
    const rows = buildClonedDisciplineIntentRows(
      [{ mesocycle_id: "does-not-exist", discipline_code: "carrera", intent_text: null, quality_emphasis: 0, quality_band: null }],
      oldMesoIdToNewMesoId,
    );
    expect(rows).toEqual([]);
  });
});

describe("countUnavailableDayAssignments", () => {
  it("counts rows whose ISO weekday falls outside availableDays", () => {
    // 2026-07-06 = lunes(1), 2026-07-07 = martes(2), 2026-07-11 = sábado(6), 2026-07-12 = domingo(7).
    const rows = [
      { scheduled_date: "2026-07-06" }, // lunes — disponible
      { scheduled_date: "2026-07-07" }, // martes — NO disponible
      { scheduled_date: "2026-07-11" }, // sábado — NO disponible
      { scheduled_date: "2026-07-12" }, // domingo — disponible
    ];
    expect(countUnavailableDayAssignments(rows, [1, 7])).toBe(2);
  });

  it("empty availableDays ⇒ 0 (no inventa una restricción que nadie declaró)", () => {
    expect(countUnavailableDayAssignments([{ scheduled_date: "2026-07-07" }], [])).toBe(0);
  });

  it("all days available ⇒ 0", () => {
    expect(countUnavailableDayAssignments([{ scheduled_date: "2026-07-07" }], [1, 2, 3, 4, 5, 6, 7])).toBe(0);
  });

  it("empty rows ⇒ 0", () => {
    expect(countUnavailableDayAssignments([], [1])).toBe(0);
  });
});

describe("buildClonedDayPreferenceRows", () => {
  it("re-points periodization_id and copies discipline_id/slot_kind/day_of_week verbatim (no date remap)", () => {
    const rows = buildClonedDayPreferenceRows(
      [
        { discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
        { discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
      ],
      "perio-new",
    );
    expect(rows).toEqual([
      { periodization_id: "perio-new", discipline_id: 2, slot_kind: "larga", day_of_week: 7 },
      { periodization_id: "perio-new", discipline_id: 3, slot_kind: "calidad", day_of_week: 2 },
    ]);
  });

  it("returns an empty array when the source plan has no pinned days", () => {
    expect(buildClonedDayPreferenceRows([], "perio-new")).toEqual([]);
  });
});

describe("buildClonedManualZoneTargetRows", () => {
  const oldMicroIdToNewMicroId = new Map([["micro-src-1", "micro-new-1"]]);

  it("maps microcycle_id and forces is_manual_override=true", () => {
    const rows = buildClonedManualZoneTargetRows(
      [{ microcycle_id: "micro-src-1", zone_code: "Z2", target_pct: 70 }],
      oldMicroIdToNewMicroId,
    );
    expect(rows).toEqual([
      { microcycle_id: "micro-new-1", zone_code: "Z2", target_pct: 70, is_manual_override: true },
    ]);
  });

  it("omits rows whose microcycle was not cloned (defensive)", () => {
    const rows = buildClonedManualZoneTargetRows(
      [{ microcycle_id: "does-not-exist", zone_code: "Z2", target_pct: 70 }],
      oldMicroIdToNewMicroId,
    );
    expect(rows).toEqual([]);
  });
});

describe("buildClonedManualPlanVolumeRows", () => {
  const oldMicroIdToNewMicroId = new Map([["micro-src-1", "micro-new-1"]]);

  it("maps microcycle_id, copies volume fields, and forces is_manual_override=true", () => {
    const rows = buildClonedManualPlanVolumeRows(
      [
        {
          microcycle_id: "micro-src-1",
          discipline_id: 1,
          planned_distance_m: 3000,
          planned_duration_s: 3600,
          planned_sessions_count: 3,
          notes: "Fijado a mano por el coach",
        },
      ],
      oldMicroIdToNewMicroId,
    );
    expect(rows).toEqual([
      {
        microcycle_id: "micro-new-1",
        discipline_id: 1,
        planned_distance_m: 3000,
        planned_duration_s: 3600,
        planned_sessions_count: 3,
        notes: "Fijado a mano por el coach",
        is_manual_override: true,
      },
    ]);
  });

  it("omits rows whose microcycle was not cloned (defensive)", () => {
    const rows = buildClonedManualPlanVolumeRows(
      [
        {
          microcycle_id: "does-not-exist",
          discipline_id: 1,
          planned_distance_m: null,
          planned_duration_s: null,
          planned_sessions_count: null,
          notes: null,
        },
      ],
      oldMicroIdToNewMicroId,
    );
    expect(rows).toEqual([]);
  });
});

describe("buildClonedMiniSemanas (F6 · clonar copia la mini semana)", () => {
  const sesion = {
    id: "viejo-1",
    dia: 2,
    orden: 0,
    disciplina: "ciclismo" as const,
    tipo: "series" as const,
    zonas: ["Z4" as const],
    caracter: "base" as const,
    duracionS: 3600,
    nota: "sus series",
  };
  const mapa = new Map([
    ["m1", "n1"],
    ["m2", "n2"],
  ]);

  it("copia la de cada bloque que la tenía PROPIA, con ids nuevos y el resto igual", () => {
    let k = 0;
    const out = buildClonedMiniSemanas(
      [
        { mesocicloId: "m1", propia: true, sesiones: [sesion] },
        { mesocicloId: "m2", propia: false, sesiones: [] },
      ],
      mapa,
      () => `nuevo-${++k}`,
    );
    expect(out).toEqual([{ mesocicloId: "n1", sesiones: [{ ...sesion, id: "nuevo-1" }] }]);
  });

  it("una propia VACÍA también se copia (es la suya, no la de la temporada)", () => {
    const out = buildClonedMiniSemanas([{ mesocicloId: "m2", propia: true, sesiones: [] }], mapa, () => "x");
    expect(out).toEqual([{ mesocicloId: "n2", sesiones: [] }]);
  });

  it("un bloque que no está en el mapa se omite", () => {
    expect(buildClonedMiniSemanas([{ mesocicloId: "otro", propia: true, sesiones: [sesion] }], mapa, () => "x")).toEqual([]);
  });
});
