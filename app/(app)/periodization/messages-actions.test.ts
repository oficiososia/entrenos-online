/**
 * Tests de messages-actions.ts — el hilo coach<->atleta desde el sheet del
 * plan (F0 de docs/specs/comunicacion-coach-atleta/spec.md).
 *
 * Estrategia calcada de los tests hermanos de esta ruta
 * (duplicate-week-actions.test.ts): mock de `requireUser`, cliente
 * Supabase falso inyectado por `@/lib/supabase/server` y aserciones sobre lo
 * leído/escrito y sobre las revalidaciones.
 *
 * Caminos críticos:
 *  - PROPIEDAD: una asignación que la RLS no deja resolver no lee hilo ni
 *    escribe nada (el `athlete_id` sale de la asignación, nunca del cliente).
 *  - DEPLOY-GATED: con la migración sin aplicar, la lectura devuelve `null`
 *    (el sheet oculta la sección) y las escrituras `{ok:false}` con mensaje
 *    legible. Nunca un 500.
 *  - REVALIDACIÓN barata: marcar leído solo revalida el plan si de verdad
 *    apagó algún badge — si no, abrir cualquier sheet recalcularía la página.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

/* -------------------------------------------------------------------------- */
/* Mocks                                                                       */
/* -------------------------------------------------------------------------- */

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "coach-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-123" })),
  requireUser: vi.fn(async () => ({ id: "coach-123" })),
}));

const revalidatePathMock = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
}));

const ASSIGNMENT = "11111111-1111-4111-8111-111111111111";
const ATHLETE = "22222222-2222-4222-8222-222222222222";
const PERIODIZATION = "33333333-3333-4333-8333-333333333333";

const MISSING_TABLE = {
  code: "42P01",
  message: 'relation "public.coach_athlete_messages" does not exist',
};

interface Fx {
  /** Fila de resolución de la asignación (null = la RLS no la deja ver). */
  anchorRow: unknown | null;
  threadRows: unknown[];
  threadError: { code?: string; message: string } | null;
  insertError: { code?: string; message: string } | null;
  updateError: { code?: string; message: string } | null;
  /** Filas que marca el UPDATE de "leído". */
  markedRows: unknown[];
  inserts: unknown[];
}

function makeFixture(over: Partial<Fx> = {}): Fx {
  return {
    anchorRow: {
      id: ASSIGNMENT,
      microcycles: {
        mesocycles: {
          periodization_id: PERIODIZATION,
          periodizations: { athlete_id: ATHLETE },
        },
      },
    },
    threadRows: [],
    threadError: null,
    insertError: null,
    updateError: null,
    markedRows: [],
    inserts: [],
    ...over,
  };
}

let fx: Fx = makeFixture();

