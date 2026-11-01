/**
 * Tests de lib/messages/mutations.ts — escritura del lado COACH.
 *
 * Lo que se protege aquí es SEGURIDAD, no formato:
 *
 *  1. El `athlete_id` que se escribe se RESUELVE desde la asignación; el
 *     cliente no lo elige. Así el par (canal, ancla) nace coherente y el
 *     trigger `cam_check_anchor` queda como red, no como único guardián.
 *  2. `sender_role` se fija a 'coach' SIEMPRE: un coach no puede falsear el
 *     rol del atleta y contaminar el badge del otro lado (la policy lo
 *     re-exige, pero el código no debe ni intentarlo).
 *  3. Marcar leído toca SOLO filas `sender_role='athlete'` y solo las que
 *     siguen con `read_at is null` — nadie confirma lectura de lo suyo.
 *  4. Con la migración sin aplicar, las dos escrituras devuelven `ok:false`
 *     con mensaje legible. Nunca lanzan.
 */

import { describe, it, expect, vi, afterEach } from "vitest";

import {
  MESSAGES_UNAVAILABLE_MESSAGE,
  insertMessageAsCoach,
  insertMessageToChannel,
  markThreadReadAsCoach,
  resolveAssignmentAnchor,
} from "./mutations";

const MISSING_TABLE = {
  code: "42P01",
  message: 'relation "public.coach_athlete_messages" does not exist',
};

const ATHLETE = "athlete-1";
const OTHER_ATHLETE = "athlete-2";
const ASSIGNMENT = "asg-1";
const PERIODIZATION = "per-1";
const COACH_USER = "user-coach";

interface Filter {
  op: "eq" | "is";
  col: string;
  val: unknown;
}

interface Fx {
  /** Fila que devuelve la resolución de la asignación (null = no es suya). */
  anchorRow: unknown | null;
  anchorError: { code?: string; message: string } | null;
  insertError: { code?: string; message: string } | null;
  updateError: { code?: string; message: string } | null;
  /** Filas que "marca" el UPDATE (su longitud es el contador devuelto). */
  updatedRows: unknown[];
  inserts: unknown[];
  updates: unknown[];
  filters: Filter[];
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
    anchorError: null,
    insertError: null,
    updateError: null,
    updatedRows: [{ id: "m1" }],
    inserts: [],
    updates: [],
    filters: [],
    ...over,
  };
}

