/**
 * Tests de lib/messages/queries.ts — lectura del canal coach<->atleta.
 *
 * Dos cosas que importan y no se ven en el tipo:
 *
 *  1. FILTROS EXACTOS. Los agregados de badge tienen que pegarse al índice
 *     parcial `cam_unread_idx (athlete_id, sender_role) where read_at is null`
 *     y contar SIEMPRE la dirección correcta (el coach cuenta filas del
 *     atleta, no las suyas). Se asevera sobre los filtros registrados por el
 *     supabase falso, no solo sobre el resultado.
 *  2. CAMINO DEPLOY-GATED. Con la migración sin aplicar (42P01/PGRST205) NADA
 *     lanza: los hilos devuelven `null` (la UI se oculta) y los agregados
 *     devuelven vacío (roster y calendario intactos).
 *
 * Supabase falso encadenable y thenable, mismo estilo que
 * lib/periodization/coach-week-pattern.test.ts.
 */

import { describe, it, expect, vi, afterEach } from "vitest";

import {
  fetchChannelWindow,
  fetchFullChannel,
  fetchInboxSummary,
  fetchThread,
  fetchUnreadByAthlete,
  fetchUnreadFromCoach,
  fetchUnreadMapForPlan,
} from "./queries";

const MISSING_TABLE = {
  code: "42P01",
  message: 'relation "public.coach_athlete_messages" does not exist',
};

interface Filter {
  op: "eq" | "is" | "in" | "gte";
  col: string;
  val: unknown;
}

interface Fx {
  rows: unknown[];
  error: { code?: string; message: string } | null;
  filters: Filter[];
  tables: string[];
}

function makeFixture(over: Partial<Fx> = {}): Fx {
  return { rows: [], error: null, filters: [], tables: [], ...over };
}

