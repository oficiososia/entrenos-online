/**
 * lotes-deshacer.test.ts — «Deshacer» la última pasada automática.
 *
 * Lo que tiene que ser verdad:
 *   1. Deshacer borra EXACTAMENTE lo que la pasada creó y restaura lo que
 *      borró (con su mismo id y sus ejercicios de fuerza).
 *   2. Lo que el atleta ya hizo no se borra al deshacer: se conserva y se dice.
 *   3. Solo se deshace la ÚLTIMA pasada sin deshacer del plan, y una sola vez.
 *   4. Sin la tabla `lotes_automaticos` (migración sin aplicar) la pasada corre
 *      igual y no ofrece deshacer.
 *
 * Sobre las pasadas reales (`duplicarSemanas`, `fillFotoGridCore` en modo
 * completar) con la BD en memoria.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

import {
  conLote,
  deshacerLote,
  diferenciaEntreFotos,
  quitarSesionGuardandola,
  restaurarSesiones,
  type FotoDelPlan,
  type SupabaseLike,
} from "./lotes-deshacer";
import { duplicarSemanas } from "./duplicar-semanas";
import { fillFotoGridCore } from "./foto-fill-core";
import { makeFakeSupabase, type FakeRow, type FakeTables } from "./test-helpers/fake-supabase";
import { filasDe as filasDeSiete, makeTables as planSieteSemanas } from "./test-helpers/plan-siete-semanas";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * El fake compartido no pone ids ni devuelve lo insertado. La BD real sí
 * (`gen_random_uuid()` + `.select()`), y la foto del lote depende del id.
 */
function clienteConIds(tables: FakeTables, opts: Parameters<typeof makeFakeSupabase>[1] = {}): SupabaseLike {
  const handle = makeFakeSupabase(tables, opts);
  let n = 0;
  return {
    from: (t: string) => {
      const ch = handle.client.from(t);
      const insert = ch.insert;
      if (typeof insert === "function") {
        ch.insert = (p: unknown) => {
          const rows = (Array.isArray(p) ? p : [p]).map((r: any) => {
            const conId = r.id ? r : { ...r, id: `${t}-${++n}` };
            // `creado_en default now()`: cada lote, un instante posterior.
            return t === "lotes_automaticos" ? { ...conId, creado_en: new Date(Date.UTC(2026, 0, 1) + ++n * 1000).toISOString() } : conId;
          });
          insert(rows);
          const maybeSingle = ch.maybeSingle;
          const then = ch.then;
          ch.maybeSingle = async () => {
            const r = await maybeSingle();
            return { data: r.error ? null : rows[0], error: r.error };
          };
          ch.then = (ok: any, ko: any) =>
            then((r: any) => ({ data: r.error ? null : rows, error: r.error }), ko).then(ok, ko);
          return ch;
        };
      }
      return ch;
    },
  };
}

const HOY = "2026-01-03";

function planDuplicar(): FakeTables {
  const semanas = ["2026-01-05", "2026-01-12", "2026-01-19"];
  return {
    periodizations: [{ id: "P1" }],
    mesocycles: [{ id: "M1", periodization_id: "P1", phase_id: 1 }],
    microcycles: semanas.map((w, i) => ({
      id: `mc${i + 1}`,
      week_start: w,
      mesocycle_id: "M1",
      microcycle_type: "CARGA",
      materialized_at: null,
      mesocycles: { periodization_id: "P1" },
    })),
    workout_assignments: [
      fila("src-1", "mc1", "2026-01-06", { workout_id: 401 }),
      fila("gym-1", "mc1", "2026-01-07", { workout_id: null, custom_description: "3 x 8 (20) ~65% 1RM. R:1m30" }),
      // Lo que dejó el motor en mc2: «Reemplazar» lo borra; «Deshacer» lo devuelve.
      fila("motor-mc2", "mc2", "2026-01-13", { workout_id: 405, is_manual_override: false }),
    ],
    strength_session_items: [
      { assignment_id: "gym-1", exercise_id: 1, ord: 1, sets: 3, reps: 8, duration_s: null, pct_1rm: 65, rest_s: 90, principal: true, note: null },
    ],
    strength_exercises: [{ id: 1, regimen: "carga" }],
    microcycle_zone_distribution: [],
    lotes_automaticos: [],
  };
}

