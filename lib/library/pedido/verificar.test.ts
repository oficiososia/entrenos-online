import { describe, expect, it } from "vitest";

import { leerPedido } from "@/lib/library/pedido/leer-pedido";
import { calentamientoDeDoctrina, lineasDeLaSesion, marcoDeLaSesion } from "@/lib/library/pedido/marco";
import { verificarPrincipal } from "@/lib/library/pedido/verificar";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";
import {
  peldanosDelBloque,
  semanasDelBloque,
  verificarEscalera,
} from "@/lib/library/pedido/escalera-del-bloque";

const DOS_HORAS_Z4 = leerPedido("2 h bici series Z4");

describe("el marco", () => {
  it("bici·Z4 en N10: 20' de calentamiento de su doctrina y 10' de vuelta; el resto, antes y después", () => {
    expect(calentamientoDeDoctrina("ciclismo", "Z4", 10)).toBe(1200);
    const m = marcoDeLaSesion({ disciplina: "ciclismo", zona: "Z4", nivel: 10, principal: 32 * 60, pedido: 7200 });
    expect(m.cabe).toBe(true);
    // Faltan 58’: el resto va al grano de 5’ más cercano (60’), 30’ y 30’.
    expect(m.resto).toBe(60 * 60);
    expect(m.restoAntes + m.restoDespues).toBe(m.resto);
    expect(m.total).toBe(122 * 60);
    expect(lineasDeLaSesion(m, "16x1’ PZ4 en llano R’:1’PZ1", null)).toEqual([
      "30’ Z1-Z2",
      "20’ progresivo",
      "16x1’ PZ4 en llano R’:1’PZ1",
      "30’ Z1-Z2",
      "10’ Z1",
    ]);
  });

  it("si él dice la zona del resto, ésa", () => {
    const m = marcoDeLaSesion({ disciplina: "ciclismo", zona: "Z4", nivel: 10, principal: 1800, pedido: 7200, zonaDelResto: "Z2" });
    expect(m.zonaDelResto).toBe("Z2");
  });
});

describe("verificarPrincipal", () => {
  it("su 16x1’ en llano pasa para 2 h", () => {
    const v = verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "16x1’ PZ4 en llano R’:1’PZ1", contexto: null, nivel: 10 });
    expect(v.violaciones).toEqual([]);
    expect(v.ok).toBe(true);
  });

  it("rechaza lo que el lector no lee entero (el contexto metido en la serie)", () => {
    const v = verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "6x8’ PZ4, subiendo puerto", contexto: null, nivel: 10 });
    expect(v.violaciones.join()).toMatch(/no lee .* entero/);
  });

  it("rechaza otra zona", () => {
    const v = verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "5x6' Z5 r=3' Z1", contexto: null, nivel: 10 });
    expect(v.violaciones.join()).toMatch(/zona de trabajo es Z5/);
  });

  it("rechaza la ley dura (tramo de 30' en llano)", () => {
    const v = verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "2x30' Z4 r=5' Z1", contexto: null, nivel: 10 });
    expect(v.violaciones.join()).toMatch(/tramo continuo de 30'/);
  });

  it("...pero si ÉL pide puerto, ese tramo vale; si solo lo dice la propuesta, no (B1)", () => {
    const v = verificarPrincipal({ pedido: { ...DOS_HORAS_Z4, contexto: "subiendo puerto" }, principal: "2x30' Z4 r=5' Z1", contexto: "subiendo puerto", nivel: 10 });
    expect(v.violaciones).toEqual([]);
    const ia = verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "2x30' Z4 r=5' Z1", contexto: "subiendo puerto", nivel: 10 });
    expect(ia.violaciones.join()).toMatch(/tramo continuo de 30'/);
  });

  it("rechaza lo que no cabe en la duración", () => {
    const v = verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "8x10' Z4 r=5' Z1", contexto: null, nivel: 10 });
    expect(v.violaciones.join()).toMatch(/no cabe/);
  });

  it("rechaza la forma que no se pidió", () => {
    const v = verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "20' Z4", contexto: null, nivel: 10 });
    expect(v.violaciones.join()).toMatch(/se pidió series/);
  });

  it("si ya es un peldaño del nivel, lo dice (es «encontrado»)", () => {
    const v = verificarPrincipal({
      pedido: DOS_HORAS_Z4,
      principal: "16x1' PZ4 en llano R':1'PZ1",
      contexto: null,
      nivel: 10,
      espina: [{ workout_id: 7, variation_index: 1, texto: "16x1’ PZ4 en llano R’:1’PZ1" }],
    });
    expect(v.duplicadoDe?.workout_id).toBe(7);
  });
});

