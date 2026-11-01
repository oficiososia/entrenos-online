import { describe, expect, it } from "vitest";

import {
  buildChatPushPayload,
  CHAT_PUSH_TAG,
  CHAT_PUSH_URL,
  COACH_NAME_FALLBACK,
  PUSH_BODY_MAX,
  truncateForPush,
} from "@/lib/push/payload";

describe("truncateForPush", () => {
  it("deja intacto un texto corto y colapsa los saltos de línea", () => {
    expect(truncateForPush("Hola\n\n  qué tal")).toBe("Hola qué tal");
  });

  it("recorta a PUSH_BODY_MAX con «…»", () => {
    const out = truncateForPush("a".repeat(500));
    expect(Array.from(out)).toHaveLength(PUSH_BODY_MAX);
    expect(out.endsWith("…")).toBe(true);
  });

  it("no parte un emoji por la mitad", () => {
    const out = truncateForPush("😀".repeat(300));
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(Array.from(out)).toHaveLength(PUSH_BODY_MAX);
  });
});

describe("buildChatPushPayload", () => {
  it("lleva el contrato { title, body, url, tag } con el texto del mensaje", () => {
    expect(
      buildChatPushPayload({ coachName: "Borja", body: "Mañana descansas", attachmentKind: null }),
    ).toEqual({
      title: "Borja",
      body: "Mañana descansas",
      url: CHAT_PUSH_URL,
      tag: CHAT_PUSH_TAG,
    });
    expect(CHAT_PUSH_URL).toBe("/coach");
    expect(CHAT_PUSH_TAG).toBe("chat");
  });

  it("sin nombre legible, «Tu entrenador»", () => {
    expect(buildChatPushPayload({ coachName: null, body: "x", attachmentKind: null }).title).toBe(
      COACH_NAME_FALLBACK,
    );
    expect(buildChatPushPayload({ coachName: "   ", body: "x", attachmentKind: null }).title).toBe(
      "Tu entrenador",
    );
  });

  it("adjunto sin texto → «📷 Foto» / «🎤 Audio»", () => {
    expect(buildChatPushPayload({ coachName: "B", body: "", attachmentKind: "image" }).body).toBe(
      "📷 Foto",
    );
    expect(buildChatPushPayload({ coachName: "B", body: "  ", attachmentKind: "audio" }).body).toBe(
      "🎤 Audio",
    );
  });

  it("adjunto CON texto → el texto", () => {
    expect(
      buildChatPushPayload({ coachName: "B", body: "Mira esta técnica", attachmentKind: "image" })
        .body,
    ).toBe("Mira esta técnica");
  });
});
