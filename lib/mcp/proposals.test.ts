/**
 * proposals.test.ts — la garantía CENTRAL de este servidor MCP.
 *
 * `propose_assignment` es su única escritura, y la postura innegociable del
 * proyecto es propone-no-pisa. Aquí se verifica, tabla por tabla:
 *
 * (a) La fila creada va a `ai_workout_proposals` con `status:'pending'`, y el
 *     `user_id` es SIEMPRE el coach del entorno — nunca algo que venga en la
 *     petición (un cliente MCP no puede suplantar a nadie).
 * (b) NUNCA se toca `workout_assignments` (ni ninguna otra tabla de
 *     escritura): se comprueba que `from()` no se llama con ella y que no hay
 *     ningún `insert`/`update`/`upsert`/`delete` fuera de la de propuestas.
 * (c) Propiedad: un atleta que no es del coach corta ANTES de insertar nada.
 * (d) XOR de entrada: o `workout_id` o `descripcion_libre`, nunca los dos ni
 *     ninguno.
 * (e) `descripcion_libre` construye el par structure/meta con el formato PLANO
 *     que consume `create_workout_and_assign` (docs/bd/JSONB_SCHEMAS.md §4).
 * (f) Una fecha fuera de las semanas del plan no crea una propuesta huérfana.
 */

import { describe, it, expect, vi } from "vitest";

import type { McpSupabase } from "./client";
import { proposeAssignment } from "./proposals";

/* -------------------------------------------------------------------------- */
/* Mock encadenable con registro de escrituras                                 */
/* -------------------------------------------------------------------------- */

interface RecordedCall {
  method: string;
  args: unknown[];
}

interface Builder {
  calls: RecordedCall[];
  [key: string]: unknown;
}

const CHAIN_METHODS = [
  "select",
  "eq",
  "in",
  "is",
  "gte",
  "lte",
  "order",
  "limit",
] as const;
const WRITE_METHODS = ["insert", "update", "upsert", "delete"] as const;

function chainable(response: unknown): Builder {
  const calls: RecordedCall[] = [];
  const obj: Builder = { calls };
  for (const m of [...CHAIN_METHODS, ...WRITE_METHODS]) {
    obj[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return obj;
    };
  }
  for (const m of ["maybeSingle", "single"]) {
    obj[m] = (...args: unknown[]) => {
      calls.push({ method: m, args });
      return Promise.resolve(response);
    };
  }
  obj["then"] = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(response).then(resolve);
  return obj;
}

