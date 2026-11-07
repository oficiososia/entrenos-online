import { describe, it, expect } from "vitest";

import {
  dayOffsetInWeek,
  mapDateToTargetWeek,
  buildDuplicatedAssignmentRows,
  pasosRelativosDesdeLaBase,
  bloqueAnteriorDe,
  lunesQueFaltan,
  MAX_SEMANAS_DUPLICAR,
  type CopyableAssignmentFields,
  type SemanaDelPlanParaDuplicar,
} from "./duplicate-week";

/**
 * Tests de la lógica PURA de "Duplicar semana" (Fase 1, docs/specs/
 * autoria-directa-entrenador/diagnostico.md). Fechas verificadas contra el
 * calendario real (`date -d`): 2026-07-06 es lunes, 2025-12-29 es lunes,
 * 2026-01-05 es lunes — el contrato de `week_start` en toda la base.
 */

describe("dayOffsetInWeek", () => {
  it("returns 0 for the Monday itself (the week_start)", () => {
    expect(dayOffsetInWeek("2026-07-06", "2026-07-06")).toBe(0);
  });

  it("returns 1..6 for the rest of the week, Tuesday..Sunday", () => {
    expect(dayOffsetInWeek("2026-07-06", "2026-07-07")).toBe(1); // martes
    expect(dayOffsetInWeek("2026-07-06", "2026-07-08")).toBe(2); // miércoles
    expect(dayOffsetInWeek("2026-07-06", "2026-07-09")).toBe(3); // jueves
    expect(dayOffsetInWeek("2026-07-06", "2026-07-10")).toBe(4); // viernes
    expect(dayOffsetInWeek("2026-07-06", "2026-07-11")).toBe(5); // sábado
    expect(dayOffsetInWeek("2026-07-06", "2026-07-12")).toBe(6); // domingo
  });

  it("gracefully folds a date one day BEFORE week_start (anomalous data) into 6", () => {
    // 2026-07-05 es domingo de la semana ANTERIOR — nunca debería pasar por
    // el flujo normal, pero no debe romper el mapeo ni producir un offset
    // negativo.
    expect(dayOffsetInWeek("2026-07-06", "2026-07-05")).toBe(6);
  });

  it("folds a date exactly one full week later (offset 7 raw) back to 0 — same day-of-week", () => {
    expect(dayOffsetInWeek("2026-07-06", "2026-07-13")).toBe(0); // lunes siguiente
  });

  it("gracefully folds a date one day past a full week (anomalous data, offset 8 raw) into 1", () => {
    // 2026-07-14 es el martes de la semana SIGUIENTE (offset 8 crudo) — se
    // pliega a 1, como si fuera "el martes de esta semana", en vez de
    // desplazar la duplicación entera una semana.
    expect(dayOffsetInWeek("2026-07-06", "2026-07-14")).toBe(1);
  });

  it("is stable across a year boundary", () => {
    expect(dayOffsetInWeek("2025-12-29", "2026-01-04")).toBe(6); // domingo
  });
});

