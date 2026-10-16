import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "./parser";
import { pasoDePiscina, redondearAPiscina } from "./grano";
import {
  bajarTodasEnProporcion,
  cambiarDosis,
  cambiarDosisDeTodas,
  cambiarRecuperacion,
  cambiarReps,
  cambiarRepsDeTodas,
  cambiarRepsYDosis,
  cambiarSalida,
  cambiarVueltas,
  quitarUltimaSerie,
} from "./operadores";
import { diferencias, leerSesion } from "./sesion-leida";

/* Cada operador, sobre SUS textos (fixture del oráculo, 15-oct). Donde existe,
   el resultado se compara con el peldaño suyo que él escribió. */

const nado = (t: string) => leerSesion(t, "natacion", { zonaDeCelda: "Z6" })!;
const carrera = (t: string) => leerSesion(t, "carrera", { zonaDeCelda: "Z4" })!;
const bici = (t: string) => leerSesion(t, "ciclismo", { zonaDeCelda: "Z6" })!;
const mismaForma = (a: string, b: string, d: "natacion" | "ciclismo" | "carrera") => {
  const x = parseWorkoutDescription(a, d).structure!;
  const y = parseWorkoutDescription(b, d).structure!;
  const dif = diferencias(x.steps, y.steps);
  return Array.isArray(dif) && dif.length === 0;
};

describe("(a) repeticiones y vueltas", () => {
  it("quitarRep: su N10 #1 de natación·Z6·habilidad baja a su N9 #1", () => {
    const s = nado("3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1");
    const r = cambiarReps(s, s.piezas[1]!, 7)!;
    expect(r.operador).toBe("quitarRep");
    expect(r.texto).toBe("3x(200Z6 r=100Z1 + 7x50 Z6 C/1’ )R=200Z1");
  });

  it("ponerRep: su #2 sube una repetición del 100, salida intacta", () => {
    const s = nado("3x(200Z6 r=100Z1 + 4x100Z6 C/1’45)R=200Z1");
    expect(cambiarReps(s, s.piezas[1]!, 5)!.texto).toBe("3x(200Z6 r=100Z1 + 5x100Z6 C/1’45)R=200Z1");
  });

  it("quitarRep en varias piezas a la vez: su N10→N9 de natación·Z6·mantenimiento", () => {
    const s = nado("6x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30\" R=100Z1 + 6x50Z5 C/1’");
    const r = cambiarRepsDeTodas(s, new Map([[0, 5], [2, 5]]))!;
    expect(r.texto).toBe("5x50Z6 C/1’ R=150Z1 + 12x25Z6 C/30\" R=100Z1 + 5x50Z5 C/1’");
  });

  it("quitarVuelta: el N de `Nx(…)`, nada más", () => {
    const s = nado("3x(150Z6 r=100Z1 + 2x50 Z6 C/1’30) R=200Z1");
    expect(cambiarVueltas(s, 2)!.texto).toBe("2x(150Z6 r=100Z1 + 2x50 Z6 C/1’30) R=200Z1");
  });
});

describe("quitarUltimaSerie", () => {
  it("fuera `1’all out` de su pirámide de N7", () => {
    const s = bici("10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out");
    const r = quitarUltimaSerie(s)!;
    expect(r.texto).toBe("10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada");
    expect(r.volumen).toBe(s.volumen - 60);
  });

  it("y no actúa sobre una serie que no es una cadena de piezas sueltas", () => {
    expect(quitarUltimaSerie(carrera("6x4’Z4 r=2’Z1"))).toBeNull();
  });
});