function makeSupabase(fixture: Fx) {
  return {
    from(table: string) {
      let kind: "select" | "insert" | "update" = "select";

      function resolve(): { data: unknown; error: unknown } {
        if (table === "workout_assignments") {
          return { data: fixture.anchorRow, error: null };
        }
        if (kind === "insert") {
          return {
            data: fixture.insertError ? null : { id: "new-msg" },
            error: fixture.insertError,
          };
        }
        if (kind === "update") {
          return {
            data: fixture.updateError ? null : fixture.markedRows,
            error: fixture.updateError,
          };
        }
        return {
          data: fixture.threadError ? null : fixture.threadRows,
          error: fixture.threadError,
        };
      }

      const api = {
        select: () => api,
        eq: () => api,
        is: () => api,
        in: () => api,
        gte: () => api,
        order: () => api,
        limit: () => api,
        insert(values: unknown) {
          kind = "insert";
          fixture.inserts.push(values);
          return api;
        },
        update() {
          kind = "update";
          return api;
        },
        async maybeSingle() {
          return resolve();
        },
        async single() {
          return resolve();
        },
        then<T>(
          onFulfilled?: (v: { data: unknown; error: unknown }) => T,
          onRejected?: (e: unknown) => T,
        ) {
          return Promise.resolve(resolve()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fx)),
}));

import {
  fetchThreadForAssignment,
  markThreadReadAsCoach,
  postMessageAsCoach,
} from "./messages-actions";
import { MESSAGES_UNAVAILABLE_MESSAGE } from "@/lib/messages/mutations";

function msgRow(over: Record<string, unknown> = {}) {
  return {
    id: "m1",
    athlete_id: ATHLETE,
    assignment_id: ASSIGNMENT,
    sender_user_id: "u1",
    sender_role: "athlete",
    body: "el 3x800 se me hizo eterno",
    created_at: "2026-08-01T19:02:00.000Z",
    read_at: null,
    ...over,
  };
}

beforeEach(() => {
  fx = makeFixture();
  revalidatePathMock.mockReset();
});

/* -------------------------------------------------------------------------- */

describe("fetchThreadForAssignment", () => {
  it("devuelve el hilo de la asignación", async () => {
    fx.threadRows = [msgRow(), msgRow({ id: "m2", sender_role: "coach" })];
    const thread = await fetchThreadForAssignment(ASSIGNMENT);
    expect(thread).toHaveLength(2);
  });

  it("id que no es uuid → null sin tocar la BD", async () => {
    await expect(fetchThreadForAssignment("no-soy-uuid")).resolves.toBeNull();
  });

  it("asignación que la RLS no deja ver → null (no es su plan)", async () => {
    fx.anchorRow = null;
    await expect(fetchThreadForAssignment(ASSIGNMENT)).resolves.toBeNull();
  });

  it("DEPLOY-GATED: tabla sin aplicar → null y el sheet oculta la sección", async () => {
    fx.threadError = MISSING_TABLE;
    await expect(fetchThreadForAssignment(ASSIGNMENT)).resolves.toBeNull();
  });

  it("error GENUINO (57014) → también null, pero SÍ se registra — límite deliberado, ver docblock", async () => {
    // A diferencia de `fetchAthleteById`/`fetchAthletesList`/`fetchCoachRoster`
    // (que ahora PROPAGAN un error genuino), esta función lo sigue
    // colapsando a `null` a propósito: su único consumidor,
    // `components/periodization/assignment-detail-sheet.tsx`, queda fuera del
    // alcance de audit/errores-tragados-como-vacio (fichero no tocado en esa
    // ronda). Este test fija el comportamiento ACTUAL para que un cambio
    // futuro que lo altere sea una decisión consciente, no un efecto
    // colateral. `fetchInboxSummary` (misma ronda) SÍ distingue, porque su
    // consumidor (`/mensajes`) sí estaba en alcance.
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    fx.threadError = { code: "57014", message: "canceling statement due to statement timeout" };
    await expect(fetchThreadForAssignment(ASSIGNMENT)).resolves.toBeNull();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe("postMessageAsCoach", () => {
  it("escribe con sender_role='coach' y el athlete resuelto, y revalida el plan", async () => {
    const res = await postMessageAsCoach({
      assignmentId: ASSIGNMENT,
      body: "  Mañana Z1 corto.  ",
    });

    expect(res).toEqual({ ok: true });
    expect(fx.inserts).toEqual([
      {
        athlete_id: ATHLETE,
        assignment_id: ASSIGNMENT,
        sender_user_id: "coach-123",
        sender_role: "coach",
        body: "Mañana Z1 corto.",
      },
    ]);
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION}`,
      "page",
    );
  });

  it("rechaza cuerpo vacío antes de tocar la BD", async () => {
    const res = await postMessageAsCoach({ assignmentId: ASSIGNMENT, body: "   " });
    expect(res.ok).toBe(false);
    expect(fx.inserts).toHaveLength(0);
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rechaza un assignmentId que no es uuid", async () => {
    const res = await postMessageAsCoach({ assignmentId: "x", body: "hola" });
    expect(res).toEqual({ ok: false, error: "Sesión inválida." });
    expect(fx.inserts).toHaveLength(0);
  });

  it("asignación ajena → error y cero escrituras", async () => {
    fx.anchorRow = null;
    const res = await postMessageAsCoach({ assignmentId: ASSIGNMENT, body: "hola" });
    expect(res).toEqual({ ok: false, error: "No hemos encontrado esa sesión." });
    expect(fx.inserts).toHaveLength(0);
  });

  it("DEPLOY-GATED: tabla sin aplicar → mensaje legible, nunca un 500", async () => {
    fx.insertError = MISSING_TABLE;
    const res = await postMessageAsCoach({ assignmentId: ASSIGNMENT, body: "hola" });
    expect(res).toEqual({ ok: false, error: MESSAGES_UNAVAILABLE_MESSAGE });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("markThreadReadAsCoach", () => {
  it("revalida el plan SOLO si apagó algún badge", async () => {
    fx.markedRows = [{ id: "m1" }, { id: "m2" }];
    const res = await markThreadReadAsCoach(ASSIGNMENT);
    expect(res).toEqual({ ok: true });
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/periodization/${PERIODIZATION}`,
      "page",
    );
  });

  it("sin no-leídos: ok, pero NO revalida (abrir un sheet no debe recalcular el plan)", async () => {
    fx.markedRows = [];
    const res = await markThreadReadAsCoach(ASSIGNMENT);
    expect(res).toEqual({ ok: true });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("DEPLOY-GATED: tabla sin aplicar → ok:false sin lanzar", async () => {
    fx.updateError = MISSING_TABLE;
    const res = await markThreadReadAsCoach(ASSIGNMENT);
    expect(res).toEqual({ ok: false, error: MESSAGES_UNAVAILABLE_MESSAGE });
  });
});