describe("mapDateToTargetWeek", () => {
  it("maps Monday→Monday and preserves the day-of-week for the rest of the week", () => {
    const sourceWeek = "2026-07-06"; // lunes
    const targetWeek = "2026-07-13"; // lunes siguiente
    expect(mapDateToTargetWeek(sourceWeek, targetWeek, "2026-07-06")).toBe(
      "2026-07-13",
    ); // lunes
    expect(mapDateToTargetWeek(sourceWeek, targetWeek, "2026-07-07")).toBe(
      "2026-07-14",
    ); // martes
    expect(mapDateToTargetWeek(sourceWeek, targetWeek, "2026-07-11")).toBe(
      "2026-07-18",
    ); // sábado
    expect(mapDateToTargetWeek(sourceWeek, targetWeek, "2026-07-12")).toBe(
      "2026-07-19",
    ); // domingo
  });

  it("maps correctly across a distant target week (many weeks later, e.g. repeating a base week)", () => {
    const sourceWeek = "2026-07-06";
    const targetWeek = "2026-09-14"; // muchas semanas después, mismo día lunes
    expect(mapDateToTargetWeek(sourceWeek, targetWeek, "2026-07-09")).toBe(
      "2026-09-17",
    ); // jueves
  });

  it("handles a target week that crosses a year boundary without an off-by-one", () => {
    const sourceWeek = "2025-12-29"; // lunes, última semana de 2025
    const targetWeek = "2026-01-05"; // lunes, primera semana completa de 2026
    expect(mapDateToTargetWeek(sourceWeek, targetWeek, "2025-12-29")).toBe(
      "2026-01-05",
    ); // lunes
    expect(mapDateToTargetWeek(sourceWeek, targetWeek, "2026-01-04")).toBe(
      "2026-01-11",
    ); // domingo
  });

  it("is independent per assignment — each keeps its OWN day-of-week regardless of the others", () => {
    const sourceWeek = "2026-07-06";
    const targetWeek = "2026-08-03";
    const tuesday = mapDateToTargetWeek(sourceWeek, targetWeek, "2026-07-07");
    const saturday = mapDateToTargetWeek(sourceWeek, targetWeek, "2026-07-11");
    expect(tuesday).not.toBe(saturday);
    expect(tuesday).toBe("2026-08-04");
    expect(saturday).toBe("2026-08-08");
  });
});

describe("buildDuplicatedAssignmentRows", () => {
  const sourceWeek = "2026-07-06";
  const targetWeek = "2026-07-13";
  const targetMicrocycleId = "target-mc-1";

  it("maps each assignment to the target week/microcycle and copies the fields that define the workout", () => {
    const assignments: CopyableAssignmentFields[] = [
      {
        id: "src-1",
        scheduled_date: "2026-07-07", // martes
        scheduled_time: "07:00",
        workout_id: 42,
        session_id: null,
        custom_description: null,
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
        planned_duration_s: null,
        planned_tss: null,
      },
      {
        id: "src-2",
        scheduled_date: "2026-07-11", // sábado
        scheduled_time: null,
        workout_id: null,
        session_id: "session-1",
        custom_description: "Rodaje largo",
        override_warmup_session_id: "warmup-1",
        override_cooldown_session_id: "cooldown-1",
        planned_duration_s: null,
        planned_tss: null,
      },
    ];

    const rows = buildDuplicatedAssignmentRows({
      sourceWeekStart: sourceWeek,
      targetWeekStart: targetWeek,
      targetMicrocycleId,
      assignments,
    });

    expect(rows.map((p) => p.row)).toEqual([
      {
        microcycle_id: targetMicrocycleId,
        scheduled_date: "2026-07-14", // martes de la semana destino
        scheduled_time: "07:00",
        workout_id: 42,
        session_id: null,
        custom_description: null,
        status: "planned",
        override_warmup_session_id: null,
        override_cooldown_session_id: null,
        planned_duration_s: null,
        planned_distance_m: null,
        planned_tss: null,
      },
      {
        microcycle_id: targetMicrocycleId,
        scheduled_date: "2026-07-18", // sábado de la semana destino
        scheduled_time: null,
        workout_id: null,
        session_id: "session-1",
        custom_description: "Rodaje largo",
        status: "planned",
        override_warmup_session_id: "warmup-1",
        override_cooldown_session_id: "cooldown-1",
        planned_duration_s: null,
        planned_distance_m: null,
        planned_tss: null,
      },
    ]);
  });

  it("always forces status='planned' regardless of the source (the field isn't even accepted as input)", () => {
    const rows = buildDuplicatedAssignmentRows({
      sourceWeekStart: sourceWeek,
      targetWeekStart: targetWeek,
      targetMicrocycleId,
      assignments: [
        {
          id: "src-3",
          scheduled_date: "2026-07-09",
          scheduled_time: null,
          workout_id: 1,
          session_id: null,
          custom_description: null,
          override_warmup_session_id: null,
          override_cooldown_session_id: null,
          planned_duration_s: null,
          planned_tss: null,
        },
      ],
    });
    expect(rows[0].row.status).toBe("planned");
    // No `athlete_feedback`/completion field leaks through — the interface simply has none.
    // `planned_*` SÍ viajan (son prescripción, no ejecución); `actual_tss` y
    // `completed_at` no aparecen aquí y no deben aparecer nunca.
    expect(Object.keys(rows[0].row).sort()).toEqual(
      [
        "custom_description",
        "microcycle_id",
        "override_cooldown_session_id",
        "override_warmup_session_id",
        "planned_distance_m",
        "planned_duration_s",
        "planned_tss",
        "scheduled_date",
        "scheduled_time",
        "session_id",
        "status",
        "workout_id",
      ].sort(),
    );
  });

  it("returns an empty array for an empty source week (nothing to duplicate)", () => {
    expect(
      buildDuplicatedAssignmentRows({
        sourceWeekStart: sourceWeek,
        targetWeekStart: targetWeek,
        targetMicrocycleId,
        assignments: [],
      }),
    ).toEqual([]);
  });

  it("keeps two assignments on the same source day both landing on that same target day", () => {
    const rows = buildDuplicatedAssignmentRows({
      sourceWeekStart: sourceWeek,
      targetWeekStart: targetWeek,
      targetMicrocycleId,
      assignments: [
        {
          id: "src-4",
          scheduled_date: "2026-07-07",
          scheduled_time: "07:00",
          workout_id: 1,
          session_id: null,
          custom_description: null,
          override_warmup_session_id: null,
          override_cooldown_session_id: null,
          planned_duration_s: null,
          planned_tss: null,
        },
        {
          id: "src-5",
          scheduled_date: "2026-07-07",
          scheduled_time: "18:00",
          workout_id: 2,
          session_id: null,
          custom_description: null,
          override_warmup_session_id: null,
          override_cooldown_session_id: null,
          planned_duration_s: null,
          planned_tss: null,
        },
      ],
    });
    expect(rows.map((p) => p.row.scheduled_date)).toEqual([
      "2026-07-14",
      "2026-07-14",
    ]);
    expect(rows.map((p) => p.row.workout_id)).toEqual([1, 2]);
    // El id ORIGEN viaja con cada fila: sin él no hay forma de recolgar los
    // ejercicios de fuerza, que tienen FK dura al id de la asignación.
    expect(rows.map((p) => p.sourceId)).toEqual(["src-4", "src-5"]);
  });
});

