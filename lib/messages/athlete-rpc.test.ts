/**
 * Tests de lib/messages/athlete-rpc.ts — EL CONTRATO del lado atleta.
 *
 * Estas dos llamadas son literalmente lo que la app hermana
 * (`entrenos-atleta`, misma BD) va a ejecutar. Por eso lo que se asevera son
 * los NOMBRES y los PARÁMETROS de las RPCs: si alguien los renombra aquí sin
 * migración, el test cae antes de que se rompa el otro repo.
 *
 * También se fija el camino no-desplegado: RPC inexistente (42883/PGRST202) o
 * tabla ausente (42P01) → `ok:false` con mensaje legible, jamás una excepción
 * que tire /perfil.
 */

import { describe, it, expect, vi, afterEach } from "vitest";

import {
  ATHLETE_MESSAGES_UNAVAILABLE,
  athleteMarkThreadRead,
  athletePostMessage,
} from "./athlete-rpc";

const ATHLETE = "athlete-1";
const ASSIGNMENT = "asg-1";

interface Call {
  fn: string;
  args: Record<string, unknown> | undefined;
}

function makeSupabase(
  result: { data?: unknown; error?: { code?: string; message?: string } | null },
  calls: Call[] = [],
) {
  return {
    rpc(fn: string, args?: Record<string, unknown>) {
      calls.push({ fn, args });
      return Promise.resolve({
        data: result.data ?? null,
        error: result.error ?? null,
      });
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("athletePostMessage", () => {
  it("llama a athlete_post_message con la firma exacta del contrato", async () => {
    const calls: Call[] = [];
    const res = await athletePostMessage(makeSupabase({ data: "msg-1" }, calls), {
      athleteId: ATHLETE,
      assignmentId: ASSIGNMENT,
      body: "  el 3x800 se me hizo eterno  ",
    });

    expect(calls).toEqual([
      {
        fn: "athlete_post_message",
        args: {
          p_athlete_id: ATHLETE,
          p_body: "el 3x800 se me hizo eterno", // recortado, como btrim en la RPC
          p_assignment_id: ASSIGNMENT,
        },
      },
    ]);
    expect(res).toEqual({ ok: true, messageId: "msg-1" });
  });

  it("pasa el ancla NULL tal cual: quien la rechaza en F0 es la RPC (F2 = una línea de SQL)", async () => {
    const calls: Call[] = [];
    await athletePostMessage(makeSupabase({ data: "msg-2" }, calls), {
      athleteId: ATHLETE,
      assignmentId: null,
      body: "esta semana viajo",
    });
    expect(calls[0].args?.p_assignment_id).toBeNull();
  });

  it("el rechazo de F0 llega como error legible, no como excepción", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await athletePostMessage(
      makeSupabase({ error: { code: "P0001", message: "mensaje sin sesion todavia no soportado" } }),
      { athleteId: ATHLETE, assignmentId: null, body: "hola" },
    );
    expect(res.ok).toBe(false);
    expect(spy).toHaveBeenCalled();
  });

  it("DEPLOY-GATED: función inexistente → mensaje de feature no disponible", async () => {
    const res = await athletePostMessage(
      makeSupabase({ error: { code: "42883", message: "function athlete_post_message does not exist" } }),
      { athleteId: ATHLETE, assignmentId: ASSIGNMENT, body: "hola" },
    );
    expect(res).toEqual({ ok: false, error: ATHLETE_MESSAGES_UNAVAILABLE });
  });

  it("DEPLOY-GATED: tabla ausente por debajo de la RPC → mismo mensaje", async () => {
    const res = await athletePostMessage(
      makeSupabase({
        error: { code: "42P01", message: 'relation "public.coach_athlete_messages" does not exist' },
      }),
      { athleteId: ATHLETE, assignmentId: ASSIGNMENT, body: "hola" },
    );
    expect(res).toEqual({ ok: false, error: ATHLETE_MESSAGES_UNAVAILABLE });
  });
});

describe("athleteMarkThreadRead", () => {
  it("llama a athlete_mark_thread_read y devuelve cuántas marcó", async () => {
    const calls: Call[] = [];
    const res = await athleteMarkThreadRead(makeSupabase({ data: 3 }, calls), {
      athleteId: ATHLETE,
      assignmentId: ASSIGNMENT,
    });

    expect(calls).toEqual([
      {
        fn: "athlete_mark_thread_read",
        args: { p_athlete_id: ATHLETE, p_assignment_id: ASSIGNMENT },
      },
    ]);
    expect(res).toEqual({ ok: true, marked: 3 });
  });

  it("ancla NULL = el hilo SUELTO (no 'todo el canal')", async () => {
    const calls: Call[] = [];
    await athleteMarkThreadRead(makeSupabase({ data: 0 }, calls), {
      athleteId: ATHLETE,
      assignmentId: null,
    });
    expect(calls[0].args?.p_assignment_id).toBeNull();
  });

  it("DEPLOY-GATED: función inexistente (PGRST202) → mensaje legible", async () => {
    const res = await athleteMarkThreadRead(
      makeSupabase({ error: { code: "PGRST202", message: "Could not find the function" } }),
      { athleteId: ATHLETE, assignmentId: ASSIGNMENT },
    );
    expect(res).toEqual({ ok: false, error: ATHLETE_MESSAGES_UNAVAILABLE });
  });
});
