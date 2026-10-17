/**
 * EN EL AGUA, METROS Y PISCINA (decisión del entrenador, 17-oct-2026: «en
 * natación, en vez de por tiempo, se mide por volumen de metros, y hay que
 * tener en cuenta para qué piscina se planifica, de 25 o 50»):
 *   · el pedido de natación en tiempo no se lee como tiempo: falta `metros`;
 *   · la tolerancia del total, en metros (un largo de su piscina);
 *   · la piscina de 50 en el marco, en las dosis y en la verificación;
 *   · la piscina dicha en el pedido manda sobre la guardada.
 */
import { describe, expect, it } from "vitest";

import { pasoDePiscina } from "@/lib/workouts/grano";
import { leerPedido } from "./leer-pedido";
import { marcoDeLaSesion, TOLERANCIA_DEL_TOTAL_EN_EL_AGUA_EN_LARGOS, topeDelTotal } from "./marco";
import { verificarPrincipal, violacionesDeLaPiscina } from "./verificar";
import { corregirLasDosis } from "./dosis";
import { piscinaQueManda } from "@/lib/athletes/piscina-natacion";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

describe("el pedido de natación se pide en METROS", () => {
  it("«natación 1h Z2»: la duración no cuenta y lo que falta son los metros", () => {
    const p = leerPedido("natación 1h Z2");
    expect(p.duracionS).toBeNull();
    expect(p.metros).toBeNull();
    expect(p.falta).toEqual(["metros"]);
    // El «1h» se lee (no queda «sin leer»), pero no se convierte.
    expect(p.sinLeer).toBe("");
  });

  it("con las dos cosas mandan los metros", () => {
    const p = leerPedido("natación 1h 3000 m Z2");
    expect(p.metros).toBe(3000);
    expect(p.duracionS).toBeNull();
    expect(p.falta).toEqual([]);
  });

  it("sin nada de volumen, en el agua faltan los metros (no la duración)", () => {
    expect(leerPedido("natación Z6").falta).toEqual(["metros"]);
    expect(leerPedido("Z6", { disciplina: "natacion" }).falta).toEqual(["metros"]);
  });

  it("una pieza escrita ya dice el trabajo: no se piden metros", () => {
    expect(leerPedido("natación 10x100Z4").falta).toEqual([]);
  });

  it("bici y carrera, como estaban: la duración es tiempo", () => {
    const p = leerPedido("2 h bici series Z4");
    expect(p.duracionS).toBe(7200);
    expect(leerPedido("bici Z4").falta).toEqual(["duracion"]);
  });
});

describe("la piscina dicha en el pedido", () => {
  it("«piscina 50», «piscina de 25 m», «piscina larga» y «en 50» (en el agua)", () => {
    expect(leerPedido("natación 3000 m Z4 piscina 50").piscina).toBe(50);
    expect(leerPedido("3000 m Z4 piscina de 25 m").piscina).toBe(25);
    expect(leerPedido("natación 3000 m Z4 piscina larga").piscina).toBe(50);
    expect(leerPedido("natación 3000 m Z4 en 50").piscina).toBe(50);
  });

  it("«piscina 50» dice natación y no confunde los 50 con los metros", () => {
    const p = leerPedido("3000 m Z4 piscina 50");
    expect(p.disciplina).toBe("natacion");
    expect(p.metros).toBe(3000);
    expect(p.sinLeer).toBe("");
  });

  it("«en 50» fuera del agua no es piscina; ni «en 500»", () => {
    expect(leerPedido("carrera 10x400 Z4 en 50").piscina).toBeNull();
    expect(leerPedido("natación Z4 en 500 m").piscina).toBeNull();
  });

  it("sin decirla, `null` (25 como siempre)", () => {
    expect(leerPedido("natación 3000 m Z4").piscina).toBeNull();
  });

  it("la dicha manda sobre la guardada; sin dicha, la guardada", () => {
    expect(piscinaQueManda(25, 50)).toBe(25);
    expect(piscinaQueManda(null, 50)).toBe(50);
    expect(piscinaQueManda(undefined, null)).toBeNull();
  });
});

