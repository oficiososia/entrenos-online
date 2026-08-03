/**
 * Tests de la lógica PURA del canal coach<->atleta (lib/messages/types.ts +
 * schemas.ts).
 *
 * Lo que se fija aquí es el contrato semántico de los BADGES, que es donde el
 * diseño se puede romper en silencio: "sin leer" se cuenta SIEMPRE contra el
 * rol contrario (nadie tiene mensajes propios sin leer), y el mapa por
 * asignación descarta los mensajes sin ancla. Sin mocks: ni BD ni React.
 */

import { describe, it, expect } from "vitest";

import {
  MESSAGE_BODY_MAX,
  authorLabel,
  countUnreadFor,
  groupUnreadByAssignment,
  isSendableBody,
  isSenderRole,
  normalizeMessageBody,
  oppositeRole,
  sortThread,
  totalUnread,
  type CoachAthleteMessage,
} from "./types";
import { coachMessageCreateSchema, messageBodySchema } from "./schemas";

const ATHLETE = "11111111-1111-4111-8111-111111111111";
const ASSIGNMENT = "22222222-2222-4222-8222-222222222222";

function msg(over: Partial<CoachAthleteMessage> = {}): CoachAthleteMessage {
  return {
    id: "m1",
    athlete_id: ATHLETE,
    assignment_id: ASSIGNMENT,
    sender_user_id: "u1",
    sender_role: "athlete",
    body: "hola",
    created_at: "2026-08-01T10:00:00.000Z",
    read_at: null,
    ...over,
  };
}

describe("oppositeRole", () => {
  it("el destinatario es siempre la otra parte", () => {
    expect(oppositeRole("coach")).toBe("athlete");
    expect(oppositeRole("athlete")).toBe("coach");
  });
});

describe("countUnreadFor", () => {
  it("cuenta SOLO las filas de la otra parte sin read_at", () => {
    const thread = [
      msg({ id: "a", sender_role: "athlete", read_at: null }),
      msg({ id: "b", sender_role: "athlete", read_at: "2026-08-01T12:00:00Z" }),
      msg({ id: "c", sender_role: "coach", read_at: null }),
    ];
    // El coach ve 1 sin leer (la del atleta que sigue con read_at NULL).
    expect(countUnreadFor(thread, "coach")).toBe(1);
    // El atleta ve 1 sin leer (la del coach).
    expect(countUnreadFor(thread, "athlete")).toBe(1);
  });

  it("nadie tiene mensajes PROPIOS sin leer", () => {
    const thread = [
      msg({ id: "a", sender_role: "coach", read_at: null }),
      msg({ id: "b", sender_role: "coach", read_at: null }),
    ];
    expect(countUnreadFor(thread, "coach")).toBe(0);
    expect(countUnreadFor(thread, "athlete")).toBe(2);
  });

  it("hilo vacío = 0", () => {
    expect(countUnreadFor([], "coach")).toBe(0);
  });
});

describe("groupUnreadByAssignment", () => {
  it("agrupa por ancla", () => {
    const map = groupUnreadByAssignment([
      { assignment_id: "a1" },
      { assignment_id: "a1" },
      { assignment_id: "a2" },
    ]);
    expect(map).toEqual({ a1: 2, a2: 1 });
    expect(totalUnread(map)).toBe(3);
  });

  it("descarta los mensajes SIN ancla (sueltos de F2 o asignación borrada)", () => {
    // ON DELETE SET NULL: un mensaje puede quedarse sin ancla sin dejar de
    // existir — pero el punto ámbar vive en tarjetas del calendario, que solo
    // existen para asignaciones vivas.
    const map = groupUnreadByAssignment([
      { assignment_id: null },
      { assignment_id: "a1" },
      { assignment_id: null },
    ]);
    expect(map).toEqual({ a1: 1 });
  });

  it("sin filas = mapa vacío", () => {
    expect(groupUnreadByAssignment([])).toEqual({});
    expect(totalUnread({})).toBe(0);
  });
});

describe("normalizeMessageBody / isSendableBody", () => {
  it("recorta igual que btrim en la RPC", () => {
    expect(normalizeMessageBody("  hola  ")).toBe("hola");
  });

  it("un cuerpo de solo espacios NO es enviable", () => {
    expect(isSendableBody("   ")).toBe(false);
    expect(isSendableBody("")).toBe(false);
  });

  it("el tope se mide sobre el texto YA recortado (mismo criterio que el CHECK)", () => {
    const justo = "x".repeat(MESSAGE_BODY_MAX);
    expect(isSendableBody(`  ${justo}  `)).toBe(true);
    expect(isSendableBody("x".repeat(MESSAGE_BODY_MAX + 1))).toBe(false);
  });
});

describe("isSenderRole", () => {
  it("solo acepta los dos roles del CHECK", () => {
    expect(isSenderRole("coach")).toBe(true);
    expect(isSenderRole("athlete")).toBe(true);
    expect(isSenderRole("admin")).toBe(false);
    expect(isSenderRole(null)).toBe(false);
  });
});

describe("authorLabel", () => {
  it("lo propio es 'Tú' desde los dos lados", () => {
    expect(authorLabel("coach", "coach")).toBe("Tú");
    expect(authorLabel("athlete", "athlete")).toBe("Tú");
  });

  it("lo ajeno se nombra por su papel", () => {
    expect(authorLabel("athlete", "coach")).toBe("El atleta");
    expect(authorLabel("coach", "athlete")).toBe("Tu entrenador");
  });
});

describe("sortThread", () => {
  it("ordena cronológicamente sin mutar la entrada", () => {
    const input = [
      msg({ id: "b", created_at: "2026-08-02T10:00:00.000Z" }),
      msg({ id: "a", created_at: "2026-08-01T10:00:00.000Z" }),
    ];
    const out = sortThread(input);
    expect(out.map((m) => m.id)).toEqual(["a", "b"]);
    expect(input.map((m) => m.id)).toEqual(["b", "a"]);
  });
});

describe("schemas", () => {
  it("acepta un alta con ancla", () => {
    const parsed = coachMessageCreateSchema.safeParse({
      athlete_id: ATHLETE,
      assignment_id: ASSIGNMENT,
      body: "  Normal, venías de la tirada larga.  ",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.body).toBe("Normal, venías de la tirada larga.");
    }
  });

  it("acepta ancla NULL en el SCHEMA (el modelo soporta F2; quien lo rechaza en F0 es la RPC)", () => {
    const parsed = coachMessageCreateSchema.safeParse({
      athlete_id: ATHLETE,
      assignment_id: null,
      body: "esta semana viajo",
    });
    expect(parsed.success).toBe(true);
  });

  it("rechaza cuerpo vacío, solo-espacios y por encima del tope de la BD", () => {
    expect(messageBodySchema.safeParse("").success).toBe(false);
    expect(messageBodySchema.safeParse("    ").success).toBe(false);
    expect(messageBodySchema.safeParse("x".repeat(MESSAGE_BODY_MAX + 1)).success).toBe(
      false,
    );
    expect(messageBodySchema.safeParse("x".repeat(MESSAGE_BODY_MAX)).success).toBe(true);
  });

  it("rechaza ids que no son uuid", () => {
    expect(
      coachMessageCreateSchema.safeParse({
        athlete_id: "no-soy-uuid",
        assignment_id: ASSIGNMENT,
        body: "hola",
      }).success,
    ).toBe(false);
  });
});
