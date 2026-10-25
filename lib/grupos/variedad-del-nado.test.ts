import { describe, expect, it } from "vitest";

import {
  firmaDelNado,
  ordenarPorNoUsado,
  repeticionesDelPlan,
  respetaElVolumen,
  textosUsados,
  usosRecientes,
  type NadoDelPlan,
} from "./variedad-del-nado";

// La semana real de Adarraga (sep-oct 2026): el lunes repite tal cual dos semanas
// y luego cambia; el jueves mantiene la forma y sube el volumen.
const LUNES_A = `Natación\n2X 8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN`;
const LUNES_B = `Natación\n2X 8x75/15" 1-Z1 1-M/BZ/ESP 400/20" TUBO `;
const JUEVES_2x2 = `Natación\n12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x2`;
const JUEVES_2x3 = `Natación\n12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x3`;

function nado(id: string, weekStart: string, dia: number, titulo: string | null, workoutId: number | null = null): NadoDelPlan {
  return { id, weekStart, dia, disciplina: "natacion", titulo, workoutId };
}

const PLAN: NadoDelPlan[] = [
  nado("l1", "2026-09-28", 1, LUNES_A),
  nado("l2", "2026-10-05", 1, `  natación\n2X  8x75/15" 1-Z1 1-M/BZ/ESP 8x25/10" 1-PN `),
  nado("l3", "2026-10-12", 1, LUNES_B),
  nado("l4", "2026-10-19", 1, null, 2565),
  nado("l5", "2026-10-26", 1, null, 2565),
  nado("j1", "2026-09-28", 4, JUEVES_2x2),
  nado("j2", "2026-10-05", 4, JUEVES_2x2),
  nado("j3", "2026-10-12", 4, JUEVES_2x2),
  nado("j4", "2026-10-19", 4, JUEVES_2x3),
];

describe("firmaDelNado", () => {
  it("el entreno de la biblioteca manda sobre el texto", () => {
    expect(firmaDelNado({ workoutId: 7, titulo: "lo que sea" })).toBe("w:7");
  });
  it("el texto, sin mayúsculas ni espacios de más; vacío = no comparable", () => {
    expect(firmaDelNado({ workoutId: null, titulo: "  4x100  Z1 " })).toBe("t:4x100 z1");
    expect(firmaDelNado({ workoutId: null, titulo: "   " })).toBeNull();
  });
});

describe("repeticionesDelPlan (solo idéntico, N = 2)", () => {
  const r = repeticionesDelPlan(PLAN);
  it("avisa del lunes del 5-oct (mismo texto que el 28-sep) y no del 28-sep", () => {
    expect(r.get("l2")).toEqual({ semanasSeguidas: 2, avisa: true });
    expect(r.has("l1")).toBe(false);
  });
  it("el mismo peldaño de la biblioteca también es el mismo nado", () => {
    expect(r.get("l5")).toEqual({ semanasSeguidas: 2, avisa: true });
    expect(r.has("l4")).toBe(false);
  });
  it("cuenta hacia atrás las semanas seguidas", () => {
    expect(r.get("j3")).toEqual({ semanasSeguidas: 3, avisa: true });
  });
  it("la misma forma con más volumen (2x2 → 2x3) es su progresión: no avisa", () => {
    expect(r.has("j4")).toBe(false);
  });
  it("N es un parámetro: con 3, la segunda semana repite pero no avisa", () => {
    const r3 = repeticionesDelPlan(PLAN, 3);
    expect(r3.get("l2")).toEqual({ semanasSeguidas: 2, avisa: false });
    expect(r3.get("j3")?.avisa).toBe(true);
  });
  it("ni otra disciplina ni lo borrado cuentan", () => {
    const otros: NadoDelPlan[] = [
      { ...nado("c1", "2026-09-28", 2, "10x400"), disciplina: "carrera" },
      { ...nado("c2", "2026-10-05", 2, "10x400"), disciplina: "carrera" },
      { ...nado("b1", "2026-09-28", 3, "4x100Z1"), borrado: true },
      nado("b2", "2026-10-05", 3, "4x100Z1"),
    ];
    expect(repeticionesDelPlan(otros).size).toBe(0);
  });
});

describe("usosRecientes y ordenarPorNoUsado", () => {
  it("lo de ese día en las semanas de antes, con hace cuántas", () => {
    const u = usosRecientes(PLAN, { weekStart: "2026-10-26", dia: 1 });
    expect(u.get("w:2565")).toBe(1);
    expect(u.get(firmaDelNado({ workoutId: null, titulo: LUNES_B })!)).toBe(2);
    expect(u.get(firmaDelNado({ workoutId: null, titulo: LUNES_A })!)).toBe(3);
    expect(textosUsados(u)).toHaveLength(2);
  });
  it("lo no usado delante; lo usado hace más, antes que lo de la semana pasada", () => {
    const u = usosRecientes(PLAN, { weekStart: "2026-10-26", dia: 1 });
    const orden = ordenarPorNoUsado(
      [
        { clave: "a", workoutId: 2565, texto: "x" },
        { clave: "b", workoutId: null, texto: LUNES_A },
        { clave: "c", workoutId: null, texto: "6x200Z1" },
      ],
      u,
    );
    expect(orden.map((a) => [a.clave, a.usadaHace])).toEqual([
      ["c", null],
      ["b", 3],
      ["a", 1],
    ]);
  });
});

describe("respetaElVolumen", () => {
  it("±5 % de la principal; sin referencia, todo vale", () => {
    expect(respetaElVolumen(1450, 1400)).toBe(true);
    expect(respetaElVolumen(1500, 1400)).toBe(false);
    expect(respetaElVolumen(null, 1400)).toBe(false);
    expect(respetaElVolumen(900, null)).toBe(true);
  });
});
