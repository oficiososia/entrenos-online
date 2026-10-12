/**
 * duplicar-semanas.test.ts — «Duplicar semana» a VARIAS semanas seguidas.
 *
 * Lo que tiene que ser verdad (y no lo era con «una semana cada vez»):
 *   1. Una sola acción pega en N semanas seguidas.
 *   2. Con «Progresar», semana+1 sube 1 peldaño, semana+2 sube 2… dentro del
 *      bloque de la base y REINICIA al entrar en un bloque nuevo (decisión del
 *      entrenador, 12-oct-2026); la descarga baja y el techo de la escalera no
 *      se rebasa.
 *   3. «Reemplazar» NO borra lo del entrenador: su semana se salta y se dice.
 *      Solo con `reemplazarLoMio` (confirmado en pantalla) se borra también.
 *   4. El resumen previo dice, semana a semana, qué se saltaría y qué se borraría.
 *
 * BD en memoria (test-helpers/fake-supabase): las asignaciones se leen y se
 * escriben de verdad sobre `tables.workout_assignments`.
 */

import { describe, it, expect } from "vitest";

import {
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

/** Una familia de 5 peldaños (bici Z4) sin dureza medida: la escalera va por índice. */
const PELDANOS = [401, 402, 403, 404, 405];

function catalogo(peldanos: readonly number[]): FakeRow[] {
  return peldanos.map((id, i) => ({
    id,
    variation_index: i + 1,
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

    const peldanoDe = (mc: string) =>
      [...new Set(filasDe(tables, mc).map((f) => PELDANOS.indexOf(f.workout_id as number) + 1))];
    // Dos sesiones de la misma familia en la semana: la segunda se desplaza
    // por `occurrence` (variedad), así que se mira el peldaño MÁS BAJO.
    const base = (mc: string) => Math.min(...peldanoDe(mc));
    expect(base("mc2")).toBe(2); // +1
    expect(base("mc3")).toBe(3); // +2
    expect(base("mc4")).toBe(1); // descarga: por debajo del suyo (el suelo)
    // mc5 es la semana 1 del bloque siguiente: vuelve al peldaño base (+0)…
    expect(base("mc5")).toBe(1);
    // …y mc6, su segunda semana de carga, sube +1 desde ahí.
    expect(base("mc6")).toBe(2);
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
