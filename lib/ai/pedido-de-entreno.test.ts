/**
 * La llamada de «Pide un entreno» con un proveedor FALSO: ninguna llamada real.
 */
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  EJEMPLOS_DE_NOTACION,
  PEDIDO_GUARDAS,
  construirPromptDelPedido,
  ejemplosParaElPrompt,
  proponerEntreno,
  propuestaSchema,
  type EntradaDelPedido,
  type PropuestaDeLaIA,
} from "@/lib/ai/pedido-de-entreno";
import { leerPedido } from "@/lib/library/pedido/leer-pedido";
import { peldanosDelBloque, semanasDelBloque } from "@/lib/library/pedido/escalera-del-bloque";

const USO = { inputTokens: 1300, outputTokens: 900, totalTokens: 2200 };

function proveedor(...respuestas: Array<PropuestaDeLaIA | Error>) {
  const cola = [...respuestas];
  return vi.fn(async () => {
    const r = cola.shift();
    if (!r || r instanceof Error) throw r ?? new Error("sin respuesta");
    return { object: r, usage: USO } as never;
  });
}

const CARRERA_Z4: EntradaDelPedido = {
  pedido: leerPedido("1h30 carrera series Z4"),
  nivel: 10,
  // Su celda carrera·Z4: el 10x2’ del ejemplo está AQUÍ, y no puede ir al prompt.
  peldanosDeLaCelda: [
    { workout_id: 1387, variation_index: 1, texto: "10x2’Z4 r=1’30\"Z1" },
    { workout_id: 1452, variation_index: 2, texto: "10x2’Z4 r=2’Z1" },
  ],
};

describe("el prompt", () => {
  it("no lleva NINGÚN peldaño de la celda pedida, y sí ejemplos de su notación", () => {
    const { system, prompt } = construirPromptDelPedido(CARRERA_Z4);
    for (const p of CARRERA_Z4.peldanosDeLaCelda) {
      expect(system).not.toContain(p.texto);
      expect(prompt).not.toContain(p.texto);
    }
    const ejemplos = ejemplosParaElPrompt(CARRERA_Z4);
    expect(ejemplos.length).toBeGreaterThanOrEqual(2);
    expect(ejemplos.length).toBeLessThanOrEqual(3);
    for (const e of ejemplos) expect(system).toContain(e);
    expect(ejemplos.every((e) => EJEMPLOS_DE_NOTACION.some((x) => x.texto === e))).toBe(true);
  });

  it("«Proponer uno nuevo»: lo que no puede repetir va al prompt como lista; sin lista, nada", () => {
    const sin = construirPromptDelPedido(CARRERA_Z4).prompt;
    expect(sin).not.toMatch(/propón OTRO/);
    const { prompt } = construirPromptDelPedido({ ...CARRERA_Z4, excluir: ["10x2’Z4 r=2’Z1", "6x4’Z4 r=2’Z1"] });
    expect(prompt).toMatch(/propón OTRO, distinto de todos/);
    expect(prompt).toContain("- 10x2’Z4 r=2’Z1");
    expect(prompt).toContain("- 6x4’Z4 r=2’Z1");
  });

  it("lleva el marco (lo que cabe) y la ley dura", () => {
    const { system, prompt } = construirPromptDelPedido({ ...CARRERA_Z4, pedido: leerPedido("2 h bici series Z4") });
    expect(prompt).toMatch(/20’ de calentamiento y 10’ de vuelta/);
    expect(prompt).toMatch(/como mucho 102’/);
    expect(system).toMatch(/menos de 30 repeticiones/);
    expect(system).toMatch(/por encima de 20’/);
  });

  it("en la semana 1 pide la escalera con sus pasos", () => {
    const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));
    const { prompt } = construirPromptDelPedido({ ...CARRERA_Z4, bloque: { semanas: 4, patron: "3+1", pide } });
    expect(prompt).toMatch(/2 paso\(s\) de carga/);
    expect(prompt).toMatch(/descarga/);
  });

  it("el esquema no tiene mínimos ni opcionales: todo lo ausentable es nullable", () => {
    const json = JSON.stringify(z.toJSONSchema(propuestaSchema));
    expect(json).not.toMatch(/"min(Length|Items|imum)"/);
    expect(propuestaSchema.safeParse({ principal: "x", contexto: null, zona_del_resto: null, progresion: null }).success).toBe(true);
    expect(propuestaSchema.safeParse({ principal: "x" }).success).toBe(false);
  });
});

