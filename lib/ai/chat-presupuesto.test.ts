import { describe, it, expect } from "vitest";

import {
  CHAT_MAX_PASOS,
  CHAT_MAX_TOKENS_POR_PASO,
  CHAT_PRESUPUESTO_SALIDA_TOKENS,
  CHAT_PRESUPUESTO_TIEMPO_MS,
  avisoDeCorte,
  contenidoAGuardar,
  motivoDeCorte,
  presupuestoDeSalidaAgotado,
  tokensDeSalidaAcumulados,
  type MotivoDeCorte,
} from "./chat-presupuesto";

/**
 * Cifras MEDIDAS sobre `ai_usage` el 2026-09-15 (las 44 llamadas
 * `task='chat'`, 2026-05-26 → 2026-08-29). Son la procedencia de los topes:
 * si alguien los recalibra fuera de estos márgenes, los tests de doctrina de
 * abajo lo cazan y le obligan a mirar el dato otra vez.
 */
const CHAT_MAXIMO_LEGITIMO_TOKENS = 1_912;
const CHAT_P95_TOKENS = 1_875;
const CHAT_PATOLOGICO_TOKENS = 128_000;
const CHAT_MAXIMO_LEGITIMO_SEG = 206.4;
/** `maxDuration` que declara `app/api/chat/route.ts`. */
const MAX_DURATION_RUTA_MS = 300_000;

describe("tokensDeSalidaAcumulados", () => {
  it("devuelve 0 sin pasos (y no rompe)", () => {
    expect(tokensDeSalidaAcumulados([])).toBe(0);
  });

  it("suma los tokens de salida de todos los pasos", () => {
    expect(
      tokensDeSalidaAcumulados([
        { usage: { outputTokens: 400 } },
        { usage: { outputTokens: 1_200 } },
      ]),
    ).toBe(1_600);
  });

  it("ignora pasos sin uso medido en vez de contarlos como 0 roto", () => {
    expect(
      tokensDeSalidaAcumulados([
        { usage: { outputTokens: 500 } },
        { usage: null },
        {},
        { usage: { outputTokens: null } },
        { usage: { outputTokens: Number.NaN } },
        { usage: { outputTokens: -10 } },
      ]),
    ).toBe(500);
  });
});

describe("presupuestoDeSalidaAgotado", () => {
  const parar = presupuestoDeSalidaAgotado(1_000);

  /**
   * `StopCondition` recibe `StepResult[]` completos (con todo el desglose de
   * `LanguageModelUsage`). Para el presupuesto solo cuentan los tokens de
   * salida, así que el doble se queda en eso y se afirma el tipo.
   */
  type PasosDeParada = Parameters<typeof parar>[0];
  const pasos = (...salidas: number[]) =>
    ({
      steps: salidas.map((outputTokens) => ({ usage: { outputTokens } })),
    }) as unknown as PasosDeParada;

  it("deja seguir por debajo del tope", async () => {
    expect(await parar(pasos(999))).toBe(false);
  });

  it("para justo AL llegar al tope", async () => {
    expect(await parar(pasos(1_000))).toBe(true);
  });

  it("para cuando la suma de varios pasos lo agota", async () => {
    expect(await parar(pasos(600, 600))).toBe(true);
  });

  it("no para en un turno recién empezado", async () => {
    expect(await parar(pasos())).toBe(false);
  });
});

describe("motivoDeCorte", () => {
  it("un turno normal es 'completo'", () => {
    expect(motivoDeCorte({ finishReason: "stop", tokensDeSalida: 400 })).toBe(
      "completo",
    );
  });

  it("finishReason 'length' es el tope de paso (respuesta truncada)", () => {
    expect(motivoDeCorte({ finishReason: "length", tokensDeSalida: 4_000 })).toBe(
      "tope_de_paso",
    );
  });

  it("parada limpia con el presupuesto agotado es 'presupuesto_del_turno'", () => {
    expect(
      motivoDeCorte({
        finishReason: "stop",
        tokensDeSalida: CHAT_PRESUPUESTO_SALIDA_TOKENS,
      }),
    ).toBe("presupuesto_del_turno");
  });

  it("el tiempo manda sobre todo lo demás", () => {
    expect(
      motivoDeCorte({
        finishReason: "length",
        tokensDeSalida: 999_999,
        abortado: true,
        agotoElTiempo: true,
      }),
    ).toBe("tiempo");
  });

  it("el abort del entrenador manda sobre el finishReason", () => {
    expect(
      motivoDeCorte({ finishReason: "length", tokensDeSalida: 10, abortado: true }),
    ).toBe("cancelado");
  });
});