describe("la escalera del bloque", () => {
  it("3+1 en 4 semanas pide 4; en 8, 7; sin descarga, una por semana con tope 10", () => {
    expect(peldanosDelBloque(semanasDelBloque(4, "3+1"))).toEqual({ cargas: 3, descarga: true, total: 4, siguientes: 2 });
    expect(peldanosDelBloque(semanasDelBloque(8, "3+1"))).toEqual({ cargas: 6, descarga: true, total: 7, siguientes: 5 });
    expect(peldanosDelBloque(semanasDelBloque(12, "sin")).total).toBe(10);
  });

  const pide = peldanosDelBloque(semanasDelBloque(4, "3+1"));

  it("una escalera con sentido pasa y se guarda en su orden: descarga, base, +1, +2", () => {
    const e = verificarEscalera(
      { base: "8x3' Z4 r=2' Z1", siguientes: ["9x3' Z4 r=2' Z1", "10x3' Z4 r=2' Z1"], descarga: "6x3' Z4 r=2' Z1" },
      pide,
      "ciclismo",
      "Z4",
    );
    expect(e.violaciones).toEqual([]);
    expect(e.orden.map((p) => p.papel)).toEqual(["descarga", "base", "carga", "carga"]);
    expect(e.orden[2]!.etiqueta).toBe("+1 rep");
  });

  it("rechaza un paso que baja, uno que salta más del 15 % y una descarga que no baja", () => {
    const e = verificarEscalera(
      { base: "8x3' Z4 r=2' Z1", siguientes: ["7x3' Z4 r=2' Z1", "12x3' Z4 r=2' Z1"], descarga: "9x3' Z4 r=2' Z1" },
      pide,
      "ciclismo",
      "Z4",
    );
    const t = e.violaciones.join(" | ");
    expect(t).toMatch(/paso 2 baja/);
    expect(t).toMatch(/paso 3 sube un 71 %/);
    expect(t).toMatch(/descarga no queda por debajo/);
  });

  it("rechaza que le falten pasos o la descarga, y una meseta entera", () => {
    const e = verificarEscalera({ base: "8x3' Z4 r=2' Z1", siguientes: ["8x3' Z4 r=2' Z1"], descarga: null }, pide, "ciclismo", "Z4");
    const t = e.violaciones.join(" | ");
    expect(t).toMatch(/trae 2 pasos de carga y el bloque pide 3/);
    expect(t).toMatch(/falta la descarga/);
    expect(t).toMatch(/meseta entera/);
  });
});

describe("su pedido del 16-oct: «tres series de 5 minutos con dos de descanso»", () => {
  const SU_PEDIDO = leerPedido("dos horas de bici con tres series de 5 minutos en z4 con dos de descanso");

  it("«3x(5'PZ4 r=2'PZ2)R=10'» no vale: UNA repetición entre paréntesis y 12’ de descanso real", () => {
    const v = verificarPrincipal({ pedido: SU_PEDIDO, principal: "3x(5'PZ4 r=2'PZ2)R=10'", contexto: null, nivel: 10 });
    const t = v.violaciones.join(" | ");
    expect(t).toContain("«3x(5'PZ4 r=2'PZ2)R=10'» mete UNA sola repetición entre paréntesis con su r=");
    expect(t).toContain("escribe «3x5'PZ4 r=2'PZ2», sin paréntesis");
    expect(t).toContain("se pidió 2’ de descanso entre repeticiones y el descanso real entre un esfuerzo y el siguiente es 12’");
    expect(v.ok).toBe(false);
  });

  it("lo que pidió, «3x5' PZ4 r=2' PZ2», pasa", () => {
    const v = verificarPrincipal({ pedido: SU_PEDIDO, principal: "3x5' PZ4 r=2' PZ2", contexto: null, nivel: 10 });
    expect(v.violaciones).toEqual([]);
  });

  it("otra cuenta de repeticiones, otra dosis u otro descanso: violación literal", () => {
    const t = (principal: string) => verificarPrincipal({ pedido: SU_PEDIDO, principal, contexto: null, nivel: 10 }).violaciones.join(" | ");
    expect(t("4x5' PZ4 r=2' PZ1")).toMatch(/se pidieron 3 repeticiones en Z4 y tiene 4/);
    expect(t("3x6' PZ4 r=2' PZ1")).toMatch(/se pidieron repeticiones de 5’ y tiene una de 6’/);
    expect(t("3x5' PZ4 r=4' PZ1")).toMatch(/se pidió 2’ de descanso .* es 4’/);
    // Dentro del grano de su recuperación (30" de 2' para arriba), vale.
    expect(t("3x5' PZ4 r=2'30\" PZ1")).not.toMatch(/descanso/);
  });

  it("paréntesis que envuelven una sola repetición, aunque no lleven r=: violación con cómo escribirlo", () => {
    const v = verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "6x(5' PZ4)R=3'", contexto: null, nivel: 10 });
    expect(v.violaciones.join()).toContain("«6x(5' PZ4)R=3'»: paréntesis que envuelven una sola repetición; escribe «6x5' PZ4 r=3'», sin paréntesis");
  });

  it("los grupos de verdad no se tocan: «4x(3’Z5 r=1’ +1’Z5)R=3’» y «2x(4x3' Z4 r=1' Z1)R=5' Z1»", () => {
    const z5 = leerPedido("1h carrera series Z5");
    expect(verificarPrincipal({ pedido: z5, principal: "4x(3’Z5 r=1’ +1’Z5)R=3’", contexto: null, nivel: 10 }).violaciones).toEqual([]);
    expect(verificarPrincipal({ pedido: DOS_HORAS_Z4, principal: "2x(4x3' Z4 r=1' Z1)R=5' Z1", contexto: null, nivel: 10 }).violaciones).toEqual([]);
  });
});

