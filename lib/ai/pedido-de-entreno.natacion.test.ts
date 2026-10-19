/**
 * «Pide un entreno» EN EL AGUA (17-oct: «que salga variado», con lo que ya
 * hay): ejemplos de natación por zona, su vocabulario derivado del glosario,
 * la palanca de cada «Proponer uno nuevo», la misma forma con otros números y
 * lo que no cabe sin llamar al modelo. Proveedor FALSO: ninguna llamada real,
 * así que esto prueba lo que se le PIDE al modelo, no la calidad de lo que
 * devuelve.
 */
import { describe, expect, it, vi } from "vitest";

import {
  EJEMPLOS_DE_NOTACION,
  construirPromptDelPedido,
  ejemplosParaElPrompt,
  noCabeLaPrincipal,
  palancaDelPedido,
  proponerEntreno,
  serieDictada,
  verificarPropuesta,
  type EntradaDelPedido,
  type PropuestaDeLaIA,
} from "@/lib/ai/pedido-de-entreno";
import { leerPedido } from "@/lib/library/pedido/leer-pedido";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { violacionesDeLeyDura } from "@/lib/workouts/ley-dura";

const USO = { inputTokens: 1300, outputTokens: 200, totalTokens: 1500 };
function proveedor(...respuestas: PropuestaDeLaIA[]) {
  const cola = [...respuestas];
  return vi.fn(async () => ({ object: cola.shift()!, usage: USO }) as never);
}

/** Sus peldaños de natación·Z6·N10 (workouts, leídos el 17-oct-2026). */
const SUYOS_Z6 = ["3x(10x50Z6 C/1’) R=200Z1", "3x(6x50Z6 C/1’) R=200Z1", "6x150/60\"Z6", "6x200/90\"Z6", "3x(5x100Z6 C/1’45)R=200Z1"];

function entrada(texto: string, extra: Partial<EntradaDelPedido> = {}): EntradaDelPedido {
  return { pedido: leerPedido(texto), nivel: 10, peldanosDeLaCelda: [], ...extra };
}

const NATACION = new Set(EJEMPLOS_DE_NOTACION.filter((e) => e.disciplina === "natacion").map((e) => e.texto));

describe("los ejemplos de natación", () => {
  it("todos los lee enteros el lector y cumplen la ley dura de su zona", () => {
    for (const e of EJEMPLOS_DE_NOTACION.filter((x) => x.disciplina === "natacion")) {
      const p = parseWorkoutDescription(e.texto, "natacion");
      expect(p.status, e.texto).toBe("parsed");
      expect(violacionesDeLeyDura(p.structure!, "natacion", e.zona), e.texto).toEqual([]);
    }
  });

  it("ninguna zona se queda sin ejemplos de natación al quitar los de la zona pedida, y ninguno es de esa zona", () => {
    for (const z of ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
      const e = entrada(`natación 3000 m ${z}`);
      const ej = ejemplosParaElPrompt(e);
      expect(ej.length, z).toBe(3);
      expect(ej.every((t) => NATACION.has(t)), z).toBe(true);
      const deEsaZona = EJEMPLOS_DE_NOTACION.filter((x) => x.disciplina === "natacion" && x.zona === z).map((x) => x.texto);
      for (const t of deEsaZona) expect(ej, `${z}: ${t}`).not.toContain(t);
    }
  });

  it("NINGÚN peldaño de la celda pedida va al prompt (el filtro de siempre sigue funcionando)", () => {
    // Si la celda pedida (natación·Z5) tuviera como peldaño el texto de un ejemplo de otra zona, se quita.
    const celda = [{ workout_id: 9, variation_index: 1, texto: "7x200/20\" BR PA Z2 7x200/20\" Z2" }];
    const e = entrada("natación 3000 m Z5", { peldanosDeLaCelda: celda });
    expect(ejemplosParaElPrompt(e)).not.toContain(celda[0]!.texto);
    const { system, prompt } = construirPromptDelPedido(e);
    expect(system).not.toContain(celda[0]!.texto);
    expect(prompt).not.toContain(celda[0]!.texto);
  });
});