/**
 * GUARDA DEL PASADO (2026-08-20). Duplicar sobre la semana EN CURSO no puede
 * crear entrenos en días que el atleta ya vivió: serían plan retroactivo, y
 * además ensucian el histórico del que depende la progresión adaptativa.
 * La otra mitad de la guarda —rechazar una semana destino ENTERAMENTE vivida y
 * no borrar el pasado al reemplazar— vive en la server action, porque necesita
 * la BD (ver `isWeekLived` en plan-temporal-state.ts).
 */
describe("buildDuplicatedAssignmentRows — guarda del pasado (minDate)", () => {
  const sourceWeek = "2026-07-06";
  const targetWeek = "2026-07-13";
  const targetMicrocycleId = "target-mc-1";

  /** Lunes, miércoles y sábado de la semana origen. */
  const tresDias: CopyableAssignmentFields[] = [
    {
      id: "src-6",
      scheduled_date: "2026-07-06", // lunes  → destino 2026-07-13
      scheduled_time: null,
      workout_id: 1,
      session_id: null,
      custom_description: null,
      override_warmup_session_id: null,
      override_cooldown_session_id: null,
      planned_duration_s: 3600,
      planned_tss: 55,
    },
    {
      id: "src-7",
      scheduled_date: "2026-07-08", // miércoles → destino 2026-07-15
      scheduled_time: null,
      workout_id: 2,
      session_id: null,
      custom_description: null,
      override_warmup_session_id: null,
      override_cooldown_session_id: null,
      planned_duration_s: 5400,
      planned_tss: 80,
    },
    {
      id: "src-8",
      scheduled_date: "2026-07-11", // sábado → destino 2026-07-18
      scheduled_time: null,
      workout_id: 3,
      session_id: null,
      custom_description: null,
      override_warmup_session_id: null,
      override_cooldown_session_id: null,
      planned_duration_s: 9000,
      planned_tss: 130,
    },
  ];

  it("sin minDate copia la semana entera (el caso de una semana futura)", () => {
    const rows = buildDuplicatedAssignmentRows({
      sourceWeekStart: sourceWeek,
      targetWeekStart: targetWeek,
      targetMicrocycleId,
      assignments: tresDias,
    });
    expect(rows.map((p) => p.row.scheduled_date)).toEqual([
      "2026-07-13",
      "2026-07-15",
      "2026-07-18",
    ]);
  });

  it("con minDate a mitad de semana descarta SOLO los días ya vividos", () => {
    // Hoy es el miércoles de la semana destino: el lunes ya pasó.
    const rows = buildDuplicatedAssignmentRows({
      sourceWeekStart: sourceWeek,
      targetWeekStart: targetWeek,
      targetMicrocycleId,
      assignments: tresDias,
      minDate: "2026-07-15",
    });
    expect(rows.map((p) => p.row.scheduled_date)).toEqual([
      "2026-07-15",
      "2026-07-18",
    ]);
  });

  it("HOY todavía es plan: el día exacto de minDate SÍ se copia", () => {
    const rows = buildDuplicatedAssignmentRows({
      sourceWeekStart: sourceWeek,
      targetWeekStart: targetWeek,
      targetMicrocycleId,
      assignments: tresDias,
      minDate: "2026-07-18",
    });
    expect(rows.map((p) => p.row.scheduled_date)).toEqual(["2026-07-18"]);
  });

  it("la carga por sesión viaja con la copia — sin ella la semana pegada nacía vacía", () => {
    const rows = buildDuplicatedAssignmentRows({
      sourceWeekStart: sourceWeek,
      targetWeekStart: targetWeek,
      targetMicrocycleId,
      assignments: tresDias,
    });
    // La larga del sábado es el caso que más dolía: su duración escalada
    // (resolveLongDurationOverride) se perdía y "Regenerar" no podía
    // recalcularla porque duplicar marca is_manual_override.
    expect(rows[2].row.planned_duration_s).toBe(9000);
    expect(rows[2].row.planned_tss).toBe(130);
    expect(rows.map((p) => p.row.planned_tss)).toEqual([55, 80, 130]);
  });
});

