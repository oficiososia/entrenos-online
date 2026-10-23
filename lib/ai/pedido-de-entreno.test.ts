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
import { descansosSeguidosArriba, violacionesDeLeyDura } from "@/lib/workouts/ley-dura";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";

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

  it("ningún ejemplo enseña una r= pegada a una R= al mismo nivel (16-oct: «pone dos recuperaciones»)", () => {
    const d = (x: string): DisciplineCode => (x === "natacion" ? "natacion" : x === "carrera" ? "carrera" : "ciclismo");
    for (const e of EJEMPLOS_DE_NOTACION) {
      const p = parseWorkoutDescription(e.texto, d(e.disciplina)).structure!;
      expect(descansosSeguidosArriba(p), e.texto).toBeNull();
      expect(violacionesDeLeyDura(p, d(e.disciplina), e.zona).join(" | "), e.texto).not.toMatch(/dos descansos seguidos/);
    }
    expect(construirPromptDelPedido(CARRERA_Z4).system).toMatch(/nunca una `r=` y una `R=` seguidas/);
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
    expect(prompt).toMatch(/La SESIÓN dura 120’/);
    expect(prompt).toMatch(/La principal NO tiene que llenar la sesión/);
    expect(prompt).toMatch(/nunca más de 102’/);
    expect(prompt).toMatch(/el techo por sesión es 60’/);
    expect(system).toMatch(/menos de 30 repeticiones/);
    expect(system).toMatch(/por encima de 20’/);
  });

  it("en la semana 1 NO pide la escalera: la base, y que la app la sube sola", () => {
    const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));
    const { prompt } = construirPromptDelPedido({ ...CARRERA_Z4, bloque: { semanas: 4, patron: "3+1", pide } });
    expect(prompt).toMatch(/tu principal es la BASE/);
    expect(prompt).toMatch(/La app la sube sola 2 semana\(s\) y pone la descarga/);
    expect(prompt).not.toMatch(/progresion/);
  });

  it("el esquema no tiene mínimos ni opcionales: todo lo ausentable es nullable", () => {
    const json = JSON.stringify(z.toJSONSchema(propuestaSchema));
    expect(json).not.toMatch(/"min(Length|Items|imum)"/);
    expect(propuestaSchema.safeParse({ principal: "x", contexto: null, zona_del_resto: null }).success).toBe(true);
    expect(propuestaSchema.safeParse({ principal: "x" }).success).toBe(false);
  });
});

