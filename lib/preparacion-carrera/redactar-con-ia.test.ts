// @vitest-environment node
// (el SDK de Anthropic se niega a crear un cliente en un entorno «de navegador» como jsdom)
import { describe, expect, it, vi } from "vitest";

import { claudeDeMentira, pensamientoDeMentira, textoDeMentira } from "@/lib/ai/claude-de-mentira";
import { claudeModelFor, MODEL_KEY_FOR_TASK } from "@/lib/ai/model-config";

import { esquemaDeLaRedaccion } from "./motor/redaccion";
import { clavesConIa } from "./motor/secciones";
import { costeDeLaProsa, redactorDelCron } from "./redactar-con-ia";

/**
 * El redactor del cron de D-7 con un CLIENTE DE CLAUDE DE MENTIRA (el SDK
 * oficial con un `fetch` falso, `lib/ai/claude-de-mentira.ts`): ni una llamada
 * en vivo (orden del dueño).
 */

const PROSA = Object.fromEntries(clavesConIa("personal").map((k) => [k, `Texto de ${k} con {{hidratos}}.`]));
/** La petición de la redacción (motor/redaccion.ts) lleva su esquema: el del informe personal. */
const PETICION = { sistema: "s", prompt: "p", esquema: esquemaDeLaRedaccion("personal") };

const claudeQueDice = (texto: string, stop_reason: "end_turn" | "refusal" | "max_tokens" = "end_turn") =>
  claudeDeMentira([{ content: [pensamientoDeMentira(), textoDeMentira(texto)], stop_reason, usage: { input_tokens: 5000, cache_read_input_tokens: 200, output_tokens: 480 } }]);

describe("redactorDelCron (cliente de mentira)", () => {
  it("la tarea `race_report_prose` es Claude Opus 5.5, con su precio en la tabla", () => {
    expect(claudeModelFor("race_report_prose")).toBe("claude-opus-5-5");
    expect(MODEL_KEY_FOR_TASK.race_report_prose).toBe("anthropic/claude-opus-5-5");
  });

  it("manda la petición con salida estructurada, pensamiento adaptativo y `effort: medium`, sin `temperature` ni `store`", async () => {
    const { cliente, peticiones } = claudeQueDice(JSON.stringify(PROSA));
    const r = await redactorDelCron({ cliente })!(PETICION);
    expect(r.textos).toEqual(PROSA);
    // La entrada incluye lo leído de caché (las tablas de precios lo restan).
    expect(r.uso).toEqual({ modelo: "anthropic/claude-opus-5-5", entrada: 5200, salida: 480, cache: 200 });
    expect(peticiones[0]).toMatchObject({
      model: "claude-opus-5-5",
      thinking: { type: "adaptive" },
      output_config: { effort: "medium", format: { type: "json_schema", schema: { additionalProperties: false } } },
    });
    for (const k of ["temperature", "top_p", "store", "tool_choice"]) expect(peticiones[0]).not.toHaveProperty(k);
  });

  it("coste: 5.000 + 200 de caché de entrada y 480 de salida al precio de Opus 5.5", () => {
    // (5000 × 4 + 200 × 0,20 + 480 × 20) / 1e6
    expect(costeDeLaProsa({ modelo: "anthropic/claude-opus-5-5", entrada: 5200, salida: 480, cache: 200 })).toBe(0.02964);
    expect(costeDeLaProsa({ modelo: "anthropic/claude-sonnet-5-5", entrada: 1_000_000, salida: 1_000_000, cache: 0 })).toBe(12);
    expect(costeDeLaProsa({ modelo: "anthropic/claude-haiku-5-5", entrada: 1_000_000, salida: 1_000_000, cache: 0 })).toBe(0.6);
    expect(costeDeLaProsa({ modelo: "anthropic/otro", entrada: 1, salida: 1, cache: 0 })).toBeNull();
  });

  it("`refusal` o `max_tokens`: sin textos, con el uso; JSON que no cumple el esquema: sin textos", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const motivo of ["refusal", "max_tokens"] as const) {
      const r = await redactorDelCron({ cliente: claudeQueDice(JSON.stringify(PROSA), motivo).cliente })!(PETICION);
      expect(r).toMatchObject({ textos: null, uso: { modelo: "anthropic/claude-opus-5-5" } });
    }
    expect((await redactorDelCron({ cliente: claudeQueDice('{"resumen": 3}').cliente })!(PETICION)).textos).toBeNull();
    aviso.mockRestore();
  });

  it("un error de la API: `textos: null`, `uso: null`, con la clase tipada del SDK en el registro", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await redactorDelCron({ cliente: claudeDeMentira([{ estado: 400 }]).cliente })!(PETICION);
    expect(r).toEqual({ textos: null, uso: null });
    expect(aviso.mock.calls[0]![1]).toBe("400 petición no válida");
    aviso.mockRestore();
  });

  it("sin `ANTHROPIC_API_KEY` no hay redactor (la D-7 va por reglas)", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(redactorDelCron()).toBeNull();
    vi.unstubAllEnvs();
  });
});