describe("(b) dosis", () => {
  it("bajarDosis con SU salida: su N10 #2 baja a su N9 #2, texto exacto", () => {
    const s = nado("3x(200Z6 r=100Z1 + 4x100Z6 C/1’45)R=200Z1");
    const r = cambiarDosis(s, s.piezas[1]!, 75, 90)!;
    expect(r.operador).toBe("bajarDosis");
    expect(r.texto).toBe("3x(200Z6 r=100Z1 + 4x75Z6 C/1’30)R=200Z1");
  });

  it("subirDosis: su 2x25’ a 2x30’, la r= quieta", () => {
    const s = carrera("2x25’ Z4 r=5’ Z1");
    expect(cambiarDosis(s, s.piezas[0]!, 1800)!.texto).toBe("2x30’ Z4 r=5’ Z1");
  });

  it("no toca material ni estilo: `8x200/10\" BR PA Z2`", () => {
    const s = leerSesion('8x200/10" BR PA Z2', "natacion", { zonaDeCelda: "Z2" })!;
    expect(cambiarDosis(s, s.piezas[0]!, 150)!.texto).toBe('8x150/10" BR PA Z2');
  });

  it("bajarTodas: su pirámide de N7, cada pieza a su valor (§4)", () => {
    const s = bici("10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out");
    const r = cambiarDosisDeTodas(
      s,
      new Map([
        [0, { dosis: 480 }],
        [1, { dosis: 300 }],
        [2, { dosis: 240 }],
        [3, { dosis: 120 }],
      ]),
    )!;
    expect(r.operador).toBe("bajarTodas");
    expect(r.texto).toBe("8’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 2’PZ6/bajada; 1’all out");
  });

  it("subirTodas: su pirámide de N7 sube a su N10 #5", () => {
    const s = bici("10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out");
    const r = cambiarDosisDeTodas(
      s,
      new Map([
        [1, { dosis: 480 }],
        [2, { dosis: 360 }],
        [3, { dosis: 240 }],
        [4, { dosis: 120 }],
      ]),
    )!;
    expect(r.operador).toBe("subirTodas");
    expect(
      mismaForma(r.texto, "10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out", "ciclismo"),
    ).toBe(true);
  });

  it("todas en el MISMO sentido o ninguna", () => {
    const s = bici("10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out");
    expect(cambiarDosisDeTodas(s, new Map([[0, { dosis: 480 }], [1, { dosis: 480 }]]))).toBeNull();
  });
});

describe("la diagonal", () => {
  it("concentrar: 6x4’ → 5x5’, su #2 de carrera·Z4·N10", () => {
    const s = carrera("6x4’Z4 r=2’Z1");
    const r = cambiarRepsYDosis(s, s.piezas[0]!, 5, 300)!;
    expect(r.operador).toBe("concentrar");
    expect(r.texto).toBe("5x5’Z4 r=2’Z1");
  });

  it("trocear: 6x4’ → 7x3’30, escrito como él", () => {
    const s = carrera("6x4’Z4 r=2’Z1");
    const r = cambiarRepsYDosis(s, s.piezas[0]!, 7, 210)!;
    expect(r.operador).toBe("trocear");
    expect(r.texto).toBe("7x3’30Z4 r=2’Z1");
  });
});

describe("densidad: salida y recuperación", () => {
  it("abrirSalida: su 50 de `C/1’` a `C/1’15`", () => {
    const s = nado("3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1");
    const r = cambiarSalida(s, s.piezas[1]!, 75)!;
    expect(r.operador).toBe("abrirSalida");
    expect(r.texto).toBe("3x(200Z6 r=100Z1 + 8x50 Z6 C/1’15 )R=200Z1");
  });

  it("cerrarSalida: su 25 de `C/45\"` a `C/30\"` (N4→N5 #1)", () => {
    const s = nado("3x(150Z6 r=100Z1 + 6x25 Z6 C/45\" )R=200Z1");
    expect(cambiarSalida(s, s.piezas[1]!, 30)!.texto).toBe("3x(150Z6 r=100Z1 + 6x25 Z6 C/30\" )R=200Z1");
  });

  it("menosRecup: `r=5’` a `r=4’30`", () => {
    const s = carrera("2x25’ Z4 r=5’ Z1");
    const r = cambiarRecuperacion(s, s.piezas[0]!, 270)!;
    expect(r.operador).toBe("menosRecup");
    expect(r.texto).toBe("2x25’ Z4 r=4’30 Z1");
  });

  it("la `r=` en metros no se mueve nunca", () => {
    const s = nado("3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1");
    expect(cambiarRecuperacion(s, s.piezas[0]!, 120)).toBeNull();
  });
});