describe("proponerEntreno", () => {
  const BUENA: PropuestaDeLaIA = { principal: "8x3’Z4 r=2’Z1", contexto: null, zona_del_resto: null, progresion: null };
  const MALA: PropuestaDeLaIA = { principal: "35x1’Z4 r=1’Z1", contexto: null, zona_del_resto: null, progresion: null };

  it("una propuesta buena: una llamada, verificada, uso registrado con sus guardas", async () => {
    const generar = proveedor(BUENA);
    const registrarUso = vi.fn(async () => null);
    const r = await proponerEntreno(CARRERA_Z4, { generar, registrarUso });
    expect(r.ok).toBe(true);
    expect(r.intentos).toBe(1);
    expect(generar).toHaveBeenCalledTimes(1);
    const opciones = (generar.mock.calls[0] as unknown as [unknown, Record<string, unknown>])[1];
    expect(opciones).toMatchObject(PEDIDO_GUARDAS);
    expect(registrarUso).toHaveBeenCalledWith(expect.objectContaining({ task: "workout_request", usage: USO }));
    expect(r.costeUsd).toBeGreaterThan(0);
  });

  it("si falla la verificación: UN reintento con las violaciones literales", async () => {
    const generar = proveedor(MALA, BUENA);
    const r = await proponerEntreno(CARRERA_Z4, { generar, registrarUso: vi.fn(async () => null) });
    expect(r.ok).toBe(true);
    expect(r.intentos).toBe(2);
    const segundo = (generar.mock.calls[1] as unknown as [{ prompt: string }])[0].prompt;
    expect(segundo).toMatch(/35 repeticiones: menos de 30 siempre/);
    expect(segundo).toContain("35x1’Z4");
  });

  it("devolver uno excluido (aunque escrito de otra manera) es una violación: reintento con ella", async () => {
    const generar = proveedor({ ...BUENA, principal: "8 x 3’ Z4 r=2’ Z1" }, { ...BUENA, principal: "6x4’Z4 r=2’Z1" });
    const r = await proponerEntreno({ ...CARRERA_Z4, excluir: ["8x3’Z4 r=2’Z1"] }, { generar, registrarUso: vi.fn(async () => null) });
    expect(r.intentos).toBe(2);
    const segundo = (generar.mock.calls[1] as unknown as [{ prompt: string }])[0].prompt;
    expect(segundo).toMatch(/es el mismo entreno que «8x3’Z4 r=2’Z1»/);
    expect(r.ok && r.propuesta.principal).toBe("6x4’Z4 r=2’Z1");
  });

  it("si vuelve a fallar: se devuelve con lo que falla, y no hay tercera llamada", async () => {
    const generar = proveedor(MALA, MALA, BUENA);
    const r = await proponerEntreno(CARRERA_Z4, { generar, registrarUso: vi.fn(async () => null) });
    expect(r.ok).toBe(false);
    expect(generar).toHaveBeenCalledTimes(2);
    expect(r.propuesta?.violaciones.join()).toMatch(/35 repeticiones/);
  });

  it("un fallo del proveedor registra el uso igual (el gasto que no se ve es el que duele)", async () => {
    const err = Object.assign(new Error("No object generated"), { usage: USO });
    const registrarUso = vi.fn(async () => null);
    const r = await proponerEntreno(CARRERA_Z4, { generar: proveedor(err), registrarUso });
    expect(r.ok).toBe(false);
    expect(registrarUso).toHaveBeenCalledWith(expect.objectContaining({ task: "workout_request", usage: USO }));
  });

  it("la escalera de la semana 1: cada paso verificado y en su orden de guardado", async () => {
    const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));
    const generar = proveedor({
      principal: "8x3’Z4 r=2’Z1",
      contexto: null,
      zona_del_resto: null,
      progresion: { siguientes: ["9x3’Z4 r=2’Z1", "10x3’Z4 r=2’Z1"], descarga: "6x3’Z4 r=2’Z1" },
    });
    const r = await proponerEntreno({ ...CARRERA_Z4, bloque: { semanas: 4, patron: "3+1", pide } }, { generar, registrarUso: vi.fn(async () => null) });
    expect(r.ok).toBe(true);
    expect(r.ok && r.propuesta.escalera?.orden.map((p) => p.texto)).toEqual([
      "6x3’Z4 r=2’Z1",
      "8x3’Z4 r=2’Z1",
      "9x3’Z4 r=2’Z1",
      "10x3’Z4 r=2’Z1",
    ]);
  });

  it("un paso de la escalera que rompe la ley dura tumba la propuesta", async () => {
    const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));
    const mala: PropuestaDeLaIA = {
      principal: "8x3’Z4 r=2’Z1",
      contexto: null,
      zona_del_resto: null,
      progresion: { siguientes: ["9x3’Z4 r=2’Z1", "1x30’Z4"], descarga: "6x3’Z4 r=2’Z1" },
    };
    const r = await proponerEntreno({ ...CARRERA_Z4, pedido: leerPedido("1h bici series Z4"), bloque: { semanas: 4, patron: "3+1", pide } }, {
      generar: proveedor(mala, mala),
      registrarUso: vi.fn(async () => null),
    });
    expect(r.ok).toBe(false);
    expect(r.propuesta?.violaciones.join(" | ")).toMatch(/paso 3: .*tramo continuo de 30'/);
  });
});