describe("proponerEntreno", () => {
  const BUENA: PropuestaDeLaIA = { principal: "8x3’Z4 r=2’Z1", contexto: null, zona_del_resto: null };
  const MALA: PropuestaDeLaIA = { principal: "35x1’Z4 r=1’Z1", contexto: null, zona_del_resto: null };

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

  it("su pedido del 16-oct: la serie va al prompt y «3x(5'PZ4 r=2'PZ2)R=10'» se corrige a «3x5'PZ4 r=2'PZ2» sin gastar el reintento", async () => {
    const entrada: EntradaDelPedido = {
      pedido: leerPedido("dos horas de bici con tres series de 5 minutos en z4 con dos de descanso"),
      nivel: 10,
      peldanosDeLaCelda: [],
    };
    expect(construirPromptDelPedido(entrada).prompt).toContain("La serie que pide: 3 repeticiones de 5’ con 2’ de descanso entre una y otra.");
    const generar = proveedor({ ...BUENA, principal: "3x(5'PZ4 r=2'PZ2)R=10'" });
    const r = await proponerEntreno(entrada, { generar, registrarUso: vi.fn(async () => null) });
    expect(r.ok).toBe(true);
    expect(r.intentos).toBe(1);
    expect(r.ok && r.propuesta.principal).toBe("3x5'PZ4 r=2'PZ2");
    expect(r.ok && r.propuesta.correcciones?.join()).toMatch(/una sola repetición no va entre paréntesis/);
  });

  it("si él dijo el descanso, el suyo manda sobre el de la IA", async () => {
    const entrada: EntradaDelPedido = {
      pedido: leerPedido("dos horas de bici con tres series de 5 minutos en z4 con dos de descanso"),
      nivel: 10,
      peldanosDeLaCelda: [],
    };
    const r = await proponerEntreno(entrada, { generar: proveedor({ ...BUENA, principal: "3x5' PZ4 r=4' PZ1" }), registrarUso: vi.fn(async () => null) });
    expect(r.ok && r.propuesta.principal).toBe("3x5' PZ4 r=2' PZ1");
  });

  it("«2 h bici series Z4» sin descanso dicho: el de la IA se acota a sus extremos de ciclismo·Z4 (1’-2’)", async () => {
    const entrada: EntradaDelPedido = { pedido: leerPedido("2 h bici series Z4"), nivel: 10, peldanosDeLaCelda: [] };
    const r = await proponerEntreno(entrada, { generar: proveedor({ ...BUENA, principal: "4x6’ PZ4 r=4’ PZ1" }), registrarUso: vi.fn(async () => null) });
    // La pieza va además a SUS números (`dosis.ts`: 6’ → 7’ en bici·Z4).
    expect(r.ok && r.propuesta.principal).toBe("4x7’ PZ4 r=2’ PZ1");
    expect(r.ok && r.propuesta.correcciones?.[0]).toBe("r=4’ → r=2’: su techo en ciclismo·Z4");
  });

  it("claramente más dura que su peldaño más duro de N10: violación y reintento", async () => {
    const entrada: EntradaDelPedido = {
      pedido: leerPedido("2 h bici series Z4"),
      nivel: 10,
      peldanosDeLaCelda: [],
      suyos: ["4x8’ PZ4 r=2’ PZ1", "3x10’ PZ4 r=2’ PZ1"],
    };
    const generar = proveedor({ ...BUENA, principal: "6x10’ PZ4 r=2’ PZ1" }, { ...BUENA, principal: "4x8’ PZ4 r=2’ PZ1 " });
    const r = await proponerEntreno(entrada, { generar, registrarUso: vi.fn(async () => null) });
    expect(r.intentos).toBe(2);
    const segundo = (generar.mock.calls[1] as unknown as [{ prompt: string }])[0].prompt;
    expect(segundo).toMatch(/lleva 60’ de trabajo en Z4 y el peldaño más grande de N10 lleva 32’/);
  });

  it("la serie que él DICTA manda: ni «más dura que lo suyo» ni «no repitas» la tumban (17-oct)", async () => {
    const entrada: EntradaDelPedido = {
      pedido: leerPedido("2 horas de bici con series en z4 tres series de 6 minutos con 4 de recuperacion"),
      nivel: 10,
      peldanosDeLaCelda: [],
      suyos: ["4x2’ PZ4 r=2’ PZ1"],
      // Lo ya propuesto en esa pantalla: al pulsar otra vez, la IA no debe inventarse otra serie.
      excluir: ["3x6’ PZ4 r=4’ PZ1"],
    };
    const generar = proveedor({ ...BUENA, principal: "3x6’ PZ4 r=4’ PZ1" });
    const r = await proponerEntreno(entrada, { generar, registrarUso: vi.fn(async () => null) });
    expect(r.propuesta?.violaciones).toEqual([]);
    expect(r.ok).toBe(true);
    expect(generar).toHaveBeenCalledTimes(1);
    const prompt = (generar.mock.calls[0] as unknown as [{ prompt: string }])[0].prompt;
    expect(prompt).not.toMatch(/propón OTRO/);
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

  it("la escalera de la semana 1 la calcula la app desde la base (`escaleraDesdeLaSemana1`): cada paso verificado y en su orden de guardado", async () => {
    const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));
    const generar = proveedor({ principal: "8x3’Z4 r=2’Z1", contexto: null, zona_del_resto: null });
    const r = await proponerEntreno({ ...CARRERA_Z4, bloque: { semanas: 4, patron: "3+1", pide } }, { generar, registrarUso: vi.fn(async () => null) });
    expect(generar).toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(true);
    expect(r.ok && r.propuesta.escalera?.orden.map((p) => p.texto)).toEqual([
      // Carrera: el trozo más largo primero (decisión del 22-oct-2026).
      "4x5’Z4 r=2’Z1",
      "8x3’Z4 r=2’Z1",
      "8x4’Z4 r=2’Z1",
      "8x5’Z4 r=2’Z1",
    ]);
  });

  it("un paso de la escalera que no cabe no se escribe: la escalera se queda donde cabe", async () => {
    const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));
    const llena: PropuestaDeLaIA = { principal: "10x4’ PZ4 r=2’ PZ1", contexto: null, zona_del_resto: null };
    const r = await proponerEntreno({ ...CARRERA_Z4, pedido: leerPedido("1h30 bici series Z4"), bloque: { semanas: 4, patron: "3+1", pide } }, {
      generar: proveedor(llena, llena),
      registrarUso: vi.fn(async () => null),
    });
    expect(r.propuesta?.violaciones.join(" | ")).not.toMatch(/no cabe/);
    expect(r.propuesta?.escalera?.orden.map((p) => p.texto)).not.toContain("12x4’ PZ4 r=2’ PZ1");
  });
});

describe("los ejemplos de notación (revisión de los motores, B3)", () => {
  it("todos son textos SUYOS (un peldaño con workout_id o una serie de su histórico con su id), ninguno inventado", () => {
    for (const e of EJEMPLOS_DE_NOTACION) {
      const suyo = (e.workout_id != null && Number.isInteger(e.workout_id) && e.workout_id > 0) || (e.corpus != null && /^[0-9a-f-]{36}$/.test(e.corpus.id));
      expect(suyo, e.texto).toBe(true);
    }
    expect(EJEMPLOS_DE_NOTACION.some((e) => /3x5’ PZ4/.test(e.texto))).toBe(false);
  });
});
