/**
 * Los casos de la validación del 16-oct (engram `validacion/pide-un-entreno-
 * proponer`): 14 pedidos reales, 13 propuestas que PASABAN la verificación y
 * 8 «durísimas, mal enfocadas o rotas». Cada uno, con la salida esperada.
 */
import { describe, expect, it } from "vitest";

import { construirPromptDelPedido, verificarPropuesta, type EntradaDelPedido } from "@/lib/ai/pedido-de-entreno";
import { leerPedido } from "@/lib/library/pedido/leer-pedido";
import { verificarPrincipal } from "@/lib/library/pedido/verificar";
import { descansosSeguidosArriba, violacionesDeLeyDura } from "@/lib/workouts/ley-dura";
import { parseWorkoutDescription } from "@/lib/workouts/parser";

const ley = (t: string, d: "ciclismo" | "carrera" = "ciclismo", z = "Z4") => violacionesDeLeyDura(parseWorkoutDescription(t, d).structure!, d, z).join(" | ");
const ver = (pedido: string, principal: string) => verificarPrincipal({ pedido: leerPedido(pedido), principal, contexto: null, nivel: 10 }).violaciones.join(" | ");

/** Sus peldaños de bici·Z4 en llano (la celda de mantenimiento, medida por el validador). */
const SUYOS_BICI_Z4 = ["16x1’ PZ4 en llano R’:1’PZ1", "15x2’ PZ4 en llano R’:2’PZ1", "11x2’ PZ4 en llano R’:2’PZ1", "20x1’ PZ4 en llano R’:1’PZ1"];

describe("#1 «2 h bici series Z4» daba 8x10' PZ4 r=2' (80' de Z4)", () => {
  it("el techo de la ley dura (Z4 60’) lo tumba", () => {
    expect(ver("2 h bici series Z4", "8x10' PZ4 r=2' PZ1")).toMatch(/80' de trabajo en Z4: el techo por sesión es 60'/);
  });

  it("y contra lo suyo: más trabajo en zona que su peldaño más grande de N10", () => {
    const entrada: EntradaDelPedido = { pedido: leerPedido("2 h bici series Z4"), nivel: 10, peldanosDeLaCelda: [], suyos: SUYOS_BICI_Z4 };
    const v = verificarPropuesta(entrada, { principal: "8x10' PZ4 r=2' PZ1", contexto: null, zona_del_resto: null });
    expect(v.violaciones.join(" | ")).toMatch(/lleva 80’ de trabajo en Z4 y el peldaño más grande de N10 lleva 30’/);
  });

  it("el prompt dice que la duración es la de la SESIÓN, su listón y el techo", () => {
    const { prompt } = construirPromptDelPedido({ pedido: leerPedido("2 h bici series Z4"), nivel: 10, peldanosDeLaCelda: [], suyos: SUYOS_BICI_Z4 });
    expect(prompt).toMatch(/La SESIÓN dura 120’/);
    expect(prompt).toMatch(/La principal NO tiene que llenar la sesión/);
    expect(prompt).toMatch(/Trabajo en Z4: sus sesiones de N10 llevan de 16’ a 30’; el techo por sesión es 60’\. No pases de ahí\./);
  });
});

describe("#2 «3 h fondo» daba 4x40' r=5' (justo 3 h × 1,1 con el marco)", () => {
  it("el prompt ya no le pide llenar: la sesión dura 180’ y la principal no tiene que llenarla", () => {
    const { prompt } = construirPromptDelPedido({ pedido: leerPedido("3h bici fondo"), nivel: 10, peldanosDeLaCelda: [] });
    expect(prompt).toMatch(/La SESIÓN dura 180’/);
    expect(prompt).toMatch(/no tiene que llenar la sesión/i);
    expect(prompt).not.toMatch(/dura como mucho/);
  });
});

describe("#3 «Z2 con cambios de ritmo»: la regla 2 los hacía imposibles", () => {
  const PEDIDO = "1h30 bici Z2 con cambios de ritmo";

  it("«6x(10’ PZ2 + 1’ PZ3)» pasa", () => {
    expect(ver(PEDIDO, "6x(10’ PZ2 + 1’ PZ3)")).toBe("");
  });

  it("los cambios escritos en la MISMA zona no son cambios", () => {
    expect(ver(PEDIDO, "5x(12'Z2+3x20\"PZ2 r=30\"Z2)")).toMatch(/no hay ninguno por encima de Z2/);
  });

  it("un «cambio» largo o que se come la sesión no es un cambio", () => {
    expect(ver(PEDIDO, "4x(10’ PZ2 + 5’ PZ3)")).toMatch(/un cambio de ritmo dura como mucho 2’/);
    expect(ver(PEDIDO, "6x(4’ PZ2 + 2’ PZ3)")).toMatch(/suman más del 25 %/);
  });

  it("sin pedir cambios, otra zona sigue siendo otra zona", () => {
    expect(ver("1h30 bici Z2", "6x(10’ PZ2 + 1’ PZ3)")).toMatch(/la zona de trabajo es Z3 y se pidió Z2/);
  });
});

