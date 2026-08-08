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
  buildInbox,
  countUnreadFor,
  groupUnreadByAssignment,
  isSendableBody,
  isSenderRole,
  normalizeMessageBody,
  oppositeRole,
  previewBody,
  sortThread,
  totalInboxUnread,
  totalUnread,
  upsertMessage,
  type CoachAthleteMessage,
  type InboxSummaryRow,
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
    broadcast_id: null,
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

/* ========================================================================== */
/* Bandeja y realtime                                                          */
/* ========================================================================== */

describe("upsertMessage", () => {
  it("añade un mensaje nuevo en su sitio cronológico", () => {
    const a = msg({ id: "a", created_at: "2026-08-01T10:00:00.000Z" });
    const c = msg({ id: "c", created_at: "2026-08-01T12:00:00.000Z" });
    const b = msg({ id: "b", created_at: "2026-08-01T11:00:00.000Z" });

    expect(upsertMessage([a, c], b).map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("NO duplica cuando la misma fila llega dos veces", () => {
    // El caso real: el refresco optimista tras enviar y el evento de realtime
    // traen la misma fila. Sin dedupe por id, el coach ve su mensaje dos veces.
    const a = msg({ id: "a" });
    expect(upsertMessage([a], { ...a }).length).toBe(1);
  });

  it("la versión que llega PISA a la vieja (un UPDATE de read_at no se ignora)", () => {
    const sinLeer = msg({ id: "a", read_at: null });
    const leido = msg({ id: "a", read_at: "2026-08-02T09:00:00.000Z" });
    expect(upsertMessage([sinLeer], leido)[0].read_at).toBe("2026-08-02T09:00:00.000Z");
  });

  it("no muta el array de entrada", () => {
    const original = [msg({ id: "a" })];
    upsertMessage(original, msg({ id: "b" }));
    expect(original).toHaveLength(1);
  });
});

describe("buildInbox", () => {
  const roster = [
    { id: "at-1", name: "Ana", hasAccount: true },
    { id: "at-2", name: "Bruno", hasAccount: false },
    { id: "at-3", name: "Carla", hasAccount: true },
  ];

  function row(over: Partial<InboxSummaryRow> & { athlete_id: string }): InboxSummaryRow {
    return {
      last_body: "hola",
      last_at: "2026-08-01T10:00:00.000Z",
      last_sender_role: "athlete",
      last_assignment_id: null,
      last_broadcast_id: null,
      unread_count: 0,
      total_count: 1,
      ...over,
    };
  }

  it("incluye a los atletas SIN conversación — si no, no habría cómo empezarla", () => {
    const inbox = buildInbox([], roster);
    expect(inbox).toHaveLength(3);
    expect(inbox.every((e) => e.totalCount === 0)).toBe(true);
  });

  it("los no-leídos suben a lo más alto, por encima de la recencia", () => {
    const inbox = buildInbox(
      [
        row({ athlete_id: "at-3", last_at: "2026-08-05T10:00:00.000Z" }),
        row({ athlete_id: "at-1", last_at: "2026-08-02T10:00:00.000Z", unread_count: 2 }),
      ],
      roster,
    );
    expect(inbox[0].athleteId).toBe("at-1");
  });

  it("a igualdad de no-leídos ordena por recencia", () => {
    const inbox = buildInbox(
      [
        row({ athlete_id: "at-1", last_at: "2026-08-02T10:00:00.000Z" }),
        row({ athlete_id: "at-3", last_at: "2026-08-05T10:00:00.000Z" }),
      ],
      roster,
    );
    expect(inbox.map((e) => e.athleteId)).toEqual(["at-3", "at-1", "at-2"]);
  });

  it("los que nunca han hablado van al final, por nombre", () => {
    const inbox = buildInbox([row({ athlete_id: "at-3" })], roster);
    expect(inbox.map((e) => e.athleteName)).toEqual(["Carla", "Ana", "Bruno"]);
  });

  it("descarta resúmenes de atletas que ya no están en el roster", () => {
    // Atleta archivado o reasignado: pintar su fila daría una conversación
    // sin nombre y un clic a ninguna parte.
    const inbox = buildInbox([row({ athlete_id: "fantasma", unread_count: 9 })], roster);
    expect(inbox.some((e) => e.athleteId === "fantasma")).toBe(false);
  });

  it("marca a quien no tiene cuenta — el mensaje se escribe pero nadie lo lee", () => {
    const inbox = buildInbox([], roster);
    expect(inbox.find((e) => e.athleteId === "at-2")?.hasAccount).toBe(false);
  });

  it("totalInboxUnread suma toda la bandeja", () => {
    const inbox = buildInbox(
      [
        row({ athlete_id: "at-1", unread_count: 2 }),
        row({ athlete_id: "at-3", unread_count: 3 }),
      ],
      roster,
    );
    expect(totalInboxUnread(inbox)).toBe(5);
  });
});

describe("previewBody", () => {
  it("deja intacto lo que cabe", () => {
    expect(previewBody("corto")).toBe("corto");
  });

  it("colapsa saltos de línea para no romper la altura de la fila", () => {
    expect(previewBody("dos\n\nlineas")).toBe("dos lineas");
  });

  it("recorta por palabra y marca el corte", () => {
    const out = previewBody("palabra ".repeat(40), 20);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(21);
    expect(out).not.toContain("palab…");
  });
});
