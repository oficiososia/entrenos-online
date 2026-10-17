/**
 * «Pide un entreno» en el agua, SIEMPRE EN METROS (decisión del entrenador,
 * 17-oct-2026): un pedido en tiempo pregunta por los metros sin llamar al
 * modelo; el prompt habla en metros, con la tolerancia de un largo; y con
 * piscina de 50 (dicha o guardada) pide las distancias de 50 en 50 y la
 * verificación lo hace cumplir. Proveedor FALSO.
 */
import { describe, expect, it, vi } from "vitest";

import {
  construirPromptDelPedido,
  faltanLosMetros,
  proponerEntreno,
  verificarPropuesta,
  type EntradaDelPedido,
} from "@/lib/ai/pedido-de-entreno";
import { leerPedido, METROS_PARA_PREGUNTAR, PREGUNTA_DE_LOS_METROS } from "@/lib/library/pedido/leer-pedido";

function entrada(texto: string, extra: Partial<EntradaDelPedido> = {}): EntradaDelPedido {
  return { pedido: leerPedido(texto), nivel: 10, peldanosDeLaCelda: [], ...extra };
}

describe("el pedido de natación en tiempo pregunta por los metros", () => {
  it("«natación 1h Z2»: la pregunta, sin llamar al modelo ni gastar", async () => {
    const generar = vi.fn();
    const registrarUso = vi.fn();
    const r = await proponerEntreno(entrada("natación 1h Z2"), { generar: generar as never, registrarUso: registrarUso as never });
    expect(r).toMatchObject({ ok: false, error: PREGUNTA_DE_LOS_METROS, intentos: 0, costeUsd: null });
    expect(generar).not.toHaveBeenCalled();
    expect(registrarUso).not.toHaveBeenCalled();
  });

  it("la pregunta ofrece sus metros (2.000 · 2.500 · 3.000 · 4.000 m)", () => {
    expect(METROS_PARA_PREGUNTAR).toEqual([2000, 2500, 3000, 4000]);
    expect(PREGUNTA_DE_LOS_METROS).toContain("2.000 m · 2.500 m · 3.000 m · 4.000 m");
  });

  it("con metros, o con la pieza dicha, no se pregunta; fuera del agua, nunca", () => {
    expect(faltanLosMetros(entrada("natación 1h 3000 m Z2"))).toBeNull();
    expect(faltanLosMetros(entrada("natación 10x100Z4"))).toBeNull();
    expect(faltanLosMetros(entrada("bici Z4"))).toBeNull();
  });
});

describe("el prompt de natación, en metros", () => {
  it("la principal cabe en lo pedido más UN largo (no el 10 %)", () => {
    const { prompt } = construirPromptDelPedido(entrada("natación 3000 m Z4"));
    expect(prompt).toContain("La SESIÓN mide 3000 m; la app pone 1800 m de calentamiento. La principal no tiene que llenarla (nunca más de 1225 m).");
    expect(prompt).not.toMatch(/\d+’/);
  });

  it("con piscina de 50: lo dice, la ley la pide y el largo es de 50", () => {
    const { system, prompt } = construirPromptDelPedido(entrada("natación 3000 m Z4 piscina 50"));
    expect(system).toContain("- metros múltiplos de 50;");
    expect(prompt).toContain("Piscina de 50 m: todas las distancias de 50 en 50");
    expect(prompt).toContain("(nunca más de 1250 m)");
  });

  it("con 25 (o sin decirla), la ley de siempre y ninguna línea de piscina", () => {
    const { system, prompt } = construirPromptDelPedido(entrada("natación 3000 m Z4"));
    expect(system).toContain("- metros múltiplos de 25;");
    expect(prompt).not.toContain("Piscina de");
  });

  it("la piscina guardada (puesta por el servidor en el pedido) cuenta igual que la dicha", () => {
    const e = entrada("natación 3000 m Z4");
    const { prompt } = construirPromptDelPedido({ ...e, pedido: { ...e.pedido, piscina: 50 } });
    expect(prompt).toContain("Piscina de 50 m");
  });
});

describe("la verificación de la propuesta con piscina de 50", () => {
  it("una principal de 75 se lleva a 100 (sus dosis, con `redondearAPiscina`) y pasa la regla de la piscina", () => {
    const v = verificarPropuesta(entrada("natación 3000 m Z4 piscina 50"), { principal: "8x75Z4 r=20\"", contexto: null, zona_del_resto: null });
    expect(v.principal).toMatch(/^8x100Z4/);
    expect(v.violaciones.filter((x) => x.includes("piscina"))).toEqual([]);
  });

  it("la pieza que él dictó no se toca: si no va de 50 en 50, la verificación lo dice", () => {
    const v = verificarPropuesta(entrada("natación 3000 m piscina 50, 8x75Z4 r=20\""), { principal: "8x75Z4 r=20\"", contexto: null, zona_del_resto: null });
    expect(v.violaciones).toContain("piscina de 50: las distancias van de 50 en 50 y 75 m no");
  });
});