function fila(id: string, mc: string, date: string, extra: FakeRow = {}): FakeRow {
  return {
    id,
    microcycle_id: mc,
    scheduled_date: date,
    scheduled_time: null,
    workout_id: 401,
    session_id: null,
    custom_description: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_duration_s: null,
    planned_tss: null,
    status: "planned",
    generated_status: null,
    is_manual_override: true,
    ...extra,
  };
}

const idsDe = (tables: FakeTables, mc: string) =>
  (tables.workout_assignments ?? [])
    .filter((r) => r.microcycle_id === mc)
    .map((r) => String(r.id))
    .sort();

describe("Deshacer una pasada automática", () => {
  it("duplicar a 2 semanas con «Reemplazar» → deshacer deja el plan EXACTAMENTE como estaba", async () => {
    const tables = planDuplicar();
    const antesMc2 = idsDe(tables, "mc2");
    const antesMc3 = idsDe(tables, "mc3");
    const supabase = clienteConIds(tables);

    const { resultado, loteId } = await conLote(supabase, { periodizationId: "P1", tipo: "duplicar" }, () =>
      duplicarSemanas(supabase, "mc1", ["mc2", "mc3"], { today: HOY, replace: true }),
    );
    expect(resultado.ok).toBe(true);
    expect(loteId).not.toBeNull();
    expect(idsDe(tables, "mc2")).not.toContain("motor-mc2");
    expect(idsDe(tables, "mc3")).toHaveLength(2);

    const r = await deshacerLote(supabase, loteId!);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({ borradas: 4, restauradas: 1, conservadas: 0 });
    expect(idsDe(tables, "mc2")).toEqual(antesMc2);
    expect(idsDe(tables, "mc3")).toEqual(antesMc3);
    // La fila restaurada es la MISMA (mismo id, mismos datos).
    expect((tables.workout_assignments ?? []).find((f) => f.id === "motor-mc2")).toMatchObject({
      workout_id: 405,
      is_manual_override: false,
    });
    // Una segunda vez, no.
    const otra = await deshacerLote(supabase, loteId!);
    expect(otra.ok).toBe(false);
  });

  it("lo que el atleta ya hizo NO se borra al deshacer: se conserva y se cuenta", async () => {
    const tables = planDuplicar();
    const supabase = clienteConIds(tables);
    const { loteId } = await conLote(supabase, { periodizationId: "P1", tipo: "duplicar" }, () =>
      duplicarSemanas(supabase, "mc1", ["mc3"], { today: HOY }),
    );
    // El atleta hace uno de los entrenos pegados.
    const pegada = (tables.workout_assignments ?? []).find((f) => f.microcycle_id === "mc3")!;
    pegada.status = "completed";

    const r = await deshacerLote(supabase, loteId!);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.conservadas).toBe(1);
    expect(idsDe(tables, "mc3")).toEqual([String(pegada.id)]);
  });

  it("solo se deshace la ÚLTIMA pasada del plan", async () => {
    const tables = planDuplicar();
    const supabase = clienteConIds(tables);
    const primera = await conLote(supabase, { periodizationId: "P1", tipo: "duplicar" }, () =>
      duplicarSemanas(supabase, "mc1", ["mc2"], { today: HOY }),
    );
    const segunda = await conLote(supabase, { periodizationId: "P1", tipo: "duplicar" }, () =>
      duplicarSemanas(supabase, "mc1", ["mc3"], { today: HOY }),
    );
    const r1 = await deshacerLote(supabase, primera.loteId!);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error).toMatch(/última/);
    expect((await deshacerLote(supabase, segunda.loteId!)).ok).toBe(true);
    // Y entonces la anterior pasa a ser la última.
    expect((await deshacerLote(supabase, primera.loteId!)).ok).toBe(true);
  });

  it("sin la tabla de lotes (migración sin aplicar) la pasada corre igual y no hay deshacer", async () => {
    const tables = planDuplicar();
    const supabase = clienteConIds(tables, { missingTables: new Set(["lotes_automaticos"]) });
    const { resultado, loteId } = await conLote(supabase, { periodizationId: "P1", tipo: "duplicar" }, () =>
      duplicarSemanas(supabase, "mc1", ["mc3"], { today: HOY }),
    );
    expect(resultado.ok).toBe(true);
    expect(loteId).toBeNull();
    expect(idsDe(tables, "mc3")).toHaveLength(2);
  });

  describe("con el motor real", () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.setSystemTime(new Date(2026, 0, 3, 12, 0, 0));
    });
    afterEach(() => vi.useRealTimers());

    it("«Completar semana» → deshacer devuelve la semana a solo lo suyo", async () => {
      const tables = planSieteSemanas();
      tables.lotes_automaticos = [];
      const supabase = clienteConIds(tables, { withoutMethods: ["gte"] });
      await fillFotoGridCore(supabase as any, "P1", "fill-empty");
      tables.workout_assignments = [fila("suyo-lun", "mc1", "2026-01-05", { workout_id: 202 })];

      const { loteId } = await conLote(supabase, { periodizationId: "P1", tipo: "completar_semana" }, () =>
        fillFotoGridCore(supabase as any, "P1", "fill-empty", undefined, { completarSemanaId: "mc1" }),
      );
      expect(filasDeSiete(tables, "mc1").length).toBeGreaterThan(1);
      expect(loteId).not.toBeNull();

      const r = await deshacerLote(supabase, loteId!);
      expect(r.ok).toBe(true);
      expect(filasDeSiete(tables, "mc1").map((f) => f.id)).toEqual(["suyo-lun"]);
    });
  });
});

