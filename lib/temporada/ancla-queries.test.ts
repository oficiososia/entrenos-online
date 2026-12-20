/**
 * La lectura del ancla (ancla-queries.ts) con un cliente falso: fail-soft sin
 * la migración, la propuesta cuando la A se movió, y fail-closed si no se
 * pueden leer las semanas protegidas.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const participaciones = vi.fn();
vi.mock("@/lib/carreras/leer-carreras", () => ({
  leerObjetivosEfectivos: (...a: unknown[]) => participaciones(...a),
}));

import { faltaLaMigracionDelAncla, leerAnclaDeLaTemporada } from "./ancla-queries";

type Res = { data: unknown; error: { code?: string; message: string } | null };

/** Un cliente que responde por tabla (lo mismo a cualquier filtro). */
function falso(tablas: Record<string, Res>, rpc?: Res) {
  const consulta = (t: string) => {
    const r = tablas[t] ?? { data: [], error: null };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "order", "update", "gte"]) q[m] = () => q;
    q.maybeSingle = () => Promise.resolve({ data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error });
    q.then = (ok: (v: Res) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(r).then(ok, ko);
    return q;
  };
  return { from: consulta, rpc: () => Promise.resolve(rpc ?? { data: [], error: null }) };
}

const PLAN = { id: "p1", athlete_id: "a1", start_date: "2026-11-30", end_date: "2027-01-24", carrera_ancla_id: "c1", carrera_ancla_fecha: "2027-01-24" };
const BLOQUES = [{ id: "B1", start_date: "2026-12-28", end_date: "2027-01-24", coach_block_objective: "Específico" }];
const SEMANAS = [
  { id: "s1", mesocycle_id: "B1", week_start: "2026-12-28" },
  { id: "s2", mesocycle_id: "B1", week_start: "2027-01-04" },
];

beforeEach(() => {
  participaciones.mockReset();
  participaciones.mockResolvedValue({
    data: [
      { carrera_id: "c1", event_date: "2027-02-07", name: "Vitoria", priority: "A" },
      { carrera_id: "c2", event_date: "2027-01-10", name: "Logroño", priority: "B" },
      { carrera_id: null, event_date: "2027-03-01", name: "Sin catálogo", priority: "A" },
    ],
    error: null,
  });
});

describe("leerAnclaDeLaTemporada", () => {
  it("sin la migración se apaga en silencio", async () => {
    const r = await leerAnclaDeLaTemporada(falso({ periodizations: { data: null, error: { code: "42703", message: "column carrera_ancla_id does not exist" } } }), {
      planId: "p1",
      athleteId: "a1",
      hoy: "2026-12-20",
    });
    expect(r).toEqual({ estado: "apagado" });
    expect(faltaLaMigracionDelAncla({ code: "PGRST205", message: "x" })).toBe(true);
    expect(faltaLaMigracionDelAncla({ code: "23505", message: "dup" })).toBe(false);
  });

  it("la A se movió 2 semanas: propuesta con su vista previa; la B, aviso de afinamiento", async () => {
    const r = await leerAnclaDeLaTemporada(
      falso({ periodizations: { data: [PLAN], error: null }, mesocycles: { data: BLOQUES, error: null }, microcycles: { data: SEMANAS, error: null } }),
      { planId: "p1", athleteId: "a1", hoy: "2026-12-20" },
    );
    expect(r.estado).toBe("ok");
    if (r.estado !== "ok") return;
    expect(r.ancla.ancla).toEqual({ carreraId: "c1", nombre: "Vitoria", fechaAnclada: "2027-01-24", fechaActual: "2027-02-07" });
    expect(r.ancla.elegibles.map((c) => c.carreraId)).toEqual(["c1"]);
    expect(r.ancla.afinamientos.map((c) => c.carreraId)).toEqual(["c2"]);
    expect(r.ancla.movida?.semanas).toBe(2);
    expect(r.ancla.movida?.vista?.mover.map((m) => m.a)).toEqual(["2027-01-11", "2027-01-18"]);
    expect(r.ancla.movida?.vista?.puedeMover).toBe(true);
  });

  it("si no se sabe qué semanas tienen rastro, no propone mover", async () => {
    const r = await leerAnclaDeLaTemporada(
      falso(
        { periodizations: { data: [PLAN], error: null }, mesocycles: { data: BLOQUES, error: null }, microcycles: { data: SEMANAS, error: null } },
        { data: null, error: { message: "permission denied" } },
      ),
      { planId: "p1", athleteId: "a1", hoy: "2026-12-20" },
    );
    expect(r.estado === "ok" && r.ancla.movida).toEqual({ semanas: 2, vista: null, error: expect.stringMatching(/No se pudo comprobar/) });
  });

  it("un plan que recibe el del grupo no ofrece «Mover»: muévelo en el grupo (B4)", async () => {
    const r = await leerAnclaDeLaTemporada(
      falso({
        periodizations: { data: [{ ...PLAN, group_plan_id: "pg" }], error: null },
        mesocycles: { data: BLOQUES, error: null },
        microcycles: { data: SEMANAS, error: null },
      }),
      { planId: "p1", athleteId: "a1", hoy: "2026-12-20" },
    );
    expect(r.estado === "ok" && r.ancla.movida).toEqual({ semanas: 2, vista: null, error: "Este plan viene del grupo: muévelo en el grupo." });
  });

  it("sin ancla: nada que proponer, pero sí las A para elegir", async () => {
    const r = await leerAnclaDeLaTemporada(
      falso({ periodizations: { data: [{ ...PLAN, carrera_ancla_id: null, carrera_ancla_fecha: null }], error: null } }),
      { planId: "p1", athleteId: "a1", hoy: "2026-12-20" },
    );
    expect(r.estado === "ok" && r.ancla).toMatchObject({ ancla: null, movida: null, elegibles: [{ carreraId: "c1" }] });
  });
});
