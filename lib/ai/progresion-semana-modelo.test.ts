/**
 * La llamada de «Revisar con IA»: tiempo tope, fallo dicho como fallo (nunca
 * «sin cambios») y el gasto apuntado. NINGÚN modelo de verdad: la llamada se
 * inyecta, y la de producción revienta si alguien la toca desde un test.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/generate-object-guarded", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ai/generate-object-guarded")>();
  return {
    ...real,
    generateTextGuarded: () => {
      throw new Error("PROHIBIDO: un test ha intentado llamar a un modelo de verdad");
    },
  };
});

import {
  pedirRevisionDeLaSemana,
  RAZONAMIENTO_DE_LA_REVISION,
  TIEMPO_TOPE_DE_LA_REVISION_MS,
  type LlamadaDelModelo,
} from "./progresion-semana-modelo";

const SEMANA = '[{"dia":2,"disciplina":"ciclismo","texto":"60\'Z1","duracion_s":3600,"distancia_m":null,"cambio":"igual"}]';
const USO = { inputTokens: 9000, outputTokens: 1500 };

function registro() {
  return vi.fn(async (input: { task: string }) => ({ costUsd: 0.036, promptTokens: 9000, completionTokens: 1500, model: `openai/${input.task}`, registrado: true }));
}

describe("pedirRevisionDeLaSemana", () => {
  it("contesta: la semana leída, y el gasto apuntado con su tarea", async () => {
    const registrar = registro();
    const llamar: LlamadaDelModelo = vi.fn(async () => ({ text: SEMANA, usage: USO }));
    const r = await pedirRevisionDeLaSemana("el prompt", { llamar, registrar });
    expect(r).toMatchObject({ ok: true, sesiones: [{ dia: 2, texto: "60'Z1" }], coste: { costUsd: 0.036 } });
    expect(llamar).toHaveBeenCalledWith("el prompt", { timeoutMs: TIEMPO_TOPE_DE_LA_REVISION_MS });
    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ task: "week_progression_review", usage: USO, metadata: { resultado: "ok", sesiones: 1 } }));
  });

  it("el proveedor falla: `ok: false` con la causa y una frase llana; el intento queda apuntado", async () => {
    const registrar = registro();
    const r = await pedirRevisionDeLaSemana("p", { llamar: async () => Promise.reject(new Error("500 del proveedor")), registrar });
    expect(r).toMatchObject({ ok: false, causa: "fallo" });
    if (r.ok) throw new Error("debía fallar");
    expect(r.error).toMatch(/no ha podido revisar.*sigue como la propuso el código/);
    expect(registrar).toHaveBeenCalledWith(expect.objectContaining({ task: "week_progression_review", metadata: { resultado: "fallo" } }));
  });

  it("tarda más del tope: «tiempo», aunque la llamada no se rinda nunca", async () => {
    const r = await pedirRevisionDeLaSemana("p", { llamar: () => new Promise(() => {}), registrar: registro(), timeoutMs: 20 });
    expect(r).toMatchObject({ ok: false, causa: "tiempo" });
    if (r.ok) throw new Error("debía fallar");
    expect(r.error).toMatch(/no ha contestado a tiempo/);
  });

  it("contesta algo que no es su esquema: «ilegible», no «sin cambios»", async () => {
    const r = await pedirRevisionDeLaSemana("p", { llamar: async () => ({ text: "La semana está bien así." }), registrar: registro() });
    expect(r).toMatchObject({ ok: false, causa: "ilegible" });
  });

  it("si apuntar el gasto revienta, la revisión no", async () => {
    const r = await pedirRevisionDeLaSemana("p", { llamar: async () => ({ text: SEMANA }), registrar: async () => Promise.reject(new Error("bd caída")) });
    expect(r).toMatchObject({ ok: true, coste: null });
  });

  it("sin `llamar` va a la de producción (aquí, la trampa: nunca un modelo de verdad en un test)", async () => {
    const r = await pedirRevisionDeLaSemana("p", { registrar: registro() });
    expect(r).toMatchObject({ ok: false, causa: "fallo" });
  });
});

describe("los parámetros de la llamada", () => {
  it("el esfuerzo mínimo que admite su modelo (Claude Opus 5.5: «low»; con gpt-5.6-terra era «none») y un tope que da para una semana entera (la 1.ª prueba real se cortó a los 25 s)", () => {
    expect(RAZONAMIENTO_DE_LA_REVISION).toBe("low");
    expect(TIEMPO_TOPE_DE_LA_REVISION_MS).toBeGreaterThanOrEqual(60_000);
  });
});
