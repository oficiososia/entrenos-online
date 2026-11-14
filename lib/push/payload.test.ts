import { describe, expect, it } from "vitest";

import {
  buildChatPushPayload,
  buildComentarioPushPayload,
  buildInsigniaPushPayload,
  buildGrupoChatPushPayload,
  CHAT_PUSH_TAG,
  CHAT_PUSH_URL,
  COACH_NAME_FALLBACK,
  GRUPO_NOMBRE_FALLBACK,
  PUSH_BODY_MAX,
  truncateForPush,
} from "@/lib/push/payload";

describe("buildGrupoChatPushPayload", () => {
  it("título = el grupo, cuerpo = «Autor: texto», url /grupo/chat, tag grupo-chat", () => {
    expect(
      buildGrupoChatPushPayload({ grupoNombre: " Tritones ", autorNombre: "Ana G.", cuerpo: "Quedada\nel sábado", conFoto: false, esSistema: false }),
    ).toEqual({ title: "Tritones", body: "Ana G.: Quedada el sábado", url: "/grupo/chat", tag: "grupo-chat" });
    expect(
      Array.from(buildGrupoChatPushPayload({ grupoNombre: "G", autorNombre: "A", cuerpo: "a".repeat(500), conFoto: false, esSistema: false }).body),
    ).toHaveLength(PUSH_BODY_MAX);
  });

  it("aviso del sistema: su texto sin autor; solo foto → «📷 Foto»; sin nombre → «Tu grupo»", () => {
    expect(
      buildGrupoChatPushPayload({ grupoNombre: "G", autorNombre: null, cuerpo: "Mañana: Piscina 7:00", conFoto: false, esSistema: true }).body,
    ).toBe("Mañana: Piscina 7:00");
    const p = buildGrupoChatPushPayload({ grupoNombre: null, autorNombre: "Borja", cuerpo: "  ", conFoto: true, esSistema: false });
    expect(p.title).toBe(GRUPO_NOMBRE_FALLBACK);
    expect(p.body).toBe("Borja: 📷 Foto");
  });
});

describe("nombre crudo del entrenador (usuario o email)", () => {
  it.each(["miguelbenito2003", "ana@club.es"])("el aviso del chat 1-a-1 con «%s» sale como «Tu entrenador»", (crudo) => {
    expect(buildChatPushPayload({ coachName: crudo, body: "x", attachmentKind: null }).title).toBe(COACH_NAME_FALLBACK);
  });
  it.each(["miguelbenito2003", "ana@club.es"])("el comentario del entrenador «%s» sale como «Tu entrenador»", (crudo) => {
    expect(buildComentarioPushPayload({ autor: crudo, tituloItem: "Series", cuerpo: "bien" }).title).toBe(COACH_NAME_FALLBACK);
  });
});

describe("buildComentarioPushPayload", () => {
  it("«Comentó tu <título>: <texto>», url /grupo, tag grupo-comentario", () => {
    expect(buildComentarioPushPayload({ autor: "Borja", tituloItem: "Series 6x400", cuerpo: "¡Muy bien\nhoy!" })).toEqual({
      title: "Borja",
      body: "Comentó tu Series 6x400: ¡Muy bien hoy!",
      url: "/grupo",
      tag: "grupo-comentario",
    });
  });

  it("sin título, «entreno»; sin autor, «Tu entrenador»; el texto se trunca a 140", () => {
    const p = buildComentarioPushPayload({ autor: null, tituloItem: "  ", cuerpo: "a".repeat(500) });
    expect(p.title).toBe(COACH_NAME_FALLBACK);
    expect(p.body.startsWith("Comentó tu entreno: ")).toBe(true);
    expect(Array.from(p.body.slice("Comentó tu entreno: ".length))).toHaveLength(PUSH_BODY_MAX);
  });
});

describe("buildInsigniaPushPayload", () => {
  it("una: «Nueva insignia»; varias: «N insignias nuevas» con sus nombres", () => {
    expect(buildInsigniaPushPayload(["8 semanas seguidas"])).toEqual({
      title: "Nueva insignia",
      body: "8 semanas seguidas",
      url: "/grupo",
      tag: "grupo-insignia",
    });
    const p = buildInsigniaPushPayload(["Semana cumplida", "Mes récord"]);
    expect(p.title).toBe("2 insignias nuevas");
    expect(p.body).toBe("Semana cumplida · Mes récord");
  });
});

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