describe("pasosRelativosDesdeLaBase — los peldaños reinician en cada bloque", () => {
  // Decisión del entrenador, 12-oct-2026. M1: 5-ene..26-ene (la última, descarga);
  // M2: 2-feb..23-feb (la 3.ª, descarga).
  const sem = (
    id: string,
    week_start: string,
    mesocycle_id: string,
    deload = false,
  ): SemanaDelPlanParaDuplicar => ({ id, week_start, mesocycle_id, deload });
  const PLAN: SemanaDelPlanParaDuplicar[] = [
    sem("a1", "2026-01-05", "M1"),
    sem("a2", "2026-01-12", "M1"),
    sem("a3", "2026-01-19", "M1"),
    sem("a4", "2026-01-26", "M1", true),
    sem("b1", "2026-02-02", "M2"),
    sem("b2", "2026-02-09", "M2"),
    sem("b3", "2026-02-16", "M2", true),
    sem("b4", "2026-02-23", "M2"),
  ];
  const pasos = (base: string, destino: string) => pasosRelativosDesdeLaBase(PLAN, base, destino);

  it("en el mismo bloque cuenta +1, +2… desde la base", () => {
    expect(pasos("2026-01-05", "2026-01-12")).toBe(1);
    expect(pasos("2026-01-05", "2026-01-19")).toBe(2);
    expect(pasos("2026-01-12", "2026-01-19")).toBe(1);
  });

  it("al cruzar de bloque VUELVE al peldaño base: +0 en su primera semana, +1 en la segunda", () => {
    expect(pasos("2026-01-05", "2026-02-02")).toBe(0);
    expect(pasos("2026-01-05", "2026-02-09")).toBe(1);
  });

  it("la base a mitad de bloque no arrastra su cuenta al bloque siguiente", () => {
    expect(pasos("2026-01-12", "2026-02-02")).toBe(0);
    expect(pasos("2026-01-12", "2026-02-09")).toBe(1);
  });

  it("una descarga en medio no suma paso y la carga siguiente retoma la cuenta", () => {
    expect(pasos("2026-01-05", "2026-01-26")).toBe(2); // descarga: se queda en 2
    expect(pasos("2026-02-02", "2026-02-16")).toBe(1); // descarga del bloque nuevo
    expect(pasos("2026-01-05", "2026-02-23")).toBe(2); // b2 suma, b3 (descarga) no, b4 suma
  });

  it("un destino anterior a la base, o igual, son 0 pasos", () => {
    expect(pasos("2026-02-02", "2026-01-12")).toBe(0);
    expect(pasos("2026-01-12", "2026-01-12")).toBe(0);
  });
});