function makeSupabase(responses: Record<string, unknown>) {
  const builders = new Map<string, Builder[]>();
  const tablesTouched: string[] = [];
  const fromSpy = vi.fn((table: string) => {
    tablesTouched.push(table);
    const builder = chainable(responses[table] ?? { data: null, error: null });
    const list = builders.get(table) ?? [];
    list.push(builder);
    builders.set(table, list);
    return builder;
  });
  return {
    supabase: { from: fromSpy } as unknown as McpSupabase,
    tablesTouched,
    callsOf: (table: string) => (builders.get(table) ?? []).flatMap((b) => b.calls),
    /** Toda llamada de escritura del test, con la tabla a la que fue. */
    writes: () => {
      const out: Array<{ table: string; method: string; args: unknown[] }> = [];
      for (const [table, list] of builders) {
        for (const b of list) {
          for (const c of b.calls) {
            if ((WRITE_METHODS as readonly string[]).includes(c.method)) {
              out.push({ table, method: c.method, args: c.args });
            }
          }
        }
      }
      return out;
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

const COACH = "coach-1";
const ATHLETE = "ath-1";
const FECHA = "2026-08-05"; // miércoles de la semana del 2026-08-03

const PLAN_OK = {
  data: {
    id: "per-1",
    mesocycles: [
      {
        id: "meso-1",
        microcycles: [
          { id: "micro-0", week_start: "2026-07-27" },
          { id: "micro-1", week_start: "2026-08-03" },
        ],
      },
    ],
  },
  error: null,
};

function baseResponses(extra: Record<string, unknown> = {}) {
  return {
    athletes: { data: { id: ATHLETE }, error: null },
    periodizations: PLAN_OK,
    workouts: { data: { id: 1234 }, error: null },
    ai_workout_proposals: { data: { id: "prop-1" }, error: null },
    ...extra,
  };
}

/* -------------------------------------------------------------------------- */

describe("proposeAssignment — doctrina propone-no-pisa", () => {
  it("crea una propuesta PENDING y no toca workout_assignments", async () => {
    const { supabase, tablesTouched, writes } = makeSupabase(baseResponses());

    const res = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "Z4 del miércoles, toca subir peldaño",
      workout_id: 1234,
    });

    expect("error" in res).toBe(false);
    if ("error" in res) return;

    expect(res.proposal_id).toBe("prop-1");
    expect(res.estado).toBe("pending");
    expect(res.microcycle_id).toBe("micro-1");
    expect(res.tipo).toBe("catalogo");

    // (b) LA garantía: ni una lectura ni una escritura del calendario real.
    expect(tablesTouched).not.toContain("workout_assignments");
    expect(tablesTouched).not.toContain("workout_sessions");
    expect(tablesTouched).not.toContain("session_segments");

    // La ÚNICA escritura del servidor, y va a la cola de propuestas.
    const w = writes();
    expect(w).toHaveLength(1);
    expect(w[0]!.table).toBe("ai_workout_proposals");
    expect(w[0]!.method).toBe("insert");
  });

  it("el user_id insertado es el coach del entorno y el status es pending", async () => {
    const { supabase, callsOf } = makeSupabase(baseResponses());

    await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "nota",
      workout_id: 1234,
      hora: "07:30",
      batch_id: "b0c9d1e2-1111-2222-3333-444455556666",
    });

    const insert = callsOf("ai_workout_proposals").find((c) => c.method === "insert");
    expect(insert).toBeDefined();
    const payload = insert!.args[0] as Record<string, unknown>;
    expect(payload.user_id).toBe(COACH);
    expect(payload.status).toBe("pending");
    expect(payload.microcycle_id).toBe("micro-1");
    expect(payload.scheduled_date).toBe(FECHA);
    expect(payload.scheduled_time).toBe("07:30");
    expect(payload.workout_id).toBe(1234);
    expect(payload.proposed_workout_structure).toBeNull();
    // Ni assignment_id ni decided_at: eso lo pone la RPC al aceptar el coach.
    expect(payload).not.toHaveProperty("assignment_id");
    expect(payload).not.toHaveProperty("decided_at");
  });

  it("un atleta que no es del coach corta ANTES de escribir nada", async () => {
    const { supabase, writes, callsOf } = makeSupabase(
      baseResponses({ athletes: { data: null, error: null } }),
    );

    const res = await proposeAssignment(supabase, COACH, {
      athlete_id: "ath-de-otro-coach",
      fecha: FECHA,
      nota: "nota",
      workout_id: 1234,
    });

    expect("error" in res).toBe(true);
    if (!("error" in res)) return;
    expect(res.error.codigo).toBe("no_encontrado");
    expect(writes()).toEqual([]);

    // Y la comprobación de propiedad estaba en la query, no implícita.
    const eqs = callsOf("athletes").filter((c) => c.method === "eq");
    expect(eqs).toContainEqual({ method: "eq", args: ["coach_id", COACH] });
  });

  it("una fecha sin semana en el plan no crea propuesta huérfana", async () => {
    const { supabase, writes } = makeSupabase(
      baseResponses({
        periodizations: {
          data: { id: "per-1", mesocycles: [{ id: "meso-1", microcycles: [] }] },
          error: null,
        },
      }),
    );

    const res = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "nota",
      workout_id: 1234,
    });

    expect("error" in res).toBe(true);
    if (!("error" in res)) return;
    expect(res.error.codigo).toBe("no_encontrado");
    expect(writes()).toEqual([]);
  });

  it("un workout que no existe en el catálogo no se propone", async () => {
    const { supabase, writes } = makeSupabase(
      baseResponses({ workouts: { data: null, error: null } }),
    );

    const res = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "nota",
      workout_id: 999999,
    });

    expect("error" in res).toBe(true);
    if (!("error" in res)) return;
    expect(res.error.codigo).toBe("no_encontrado");
    expect(writes()).toEqual([]);
  });
});

