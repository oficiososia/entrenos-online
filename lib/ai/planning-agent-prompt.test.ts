import { describe, it, expect } from "vitest";

import { buildPlanningAgentPrompt, PLANNING_AGENT_SYSTEM_PROMPT } from "@/lib/ai/planning-agent-prompt";
import { TOOLS_EN_RESERVA } from "@/lib/ai/agent-tools";

/**
 * El prompt tiene que decir lo mismo que las tools que se le dan al modelo
 * (`agentToolNames`): sin el motor de la Foto encendido, el agente no tiene
 * sus tools, así que el prompt no puede mandarle usarlas.
 */
const DEL_MOTOR = Object.entries(TOOLS_EN_RESERVA)
  .filter(([, clave]) => clave === "motor_foto")
  .map(([tool]) => tool);

describe("buildPlanningAgentPrompt — el motor de la Foto", () => {
  it("las tools del motor son cinco (si cambia, este prompt también)", () => {
    expect(DEL_MOTOR.sort()).toEqual(
      ["adjust_global_volume", "adjust_microcycle_load", "adjust_plan_volume", "set_inverse", "shape_foto_distribution"],
    );
  });

  it("por defecto no nombra ninguna tool del motor y manda la estructura al mapa", () => {
    const prompt = buildPlanningAgentPrompt();
    for (const tool of DEL_MOTOR) expect(prompt, tool).not.toContain(tool);
    expect(prompt).toContain("mapa de temporada");
    expect(prompt).toContain("No tienes tools para cambiarlos");
  });

  it("con el motor encendido nombra sus tools y su doctrina, y no el aviso del mapa", () => {
    const prompt = buildPlanningAgentPrompt(null, { motorDeLaFoto: true });
    for (const tool of DEL_MOTOR) expect(prompt, tool).toContain(tool);
    expect(prompt).toContain("PRINCIPIO GENERAL DE PROPUESTA CON IMPACTO");
    expect(prompt).not.toContain("No tienes tools para cambiarlos");
  });

  it("el modelo de zonas y el vector rico van en los dos", () => {
    for (const prompt of [buildPlanningAgentPrompt(), buildPlanningAgentPrompt(null, { motorDeLaFoto: true })]) {
      expect(prompt).toContain("MODELO DE ZONAS");
      expect(prompt).toContain("VECTOR RICO DEL ATLETA");
    }
  });

  it("PLANNING_AGENT_SYSTEM_PROMPT (el del arnés de evaluación) es el de con motor", () => {
    expect(PLANNING_AGENT_SYSTEM_PROMPT).toBe(buildPlanningAgentPrompt(null, { motorDeLaFoto: true }));
  });
});
