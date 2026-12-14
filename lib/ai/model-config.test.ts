// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  MODEL_KEY_FOR_TASK,
  claudeEsfuerzoFor,
  claudeModelFor,
  claveDeModelo,
  modelFor,
  proveedorDe,
} from "@/lib/ai/model-config";
import { MODEL_PRICING, type ModelKey } from "@/lib/ai/pricing";

describe("model-config (desde el 14-dic, todo Claude salvo embeddings y voz)", () => {
  it("todas las tareas van con Claude y su precio está en la tabla", () => {
    for (const [tarea, clave] of Object.entries(MODEL_KEY_FOR_TASK)) {
      expect(clave, tarea).toMatch(/^anthropic\/claude-(opus|sonnet|haiku)-5-5$/);
      expect(MODEL_PRICING[clave as ModelKey], tarea).toBeDefined();
    }
  });

  it("el modelo del AI SDK es el de Anthropic, envuelto con los ajustes de la tarea", () => {
    const m = modelFor("chat") as { provider: string; modelId: string };
    expect(m.provider).toBe("anthropic.messages");
    expect(m.modelId).toBe("claude-opus-5-5");
  });

  it("un override saca el proveedor del id (A/B contra OpenAI sigue siendo posible)", () => {
    expect(proveedorDe("claude-sonnet-5-5")).toBe("anthropic");
    expect(proveedorDe("gpt-5")).toBe("openai");
    expect(claveDeModelo("gpt-5-mini")).toBe("openai/gpt-5-mini");
    expect(claveDeModelo("claude-haiku-5-5")).toBe("anthropic/claude-haiku-5-5");
    expect((modelFor("workout_parse", { override: "claude-sonnet-5-5" }) as { modelId: string }).modelId).toBe(
      "claude-sonnet-5-5",
    );
  });

  it("«Preparar carrera» sigue por el SDK oficial con su modelo y esfuerzo", () => {
    expect(claudeModelFor("race_report_prose")).toBe("claude-opus-5-5");
    expect(claudeEsfuerzoFor("race_report_prose")).toBe("medium");
  });
});