function makeSupabase(fx: Fx) {
  return {
    from(table: string) {
      fx.tables.push(table);
      const api = {
        select(_cols?: string) {
          void _cols;
          return api;
        },
        eq(col: string, val: unknown) {
          fx.filters.push({ op: "eq", col, val });
          return api;
        },
        is(col: string, val: unknown) {
          fx.filters.push({ op: "is", col, val });
          return api;
        },
        in(col: string, val: unknown) {
          fx.filters.push({ op: "in", col, val });
          return api;
        },
        gte(col: string, val: unknown) {
          fx.filters.push({ op: "gte", col, val });
          return api;
        },
        order(_col?: string, _opts?: unknown) {
          void _col;
          void _opts;
          return api;
        },
        limit(_n?: number) {
          void _n;
          return api;
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        then(resolve: (v: any) => unknown) {
          return Promise.resolve({
            data: fx.error ? null : fx.rows,
            error: fx.error,
          }).then(resolve);
        },
      };
      return api;
    },
  };
}

const ATHLETE = "athlete-1";

function row(over: Record<string, unknown> = {}) {
  return {
    id: "m1",
    athlete_id: ATHLETE,
    assignment_id: "asg-1",
    sender_user_id: "u1",
    sender_role: "athlete",
    body: "el 3x800 se me hizo eterno",
    created_at: "2026-08-01T19:02:00.000Z",
    read_at: null,
    ...over,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

/* -------------------------------------------------------------------------- */
/* Hilos                                                                       */
/* -------------------------------------------------------------------------- */

describe("fetchThread", () => {
  it("filtra por canal Y por ancla, y normaliza las filas", async () => {
    const fx = makeFixture({ rows: [row(), row({ id: "m2", sender_role: "coach" })] });
    const out = await fetchThread(makeSupabase(fx), {
      athleteId: ATHLETE,
      assignmentId: "asg-1",
    });

    expect(fx.tables).toEqual(["coach_athlete_messages"]);
    expect(fx.filters).toEqual([
      { op: "eq", col: "athlete_id", val: ATHLETE },
      { op: "eq", col: "assignment_id", val: "asg-1" },
    ]);
    expect(out).toHaveLength(2);
    expect(out![0].sender_role).toBe("athlete");
    expect(out![1].sender_role).toBe("coach");
  });

  it("ancla NULL = hilo SUELTO: filtra `is assignment_id null`, no omite el filtro", async () => {
    const fx = makeFixture({ rows: [] });
    await fetchThread(makeSupabase(fx), { athleteId: ATHLETE, assignmentId: null });

    expect(fx.filters).toEqual([
      { op: "eq", col: "athlete_id", val: ATHLETE },
      { op: "is", col: "assignment_id", val: null },
    ]);
  });

  it("descarta filas con sender_role desconocido en vez de romper el hilo", async () => {
    const fx = makeFixture({
      rows: [row(), row({ id: "m2", sender_role: "admin" })],
    });
    const out = await fetchThread(makeSupabase(fx), {
      athleteId: ATHLETE,
      assignmentId: "asg-1",
    });
    expect(out).toHaveLength(1);
    expect(out![0].id).toBe("m1");
  });

  it("DEPLOY-GATED: tabla ausente → null (la UI oculta la conversación) y sin ruido en consola", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fx = makeFixture({ error: MISSING_TABLE });
    const out = await fetchThread(makeSupabase(fx), {
      athleteId: ATHLETE,
      assignmentId: "asg-1",
    });
    expect(out).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("otro error SÍ se registra, pero tampoco lanza", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fx = makeFixture({ error: { code: "XX000", message: "boom" } });
    await expect(
      fetchThread(makeSupabase(fx), { athleteId: ATHLETE, assignmentId: "asg-1" }),
    ).resolves.toBeNull();
    expect(spy).toHaveBeenCalled();
  });
});

describe("fetchChannelWindow", () => {
  it("acota por fecha y devuelve el canal completo (con y sin ancla)", async () => {
    const fx = makeFixture({ rows: [row(), row({ id: "m2", assignment_id: null })] });
    const out = await fetchChannelWindow(makeSupabase(fx), ATHLETE, 30);

    expect(out).toHaveLength(2);
    const gte = fx.filters.find((f) => f.op === "gte");
    expect(gte?.col).toBe("created_at");
    expect(typeof gte?.val).toBe("string");
    // Sin filtro por assignment_id: es el CANAL, no un hilo.
    expect(fx.filters.some((f) => f.col === "assignment_id")).toBe(false);
  });

  it("DEPLOY-GATED: tabla ausente → null", async () => {
    const fx = makeFixture({ error: MISSING_TABLE });
    await expect(
      fetchChannelWindow(makeSupabase(fx), ATHLETE, 30),
    ).resolves.toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Agregados de badge                                                          */
/* -------------------------------------------------------------------------- */

describe("fetchUnreadByAthlete (batch del roster)", () => {
  it("UNA query para N atletas, con los filtros del índice parcial", async () => {
    const fx = makeFixture({
      rows: [{ athlete_id: "a1" }, { athlete_id: "a1" }, { athlete_id: "a2" }],
    });
    const map = await fetchUnreadByAthlete(makeSupabase(fx), ["a1", "a2", "a3"]);

    expect(fx.tables).toEqual(["coach_athlete_messages"]); // una sola query
    expect(fx.filters).toEqual([
      { op: "in", col: "athlete_id", val: ["a1", "a2", "a3"] },
      { op: "eq", col: "sender_role", val: "athlete" }, // el COACH cuenta filas del ATLETA
      { op: "is", col: "read_at", val: null },
    ]);
    expect(map.get("a1")).toBe(2);
    expect(map.get("a2")).toBe(1);
    expect(map.get("a3")).toBeUndefined();
  });

  it("sin atletas no consulta nada", async () => {
    const fx = makeFixture();
    const map = await fetchUnreadByAthlete(makeSupabase(fx), []);
    expect(map.size).toBe(0);
    expect(fx.tables).toEqual([]);
  });

  it("DEPLOY-GATED: tabla ausente → Map vacío (el roster se pinta igual que antes)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fx = makeFixture({ error: MISSING_TABLE });
    const map = await fetchUnreadByAthlete(makeSupabase(fx), ["a1"]);
    expect(map.size).toBe(0);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("fetchUnreadMapForPlan", () => {
  it("agrupa por asignación las filas no leídas del atleta", async () => {
    const fx = makeFixture({
      rows: [
        { assignment_id: "asg-1" },
        { assignment_id: "asg-1" },
        { assignment_id: "asg-2" },
        { assignment_id: null },
      ],
    });
    const map = await fetchUnreadMapForPlan(makeSupabase(fx), ATHLETE);

    expect(fx.filters).toEqual([
      { op: "eq", col: "athlete_id", val: ATHLETE },
      { op: "eq", col: "sender_role", val: "athlete" },
      { op: "is", col: "read_at", val: null },
    ]);
    expect(map).toEqual({ "asg-1": 2, "asg-2": 1 });
  });

  it("DEPLOY-GATED: tabla ausente → {} (el calendario del plan intacto)", async () => {
    const fx = makeFixture({ error: MISSING_TABLE });
    await expect(fetchUnreadMapForPlan(makeSupabase(fx), ATHLETE)).resolves.toEqual({});
  });
});

describe("fetchUnreadFromCoach (badge del lado atleta)", () => {
  it("cuenta las filas del COACH sin leer (dirección contraria a la del roster)", async () => {
    const fx = makeFixture({ rows: [{ id: "m1" }, { id: "m2" }] });
    const n = await fetchUnreadFromCoach(makeSupabase(fx), ATHLETE);

    expect(fx.filters).toEqual([
      { op: "eq", col: "athlete_id", val: ATHLETE },
      { op: "eq", col: "sender_role", val: "coach" },
      { op: "is", col: "read_at", val: null },
    ]);
    expect(n).toBe(2);
  });

  it("DEPLOY-GATED: tabla ausente → 0", async () => {
    const fx = makeFixture({ error: MISSING_TABLE });
    await expect(fetchUnreadFromCoach(makeSupabase(fx), ATHLETE)).resolves.toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Bandeja — resumen                                                           */
/* -------------------------------------------------------------------------- */

/**
 * `fetchInboxSummary` distingue "el RPC/la tabla no está desplegada aún"
 * (readError:false, esperado) de "la lectura falló de verdad"
 * (readError:true) — antes ambos degradaban a `[]` sin ninguna distinción,
 * y `/mensajes` no tenía forma de avisar de un timeout. Ver
 * audit/errores-tragados-como-vacio (engram, proyecto entrenos-online).
 */
describe("fetchInboxSummary", () => {
  function makeRpcSupabase(result: { data?: unknown[] | null; error?: unknown }) {
    return { rpc: async () => result };
  }

  const SUMMARY_ROW = {
    athlete_id: ATHLETE,
    last_body: "el 3x800 se me hizo eterno",
    last_at: "2026-08-01T19:02:00.000Z",
    last_sender_role: "athlete",
    last_assignment_id: "asg-1",
    last_broadcast_id: null,
    unread_count: 1,
    total_count: 4,
  };

  it("lectura correcta: rows normalizadas y readError:false", async () => {
    const supabase = makeRpcSupabase({ data: [SUMMARY_ROW], error: null });
    const result = await fetchInboxSummary(supabase);
    expect(result.readError).toBe(false);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.athlete_id).toBe(ATHLETE);
  });

  it("DEPLOY-GATED: RPC/tabla ausente → rows:[] Y readError:false, sin ruido en consola", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const supabase = makeRpcSupabase({ error: MISSING_TABLE });
    const result = await fetchInboxSummary(supabase);
    expect(result.rows).toEqual([]);
    expect(result.readError).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("error GENUINO 57014: rows:[] pero readError:true — antes indistinguible de 'nadie te ha escrito'", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const supabase = makeRpcSupabase({
      error: { code: "57014", message: "canceling statement due to statement timeout" },
    });
    const result = await fetchInboxSummary(supabase);
    expect(result.rows).toEqual([]);
    expect(result.readError).toBe(true);
    expect(spy).toHaveBeenCalled();
  });

  it("fallo de conexión (sin código Postgres): readError:true", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const supabase = makeRpcSupabase({ error: { message: "fetch failed" } });
    const result = await fetchInboxSummary(supabase);
    expect(result.readError).toBe(true);
    expect(spy).toHaveBeenCalled();
  });
});

describe("DEPLOY-GATED: columnas de adjunto sin migrar (42703)", () => {
  function makeSelectRecorder(failWithAttachments: boolean) {
    const selects: string[] = [];
    const api = {
      select(cols: string) {
        selects.push(cols);
        return api;
      },
      eq: () => api,
      order: () => api,
      limit: () => api,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      then(resolve: (v: any) => unknown) {
        const last = selects[selects.length - 1] ?? "";
        const missing = failWithAttachments && last.includes("attachment_");
        return Promise.resolve({
          data: missing ? null : [row({ body: "hola" })],
          error: missing
            ? { code: "42703", message: "column coach_athlete_messages.attachment_path does not exist" }
            : null,
        }).then(resolve);
      },
    };
    return { supabase: { from: () => api }, selects };
  }

  it("pide los adjuntos y, si la BD aún no los tiene, repite con las columnas de siempre", async () => {
    const { supabase, selects } = makeSelectRecorder(true);
    const out = await fetchFullChannel(supabase, ATHLETE);
    expect(out).toHaveLength(1);
    expect(out?.[0].attachment_path).toBeNull();
    expect(selects).toHaveLength(2);
    expect(selects[0]).toContain("attachment_path");
    expect(selects[1]).not.toContain("attachment_");
  });

  it("con la migración aplicada, una sola lectura con adjuntos", async () => {
    const { supabase, selects } = makeSelectRecorder(false);
    await fetchFullChannel(supabase, ATHLETE);
    expect(selects).toHaveLength(1);
    expect(selects[0]).toContain("attachment_kind");
  });
});