describe("contenidoAGuardar", () => {
  const motivos: MotivoDeCorte[] = [
    "completo",
    "tope_de_paso",
    "presupuesto_del_turno",
    "tiempo",
    "cancelado",
    "error",
  ];

  // LA lección del 27-ago: dos mensajes de CERO caracteres tras 25 y 46
  // minutos. Pase lo que pase, en el historial queda algo legible.
  it.each(motivos)("nunca guarda un mensaje vacío (motivo %s)", (motivo) => {
    expect(contenidoAGuardar("", motivo).trim().length).toBeGreaterThan(0);
    expect(contenidoAGuardar("   \n  ", motivo).trim().length).toBeGreaterThan(0);
  });

  it("un turno completo con texto se guarda tal cual, sin coletillas", () => {
    expect(contenidoAGuardar("Aquí tienes la columna.", "completo")).toBe(
      "Aquí tienes la columna.",
    );
  });

  it("si se cortó, el aviso se añade DETRÁS del texto que sí llegó", () => {
    const guardado = contenidoAGuardar("Primera parte.", "tope_de_paso");
    expect(guardado.startsWith("Primera parte.")).toBe(true);
    expect(guardado).toContain(avisoDeCorte("tope_de_paso"));
  });

  it("sin texto y con corte, se guarda el aviso", () => {
    expect(contenidoAGuardar("", "tiempo")).toBe(avisoDeCorte("tiempo"));
  });
  // Los tres «error del modelo» de la biblioteca (21-sep) están guardados DOS
  // veces: el aviso ya venía dentro del texto del turno (se escribe en vivo
  // como parte de texto) y se volvía a añadir al guardar.
  it.each(motivos.filter((m) => m !== "completo"))(
    "el aviso que llegó en vivo no se guarda dos veces (motivo %s)",
    (motivo) => {
      const aviso = avisoDeCorte(motivo)!;
      const guardado = contenidoAGuardar(`Algo.

${aviso}`, motivo);
      expect(guardado.split(aviso).length - 1).toBe(1);
      expect(contenidoAGuardar(`

${aviso}`, motivo)).toBe(aviso);
    },
  );

  it("con el fallo ya traducido, se guarda ESO y no el genérico «error del modelo»", () => {
    const sinSaldo = "La inteligencia artificial se ha quedado sin saldo.";
    const generico = avisoDeCorte("error")!;
    const guardado = contenidoAGuardar(`

${generico}`, "error", sinSaldo);
    expect(guardado).toBe(sinSaldo);
  });
});

describe("avisoDeCorte", () => {
  it("un turno completo no lleva aviso", () => {
    expect(avisoDeCorte("completo")).toBeNull();
  });

  it("todos los cortes tutean al entrenador y no hablan en tercera persona", () => {
    const cortes: MotivoDeCorte[] = [
      "tope_de_paso",
      "presupuesto_del_turno",
      "tiempo",
      "cancelado",
      "error",
    ];
    for (const motivo of cortes) {
      const aviso = avisoDeCorte(motivo);
      expect(aviso).not.toBeNull();
      expect(aviso!.length).toBeGreaterThan(20);
      // La pantalla le habla de TÚ: nada de "el usuario" / "el entrenador".
      expect(aviso!.toLowerCase()).not.toContain("el usuario");
      expect(aviso!.toLowerCase()).not.toContain("el entrenador");
    }
  });
});

/**
 * Tests de DOCTRINA. No prueban código: prueban que los números siguen
 * encajando con lo medido. Si el entrenador los recalibra, estos tests le
 * dicen exactamente contra qué dato está chocando.
 */
describe("los topes contra lo medido en ai_usage", () => {
  it("el tope de paso deja pasar la respuesta legítima más larga de la historia", () => {
    expect(CHAT_MAX_TOKENS_POR_PASO).toBeGreaterThan(CHAT_MAXIMO_LEGITIMO_TOKENS);
    expect(CHAT_MAX_TOKENS_POR_PASO).toBeGreaterThan(CHAT_P95_TOKENS);
  });

  it("el tope de paso corta de verdad el caso patológico del 27-ago", () => {
    expect(CHAT_MAX_TOKENS_POR_PASO).toBeLessThan(CHAT_PATOLOGICO_TOKENS);
  });

  it("el presupuesto del turno es mayor que el tope de un paso (si no, sobraría uno)", () => {
    expect(CHAT_PRESUPUESTO_SALIDA_TOKENS).toBeGreaterThan(
      CHAT_MAX_TOKENS_POR_PASO,
    );
  });

  it("el peor caso del turno cuesta menos de 20 céntimos (el 27-ago costó $1,29)", () => {
    const COSTE_SALIDA_POR_M_USD = 10; // openai/gpt-5, lib/ai/pricing.ts
    // El presupuesto se mira ENTRE pasos: el peor caso es el tope del turno
    // MÁS lo que gaste el paso que lo cruza.
    const peorCasoTokens =
      CHAT_PRESUPUESTO_SALIDA_TOKENS + CHAT_MAX_TOKENS_POR_PASO;
    const peorCaso = (peorCasoTokens / 1_000_000) * COSTE_SALIDA_POR_M_USD;
    expect(peorCaso).toBeLessThan(0.2);
    // Y sigue siendo un orden de magnitud por debajo del incidente.
    expect(peorCaso).toBeLessThan(1.2891 / 5);
  });

  it("el presupuesto de tiempo deja terminar a la llamada legítima más lenta", () => {
    expect(CHAT_PRESUPUESTO_TIEMPO_MS).toBeGreaterThan(
      CHAT_MAXIMO_LEGITIMO_SEG * 1_000,
    );
  });

  it("el presupuesto de tiempo corta ANTES que la plataforma, para que el corte se lea", () => {
    // Si la plataforma mata la función primero, el entrenador ve silencio:
    // es exactamente el fallo que este módulo existe para evitar.
    expect(CHAT_PRESUPUESTO_TIEMPO_MS).toBeLessThan(MAX_DURATION_RUTA_MS);
  });

  it("los pasos siguen siendo los 8 de siempre (no fueron la causa del gasto)", () => {
    expect(CHAT_MAX_PASOS).toBe(8);
  });
});