describe("muestra: el prompt de natación para tres pedidos reales", () => {
  const CASOS: Array<{ texto: string; suyos?: string[]; excluir?: string[] }> = [
    { texto: "natación 4000 m Z2" },
    { texto: "natación 3000 m series Z4" },
    { texto: "natación 3000 m Z6", suyos: SUYOS_Z6, excluir: SUYOS_Z6 },
  ];
  for (const c of CASOS) {
    it(c.texto, () => {
      const e = entrada(c.texto, { suyos: c.suyos, excluir: c.excluir });
      expect(e.pedido.disciplina).toBe("natacion");
      const { system, prompt } = construirPromptDelPedido(e);
      // Ejemplos de natación (de otra zona).
      const ej = ejemplosParaElPrompt(e);
      expect(ej.filter((t) => NATACION.has(t)).length).toBeGreaterThanOrEqual(1);
      for (const t of ej) expect(system).toContain(t);
      // Su vocabulario, derivado del glosario.
      expect(system).toMatch(/En el agua puedes variar la carga SIN cambiar la zona/);
      expect(system).toMatch(/material: AL\/ALETA\/ALETAS \(aletas\)/);
      expect(system).toContain("RESP C3-C5");
      expect(system).toContain("1Z4-1Z1");
      // Una palanca.
      expect(prompt).toMatch(/Esta vez varía con UNA palanca de su doctrina/);
      expect(palancaDelPedido(e)).not.toBeNull();
    });
  }

  it("bici y carrera no llevan ni vocabulario de natación ni palanca", () => {
    for (const t of ["2 h bici series Z4", "1h30 carrera series Z4"]) {
      const { system, prompt } = construirPromptDelPedido(entrada(t, { excluir: ["6x4’Z4 r=2’Z1"] }));
      expect(system).not.toMatch(/En el agua puedes variar/);
      expect(prompt).not.toMatch(/palanca/);
    }
  });
});

describe("variedad entre pulsaciones", () => {
  it("cada pulsación pide otra palanca, de forma determinista", () => {
    const base = entrada("natación 3000 m Z6", { suyos: SUYOS_Z6, excluir: SUYOS_Z6 });
    const p1 = palancaDelPedido(base);
    expect(palancaDelPedido(base)).toBe(p1);
    const p2 = palancaDelPedido({ ...base, excluir: [...SUYOS_Z6, "8x100Z6 BR PA C/1’45"] });
    expect(p2).not.toBe(p1);
  });

  it("la misma forma con otros números que un excluido es una violación (gasta el reintento)", () => {
    const e = entrada("natación 3000 m Z6", { excluir: ["3x(5x100Z6 C/1’45)R=200Z1"] });
    const v = verificarPropuesta(e, { principal: "3x(4x100Z6 C/1’45)R=200Z1", contexto: null, zona_del_resto: null });
    expect(v.violaciones.join(" | ")).toMatch(/es la misma forma que «3x\(5x100Z6 C\/1’45\)R=200Z1», que ya tiene, con otros números/);
    const otra = verificarPropuesta(e, { principal: "8x100 1Z6-1Z1", contexto: null, zona_del_resto: null });
    expect(otra.violaciones.join(" | ")).not.toMatch(/misma forma/);
  });

  it("si ÉL dicta la serie, ni palanca ni exclusión por forma", () => {
    const pedido = leerPedido("natación 3000 m 10x100 Z4");
    expect(serieDictada(pedido)).toBe(true);
    const e: EntradaDelPedido = { pedido, nivel: 10, peldanosDeLaCelda: [], excluir: ["8x100Z4 C/1’40"] };
    expect(palancaDelPedido(e)).toBeNull();
    expect(construirPromptDelPedido(e).prompt).not.toMatch(/palanca|MISMA FORMA/);
    const v = verificarPropuesta(e, { principal: "10x100Z4 C/1’40", contexto: null, zona_del_resto: null });
    expect(v.violaciones.join(" | ")).not.toMatch(/misma forma/);
  });
});

