/**
 * Tests del scope de los hilos del copiloto de biblioteca (lib/ai/library-conversation.ts).
 *
 * Cubre la decisión de diseño clave: los hilos de biblioteca se distinguen por la
 * columna `ai_conversations.surface = 'library'`, NO por un título fijo. Verificamos
 * que cada operación filtra por (user_id, surface='library').
 *
 * Mockeamos requireUser y el cliente supabase con un fake fluent que registra los
 * `.eq()` aplicados a cada query.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "user-123" })),
  requireCoachPage: vi.fn(async () => ({ id: "user-123" })),
  getCurrentCoach: vi.fn(async () => ({ id: "user-123" })),
  requireUser: vi.fn(async () => ({ id: "user-123" })),
}));

interface ConvRow {
  id: string;
  title: string | null;
  updated_at: string;
  surface: string;
  user_id: string;
}

interface Fixture {
  conversations: ConvRow[];
  messages: Array<{
    id: string;
    role: string;
    content: string;
    tool_calls: unknown;
    created_at: string;
    agent_id: string | null;
    agent_name: string | null;
    citations: unknown;
    conversation_id: string;
  }>;
  inserts: Array<{ table: string; values: Record<string, unknown> }>;
  nextId: string;
}

let fixture: Fixture;

function makeSupabase(fx: Fixture) {
  return {
    from(table: string) {
      // Filtros acumulados de la query en curso.
      const eqs: Record<string, unknown> = {};
      let orderApplied = false;

      const builder: Record<string, unknown> = {
        select() {
          return builder;
        },
        eq(col: string, val: unknown) {
          eqs[col] = val;
          return builder;
        },
        order() {
          orderApplied = true;
          return builder;
        },
        maybeSingle() {
          if (table === "ai_conversations") {
            const row = fx.conversations.find(
              (c) =>
                (eqs.id === undefined || c.id === eqs.id) &&
                (eqs.user_id === undefined || c.user_id === eqs.user_id) &&
                (eqs.surface === undefined || c.surface === eqs.surface),
            );
            return Promise.resolve({ data: row ? { id: row.id } : null, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        single() {
          // Solo se usa tras insert().select("id").
          return Promise.resolve({ data: { id: fx.nextId }, error: null });
        },
        insert(values: Record<string, unknown>) {
          fx.inserts.push({ table, values });
          const row: ConvRow = {
            id: fx.nextId,
            title: (values.title as string | null) ?? null,
            updated_at: new Date().toISOString(),
            surface: (values.surface as string) ?? "chat",
            user_id: (values.user_id as string) ?? "user-123",
          };
          fx.conversations.push(row);
          return builder;
        },
        then(resolve: (v: { data: unknown; error: null }) => unknown) {
          // Resolución de la query "lista" (select + eq + order, sin single()).
          if (table === "ai_conversations") {
            const rows = fx.conversations
              .filter(
                (c) =>
                  (eqs.user_id === undefined || c.user_id === eqs.user_id) &&
                  (eqs.surface === undefined || c.surface === eqs.surface),
              )
              .map((c) => ({ id: c.id, title: c.title, updated_at: c.updated_at }));
            return resolve({ data: rows, error: null });
          }
          if (table === "ai_messages") {
            const rows = fx.messages.filter(
              (m) => m.conversation_id === eqs.conversation_id,
            );
            return resolve({ data: rows, error: null });
          }
          void orderApplied;
          return resolve({ data: [], error: null });
        },
      };
      return builder;
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => makeSupabase(fixture)),
}));

import {
  listLibraryThreads,
  loadLibraryThread,
  getLibraryWorkspaceData,
  LIBRARY_SURFACE,
} from "./library-conversation";

beforeEach(() => {
  fixture = { conversations: [], messages: [], inserts: [], nextId: "new-id" };
});

describe("listLibraryThreads", () => {
  it("solo devuelve los hilos de superficie 'library' del usuario", async () => {
    fixture.conversations = [
      { id: "lib-1", title: "Bloques Z4", updated_at: "2026-06-27", surface: "library", user_id: "user-123" },
      { id: "chat-1", title: "Chat general", updated_at: "2026-06-26", surface: "chat", user_id: "user-123" },
      { id: "plan-1", title: "Copiloto · X", updated_at: "2026-06-25", surface: "planning", user_id: "user-123" },
    ];

    const threads = await listLibraryThreads();
    expect(threads.map((t) => t.id)).toEqual(["lib-1"]);
  });
});

describe("loadLibraryThread", () => {
  it("devuelve null si el hilo no es de biblioteca (no filtra por surface)", async () => {
    fixture.conversations = [
      { id: "chat-1", title: "Chat", updated_at: "2026-06-26", surface: "chat", user_id: "user-123" },
    ];
    const result = await loadLibraryThread("chat-1");
    expect(result).toBeNull();
  });

  it("carga los mensajes de un hilo de biblioteca válido", async () => {
    fixture.conversations = [
      { id: "lib-1", title: "Bloques", updated_at: "2026-06-27", surface: "library", user_id: "user-123" },
    ];
    fixture.messages = [
      {
        id: "m1",
        role: "user",
        content: "hola",
        tool_calls: null,
        created_at: "2026-06-27T00:00:00Z",
        agent_id: null,
        agent_name: null,
        citations: null,
        conversation_id: "lib-1",
      },
    ];
    const result = await loadLibraryThread("lib-1");
    expect(result?.conversationId).toBe("lib-1");
    expect(result?.initialMessages).toHaveLength(1);
    expect(result?.initialMessages[0]).toMatchObject({ id: "m1", role: "user", content: "hola" });
  });
});

describe("getLibraryWorkspaceData", () => {
  it("crea un hilo de biblioteca (surface=library, title=null) cuando no hay ninguno", async () => {
    const data = await getLibraryWorkspaceData();
    expect(data.conversationId).toBe("new-id");
    expect(data.initialMessages).toEqual([]);
    expect(data.threads).toHaveLength(1);
    expect(fixture.inserts).toHaveLength(1);
    expect(fixture.inserts[0].values).toMatchObject({ surface: LIBRARY_SURFACE, title: null });
  });

  it("usa el hilo de biblioteca más reciente como activo sin crear ninguno", async () => {
    fixture.conversations = [
      { id: "lib-1", title: "Reciente", updated_at: "2026-06-27", surface: "library", user_id: "user-123" },
      { id: "chat-1", title: "Chat", updated_at: "2026-06-26", surface: "chat", user_id: "user-123" },
    ];
    const data = await getLibraryWorkspaceData();
    expect(data.conversationId).toBe("lib-1");
    expect(fixture.inserts).toHaveLength(0);
  });
});
