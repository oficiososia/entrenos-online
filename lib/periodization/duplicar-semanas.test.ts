/**
 * duplicar-semanas.test.ts — «Duplicar semana» a VARIAS semanas seguidas.
 *
 * Lo que tiene que ser verdad (y no lo era con «una semana cada vez»):
 *   1. Una sola acción pega en N semanas seguidas.
 *   2. Con «Progresar», semana+1 sube 1 peldaño, semana+2 sube 2… dentro del
 *      bloque de la base y REINICIA al entrar en un bloque nuevo (decisión del
 *      entrenador, 12-oct-2026); la descarga baja y el techo de la escalera no
 *      se rebasa. Por SU orden, no por dureza (15-oct-2026).
 *   2b. Lo que elige él en el resumen (semana × sesión) manda, arrastra a las
 *      semanas de carga siguientes del bloque, y se escribe exactamente lo que
 *      el resumen enseña.
 *   3. «Reemplazar» NO borra lo del entrenador: su semana se salta y se dice.
 *      Solo con `reemplazarLoMio` (confirmado en pantalla) se borra también.
 *   4. El resumen previo dice, semana a semana, qué se saltaría y qué se borraría.
 *
 * BD en memoria (test-helpers/fake-supabase): las asignaciones se leen y se
 * escriben de verdad sobre `tables.workout_assignments`.
 */

import { describe, it, expect } from "vitest";

import {
  MSG_BIBLIOTECA_CAMBIADA,
  copiarSesionConProgresion,
  duplicarSemanas,
  previsualizarDuplicado,
  type SupabaseLike,
} from "./duplicar-semanas";
import { makeFakeSupabase, type FakeRow, type FakeTables } from "./test-helpers/fake-supabase";

const HOY = "2026-01-03"; // sábado anterior al plan: nada vivido

const SEMANAS = [
  { id: "mc1", week_start: "2026-01-05", meso: "M1", type: "CARGA" },
  { id: "mc2", week_start: "2026-01-12", meso: "M1", type: "CARGA" },
  { id: "mc3", week_start: "2026-01-19", meso: "M1", type: "CARGA" },
  { id: "mc4", week_start: "2026-01-26", meso: "M1", type: "REC" },
  { id: "mc5", week_start: "2026-02-02", meso: "M2", type: "CARGA" },
  { id: "mc6", week_start: "2026-02-09", meso: "M2", type: "CARGA" },
];

/** Un nivel de 5 peldaños (bici Z4). El 404 lo generó la máquina. */
const PELDANOS = [401, 402, 403, 404, 405];

function catalogo(peldanos: readonly number[]): FakeRow[] {
  return peldanos.map((id, i) => ({
    id,
    block_id: 40,
    variation_index: i + 1,
    description: `${i + 3}x400 Z4`,
    source: id === 404 ? "machine_generated" : "coach_authored",
    hardness: null,
    workout_blocks: {
      discipline_id: 2,
      zone_id: 24,
      objective_id: 1,
      level_id: 60,
      estimated_tss: 60,
      family_id: "fam-bici-z4",
      hardness_span: null,
      progression_semantics: null,
    },
  }));
}

function fila(id: string, microcycleId: string, date: string, extra: FakeRow = {}): FakeRow {
  return {
    id,
    microcycle_id: microcycleId,
    scheduled_date: date,
    scheduled_time: null,
    workout_id: 401,
    session_id: null,
    custom_description: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_duration_s: 3600,
    planned_tss: 60,
    status: "planned",
    generated_status: null,
    is_manual_override: true,
    ...extra,
  };
}

function makeTables(peldanos: readonly number[] = PELDANOS): FakeTables {
  return {
    periodizations: [{ id: "P1" }],
    mesocycles: [
      { id: "M1", periodization_id: "P1", phase_id: 1 },
      { id: "M2", periodization_id: "P1", phase_id: 1 },
    ],
    training_phases: [{ id: 1, code: "base" }],
    microcycles: SEMANAS.map((s) => ({
      id: s.id,
      week_start: s.week_start,
      mesocycle_id: s.meso,
      microcycle_type: s.type,
      mesocycles: { periodization_id: "P1" },
    })),
    zones: [{ id: 24, code: "Z4" }],
    disciplines: [{ id: 2, code: "ciclismo" }],
    objectives: [{ id: 1, code: "desarrollo_generico" }],
    athlete_levels: [{ id: 60, n: 6 }],
    workouts: catalogo(peldanos),
    // La semana base: dos sesiones de la misma familia (martes y jueves).
    workout_assignments: [
      fila("src-mar", "mc1", "2026-01-06"),
      fila("src-jue", "mc1", "2026-01-08"),
    ],
    strength_session_items: [],
    strength_exercises: [],
  };
}