describe("«Quitar» una sesión con deshacer", () => {
  it("quitar y devolver deja la sesión EXACTAMENTE como estaba, con sus ejercicios", async () => {
    const tables = planDuplicar();
    tables.workout_assignments!.find((f) => f.id === "gym-1")!.status = "completed";
    const supabase = clienteConIds(tables);

    const q = await quitarSesionGuardandola(supabase, "gym-1");
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    expect(idsDe(tables, "mc1")).toEqual(["src-1"]);
    expect(q.guardada.items).toHaveLength(1);
    // La BD borra en cascada los ejercicios de la sesión quitada; el fake no.
    tables.strength_session_items = (tables.strength_session_items ?? []).filter((i) => i.assignment_id !== "gym-1");

    const r = await restaurarSesiones(supabase, [q.guardada]);
    expect(r).toEqual({ ok: true, restauradas: 1 });
    expect(tables.workout_assignments!.find((f) => f.id === "gym-1")).toMatchObject({
      status: "completed",
      custom_description: "3 x 8 (20) ~65% 1RM. R:1m30",
    });
    expect((tables.strength_session_items ?? []).filter((i) => i.assignment_id === "gym-1")).toHaveLength(1);
  });

  it("lo que vuelve solo puede escribir columnas de la sesión", async () => {
    const tables = planDuplicar();
    const supabase = clienteConIds(tables);
    await restaurarSesiones(supabase, [
      { fila: { ...fila("x", "mc2", "2026-01-14"), coach_id: "otro", inventada: 1 }, items: [] },
    ]);
    const vuelta = tables.workout_assignments!.find((f) => f.id === "x")!;
    expect(vuelta).not.toHaveProperty("coach_id");
    expect(vuelta).not.toHaveProperty("inventada");
  });
});

describe("la diferencia entre dos fotos (pura)", () => {
  const foto = (asig: string[], rejilla: Array<[string, number]>, sellos: Array<[string, string | null]> = []): FotoDelPlan => ({
    asignaciones: new Map(asig.map((id) => [id, { id }])),
    items: new Map(),
    rejilla: new Map(
      rejilla.map(([k, n]) => {
        const [microcycle_id, zone_id, discipline_id] = k.split("|");
        return [k, { microcycle_id, zone_id: Number(zone_id), discipline_id: Number(discipline_id), planned_sessions_count: n }];
      }),
    ),
    sellos: new Map(sellos),
  });

  it("creadas, borradas, rejilla creada/cambiada y sellos puestos", () => {
    const d = diferenciaEntreFotos(
      foto(["a", "b"], [["mc1|1|1", 2], ["mc1|2|1", 1]], [["mc1", null]]),
      foto(["b", "c"], [["mc1|1|1", 3], ["mc2|1|1", 1]], [["mc1", "2026-01-01T00:00:00Z"]]),
    );
    expect(d.creadas).toEqual(["c"]);
    expect(d.borradas.map((x) => x.fila.id)).toEqual(["a"]);
    expect(d.rejilla_creada).toEqual([{ microcycle_id: "mc2", zone_id: 1, discipline_id: 1 }]);
    expect(d.rejilla_antes.map((r) => [r.zone_id, r.planned_sessions_count])).toEqual([
      [1, 2],
      [2, 1],
    ]);
    expect(d.sellos_antes).toEqual([{ id: "mc1", materialized_at: null }]);
  });
});