describe("pasosRelativosDesdeLaBase — una semana de ENTRADA reinicia la escalera (17-oct-2026)", () => {
  // M1 sin descarga: su 4.ª semana (26-ene) es de ENTRADA, la primera del ciclo siguiente.
  // M2: su 1.ª semana (2-feb) es de ENTRADA; su 3.ª, descarga.
  const sem = (id: string, week_start: string, mesocycle_id: string, extra: Partial<SemanaDelPlanParaDuplicar> = {}): SemanaDelPlanParaDuplicar => ({
    id,
    week_start,
    mesocycle_id,
    deload: false,
    ...extra,
  });
  const PLAN: SemanaDelPlanParaDuplicar[] = [
    sem("a1", "2026-01-05", "M1"),
    sem("a2", "2026-01-12", "M1"),
    sem("a3", "2026-01-19", "M1"),
    sem("a4", "2026-01-26", "M1", { entrada: true }),
    sem("a5", "2026-02-02", "M1"),
    sem("a6", "2026-02-09", "M1"),
    sem("b1", "2026-02-16", "M2", { entrada: true }),
    sem("b2", "2026-02-23", "M2"),
    sem("b3", "2026-03-02", "M2", { deload: true }),
    sem("b4", "2026-03-09", "M2"),
  ];
  const pasos = (base: string, destino: string) => pasosRelativosDesdeLaBase(PLAN, base, destino);

  it("en la semana de ENTRADA, el peldaño base (k = 0), como la primera de un bloque nuevo", () => {
    expect(pasos("2026-01-05", "2026-01-19")).toBe(2);
    expect(pasos("2026-01-05", "2026-01-26")).toBe(0);
    expect(pasos("2026-01-12", "2026-01-26")).toBe(0);
  });

  it("las semanas de carga siguientes cuentan desde ella", () => {
    expect(pasos("2026-01-05", "2026-02-02")).toBe(1);
    expect(pasos("2026-01-05", "2026-02-09")).toBe(2);
  });

  it("en un bloque nuevo que empieza en ENTRADA, lo mismo; la descarga sigue sin sumar", () => {
    expect(pasos("2026-01-05", "2026-02-16")).toBe(0);
    expect(pasos("2026-01-05", "2026-02-23")).toBe(1);
    expect(pasos("2026-01-05", "2026-03-09")).toBe(2);
  });

  it("pegar DESDE la propia semana de ENTRADA cuenta como siempre desde la base", () => {
    expect(pasos("2026-01-26", "2026-02-02")).toBe(1);
    expect(pasos("2026-01-26", "2026-02-09")).toBe(2);
  });

  it("sin semanas de ENTRADA no cambia nada", () => {
    const sinEntrada = PLAN.map((s) => ({ ...s, entrada: false }));
    expect(pasosRelativosDesdeLaBase(sinEntrada, "2026-01-05", "2026-02-09")).toBe(5);
  });
});