describe("la (b) en proporción del escalado de nivel — ya no mueve r= ni R=", () => {
  const piscina = (v: number, u: "m" | "s", todas: readonly { valor: number; unidad: "m" | "s" }[]) =>
    u === "m" ? redondearAPiscina(v, pasoDePiscina(todas.filter((x) => x.unidad === "m").map((x) => x.valor)), false) : v;

  it("su N10 #1 al 75 %: la larga baja, la r=100Z1 y la R=200Z1 se quedan", () => {
    const r = bajarTodasEnProporcion("3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1", 0.75, "natacion", piscina)!;
    expect(r.texto).toContain("r=100Z1");
    expect(r.texto).toContain("R=200Z1");
    expect(r.texto).toBe("3x(150Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1");
  });

  it("abandona si hay una cantidad que el lector no mide", () => {
    expect(bajarTodasEnProporcion('4x200/20". 75Z1-25DESC.', 0.75, "natacion", piscina)).toBeNull();
  });
});


describe("bajarTodasEnProporcion — la salida de una pieza que cambia de distancia (§8.5)", () => {
  const piscina = (v: number) => Math.max(25, Math.round(v / 25) * 25);
  it("sin `salidaPara` no se ofrece: un 50 a C/1’30 no pasa a ser un 25 a C/1’30", () => {
    expect(bajarTodasEnProporcion("8x50 Z6 C/1’30", 0.5, "natacion", piscina)).toBeNull();
  });
  it("con SU salida para la distancia nueva, sí, y la escribe como él", () => {
    const r = bajarTodasEnProporcion("8x50 Z6 C/1’30", 0.5, "natacion", piscina, () => 45);
    expect(r?.texto).toBe("8x25 Z6 C/45\"");
  });
  it("una pieza sin salida baja como siempre", () => {
    expect(bajarTodasEnProporcion("8x100 Z2", 0.75, "natacion", piscina)?.texto).toBe("8x75 Z2");
  });
});

describe("cambiarSalida — la salida nueva en SU notación, y releída da el número pedido", () => {
  const leer = (t: string) => leerSesion(t, "natacion", { zonaDeCelda: "Z6" })!;
  const releer = (t: string, i = 0) => leerSesion(t, "natacion", { zonaDeCelda: "Z6" })!.piezas[i]!.salidaValor;
  const casos: Array<[string, number, number, string]> = [
    // [su texto, pieza, salida pedida (s), lo que se escribe]
    ['6x25Z6 C/45"', 0, 50, '6x25Z6 C/50"'], // segundos siguen en segundos
    ['6x25Z6 C/45"', 0, 40, '6x25Z6 C/40"'],
    ["3x50Z6 C/1’30", 0, 95, "3x50Z6 C/1’35"],
    ["8x50 Z6 C/1’", 0, 65, "8x50 Z6 C/1’05"], // 1’ ↔ 1’05
    ["8x50 Z6 C/1’", 0, 55, '8x50 Z6 C/55"'],
    ['2x(4x50Z6 C/1’ + 4x25Z6 C/30")', 1, 35, '2x(4x50Z6 C/1’ + 4x25Z6 C/35")'], // nunca «35’»
  ];
  for (const [texto, i, salida, esperado] of casos) {
    it(`${texto} → ${salida} s = ${esperado}`, () => {
      const s = leer(texto);
      const a = cambiarSalida(s, s.piezas[i]!, salida);
      expect(a?.texto).toBe(esperado);
      expect(releer(a!.texto, i)).toBe(salida);
    });
  }

  it("el «§» no es una marca que el lector lea (0 filas en la base el 16-oct): no se deriva nada de él", () => {
    expect(leerSesion("6x25Z6 C/45§", "natacion", { zonaDeCelda: "Z6" })).toBeNull();
  });
});