describe("#5 «3x(5' PZ4 r=2'PZ2)R=20'» pasaba", () => {
  it("la ley la tumba: dos descansos seguidos, y el paréntesis de una sola", () => {
    expect(ley("3x(5' PZ4 r=2'PZ2)R=20'")).toMatch(/dos descansos seguidos/);
    expect(ver("2 h bici series Z4", "3x(5' PZ4 r=2'PZ2)R=20'")).toMatch(/mete UNA sola repetición entre paréntesis/);
  });

  it("y a cualquier nivel de anidado", () => {
    expect(ley("2x(3x(5' PZ4 r=2'PZ2)R=20')R=5'")).toMatch(/dos descansos seguidos/);
  });

  it("la R= de una serie no pasa de 2 veces su trabajo", () => {
    expect(ley("3x(2x5' PZ4 r=2' PZ1)R=25' PZ1")).toMatch(/R=25' entre series con 10' de trabajo por serie: como mucho 2 veces el trabajo/);
    expect(ley("2x(4x3' Z4 r=1' Z1)R=5' Z1", "carrera")).toBe("");
  });
});

describe("#6 la escalera de bici·Z4 pasaba el techo de 60’", () => {
  it("cada paso pasa por la ley dura: 6x11’ (66’) no vale", () => {
    expect(ver("2 h bici series Z4", "6x11’ PZ4 r=2’ PZ1")).toMatch(/66' de trabajo en Z4: el techo por sesión es 60'/);
  });
});

describe("los descansos de su doctrina (repertorio-de-descanso.ts) — y sus números", () => {
  it("bici·Z4 en llano 1’-2’; carrera Z4 30”-5’, Z5 45”-5’; carrera Z3 2’-4’ (n=7)", async () => {
    const { horquillaDeDescanso } = await import("@/lib/workouts/repertorio-de-descanso");
    expect(horquillaDeDescanso("ciclismo", "Z4")).toMatchObject({ suelo: 60, techo: 120 });
    expect(horquillaDeDescanso("carrera", "Z4")).toMatchObject({ suelo: 30, techo: 300 });
    expect(horquillaDeDescanso("carrera", "Z5")).toMatchObject({ suelo: 45, techo: 300 });
    expect(horquillaDeDescanso("carrera", "Z3")).toMatchObject({ suelo: 120, techo: 240 });
  });
});

describe("la forma cuenta también las piezas de una zona más alta", () => {
  it("«3x5' PZ5 r=2' PZ1» pedido en Z4 es otra zona, pero NO «un continuo»", () => {
    const t = ver("2 h bici series Z4", "3x5' PZ5 r=2' PZ1");
    expect(t).toMatch(/la zona de trabajo es Z5 y se pidió Z4/);
    expect(t).not.toMatch(/continuo/);
  });
});

describe("16-oct, él en pantalla: «si te fijas pone dos recuperaciones» — «4x8' PZ4 r=2' PZ2 R=2' PZ1»", () => {
  const VIVA = "4x8' PZ4 r=2' PZ2 R=2' PZ1";

  it("la verificación lo caza ARRIBA (sin grupo): dos descansos seguidos", () => {
    expect(ley(VIVA)).toMatch(/dos descansos seguidos/);
    expect(ley("10' PZ4 r=2' R=3' 10' PZ4")).toMatch(/dos descansos seguidos/);
    // Su descanso entre series, con más trabajo detrás, no.
    expect(ley("4x3' PZ4 r=1' R=4' 4x3' PZ4 r=1'")).not.toMatch(/dos descansos seguidos/);
    expect(ley("4x8' PZ4 r=2' PZ2")).toBe("");
  });

  it("a la pantalla llega UN solo descanso, el suyo de esa celda (bici·Z4: sus extremos 1’-2’)", () => {
    const entrada: EntradaDelPedido = { pedido: leerPedido("2 h bici series Z4"), nivel: 10, peldanosDeLaCelda: [] };
    const v = verificarPropuesta(entrada, { principal: VIVA, contexto: null, zona_del_resto: null });
    expect(v.principal).toBe("4x8' PZ4 r=2' PZ2");
    expect(descansosSeguidosArriba(parseWorkoutDescription(v.principal, "ciclismo").structure!)).toBeNull();
    expect(v.correcciones?.[0]).toMatch(/«R=2' PZ1» fuera/);
    expect(v.violaciones.join(" | ")).not.toMatch(/dos descansos seguidos/);
  });

  it("y si sus extremos lo piden, el descanso que queda se acota: «4x8' PZ4 r=4' PZ2 R=2' PZ1» → r=2’", () => {
    const entrada: EntradaDelPedido = { pedido: leerPedido("2 h bici series Z4"), nivel: 10, peldanosDeLaCelda: [] };
    const v = verificarPropuesta(entrada, { principal: "4x8' PZ4 r=4' PZ2 R=2' PZ1", contexto: null, zona_del_resto: null });
    expect(v.principal).toBe("4x8' PZ4 r=2' PZ2");
  });
});
