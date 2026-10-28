/**
 * Una sesión de piscina real, escrita por el entrenador, que «Hoy» del atleta
 * maquetaba mal (28-oct-2026). Dos causas, las dos en el lector:
 *
 *  1 · `4x150/15" 50Z1-25BZ`: `splitSpaceGluedBlocks` partía la línea (el
 *      `50Z1` parece abrir bloque) y `swimRepBreakdownFits` solo la volvía a
 *      pegar si el desglose sumaba EXACTO los 150; 75 que caben ×2 no pasaban,
 *      así que la regla dictada de `parseSwimBreakdown` nunca llegaba a verlo.
 *  2 · `4x150/15" 25 sensaciones - 25 Z1`: «sensaciones» no estaba en su
 *      vocabulario (`SWIM_MARK_PATTERNS`, `vocabulario-natacion.ts`).
 */
import { describe, expect, it } from "vitest";

import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";

const nado = (t: string) => parseWorkoutDescription(t, "natacion");
const metros = (t: string) => summarizeWorkload(nado(t).structure!).total_distance_m;

describe("1 · el desglose pegado que cabe un número exacto de veces se lee dentro de la repetición", () => {
  it('`4x150/15" 50Z1-25BZ` = 4 × [(50 Z1 + 25 braza) ×2 + 15″], leída entera', () => {
    const t = '4x150/15" 50Z1-25BZ';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.executionNotes ?? "").toBe("");
    const rep = r.structure!.steps[0]!;
    expect(rep).toMatchObject({ type: "repeat", reps: 4 });
    expect(rep.children).toEqual([
      { type: "interval", distance_m: 50, target: { zone: "Z1" } },
      { type: "interval", distance_m: 25, stroke: "braza" },
      { type: "interval", distance_m: 50, target: { zone: "Z1" } },
      { type: "interval", distance_m: 25, stroke: "braza" },
      { type: "rest", duration_s: 15 },
    ]);
    expect(metros(t)).toBe(600);
  });

  it("con otras siglas detrás del guion y con espacio también", () => {
    for (const t of ['4x150/15" 50Z1-25ESP', '4x150/15" 50Z1-25 BZ', '4x150/15" 50Z1-25 DESC']) {
      expect(nado(t).status, t).toBe("parsed");
      expect(nado(t).executionNotes ?? "", t).toBe("");
      expect(metros(t), t).toBe(600);
    }
  });

  it("lo que ya se leía sigue igual: la suma exacta y el desglose escrito entero", () => {
    expect(nado('4x100/15" 50Z1-50BZ').status).toBe("parsed");
    expect(metros('4x100/15" 50Z1-50BZ')).toBe(400);
    expect(nado('4x150/15" 50Z1-25BZ-50Z1-25BZ').status).toBe("parsed");
    expect(metros('4x150/15" 50Z1-25BZ-50Z1-25BZ')).toBe(600);
  });

  it("un desglose que NO cabe exacto no se pega: la cabecera mide sola, como siempre", () => {
    // 50 + 20 = 70 no cabe en 150 ni lo completa: no se inventa nada.
    const r = nado('4x150/15" 50Z1-20BZ');
    expect(r.structure!.steps[0]).toMatchObject({ type: "repeat", reps: 4 });
    expect(r.structure!.steps[0]!.children![0]).toMatchObject({ type: "interval", distance_m: 150 });
  });
});

describe("2 · «sensaciones» es su palabra: se queda literal en la nota del trozo", () => {
  it('`4x150/15" 25 sensaciones - 25 Z1` = 4 × [(25 sensaciones + 25 Z1) ×3 + 15″], leída entera', () => {
    const t = '4x150/15" 25 sensaciones - 25 Z1';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.executionNotes ?? "").toBe("");
    const rep = r.structure!.steps[0]!;
    expect(rep).toMatchObject({ type: "repeat", reps: 4 });
    const trabajo = rep.children!.filter((s) => s.type === "interval");
    expect(trabajo).toHaveLength(6);
    expect(trabajo.filter((_, i) => i % 2 === 0).every((s) => s.distance_m === 25 && s.note === "sensaciones")).toBe(true);
    expect(trabajo.filter((_, i) => i % 2 === 1).every((s) => s.distance_m === 25 && s.target?.zone === "Z1")).toBe(true);
    expect(rep.children!.at(-1)).toEqual({ type: "rest", duration_s: 15 });
    expect(metros(t)).toBe(600);
  });

  it("en singular y con tilde también", () => {
    expect(nado('4x50/15" 25 sensación - 25 Z1').status).toBe("parsed");
    expect(nado('4x50/15" 25 SENSACION - 25 Z1').status).toBe("parsed");
  });
});

