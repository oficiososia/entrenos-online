/**
 * Tests de las respuestas rápidas.
 *
 * Lo que se protege aquí es el CRITERIO, no los textos: qué feedback se lee
 * como "le costó", qué se lee como "le sobró", y —lo más importante— que "no
 * reportó nada" NO se confunda con "reportó normal". Sugerir "bien hecho, ¿cómo
 * llegaste al final?" sobre una sesión de la que el atleta no dijo nada es
 * fingir una lectura que no existe.
 */

import { describe, it, expect } from "vitest";

import {
  QUICK_REPLY_THRESHOLDS,
  quickRepliesFor,
  quickReplyHeading,
  readFeedbackTone,
  type FeedbackSignal,
} from "./quick-replies";

function signal(over: Partial<FeedbackSignal> = {}): FeedbackSignal {
  return { rpe: null, feeling: null, note: null, ...over };
}

describe("readFeedbackTone", () => {
  it("sin ninguna señal devuelve 'none' — no hay nada que leer", () => {
    expect(readFeedbackTone(signal())).toBe("none");
  });

  it("RPE en el umbral de dureza ya cuenta como 'hard'", () => {
    expect(readFeedbackTone(signal({ rpe: QUICK_REPLY_THRESHOLDS.hardRpe }))).toBe(
      "hard",
    );
  });

  it("RPE en el umbral de facilidad ya cuenta como 'easy'", () => {
    expect(readFeedbackTone(signal({ rpe: QUICK_REPLY_THRESHOLDS.easyRpe }))).toBe(
      "easy",
    );
  });

  it("RPE 0 es una señal legítima, no un hueco", () => {
    // `rpe: 0` es falsy: si el código usara `!signal.rpe` lo trataría como
    // "sin dato" y perdería el caso del atleta que reporta el mínimo.
    expect(readFeedbackTone(signal({ rpe: 0 }))).toBe("easy");
  });

  it("una sensación mala basta para 'hard' aunque no haya RPE", () => {
    expect(readFeedbackTone(signal({ feeling: "very_bad" }))).toBe("hard");
  });

  it("el RPE manda sobre la sensación cuando discrepan", () => {
    // Acabó contento pero con RPE 9: lo que gobierna la respuesta es la carga
    // percibida, que tiene escala documentada — la sensación es un emoji.
    expect(readFeedbackTone(signal({ rpe: 9, feeling: "very_good" }))).toBe("hard");
  });

  it("una sensación buena NO convierte en 'easy' una sesión de RPE medio", () => {
    // Terminar bien una sesión bien dosificada es lo NORMAL. "easy" significa
    // que sobró, y eso solo lo dice el RPE.
    expect(readFeedbackTone(signal({ rpe: 6, feeling: "good" }))).toBe("neutral");
  });

  it("una nota libre sin RPE ni sensación es señal suficiente para responder", () => {
    expect(readFeedbackTone(signal({ note: "me dolió el gemelo" }))).toBe("neutral");
  });
});

describe("quickRepliesFor", () => {
  it("no ofrece nada cuando no hay feedback", () => {
    expect(quickRepliesFor(signal())).toEqual([]);
  });

  it("ofrece varias opciones ante una sesión dura", () => {
    const replies = quickRepliesFor(signal({ rpe: 9 }));
    expect(replies.length).toBeGreaterThan(1);
    expect(new Set(replies).size).toBe(replies.length);
  });

  it("las sugerencias de dureza y de facilidad son distintas", () => {
    const hard = quickRepliesFor(signal({ rpe: 9 }));
    const easy = quickRepliesFor(signal({ rpe: 2 }));
    expect(hard).not.toEqual(easy);
  });

  it("devuelve copias: mutar el resultado no contamina la siguiente llamada", () => {
    const first = quickRepliesFor(signal({ rpe: 9 }));
    first.push("texto inyectado");
    expect(quickRepliesFor(signal({ rpe: 9 }))).not.toContain("texto inyectado");
  });

  it("ninguna sugerencia pasa el tope del cuerpo de la BD", () => {
    for (const rpe of [0, 2, 5, 9, 10]) {
      for (const reply of quickRepliesFor(signal({ rpe }))) {
        expect(reply.length).toBeGreaterThan(0);
        expect(reply.length).toBeLessThanOrEqual(2000);
      }
    }
  });
});

describe("quickReplyHeading", () => {
  it("sin señal no hay rótulo (la UI no pinta la fila)", () => {
    expect(quickReplyHeading("none")).toBeNull();
  });

  it("cada tono con señal tiene rótulo", () => {
    expect(quickReplyHeading("hard")).toBeTruthy();
    expect(quickReplyHeading("easy")).toBeTruthy();
    expect(quickReplyHeading("neutral")).toBeTruthy();
  });
});