/**
 * Los metros en el agua, con SUS peldaños de N10 de natación (workouts, leídos
 * el 17-oct-2026). Caracterización de lo que hace el camino de natación, con
 * las salidas y el contraste P11 ya cerrados (revisión del 17-oct:
 * `docs/specs/autoria-directa-entrenador/swim-pro-revision-2026-10-17.md`).
 */
describe("los metros en el agua (sus peldaños reales)", () => {
  const SUYOS_N10: ReadonlyArray<[number, string, string]> = [
    [568, "Z6", "3x(10x50Z6 C/1’) R=200Z1"],
    [585, "Z6", "3x(6x50Z6 C/1’) R=200Z1"],
    [621, "Z6", "6x150/60\"Z6"],
    [637, "Z6", "6x200/90\"Z6"],
    [643, "Z6", "3x(5x100Z6 C/1’45)R=200Z1"],
    [647, "Z7", "9x100 Z7 c/4’"],
    [582, "Z8", "4x50 c/1:45 Z8"],
  ];

  it("lo que se copia (las líneas del marco) suma lo mismo que el TOTAL; el marco, a 100 m", () => {
    for (const [, zona, texto] of SUYOS_N10) {
      for (const metros of [2500, 3000, 4000]) {
        const pedido = leerPedido(`natación ${metros} m ${zona}`);
        const v = verificarPrincipal({ pedido, principal: texto, contexto: null, nivel: 10 });
        expect(v.medida.entera).toBe(true);
        const m = v.marco!;
        for (const pieza of [m.calentamiento, m.restoAntes, m.restoDespues]) expect(pieza % 100).toBe(0);
        const lineas = lineasDeLaSesion(m, texto, null);
        const suma = lineas.reduce((t, l) => t + (l === texto ? v.medida.total! : Number(/^\d+/.exec(l)![0])), 0);
        expect(suma).toBe(m.total);
        // Cuando cabe: con resto, el total queda a medio grano (50 m) o menos de
        // lo pedido; sin resto, puede pasarse hasta la tolerancia (10 %): su
        // 3x(6x50Z6 C/1’) R=200Z1 (1500 m) en 3000 m da 1800 + 1500 = 3300 m.
        if (m.cabe && m.resto > 0) expect(Math.abs(m.total - metros)).toBeLessThanOrEqual(50);
        if (m.cabe) expect(m.total).toBeLessThanOrEqual(metros * 1.1);
      }
    }
  });

  it("una principal que no es múltiplo de 25 no pasa (ley dura)", () => {
    const pedido = leerPedido("natación 3000 m Z6");
    const v = verificarPrincipal({ pedido, principal: "8x110Z6 C/1’45", contexto: null, nivel: 10 });
    expect(v.violaciones.join(" | ")).toMatch(/110 m no es múltiplo de 25/);
  });

  it("su calentamiento de N10 son 1.800 m: en 1.500 m no cabe ninguna principal", () => {
    expect(calentamientoDeDoctrina("natacion", "Z6", 10)).toBe(1800);
    const pedido = leerPedido("natación 1500 m Z6");
    const v = verificarPrincipal({ pedido, principal: "6x150/60\"Z6", contexto: null, nivel: 10 });
    expect(v.violaciones.join(" | ")).toMatch(/no cabe/);
  });

  /**
   * Su N10 de natación en la BD (leído el 17-oct-2026): umbral 65 s/100 m
   * (`level_thresholds`) y las bandas de `zone_definitions`. El ritmo de la
   * zona, con `zonePaceSecondsPer100` (lo mismo que `ritmoDeLaZonaN10`).
   */
  const BANDAS: Record<string, [number, number]> = { Z3: [0.85, 0.94], Z4: [0.94, 1.05], Z6: [1.12, 1.2], Z7: [1.2, 1.35], Z8: [1.35, 1.6] };
  const ritmo = (z: string) => zonePaceSecondsPer100({ thresholdPaceSeconds: 65, pctLow: BANDAS[z]![0], pctHigh: BANDAS[z]![1] });

  it("una salida imposible para su ritmo (8x100Z6 C/1’) no pasa; sin ritmo no se finge ninguna horquilla (17-oct)", () => {
    const pedido = leerPedido("natación 3000 m Z6");
    const conRitmo = verificarPrincipal({ pedido, principal: "8x100Z6 C/1’", contexto: null, nivel: 10, ritmoSegPor100: ritmo("Z6") });
    expect(conRitmo.violaciones.join(" | ")).toMatch(/8x100 C\/1’/);
    const sinRitmo = verificarPrincipal({ pedido, principal: "8x100Z6 C/1’", contexto: null, nivel: 10 });
    expect(sinRitmo.violaciones.join(" | ")).not.toMatch(/salida|C\/1’/);
    // Ya no hay techo de 400 s por 100 m: una salida larga en Z7 no es un fallo.
    const z7 = verificarPrincipal({ pedido: leerPedido("natación 3000 m Z7"), principal: "6x75 Z7 c/6’", contexto: null, nivel: 10, ritmoSegPor100: ritmo("Z7") });
    expect(z7.violaciones.join(" | ")).not.toMatch(/por 100 m/);
  });

  it("con el ritmo de la zona del nivel, el piso de descanso real (`salidasBajoPiso`): 100 c/1’20 en Z3 deja ~7\" y el piso de Z3 son 10\"", () => {
    const pedido = leerPedido("natación 3000 m Z3");
    const sin = verificarPrincipal({ pedido, principal: "10x100Z3 C/1’20", contexto: null, nivel: 10 });
    expect(sin.violaciones.join(" | ")).not.toMatch(/salida/);
    const con = verificarPrincipal({ pedido, principal: "10x100Z3 C/1’20", contexto: null, nivel: 10, ritmoSegPor100: ritmo("Z3") });
    expect(con.violaciones.join(" | ")).toMatch(/10x100 C\/1’20: la salida de 80s deja 7s de descanso real .* por debajo del piso de Z3 \(10s\)/);
  });

  it("sus salidas reales de N10 pasan, con y sin ritmo", () => {
    for (const [, zona, texto] of SUYOS_N10) {
      const pedido = leerPedido(`natación 4000 m ${zona}`);
      for (const r of [null, ritmo(zona)]) {
        const v = verificarPrincipal({ pedido, principal: texto, contexto: null, nivel: 10, ritmoSegPor100: r });
        expect(v.violaciones.filter((x) => /salida/.test(x)), `${texto} (${r})`).toEqual([]);
      }
    }
  });

  it("su contraste dentro de la serie (P11) se lee entero y es trabajo en la zona pedida", () => {
    for (const [texto, zona] of [
      ["12x50 (25X-25Z1)", "Z6"],
      ["8x100 1Z4-1Z1", "Z4"],
      ["8x25/10\" 1Z4-1Z1", "Z4"],
      ["4x50/10\" 25X-25Z1", "Z6"],
    ] as const) {
      const pedido = leerPedido(`natación 3000 m ${zona}`);
      const v = verificarPrincipal({ pedido, principal: texto, contexto: null, nivel: 10 });
      expect(v.medida.entera, texto).toBe(true);
      expect(v.violaciones, texto).toEqual([]);
    }
  });
});