describe("proposeAssignment — validación de entrada", () => {
  it.each([
    ["ninguno de los dos", {}],
    ["los dos a la vez", { workout_id: 1234, descripcion_libre: "40' Z2" }],
  ])("XOR workout_id/descripcion_libre: %s → entrada_invalida", async (_caso, extra) => {
    const { supabase, writes } = makeSupabase(baseResponses());
    const res = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "nota",
      ...extra,
    });
    expect("error" in res).toBe(true);
    if (!("error" in res)) return;
    expect(res.error.codigo).toBe("entrada_invalida");
    expect(writes()).toEqual([]);
  });

  it("rechaza fecha y hora mal formadas", async () => {
    const { supabase } = makeSupabase(baseResponses());
    const mala = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: "5 de agosto",
      nota: "nota",
      workout_id: 1,
    });
    expect("error" in mala && mala.error.codigo).toBe("entrada_invalida");

    const horaMala = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      hora: "25:00",
      nota: "nota",
      workout_id: 1,
    });
    expect("error" in horaMala && horaMala.error.codigo).toBe("entrada_invalida");
  });

  it("exige `nota`: es lo que lee el coach para decidir", async () => {
    const { supabase, writes } = makeSupabase(baseResponses());
    const res = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "   ",
      workout_id: 1234,
    });
    expect("error" in res && res.error.codigo).toBe("entrada_invalida");
    expect(writes()).toEqual([]);
  });
});

describe("proposeAssignment — descripcion_libre", () => {
  it("construye structure/meta en el formato PLANO de create_workout_and_assign", async () => {
    const { supabase, callsOf, tablesTouched } = makeSupabase(baseResponses());

    const res = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "peldaño generado, revisa la forma",
      descripcion_libre: "10x4'Z4 r=1'30\"",
      disciplina: "carrera",
      zona: "Z4",
      nivel: 7,
    });

    expect("error" in res).toBe(false);
    if ("error" in res) return;
    expect(res.tipo).toBe("descripcion_libre");
    expect(res.workout_id).toBeNull();
    // No se consulta el catálogo: el entreno todavía no existe.
    expect(tablesTouched).not.toContain("workouts");

    const insert = callsOf("ai_workout_proposals").find((c) => c.method === "insert")!;
    const payload = insert.args[0] as Record<string, unknown>;
    const structure = payload.proposed_workout_structure as {
      total_duration_s: number;
      blocks: Array<{ duration_s: number; zone_code: string; discipline_code: string }>;
    };
    const meta = payload.proposed_workout_meta as Record<string, unknown>;

    expect(payload.workout_id).toBeNull();
    // 10 x (4' trabajo + 1'30" descanso) = 3300 s, medido con el parser real.
    expect(structure.total_duration_s).toBe(3300);
    expect(structure.blocks[0]).toMatchObject({
      zone_code: "Z4",
      discipline_code: "carrera",
    });
    expect(meta).toMatchObject({
      discipline_code: "carrera",
      primary_zone: "Z4",
      level_n: 7,
      objective_code: "mantenimiento",
    });
  });

  it("exige disciplina y zona (la RPC resuelve la celda por esos códigos)", async () => {
    const { supabase, writes } = makeSupabase(baseResponses());
    const res = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "nota",
      descripcion_libre: "10x4'Z4",
    });
    expect("error" in res && res.error.codigo).toBe("entrada_invalida");
    expect(writes()).toEqual([]);
  });

  it("en natación (metros) exige duracion_min, porque la notación no da tiempo", async () => {
    const { supabase, writes } = makeSupabase(baseResponses());

    const sinDuracion = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "nota",
      descripcion_libre: "10x100 Z6",
      disciplina: "natacion",
      zona: "Z6",
    });
    expect("error" in sinDuracion && sinDuracion.error.codigo).toBe("entrada_invalida");
    expect(writes()).toEqual([]);

    const conDuracion = await proposeAssignment(supabase, COACH, {
      athlete_id: ATHLETE,
      fecha: FECHA,
      nota: "nota",
      descripcion_libre: "10x100 Z6",
      disciplina: "natacion",
      zona: "Z6",
      duracion_min: 45,
    });
    expect("error" in conDuracion).toBe(false);
  });
});