describe("bloqueAnteriorDe — la base y el impacto del bloque que acaba (7-nov-2026, «bloque nuevo → punto medio»)", () => {
  const sem = (id: string, week_start: string, mesocycle_id: string, extra: Partial<SemanaDelPlanParaDuplicar> = {}): SemanaDelPlanParaDuplicar => ({
    id,
    week_start,
    mesocycle_id,
    deload: false,
    ...extra,
  });
  // El plan de Adarraga (casos 9-12 del banco): descarga el 21-sep, bloque 28-sep..12-oct con su IMPACTO, y el
  // bloque siguiente empieza el 19-oct sin descarga en medio. El punto medio, SOLO tras una descarga (su respuesta, 7-nov-2026).
  const PLAN: SemanaDelPlanParaDuplicar[] = [
    sem("s14", "2026-09-14", "D"),
    sem("s21", "2026-09-21", "D", { deload: true }),
    sem("s28", "2026-09-28", "B1"),
    sem("o05", "2026-10-05", "B1"),
    sem("o12", "2026-10-12", "B1", { impacto: true }),
    sem("o19", "2026-10-19", "B2"),
    sem("o26", "2026-10-26", "B2"),
  ];

  // Con su descarga entre medias (el 19-oct de descarga; el bloque B2 empieza el 26-oct).
  const CON_DESCARGA = [...PLAN.slice(0, 5), sem("o19", "2026-10-19", "B1", { deload: true }), sem("o26", "2026-10-26", "B2")];

  it("tras su descarga, la primera CARGA del bloque nuevo mira la base (28-sep) y el IMPACTO (12-oct) del anterior", () => {
    expect(bloqueAnteriorDe(CON_DESCARGA, "2026-10-26")).toEqual({ base: "2026-09-28", impacto: "2026-10-12" });
  });

  it("caso 11 (sin descarga entre medias: IMPACTO → CARGA del bloque siguiente): no hay punto medio", () => {
    expect(bloqueAnteriorDe(PLAN, "2026-10-19")).toBeNull();
  });

  it("sin IMPACTO, su última semana de carga; una semana de ENTRADA es la base de su ciclo", () => {
    const sinImpacto = CON_DESCARGA.map((s) => ({ ...s, impacto: false }));
    expect(bloqueAnteriorDe(sinImpacto, "2026-10-26")).toEqual({ base: "2026-09-28", impacto: "2026-10-12" });
    const conEntrada = CON_DESCARGA.map((s) => (s.id === "o05" ? { ...s, entrada: true } : s));
    expect(bloqueAnteriorDe(conEntrada, "2026-10-26")).toEqual({ base: "2026-10-05", impacto: "2026-10-12" });
  });

  it("null si no hay bloque anterior o es de una sola semana", () => {
    expect(bloqueAnteriorDe(PLAN, "2026-09-14")).toBeNull();
    expect(bloqueAnteriorDe([sem("a", "2026-01-05", "M1"), sem("r", "2026-01-12", "M1", { deload: true }), sem("b", "2026-01-19", "M2")], "2026-01-19")).toBeNull();
  });
});

describe("lunesQueFaltan — duplicar más allá del fin crea las semanas (temporada continua)", () => {
  const plan = [
    { id: "a", week_start: "2026-10-05" },
    { id: "b", week_start: "2026-10-12" },
    { id: "c", week_start: "2026-10-19" },
  ];

  it("dentro del plan no falta nada", () => {
    expect(lunesQueFaltan(plan, "a", "b", 2)).toEqual([]);
  });

  it("pasado el fin, los lunes que no existen, seguidos desde la primera destino", () => {
    expect(lunesQueFaltan(plan, "a", "b", 4)).toEqual(["2026-10-26", "2026-11-02"]);
  });

  it("si la origen es la última, desde la semana siguiente a ella", () => {
    expect(lunesQueFaltan(plan, "c", null, 2)).toEqual(["2026-10-26", "2026-11-02"]);
  });

  it("nunca más de las del tope", () => {
    expect(lunesQueFaltan(plan, "c", null, 40)).toHaveLength(MAX_SEMANAS_DUPLICAR);
  });

  it("una origen desconocida no pide nada", () => {
    expect(lunesQueFaltan(plan, "x", null, 3)).toEqual([]);
  });
});