const cliente = (tables: FakeTables) => makeFakeSupabase(tables).client as unknown as SupabaseLike;
const filasDe = (tables: FakeTables, mc: string) =>
  (tables.workout_assignments ?? []).filter((r) => r.microcycle_id === mc);

describe("duplicar a VARIAS semanas de una vez", () => {
  it("una sola acción pega la semana en las 3 siguientes, cada una en su día", async () => {
    const tables = makeTables();
    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2", "mc3", "mc4"], { today: HOY });

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.copied).toBe(6);
    expect(r.data.semanas.map((s) => [s.microcycleId, s.estado, s.copiados])).toEqual([
      ["mc2", "copiada", 2],
      ["mc3", "copiada", 2],
      ["mc4", "copiada", 2],
    ]);
    expect(filasDe(tables, "mc3").map((f) => f.scheduled_date).sort()).toEqual([
      "2026-01-20",
      "2026-01-22",
    ]);
    // Pegar es autoría suya.
    expect(filasDe(tables, "mc4").every((f) => f.is_manual_override === true)).toBe(true);
  });

  it("con «Progresar»: +1, +2… en su bloque, la descarga baja y el bloque nuevo REINICIA en el peldaño base", async () => {
    const tables = makeTables();
    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2", "mc3", "mc4", "mc5", "mc6"], {
      today: HOY,
      progresar: true,
    });
    expect(r.ok).toBe(true);

    // Las dos sesiones de la semana base llevan el mismo peldaño: reciben el
    // mismo en cada semana (es SU semana, unos pasos más allá).
    const peldanoDe = (mc: string) =>
      [...new Set(filasDe(tables, mc).map((f) => PELDANOS.indexOf(f.workout_id as number) + 1))];
    expect(peldanoDe("mc2")).toEqual([2]); // +1
    expect(peldanoDe("mc3")).toEqual([3]); // +2
    expect(peldanoDe("mc4")).toEqual([1]); // descarga: el p1 no tiene nada debajo
    // mc5 es la semana 1 del bloque siguiente: vuelve al peldaño base (+0)…
    expect(peldanoDe("mc5")).toEqual([1]);
    // …y mc6, su segunda semana de carga, sube +1 desde ahí.
    expect(peldanoDe("mc6")).toEqual([2]);
  });

  it("solo por SUS peldaños: desde su p3, la +1 salta el p4 de máquina (p5) y la descarga es su p2", async () => {
    const tables = makeTables();
    for (const f of tables.workout_assignments ?? []) f.workout_id = 403;
    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2", "mc3", "mc4"], { today: HOY, progresar: true });
    expect(r.ok).toBe(true);
    const peldanoDe = (mc: string) => [...new Set(filasDe(tables, mc).map((f) => f.workout_id))];
    expect(peldanoDe("mc2")).toEqual([405]);
    expect(peldanoDe("mc3")).toEqual([405]);
    expect(peldanoDe("mc4")).toEqual([402]);
  });

  it("el TECHO de la escalera no se rebasa: con 2 peldaños, +2 se queda en el último", async () => {
    const tables = makeTables([401, 402]);
    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2", "mc3"], {
      today: HOY,
      progresar: true,
    });
    expect(r.ok).toBe(true);
    expect(filasDe(tables, "mc3").every((f) => f.workout_id === 402)).toBe(true);
  });
});