describe("la tolerancia del total, en METROS", () => {
  it("en el agua, un largo de su piscina; fuera, el 10 % de siempre", () => {
    expect(TOLERANCIA_DEL_TOTAL_EN_EL_AGUA_EN_LARGOS).toBe(1);
    expect(topeDelTotal("natacion", 3000)).toBe(3025);
    expect(topeDelTotal("natacion", 3000, 50)).toBe(3050);
    expect(topeDelTotal("ciclismo", 7200)).toBeCloseTo(7920);
  });

  it("su `3x(6x50Z6 C/1’) R=200Z1` (1.500 m) en 3.000 m ya no cabe: 3.300 m pasaban con el 10 %", () => {
    const m = marcoDeLaSesion({ disciplina: "natacion", zona: "Z6", nivel: 10, principal: 1500, pedido: 3000 });
    expect(m.calentamiento).toBe(1800);
    expect(m.cabe).toBe(false);
  });

  it("el total nunca pasa de lo pedido más que un largo: el resto baja un grano si se pasaría", () => {
    // 1.800 + 1.050 = 2.850; al más cercano el resto serían 200 (3.050 > 3.025): baja a 100.
    const m = marcoDeLaSesion({ disciplina: "natacion", zona: "Z4", nivel: 10, principal: 1050, pedido: 3000 });
    expect(m.cabe).toBe(true);
    expect(m.resto).toBe(100);
    expect(m.total).toBe(2950);
    // Con piscina de 50 el largo es de 50: 3.050 sí vale.
    const m50 = marcoDeLaSesion({ disciplina: "natacion", zona: "Z4", nivel: 10, principal: 1050, pedido: 3000, piscina: 50 });
    expect(m50.total).toBe(3050);
  });

  it("la verificación dice «no cabe» en metros", () => {
    const v = verificarPrincipal({ pedido: leerPedido("natación 3000 m Z6"), principal: "3x(6x50Z6 C/1’) R=200Z1", contexto: null, nivel: 10 });
    expect(v.violaciones.join(" | ")).toMatch(/no cabe: calentamiento 1800 m \+ principal 1500 m/);
  });
});

describe("la piscina de 50", () => {
  it("el marco: calentamiento y resto de 50 en 50 (`pasoDePiscina`)", () => {
    for (const pedido of [2000, 2500, 3000, 4000]) {
      const m = marcoDeLaSesion({ disciplina: "natacion", zona: "Z4", nivel: 10, principal: 900, pedido, piscina: 50 });
      expect(pasoDePiscina([m.calentamiento, ...(m.restoAntes ? [m.restoAntes] : []), ...(m.restoDespues ? [m.restoDespues] : [])]), String(pedido)).toBe(50);
    }
  });

  it("la verificación exige la principal de 50 en 50; con 25, como hoy", () => {
    const con50 = leerPedido("natación 3000 m Z4 piscina 50");
    const mal = verificarPrincipal({ pedido: con50, principal: "12x75Z4 r=20\"", contexto: null, nivel: 10 });
    expect(mal.violaciones).toContain("piscina de 50: las distancias van de 50 en 50 y 75 m no");
    const bien = verificarPrincipal({ pedido: con50, principal: "9x100Z4 r=20\"", contexto: null, nivel: 10 });
    expect(bien.violaciones.filter((v) => v.includes("piscina"))).toEqual([]);
    const con25 = verificarPrincipal({ pedido: leerPedido("natación 3000 m Z4"), principal: "12x75Z4 r=20\"", contexto: null, nivel: 10 });
    expect(con25.violaciones.filter((v) => v.includes("piscina"))).toEqual([]);
  });

  it("la piscina guardada (puesta en el pedido por el servidor) también la exige", () => {
    const guardada = { ...leerPedido("natación 3000 m Z4"), piscina: 50 as const };
    const v = verificarPrincipal({ pedido: guardada, principal: "12x75Z4 r=20\"", contexto: null, nivel: 10 });
    expect(v.violaciones.some((x) => x.startsWith("piscina de 50"))).toBe(true);
  });

  it("`violacionesDeLaPiscina` mira las piezas, no los descansos", () => {
    const s = parseWorkoutDescription("3x(4x100Z4 C/1’45) R=100Z1", "natacion").structure!;
    expect(violacionesDeLaPiscina(s, 50)).toEqual([]);
    const contraste = parseWorkoutDescription("8x50/10\" 25 Z8 - 25Z1", "natacion").structure!;
    expect(violacionesDeLaPiscina(contraste, 50)).toEqual(["piscina de 50: las distancias van de 50 en 50 y 25 m no"]);
    expect(violacionesDeLaPiscina(contraste, 25)).toEqual([]);
  });

  it("las dosis de la IA se llevan a 50 con `redondearAPiscina`; con 25 no se tocan", () => {
    const pedido50 = { serie: null, pieza: null, piscina: 50 as const };
    const r = corregirLasDosis("12x75Z4 r=20\"", "natacion", "Z4", [], pedido50);
    expect(r.texto).toMatch(/^12x100Z4/);
    expect(r.correcciones).toContain("75 → 100: piscina de 50");
    expect(corregirLasDosis("12x75Z4 r=20\"", "natacion", "Z4", [], { serie: null, pieza: null }).texto).toMatch(/^12x75Z4/);
  });
});