function makeSupabase(fx: Fx) {
  return {
    from(table: string) {
      const api = {
        select(_cols?: string) {
          void _cols;
          return api;
        },
        insert(values: unknown) {
          fx.inserts.push(values);
          return api;
        },
        update(values: unknown) {
          fx.updates.push(values);
          return api;
        },
        eq(col: string, val: unknown) {
          if (table === "coach_athlete_messages") fx.filters.push({ op: "eq", col, val });
          return api;
        },
        is(col: string, val: unknown) {
          fx.filters.push({ op: "is", col, val });
          return api;
        },
        maybeSingle() {
          return Promise.resolve({ data: fx.anchorRow, error: fx.anchorError });
        },
        single() {
          return Promise.resolve({
            data: fx.insertError ? null : { id: "new-msg" },
            error: fx.insertError,
          });
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        then(resolve: (v: any) => unknown) {
          return Promise.resolve({
            data: fx.updateError ? null : fx.updatedRows,
            error: fx.updateError,
          }).then(resolve);
        },
      };
      return api;
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

/* -------------------------------------------------------------------------- */

describe("resolveAssignmentAnchor", () => {
  it("resuelve atleta + plan desde la asignación (embed anidado)", async () => {
    const fx = makeFixture();
    await expect(resolveAssignmentAnchor(makeSupabase(fx), ASSIGNMENT)).resolves.toEqual({
      athleteId: ATHLETE,
      periodizationId: PERIODIZATION,
    });
  });

  it("acepta los embeds como ARRAY (PostgREST los devuelve de las dos formas)", async () => {
    const fx = makeFixture({
      anchorRow: {
        id: ASSIGNMENT,
        microcycles: [
          {
            mesocycles: [
              {
                periodization_id: PERIODIZATION,
                periodizations: [{ athlete_id: ATHLETE }],
              },
            ],
          },
        ],
      },
    });
    await expect(resolveAssignmentAnchor(makeSupabase(fx), ASSIGNMENT)).resolves.toEqual({
      athleteId: ATHLETE,
      periodizationId: PERIODIZATION,
    });
  });

  it("asignación que la RLS no deja ver → null", async () => {
    const fx = makeFixture({ anchorRow: null });
    await expect(
      resolveAssignmentAnchor(makeSupabase(fx), ASSIGNMENT),
    ).resolves.toBeNull();
  });
});

describe("insertMessageAsCoach", () => {
  it("escribe el athlete_id RESUELTO y sender_role='coach' (el cliente no elige ninguno)", async () => {
    const fx = makeFixture();
    const res = await insertMessageAsCoach(makeSupabase(fx), {
      assignmentId: ASSIGNMENT,
      senderUserId: COACH_USER,
      body: "  Normal, venías de la tirada larga.  ",
    });

    expect(res).toEqual({
      ok: true,
      messageId: "new-msg",
      periodizationId: PERIODIZATION,
      athleteId: ATHLETE,
    });
    expect(fx.inserts).toHaveLength(1);
    expect(fx.inserts[0]).toEqual({
      athlete_id: ATHLETE, // resuelto, NUNCA recibido
      assignment_id: ASSIGNMENT,
      sender_user_id: COACH_USER,
      sender_role: "coach",
      body: "Normal, venías de la tirada larga.", // recortado como btrim
    });
  });

  it("nunca escribe el atleta equivocado: si la asignación es de otro plan, el canal es el de ESE atleta", async () => {
    const fx = makeFixture({
      anchorRow: {
        id: ASSIGNMENT,
        microcycles: {
          mesocycles: {
            periodization_id: PERIODIZATION,
            periodizations: { athlete_id: OTHER_ATHLETE },
          },
        },
      },
    });
    await insertMessageAsCoach(makeSupabase(fx), {
      assignmentId: ASSIGNMENT,
      senderUserId: COACH_USER,
      body: "hola",
    });
    expect((fx.inserts[0] as { athlete_id: string }).athlete_id).toBe(OTHER_ATHLETE);
  });

  it("asignación no visible → error legible y CERO inserts", async () => {
    const fx = makeFixture({ anchorRow: null });
    const res = await insertMessageAsCoach(makeSupabase(fx), {
      assignmentId: ASSIGNMENT,
      senderUserId: COACH_USER,
      body: "hola",
    });
    expect(res).toEqual({ ok: false, error: "No hemos encontrado esa sesión." });
    expect(fx.inserts).toHaveLength(0);
  });

  it("DEPLOY-GATED: tabla ausente → ok:false con el mensaje de feature no disponible", async () => {
    const fx = makeFixture({ insertError: MISSING_TABLE });
    const res = await insertMessageAsCoach(makeSupabase(fx), {
      assignmentId: ASSIGNMENT,
      senderUserId: COACH_USER,
      body: "hola",
    });
    expect(res).toEqual({ ok: false, error: MESSAGES_UNAVAILABLE_MESSAGE });
  });
});

describe("markThreadReadAsCoach", () => {
  it("solo toca filas del ATLETA que siguen sin leer, del hilo de esa asignación", async () => {
    const fx = makeFixture({ updatedRows: [{ id: "m1" }, { id: "m2" }] });
    const res = await markThreadReadAsCoach(makeSupabase(fx), {
      assignmentId: ASSIGNMENT,
    });

    expect(res).toEqual({ ok: true, marked: 2, periodizationId: PERIODIZATION });
    expect(fx.filters).toEqual([
      { op: "eq", col: "athlete_id", val: ATHLETE },
      { op: "eq", col: "assignment_id", val: ASSIGNMENT },
      { op: "eq", col: "sender_role", val: "athlete" }, // jamás las propias
      { op: "is", col: "read_at", val: null },
    ]);
    expect(fx.updates).toHaveLength(1);
    expect(Object.keys(fx.updates[0] as object)).toEqual(["read_at"]); // solo read_at
  });

  it("idempotente: sin no-leídos devuelve marked 0", async () => {
    const fx = makeFixture({ updatedRows: [] });
    const res = await markThreadReadAsCoach(makeSupabase(fx), {
      assignmentId: ASSIGNMENT,
    });
    expect(res).toEqual({ ok: true, marked: 0, periodizationId: PERIODIZATION });
  });

  it("DEPLOY-GATED: tabla ausente → ok:false sin lanzar", async () => {
    const fx = makeFixture({ updateError: MISSING_TABLE });
    const res = await markThreadReadAsCoach(makeSupabase(fx), {
      assignmentId: ASSIGNMENT,
    });
    expect(res).toEqual({ ok: false, error: MESSAGES_UNAVAILABLE_MESSAGE });
  });
});

describe("adjuntos", () => {
  const ATTACHMENT = {
    path: `${ATHLETE}/33333333-3333-4333-8333-333333333333.jpg`,
    kind: "image" as const,
    mime: "image/jpeg",
    bytes: 4321,
    durationS: null,
  };

  it("el canal guarda las columnas attachment_* y admite body vacío", async () => {
    const fx = makeFixture();
    const res = await insertMessageToChannel(makeSupabase(fx), {
      athleteId: ATHLETE,
      assignmentId: null,
      senderUserId: COACH_USER,
      body: "  ",
      attachment: ATTACHMENT,
    });
    expect(res).toEqual({ ok: true, messageId: "new-msg", periodizationId: null, athleteId: ATHLETE });
    expect(fx.inserts[0]).toMatchObject({
      body: "",
      attachment_path: ATTACHMENT.path,
      attachment_kind: "image",
      attachment_mime: "image/jpeg",
      attachment_bytes: 4321,
      attachment_duration_s: null,
    });
  });

  it("sin adjunto NO escribe ninguna columna attachment_* (no depende de la migración)", async () => {
    const fx = makeFixture();
    await insertMessageToChannel(makeSupabase(fx), {
      athleteId: ATHLETE,
      assignmentId: null,
      senderUserId: COACH_USER,
      body: "hola",
    });
    expect(Object.keys(fx.inserts[0] as object).some((k) => k.startsWith("attachment_"))).toBe(false);
  });

  it("el hilo de una sesión también lleva el adjunto y devuelve el atleta resuelto", async () => {
    const fx = makeFixture();
    const res = await insertMessageAsCoach(makeSupabase(fx), {
      assignmentId: ASSIGNMENT,
      senderUserId: COACH_USER,
      body: "",
      attachment: ATTACHMENT,
    });
    expect(res).toMatchObject({ ok: true, athleteId: ATHLETE });
    expect(fx.inserts[0]).toMatchObject({ attachment_path: ATTACHMENT.path });
  });
});