describe("las otras cuatro líneas de la misma sesión, que ya salían bien, siguen igual", () => {
  it.each([
    ['8x50/10" 25PMD-25prog', 400],
    ['4x150/15" AL VML', 600],
    ['8x25/10" Prog 1-4', 200],
    ['8x50/10" 25X-25Z1', 400],
  ] as const)("%s", (t, m) => {
    expect(nado(t).status).toBe("parsed");
    expect(metros(t)).toBe(m);
  });
});

/*
 * 3 · Una palabra que el lector NO conoce dentro de un desglose que cuadra
 * (28-oct-2026): el entreno sigue `partial` (dice la verdad), pero el lector
 * dice que lo ÚNICO que lo degrada es esa palabra, literal en la nota de su
 * trozo y con todos los metros leídos (`palabrasSinTraducir`). Lo usa la
 * maqueta (`entreno-por-bloques.ts`) para no partir la fila.
 */
describe("3 · palabrasSinTraducir: la palabra suelta en un desglose que cuadra", () => {
  it('`4x100/15" 50 garabato - 50 Z1`: partial, todos los metros, y la palabra en la nota del trozo', () => {
    const r = nado('4x100/15" 50 garabato - 50 Z1');
    expect(r.status).toBe("partial");
    expect(r.palabrasSinTraducir).toEqual(["garabato"]);
    expect(metros('4x100/15" 50 garabato - 50 Z1')).toBe(400);
    const rep = r.structure!.steps[0]!;
    expect(rep.children![0]).toMatchObject({ type: "interval", distance_m: 50, note: "garabato" });
  });
  it("lo que se pierde de verdad NO lleva palabras sin traducir", () => {
    // Prosa que no es de ningún trozo: va a notas, no a la nota de un trozo medido.
    expect(parseWorkoutDescription(`2x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=5') en llano`, "ciclismo").palabrasSinTraducir).toBeUndefined();
    // Un desglose que no cuadra: la repetición se queda con su texto entero.
    expect(nado('4x100/15" 25 garabato 25 Z1 10').palabrasSinTraducir).toBeUndefined();
    // Una cadena de alternativas no es una palabra suelta.
    expect(nado('4x100/15" 50 remadas/técnica/nado - 50 Z1').palabrasSinTraducir).toBeUndefined();
    // Prosa detrás del desglose que no es de ningún trozo («pensando»): va a notas, no a la de un trozo.
    expect(nado('4x100/15" 50 garabato - 50 Z1 pensando').palabrasSinTraducir).toBeUndefined();
    // Una palabra suelta junto a otra pérdida en la misma sesión: tampoco.
    expect(nado('4x100/15" 50 garabato - 50 Z1 200 muy suave pensando en otra cosa').palabrasSinTraducir).toBeUndefined();
  });
  it("lo que se lee entero no lo lleva", () => {
    expect(nado('4x150/15" 25 sensaciones - 25 Z1').palabrasSinTraducir).toBeUndefined();
  });
});

/*
 * 4 · La COLA de un desglose (28-oct-2026, `colaDelDesglose`): lo que
 * `extractModifiers` apartaba detrás del último trozo se perdía en silencio
 * con el entreno `parsed`. Ahora, si es vocabulario suyo, es del ÚLTIMO trozo
 * (lo que va detrás del número de un trozo es de ese trozo); si no, va a notas
 * con el entreno `partial`. Medido sobre el corpus el mismo día (770 sesiones
 * de nado de la biblioteca + 464 descripciones de asignaciones): ninguna línea
 * real caía aquí; sí líneas de los tests y del pedido de técnica.
 */