describe("«Reemplazar» no borra lo del entrenador sin avisar", () => {
  function conDestinosOcupados(): FakeTables {
    const tables = makeTables();
    tables.workout_assignments!.push(
      // mc2: una sesión que puso ÉL.
      fila("suya-mc2", "mc2", "2026-01-14", { workout_id: 405 }),
      // mc3: lo que dejó el motor (no es suyo).
      fila("motor-mc3", "mc3", "2026-01-21", { workout_id: 405, is_manual_override: false }),
    );
    return tables;
  }

  it("por defecto su semana se SALTA y se dice cuál; la del motor sí se reemplaza", async () => {
    const tables = conDestinosOcupados();
    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2", "mc3"], {
      today: HOY,
      replace: true,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const mc2 = r.data.semanas.find((s) => s.microcycleId === "mc2")!;
    expect(mc2.estado).toBe("saltada_tuya");
    expect(filasDe(tables, "mc2").map((f) => f.id)).toEqual(["suya-mc2"]);

    const mc3 = r.data.semanas.find((s) => s.microcycleId === "mc3")!;
    expect(mc3).toMatchObject({ estado: "copiada", borrados: 1, borradosTuyos: 0, copiados: 2 });
    expect(filasDe(tables, "mc3").some((f) => f.id === "motor-mc3")).toBe(false);
  });

  it("con «reemplazar también lo mío» (confirmado) se borra también lo suyo, y se cuenta", async () => {
    const tables = conDestinosOcupados();
    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2"], {
      today: HOY,
      replace: true,
      reemplazarLoMio: true,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.semanas[0]).toMatchObject({ estado: "copiada", borrados: 1, borradosTuyos: 1 });
    expect(filasDe(tables, "mc2").some((f) => f.id === "suya-mc2")).toBe(false);
    expect(filasDe(tables, "mc2")).toHaveLength(2);
  });

  it("sin «Reemplazar» no borra nada y cuenta lo que ya había", async () => {
    const tables = conDestinosOcupados();
    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2"], { today: HOY });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.semanas[0]).toMatchObject({ estado: "copiada", yaHabia: 1, borrados: 0 });
    expect(filasDe(tables, "mc2")).toHaveLength(3);
  });
});

describe("el resumen previo, semana a semana", () => {
  it("dice qué semana es suya, cuántas se borrarían y el peldaño de cada una — sin escribir", async () => {
    const tables = makeTables();
    tables.workout_assignments!.push(fila("suya-mc2", "mc2", "2026-01-14"));
    const antes = tables.workout_assignments!.length;

    const r = await previsualizarDuplicado(cliente(tables), "mc1", ["mc2", "mc3"], {
      today: HOY,
      progresar: true,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.semanas.map((s) => [s.microcycleId, s.delEntrenador, s.borrables])).toEqual([
      ["mc2", true, 1],
      ["mc3", false, 0],
    ]);
    expect(r.data.semanas[0]!.proyeccion!.pasosDesdeLaBase).toBe(1);
    expect(r.data.semanas[1]!.proyeccion!.pasosDesdeLaBase).toBe(2);
    expect(tables.workout_assignments).toHaveLength(antes);
  });

  it("rechaza más de 12 semanas de golpe", async () => {
    const r = await previsualizarDuplicado(
      cliente(makeTables()),
      "mc1",
      Array.from({ length: 13 }, (_, i) => `x${i}`),
      { today: HOY },
    );
    expect(r.ok).toBe(false);
  });
});

describe("copiar UNA sesión — el «Poner» del sugeridor", () => {
  it("la sesión del martes pasado entra el martes de esta semana, +1 peldaño y como suya", async () => {
    const tables = makeTables();
    const r = await copiarSesionConProgresion(cliente(tables), "src-mar", "mc2", { today: HOY });
    expect(r.ok).toBe(true);
    const nuevas = filasDe(tables, "mc2");
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0]!.scheduled_date).toBe("2026-01-13");
    expect(nuevas[0]!.workout_id).toBe(402);
    expect(nuevas[0]!.is_manual_override).toBe(true);
  });

  it("al empezar bloque vuelve a su peldaño, y en una semana vivida no escribe", async () => {
    const tables = makeTables();
    tables.workout_assignments!.push(fila("src-mc4", "mc4", "2026-01-27", { workout_id: 403 }));
    const r = await copiarSesionConProgresion(cliente(tables), "src-mc4", "mc5", { today: HOY });
    expect(r.ok).toBe(true);
    expect(filasDe(tables, "mc5")[0]!.workout_id).toBe(403);

    const vivida = await copiarSesionConProgresion(cliente(makeTables()), "src-mar", "mc2", {
      today: "2026-02-01",
    });
    expect(vivida.ok).toBe(false);
  });
});

