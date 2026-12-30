/**
 * M5 · «Últimos cambios»: los caminos que escriben sesiones en la temporada de
 * un atleta sin pasar por la edición a mano APUNTAN el cambio ANTES de
 * escribir. Sin el apunte, deshacer un cambio anterior restauraba su
 * instantánea y borraba sin avisar lo que estos caminos habían creado después.
 *
 * Caminos: aceptar propuestas («Proponer» de la IA y del copiloto, una, un lote
 * o como entreno nuevo/a medida), la tarjeta del copiloto que crea la sesión
 * (`acceptAssignment`) y la Foto («Completar semana», «Rellenar» y «Poner al
 * día»). El apunte se simula (su escritura se prueba en
 * lib/temporada/ultimos-cambios-queries.test.ts): aquí se mira que se llama,
 * con qué y en qué orden frente a la escritura.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const orden = vi.hoisted(() => [] as string[]);
const apuntes = vi.hoisted(() => [] as unknown[]);
/** Las filas que cada camino inserta en el calendario, tal cual. */
const insertadas = vi.hoisted(() => [] as Array<Record<string, unknown>>);

vi.mock("@/lib/auth", () => ({ requireCoach: vi.fn(async () => ({ id: "coach-1" })) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));
vi.mock("@/lib/library/variation-cache", () => ({ generateAllVariations: vi.fn(async () => undefined) }));
vi.mock("@/lib/planning/family-progress", () => ({ updateFamilyProgress: vi.fn(async () => undefined) }));
vi.mock("@/lib/ajustes/funciones-en-reserva-queries", () => ({ exigirFuncionEnReserva: vi.fn(async () => null) }));

vi.mock("@/lib/temporada/ultimos-cambios-queries", () => ({
  apuntarCambioAMano: vi.fn(async (_s: unknown, donde: unknown) => {
    orden.push("apuntar");
    apuntes.push(donde);
    return "cambio-1";
  }),
  apuntarAntesDe: vi.fn(async (_s: unknown, args: unknown) => {
    orden.push("apuntar");
    apuntes.push(args);
    return "cambio-1";
  }),
}));

vi.mock("@/lib/periodization/lotes-deshacer", () => ({
  conLote: vi.fn(async (_s: unknown, _m: unknown, fn: () => Promise<unknown>) => ({ resultado: await fn(), loteId: null })),
}));
vi.mock("@/lib/periodization/foto-fill-core", () => ({
  fillFotoGridCore: vi.fn(async () => {
    orden.push("escribir");
    return { ok: true, microcyclesUpdated: 1, rowsInserted: 3 };
  }),
}));
vi.mock("@/lib/periodization/calendar-drift", () => ({
  loadCalendarDrift: vi.fn(),
  resyncCalendarWithFotoCore: vi.fn(async () => {
    orden.push("escribir");
    return { ok: true, weeks: 1, created: 2, generated: 0, preserved: 0 };
  }),
}));

const MC = "11111111-1111-4111-8111-111111111111";
const PLAN = "22222222-2222-4222-8222-222222222222";
const PROP = "33333333-3333-4333-8333-333333333333";
const LOTE = "44444444-4444-4444-8444-444444444444";

/** Cliente falso: apunta en `orden` cada escritura y cada RPC; las lecturas responden por tabla. */
function cliente() {
  return {
    rpc: async (fn: string) => {
      orden.push(`rpc:${fn}`);
      if (fn === "accept_batch_atomic") return { data: [{ proposal_id: PROP, assignment_id: "a-1" }], error: null };
      if (fn === "create_workout_and_assign") return { data: { workout_id: 9, assignment_id: "a-1" }, error: null };
      return { data: "a-1", error: null };
    },
    from(tabla: string) {
      let escritura: string | null = null;
      const respuesta = () => {
        if (escritura) {
          orden.push(`${escritura}:${tabla}`);
          return { data: { id: "a-1" }, error: null };
        }
        if (tabla === "ai_workout_proposals") {
          return {
            data: {
              id: PROP,
              microcycle_id: MC,
              scheduled_date: "2026-12-22",
              scheduled_time: null,
              proposed_workout_structure: { blocks: [] },
              proposed_workout_meta: null,
              status: "pending",
              user_id: "coach-1",
              microcycles: { mesocycles: { periodization_id: PLAN } },
            },
            error: null,
          };
        }
        if (tabla === "microcycles") return { data: { id: MC, mesocycles: { periodization_id: PLAN } }, error: null };
        return { data: null, error: null };
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const b: any = {
        maybeSingle: async () => respuesta(),
        single: async () => respuesta(),
        // Sin `maybeSingle`/`single` (una lista): las lecturas llegan en un array.
        then: (ok?: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => {
          const r = respuesta();
          const lista = !escritura && r.data && !Array.isArray(r.data) ? { ...r, data: [r.data] } : r;
          return Promise.resolve(lista).then(ok, ko);
        },
      };
      for (const m of ["select", "eq", "in", "not", "is", "limit", "order"]) b[m] = () => b;
      for (const m of ["insert", "update", "upsert", "delete"]) {
        b[m] = (fila: Record<string, unknown>) => {
          escritura = m;
          if (m === "insert" && tabla === "workout_assignments") insertadas.push(fila);
          return b;
        };
      }
      return b;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => cliente()) }));

vi.mock("@/lib/workouts/structure-to-description", () => ({ structureToCustomDescription: () => "Rodaje 40' Z2" }));

import { acceptAsCustom, acceptNewWorkoutProposal, acceptProposal, acceptProposalBatch } from "./proposals-actions";
import { acceptAssignment } from "./copilot-card-actions";
import { completarSemana, fillFotoGrid, resyncCalendarWithFoto } from "./[id]/foto-actions";
import { assignSession } from "./actions";
import { createAndAssignSession } from "@/app/(app)/sessions/actions";
import { semanasConFilasDelEntrenador, type FilaParaAutoria } from "@/lib/periodization/semanas-del-entrenador";

beforeEach(() => {
  orden.length = 0;
  apuntes.length = 0;
  insertadas.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

/** El primer «apuntar» va antes de la primera escritura (RPC o tabla). */
function apuntaAntesDeEscribir() {
  const i = orden.indexOf("apuntar");
  const j = orden.findIndex((x) => x !== "apuntar");
  expect(i).toBeGreaterThanOrEqual(0);
  expect(j).toBeGreaterThan(i);
}

describe("M5 · aceptar propuestas apunta el cambio antes de escribir", () => {
  it("una propuesta (Proponer de la IA)", async () => {
    expect((await acceptProposal(PROP)).ok).toBe(true);
    apuntaAntesDeEscribir();
    expect(orden).toContain("rpc:accept_proposal_atomic");
    expect(apuntes[0]).toEqual({ microcycleId: MC });
  });

  it("un lote (aceptar la semana propuesta; «aceptar todo el plan» pasa por aquí lote a lote)", async () => {
    expect((await acceptProposalBatch(LOTE)).ok).toBe(true);
    apuntaAntesDeEscribir();
    expect(orden).toContain("rpc:accept_batch_atomic");
    expect(apuntes[0]).toEqual({ microcycleId: MC });
  });

  it("como entreno nuevo", async () => {
    await acceptNewWorkoutProposal(PROP);
    apuntaAntesDeEscribir();
    expect(orden).toContain("rpc:create_workout_and_assign");
    expect(apuntes[0]).toEqual({ microcycleId: MC });
  });

  it("a medida", async () => {
    await acceptAsCustom(PROP);
    apuntaAntesDeEscribir();
    expect(orden).toContain("insert:workout_assignments");
    expect(apuntes[0]).toEqual({ microcycleId: MC });
  });
});

describe("M5 · el copiloto que escribe la sesión", () => {
  it("acceptAssignment apunta antes de crear la sesión", async () => {
    expect((await acceptAssignment({ microcycle_id: MC, scheduled_date: "2026-12-22", workout_id: 7 })).ok).toBe(true);
    apuntaAntesDeEscribir();
    expect(orden).toContain("insert:workout_assignments");
    expect(apuntes[0]).toEqual({ microcycleId: MC });
  });
});

describe("M5 · poner una sesión de la biblioteca en un día", () => {
  it("assignSession apunta antes de crearla", async () => {
    await assignSession({ microcycle_id: MC, scheduled_date: "2026-12-22", session_id: "55555555-5555-4555-8555-555555555555" });
    apuntaAntesDeEscribir();
    expect(orden).toContain("insert:workout_assignments");
    expect(apuntes[0]).toEqual({ microcycleId: MC });
  });

  it("createAndAssignSession (el «Crear y asignar» y el copiloto de la biblioteca) apunta antes de asignarla", async () => {
    await createAndAssignSession({
      name: "Rodaje",
      discipline_id: 3,
      segments: [{ position: 0, segment_kind: "main", custom_description: "40' Z2" }],
      microcycle_id: MC,
      scheduled_date: "2026-12-22",
    } as never);
    expect(apuntes[0]).toEqual({ microcycleId: MC });
    expect(orden.indexOf("apuntar")).toBeLessThan(orden.indexOf("insert:workout_assignments"));
  });
});

/**
 * Lo que pone el entrenador en un día hace SUYA la semana: el motor se la salta
 * (`cargarSemanasDelEntrenador`). Sin la marca, la columna cae a su valor por
 * defecto en la base (false) y el motor sumaba su semana entera encima.
 */
describe("lo que pone el entrenador lleva su marca y el motor se salta esa semana", () => {
  const semanaSuya = () =>
    semanasConFilasDelEntrenador(insertadas.map((f) => ({ is_manual_override: false, ...f }) as unknown as FilaParaAutoria));

  it("la tarjeta del copiloto (acceptAssignment)", async () => {
    await acceptAssignment({ microcycle_id: MC, scheduled_date: "2026-12-22", workout_id: 7 });
    expect(insertadas).toHaveLength(1);
    expect(semanaSuya().has(MC)).toBe(true);
  });

  it("«Crear y asignar» una sesión (createAndAssignSession)", async () => {
    await createAndAssignSession({
      name: "Rodaje",
      discipline_id: 3,
      segments: [{ position: 0, segment_kind: "main", custom_description: "40' Z2" }],
      microcycle_id: MC,
      scheduled_date: "2026-12-22",
    } as never);
    expect(insertadas).toHaveLength(1);
    expect(semanaSuya().has(MC)).toBe(true);
  });
});

describe("M5 · la Foto apunta en el servidor antes de escribir", () => {
  it("Completar semana", async () => {
    expect((await completarSemana({ periodizationId: PLAN, microcycleId: MC })).ok).toBe(true);
    expect(orden).toEqual(["apuntar", "escribir"]);
    expect(apuntes[0]).toEqual({ planId: PLAN, tipo: "rellenar", detalle: "Foto" });
  });

  it("Rellenar y Regenerar", async () => {
    await fillFotoGrid({ periodizationId: PLAN, mode: "overwrite" });
    expect(orden).toEqual(["apuntar", "escribir"]);
    expect(apuntes[0]).toEqual({ planId: PLAN, tipo: "rellenar", detalle: "Foto · regenerar" });
  });

  it("Poner el calendario al día con la Foto", async () => {
    expect((await resyncCalendarWithFoto({ periodizationId: PLAN })).ok).toBe(true);
    expect(orden).toEqual(["apuntar", "escribir"]);
  });

  it("un id no válido no apunta nada", async () => {
    await completarSemana({ periodizationId: "x", microcycleId: MC });
    expect(orden).toEqual([]);
  });
});