describe("lo que no cabe: se dice ANTES de llamar al modelo", () => {
  it("«natación 1500 m Z6»: su calentamiento de N10 son 1.800 m; ninguna llamada, ningún gasto", async () => {
    const e = entrada("natación 1500 m Z6", { suyos: SUYOS_Z6 });
    expect(noCabeLaPrincipal(e)).toMatch(/En 1\.500 m no cabe una principal: su calentamiento de N10 son 1\.800 m/);
    const generar = proveedor();
    const registrarUso = vi.fn(async () => {});
    const r = await proponerEntreno(e, { generar: generar as never, registrarUso: registrarUso as never });
    expect(r.ok).toBe(false);
    expect(r.intentos).toBe(0);
    expect(r.costeUsd).toBeNull();
    expect(generar).not.toHaveBeenCalled();
    expect(registrarUso).not.toHaveBeenCalled();
  });

  it("«natación 2000 m Z6»: queda sitio, pero menos que su peldaño más pequeño", () => {
    expect(noCabeLaPrincipal(entrada("natación 2000 m Z6", { suyos: SUYOS_Z6 }))).toMatch(/quedan 225 m para la principal .* lleva 900 m de trabajo/);
    // Sin peldaños suyos, 225 m (2.000 + un largo − 1.800) sí dejan sitio.
    expect(noCabeLaPrincipal(entrada("natación 2000 m Z6"))).toBeNull();
    expect(noCabeLaPrincipal(entrada("natación 3000 m Z6", { suyos: SUYOS_Z6 }))).toBeNull();
  });

  it("el número del prompt nunca es negativo", () => {
    expect(construirPromptDelPedido(entrada("natación 1500 m Z6")).prompt).toMatch(/nunca más de 0 m/);
  });

  it("fuera del agua no se adelanta nada (bici y carrera como estaban)", () => {
    expect(noCabeLaPrincipal(entrada("20 min bici series Z4"))).toBeNull();
  });
});

describe("la técnica guardada va en el calentamiento, no en la principal (18-oct, decisión del entrenador)", () => {
  /** El pedido con la técnica que rige, como lo deja `leerElPedido` (pedir.ts). */
  function conTecnica(texto: string): EntradaDelPedido {
    const e = entrada(texto);
    return { ...e, pedido: { ...e.pedido, tecnica: { carencias: ["patada", "respiracion"], semilla: "2026-11-10" } } };
  }

  it("el prompt de la principal no lleva ni carencias ni vocabulario técnico: es el de sin técnica", () => {
    const con = construirPromptDelPedido(conTecnica("natación 3000 m Z2"));
    expect(con).toEqual(construirPromptDelPedido(entrada("natación 3000 m Z2")));
    expect(con.prompt).not.toMatch(/Técnica de natación|Adaptaciones|foco común|Patada|Respiración|carencia/i);
  });

  it("con la serie dictada, tampoco", () => {
    expect(construirPromptDelPedido(conTecnica("natación 3000 m Z2 8x100"))).toEqual(construirPromptDelPedido(entrada("natación 3000 m Z2 8x100")));
  });

  it("la verificación de la principal es la misma; su marco lleva la técnica en el calentamiento, con los mismos metros", () => {
    const o = { principal: "8x100Z2 PL TABLA", contexto: null, zona_del_resto: null };
    const con = verificarPropuesta(conTecnica("natación 3000 m Z2"), o);
    const sin = verificarPropuesta(entrada("natación 3000 m Z2"), o);
    expect(con.violaciones).toEqual(sin.violaciones);
    const mc = con.verificacion.marco!;
    const ms = sin.verificacion.marco!;
    expect(ms.tecnica ?? null).toBeNull();
    expect(mc.tecnica?.texto).toMatch(/^\d+ Z1 \+ \d+x(25|50|100) .* \+ 4x50 PROG 1-4$/);
    expect({ ...mc, tecnica: null }).toEqual({ ...ms, tecnica: null });
  });
});