describe("4 · la cola de un desglose no se pierde", () => {
  const PROSA_EN_OTRA_LINEA = '4x100/15" 50 garabato - 50 Z1\nmuy suave pensando en otra cosa';

  it('`4x100/15" 50 Z2 - 50 Z1 pensando`: los 400 m, y «pensando» a notas con el entreno partial', () => {
    const t = '4x100/15" 50 Z2 - 50 Z1 pensando';
    const r = nado(t);
    expect(r.status).toBe("partial");
    expect(r.executionNotes).toBe("pensando");
    expect(r.palabrasSinTraducir).toBeUndefined();
    expect(r.structure!.steps[0]!.children).toEqual([
      { type: "interval", distance_m: 50, target: { zone: "Z2" } },
      { type: "interval", distance_m: 50, target: { zone: "Z1" } },
      { type: "rest", duration_s: 15 },
    ]);
    expect(metros(t)).toBe(400);
  });

  it('`4x100/15" 50 Z2 - 50 Z1 AL pa`: el material de cola es del último trozo, y sigue parsed', () => {
    const t = '4x100/15" 50 Z2 - 50 Z1 AL pa';
    const r = nado(t);
    expect(r.status).toBe("parsed");
    expect(r.executionNotes ?? "").toBe("");
    expect(r.structure!.steps[0]!.children).toEqual([
      { type: "interval", distance_m: 50, target: { zone: "Z2" } },
      { type: "interval", distance_m: 50, target: { zone: "Z1" }, equipment: ["aletas", "palas"] },
      { type: "rest", duration_s: 15 },
    ]);
    expect(metros(t)).toBe(400);
  });

  it("`br` de cola: brazada con pull en el último trozo", () => {
    const r = nado('4x100/15" 50 Z2 - 50 Z1 br');
    expect(r.status).toBe("parsed");
    expect(r.structure!.steps[0]!.children![1]).toMatchObject({ mode: "brazada", equipment: ["pull_buoy"] });
    expect(r.structure!.steps[0]!.children![0]!.equipment).toBeUndefined();
  });

  it("la palabra de cola de las líneas de los tests: «nado», «DESC», «TEC PUÑOS», en su trozo", () => {
    expect(nado('4x50/15" 25 patada 25 nado').structure!.steps[0]!.children![1]).toEqual({ type: "interval", distance_m: 25, mode: "nado" });
    expect(nado('4x100/10" 75Z1-25 DESC').structure!.steps[0]!.children![1]).toEqual({ type: "interval", distance_m: 25, note: "DESC" });
    expect(nado("4x100 75 Z1-25 TEC PUÑOS").structure!.steps[0]!.children![1]).toEqual({ type: "interval", distance_m: 25, mode: "tecnica", note: "PUÑOS" });
  });

  it("material y una palabra sin traducir: la cola ENTERA a notas, sin inventarle trozo", () => {
    const r = nado('4x100/15" 50 Z2 - 50 Z1 AL pensando');
    expect(r.status).toBe("partial");
    expect(r.executionNotes).toBe("AL pensando");
    expect(metros('4x100/15" 50 Z2 - 50 Z1 AL pensando')).toBe(400);
  });

  it("lo que no tiene trozo donde colgarse (`prog a Z3`, `suave`) va a notas", () => {
    for (const [t, nota] of [
      ['4x100/15" 50 Z2 - 50 Z1 prog a Z3', "prog a Z3"],
      ['4x100/15" 50 Z2 - 50 Z1 suave', "suave"],
    ] as const) {
      const r = nado(t);
      expect(r.status, t).toBe("partial");
      expect(r.executionNotes, t).toBe(nota);
      expect(r.structure!.steps[0]!.children!.slice(0, 2), t).toEqual([
        { type: "interval", distance_m: 50, target: { zone: "Z2" } },
        { type: "interval", distance_m: 50, target: { zone: "Z1" } },
      ]);
      expect(metros(t), t).toBe(400);
    }
  });

  it("una línea de prosa que el lector pega al desglose va a notas, no se pierde", () => {
    const r = nado(PROSA_EN_OTRA_LINEA);
    expect(r.status).toBe("partial");
    expect(r.executionNotes).toContain("pensando en otra cosa");
    expect(r.palabrasSinTraducir).toBeUndefined();
    expect(metros(PROSA_EN_OTRA_LINEA)).toBe(400);
  });
});