describe("el bloque se MOLDEA en el resumen: sus elecciones, semana × sesión", () => {
  const DESTINOS = ["mc2", "mc3", "mc4", "mc5", "mc6"];

  it("su elección manda en esa casilla y la semana de carga siguiente del bloque sigue desde ella", async () => {
    const tables = makeTables();
    const r = await duplicarSemanas(cliente(tables), "mc1", DESTINOS, {
      today: HOY,
      progresar: true,
      // En mc2, el martes salta del p1 al p4 (el jueves no lo toca).
      elecciones: [{ semana: "mc2", origen: "src-mar", workoutId: 404 }],
    });
    expect(r.ok).toBe(true);
    const de = (mc: string, fecha: string) =>
      PELDANOS.indexOf(filasDe(tables, mc).find((f) => f.scheduled_date === fecha)!.workout_id as number) + 1;
    expect(de("mc2", "2026-01-13")).toBe(4); // elegido
    expect(de("mc2", "2026-01-15")).toBe(2); // el jueves sigue su regla
    expect(de("mc3", "2026-01-20")).toBe(5); // sigue desde su p4, no desde el p1
    expect(de("mc3", "2026-01-22")).toBe(3);
    expect(de("mc4", "2026-01-27")).toBe(1); // descarga: desde la base, no desde su elección
    // Bloque nuevo: reinicia en el peldaño que puso él, sin arrastrar la elección.
    expect(de("mc5", "2026-02-03")).toBe(1);
    expect(de("mc6", "2026-02-10")).toBe(2);
  });

  it("una semana de ENTRADA arranca la escalera en su peldaño base y corta su cadena; las de carga siguientes cuentan desde ella", async () => {
    const tables = makeTables();
    // M1 sin descarga: su 4.ª semana es de ENTRADA (la primera del ciclo siguiente) y el bloque sigue.
    tables.microcycles = (tables.microcycles ?? []).map((m) =>
      m.id === "mc4" ? { ...m, microcycle_type: "ENTRADA" } : m.id === "mc5" || m.id === "mc6" ? { ...m, mesocycle_id: "M1" } : m,
    );
    const r = await duplicarSemanas(cliente(tables), "mc1", DESTINOS, {
      today: HOY,
      progresar: true,
      elecciones: [{ semana: "mc2", origen: "src-mar", workoutId: 404 }],
    });
    expect(r.ok).toBe(true);
    const de = (mc: string, fecha: string) =>
      PELDANOS.indexOf(filasDe(tables, mc).find((f) => f.scheduled_date === fecha)!.workout_id as number) + 1;
    expect(de("mc3", "2026-01-20")).toBe(5); // sigue desde su elección
    expect(de("mc4", "2026-01-27")).toBe(1); // ENTRADA: el peldaño base, sin su elección
    expect(de("mc4", "2026-01-29")).toBe(1);
    expect(de("mc5", "2026-02-03")).toBe(2); // +1 desde la ENTRADA
    expect(de("mc6", "2026-02-12")).toBe(3); // +2
  });

  it("un peldaño REAL de OTRO nivel: el resumen lo ignora (decide la regla) y el pegado se para y lo dice", async () => {
    const tables = makeTables();
    // El 601 existe en la biblioteca, pero es de otro nivel (bloque 41, N7).
    tables.workouts = [
      ...(tables.workouts ?? []),
      {
        ...catalogo([601])[0]!,
        block_id: 41,
        workout_blocks: { ...(catalogo([601])[0]!.workout_blocks as FakeRow), level_id: 70 },
      },
    ];
    tables.athlete_levels = [...(tables.athlete_levels ?? []), { id: 70, n: 7 }];
    const elecciones = [{ semana: "mc2", origen: "src-mar", workoutId: 601 }];
    const previo = await previsualizarDuplicado(cliente(tables), "mc1", ["mc2"], {
      today: HOY,
      progresar: true,
      elecciones,
    });
    expect(previo.ok).toBe(true);
    if (!previo.ok) return;
    expect(previo.data.semanas[0]!.proyeccion!.lineas[0]).toMatchObject({ workoutId: 402, motivo: "sube" });

    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2"], { today: HOY, progresar: true, elecciones });
    expect(r).toEqual({ ok: false, error: MSG_BIBLIOTECA_CAMBIADA });
    expect(filasDe(tables, "mc2")).toEqual([]);
  });

  it("el pegado recibe TODAS las casillas que enseñó el resumen y, si una ya no está en su nivel, no escribe nada", async () => {
    const tables = makeTables();
    const previo = await previsualizarDuplicado(cliente(tables), "mc1", ["mc2", "mc3"], { today: HOY, progresar: true });
    if (!previo.ok) throw new Error(previo.error);
    const casillas = previo.data.semanas.flatMap((s) =>
      s.proyeccion!.lineas.map((l) => ({ semana: s.microcycleId, origen: l.sourceId, workoutId: l.workoutId! })),
    );
    expect(casillas).toHaveLength(4);
    // Entre el resumen y el clic, su p3 deja de ser de ese nivel.
    const p3 = (tables.workouts ?? []).find((w) => w.id === 403)!;
    p3.block_id = 99;
    p3.workout_blocks = { ...(p3.workout_blocks as FakeRow), level_id: 99 };
    const r = await duplicarSemanas(cliente(tables), "mc1", ["mc2", "mc3"], { today: HOY, progresar: true, elecciones: casillas });
    expect(r).toEqual({ ok: false, error: MSG_BIBLIOTECA_CAMBIADA });
    expect(filasDe(tables, "mc2").length + filasDe(tables, "mc3").length).toBe(0);

    // Con la biblioteca como estaba, las mismas casillas escriben exactamente lo enseñado.
    const limpias = makeTables();
    const ok = await duplicarSemanas(cliente(limpias), "mc1", ["mc2", "mc3"], { today: HOY, progresar: true, elecciones: casillas });
    expect(ok.ok).toBe(true);
    expect(filasDe(limpias, "mc3").map((f) => f.workout_id)).toEqual([403, 403]);
  });

  it("LO PROMETIDO ES LO ESCRITO: con las mismas elecciones, el resumen y el pegado dan los mismos peldaños", async () => {
    const elecciones = [
      { semana: "mc3", origen: "src-jue", workoutId: 405 },
      { semana: "mc6", origen: "src-mar", workoutId: 403 },
    ];
    const tables = makeTables();
    const previo = await previsualizarDuplicado(cliente(tables), "mc1", DESTINOS, {
      today: HOY,
      progresar: true,
      elecciones,
    });
    expect(previo.ok).toBe(true);
    if (!previo.ok) return;
    const prometido = previo.data.semanas.flatMap((s) =>
      s.proyeccion!.lineas.map((l) => `${s.microcycleId}|${l.fecha}|${l.workoutId}`),
    );

    const r = await duplicarSemanas(cliente(tables), "mc1", DESTINOS, { today: HOY, progresar: true, elecciones });
    expect(r.ok).toBe(true);
    const escrito = DESTINOS.flatMap((mc) =>
      filasDe(tables, mc)
        .sort((a, b) => String(a.scheduled_date).localeCompare(String(b.scheduled_date)))
        .map((f) => `${mc}|${f.scheduled_date}|${f.workout_id}`),
    );
    expect(escrito).toEqual(prometido);
    expect(escrito).toContain("mc3|2026-01-22|405");
    expect(escrito).toContain("mc6|2026-02-10|403");
  });

  it("el resumen trae SUS peldaños del nivel, en su orden, con «máquina» y dónde escribir otro", async () => {
    const r = await previsualizarDuplicado(cliente(makeTables()), "mc1", ["mc2"], {
      today: HOY,
      progresar: true,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const linea = r.data.semanas[0]!.proyeccion!.lineas[0]!;
    // La clave de la escalera es el NIVEL (disciplina|zona|objetivo|nivel), no
    // el bloque: un segundo bloque del nivel es la misma escalera (segundo-bloque.ts).
    expect(linea).toMatchObject({ sourceId: "src-mar", fecha: "2026-01-13", workoutId: 402, escalera: "n:2|24|1|60" });
    const escalera = r.data.escaleras["n:2|24|1|60"]!;
    expect(escalera.peldanos.map((p) => [p.indice, p.texto, p.maquina])).toEqual([
      [1, "3x400 Z4", false],
      [2, "4x400 Z4", false],
      [3, "5x400 Z4", false],
      [4, "6x400 Z4", true],
      [5, "7x400 Z4", false],
    ]);
    expect(escalera.coordenada).toEqual({
      disciplina: "ciclismo",
      zona: "Z4",
      objetivo: "desarrollo_generico",
      nivel: 6,
      blockId: 40,
    });
  });

  it("si no se pueden leer sus peldaños, el resumen lo DICE (no enseña un selector vacío)", async () => {
    const r = await previsualizarDuplicado(
      makeFakeSupabase(makeTables(), {
        errorFor: ({ table, filterCols }) =>
          table === "workouts" && filterCols.includes("id") ? { message: "boom" } : null,
      }).client as unknown as SupabaseLike,
      "mc1",
      ["mc2"],
      { today: HOY, progresar: true },
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/peldaños/);
  });
});
