import { describe, it, expect } from "vitest";

import { buildLadderBars, ladderBarPolicy, type LadderBarRung } from "./ladder-bars";
import {
  parseProgressionSemantics,
  type ProgressionSemantics,
} from "@/lib/periodization/progression-semantics";

/** Semántica mínima válida, para variarla campo a campo en cada caso. */
function sem(over: Partial<ProgressionSemantics> = {}): ProgressionSemantics {
  return {
    v: 1,
    direccion: "hacia_continuo",
    volumenZona: "constante",
    esqueleto: "N piezas iguales + r corto Z1",
    perilla: "se funden los quinientos",
    linealidad: { dureza: 0.818, volumen: null, medidos: 10 },
    confianza: "alta",
    origen: "agente",
    flags: [],
    nota: null,
    ...over,
  };
}

const rung = (
  idx: number,
  hardness: number | null,
  zoneAmount?: number | null,
): LadderBarRung => ({ idx, text: `peldaño ${idx}`, hardness, zoneAmount });

describe("ladderBarPolicy — qué mide la barrita", () => {
  it("sin semántica mide dureza, sólida y sin avisos (140 celdas del catálogo)", () => {
    const p = ladderBarPolicy(null, [rung(1, 0.1), rung(2, 0.5)]);
    expect(p.measure).toBe("dureza");
    expect(p.suspect).toBe(false);
    // Cero ruido: nada que el coach tenga que leer ni descartar.
    expect(p.legend).toBe("");
    expect(p.reason).toBe("");
  });

  it("una rampa normal con confianza alta tampoco pinta avisos", () => {
    const p = ladderBarPolicy(sem(), [rung(1, 0.1), rung(2, 0.5)]);
    expect(p.measure).toBe("dureza");
    expect(p.suspect).toBe(false);
    expect(p.legend).toBe("");
  });

  it("`dureza_ciega` con volumen medido cambia de magnitud: la barra pasa a VOLUMEN", () => {
    const p = ladderBarPolicy(
      sem({ volumenZona: "creciente", flags: ["dureza_ciega"] }),
      [rung(1, 0.256, 30), rung(2, 0.062, 160)],
    );
    expect(p.measure).toBe("volumen");
    expect(p.suspect).toBe(false);
    expect(p.legend).toContain("volumen en zona");
    expect(p.legend).toContain("no la forma");
  });

  it("los 73 `creciente` reciben el mismo trato aunque no lleven el flag", () => {
    const p = ladderBarPolicy(sem({ volumenZona: "creciente" }), [
      rung(1, 0.11, 300),
      rung(2, 0.13, 1200),
    ]);
    expect(p.measure).toBe("volumen");
  });

  it("celda ciega SIN volumen que pintar: se queda en dureza pero apagada y avisada", () => {
    const p = ladderBarPolicy(sem({ flags: ["dureza_ciega"] }), [
      rung(1, 0.25),
      rung(2, 0.06),
    ]);
    expect(p.measure).toBe("dureza");
    expect(p.suspect).toBe(true);
    expect(p.legend).toContain("no representa el esfuerzo");
  });

  it("un volumen plano no vale como barra: mediría lo mismo en los diez", () => {
    const p = ladderBarPolicy(sem({ volumenZona: "creciente" }), [
      rung(1, 0.2, 1800),
      rung(2, 0.3, 1800),
    ]);
    expect(p.measure).toBe("dureza");
    expect(p.suspect).toBe(true);
  });

  it("`h_falsos_parser` no apaga la barra del todo, pero la marca dudosa", () => {
    const p = ladderBarPolicy(sem({ flags: ["h_falsos_parser"] }), [
      rung(1, 0.3),
      rung(2, 1),
    ]);
    expect(p.measure).toBe("dureza");
    expect(p.suspect).toBe(true);
    expect(p.legend).toContain("poco fiable");
  });

  it("`za_falsos_parser` ensucia también la barra de VOLUMEN cuando toca pintarla", () => {
    const p = ladderBarPolicy(
      sem({ volumenZona: "creciente", flags: ["za_falsos_parser"] }),
      [rung(1, 0.2, 300), rung(2, 0.3, 1200)],
    );
    expect(p.measure).toBe("volumen");
    expect(p.suspect).toBe(true);
    expect(p.legend).toContain("dudosa");
  });

  it("`sin_medir_parcial` NO desconfía de lo que sí está medido", () => {
    // Dice que FALTAN medidas, no que las que hay sean falsas: los peldaños sin
    // medir ya se pintan como pista vacía uno a uno.
    const p = ladderBarPolicy(sem({ flags: ["sin_medir_parcial"] }), [
      rung(1, 0.3),
      rung(2, null),
    ]);
    expect(p.suspect).toBe(false);
    expect(p.legend).toBe("");
  });
});

describe("buildLadderBars — la escalera de bici Z8 mantenimiento", () => {
  /**
   * El caso feo y real (blocks 277–286): la pieza es 10" en LOS DIEZ peldaños y
   * solo crecen las repeticiones. Como `hardness` es continuidad = pieza/total,
   * la dureza medida BAJA de 0,256 a 0,062 mientras el entreno se endurece.
   */
  const BICI_Z8: LadderBarRung[] = [
    { idx: 1, text: "3x10\" al 100%", hardness: 0.256, zoneAmount: 30 },
    { idx: 2, text: "6x10\" al 100%", hardness: 0.14, zoneAmount: 60 },
    { idx: 3, text: "16x10\" al 100%", hardness: 0.062, zoneAmount: 160 },
  ];
  const CIEGA = sem({
    volumenZona: "creciente",
    flags: ["dureza_ciega"],
    esqueleto: "piezas de 10\" al 100%",
    perilla: "solo suman repeticiones: 3 → 16",
  });

  it("con la dureza cruda la rejilla dibujaría la escalera BAJANDO", () => {
    const plain = buildLadderBars(BICI_Z8, null);
    expect(plain.policy.measure).toBe("dureza");
    expect(plain.rows[0]!.widthPct!).toBeGreaterThan(plain.rows[2]!.widthPct!);
  });

  it("con su semántica la barra mide volumen y la escalera SUBE, que es la verdad", () => {
    const bars = buildLadderBars(BICI_Z8, CIEGA);
    expect(bars.policy.measure).toBe("volumen");
    expect(bars.rows.map((r) => r.widthPct)).toEqual([19, 38, 100]);
    expect(bars.rows[0]!.widthPct!).toBeLessThan(bars.rows[2]!.widthPct!);
  });

  it("cada barra dice en su title QUÉ mide, para que nadie la lea como dureza", () => {
    const bars = buildLadderBars(BICI_Z8, CIEGA);
    expect(bars.rows[0]!.title).toContain("volumen en zona");
    expect(bars.rows[0]!.title).toContain("progresa el volumen, no la forma");
  });

  it("y NO marca 'baja' en ningún peldaño: esa caída no es una noticia, es la métrica", () => {
    const bars = buildLadderBars(BICI_Z8, CIEGA);
    expect(bars.rows.some((r) => r.dips)).toBe(false);
  });
});

describe("buildLadderBars — filas", () => {
  it("la dureza va en escala absoluta 0–1 (dos celdas son comparables)", () => {
    const bars = buildLadderBars([rung(1, 0.05), rung(2, 0.5)], null);
    // NO autoescalada: 0,05 se pinta al 5 %, no al 10 % del máximo de la celda.
    expect(bars.rows.map((r) => r.widthPct)).toEqual([5, 50]);
  });

  it("un peldaño sin medir no vale cero: se queda sin anchura y lo dice", () => {
    const bars = buildLadderBars([rung(1, 0.3), rung(2, null)], null);
    expect(bars.rows[1]!.widthPct).toBeNull();
    expect(bars.rows[1]!.title).toContain("sin medir");
  });

  it("marca '▾ baja' cuando una RAMPA cae: o el orden está mal, o la medida falla", () => {
    const bars = buildLadderBars(
      [rung(1, 0.2), rung(2, 0.5), rung(3, 0.3)],
      sem({ direccion: "hacia_continuo" }),
    );
    expect(bars.rows.map((r) => r.dips)).toEqual([false, false, true]);
  });

  it("en una ROTACIÓN no marca nada: subir y bajar es la doctrina, no un fallo", () => {
    // Nado Z6 · habilidad (block 124): "la dureza sube y baja adrede".
    const bars = buildLadderBars(
      [rung(1, 0.35), rung(2, 0.21), rung(3, 0.4), rung(4, 0.16)],
      sem({ direccion: "rotacion", volumenZona: "constante" }),
    );
    expect(bars.rows.some((r) => r.dips)).toBe(false);
  });

  it("tampoco marca 'baja' si la propia medida está declarada dudosa", () => {
    const bars = buildLadderBars(
      [rung(1, 0.9), rung(2, 0.2)],
      sem({ flags: ["h_falsos_parser"] }),
    );
    expect(bars.rows.some((r) => r.dips)).toBe(false);
  });

  it("marca '= repite' en el peldaño duplicado (v4≡v5 pasa de verdad en el catálogo)", () => {
    const bars = buildLadderBars(
      [
        { idx: 1, text: "18x50 c/1'", hardness: 0.1 },
        { idx: 2, text: "18x50 c/1'", hardness: 0.1 },
      ],
      null,
    );
    expect(bars.rows[1]!.repeats).toBe(true);
  });

  it("una celda sin peldaños devuelve cero filas sin reventar", () => {
    expect(buildLadderBars([], null).rows).toEqual([]);
  });
});

describe("buildLadderBars — jsonb basura entra, cero ruido sale", () => {
  /**
   * El campo es un jsonb: PostgREST lo entrega como `unknown` y nadie garantiza
   * su forma. Se lee con el MISMO parser que usa el motor (ante la duda, null),
   * así que la rejilla y el generador no pueden discrepar sobre qué es una celda.
   */
  const BASURA: unknown[] = [
    null,
    undefined,
    "hacia_continuo",
    42,
    [],
    {},
    { v: 2, direccion: "hacia_continuo", volumen_zona: "constante" }, // versión futura
    { v: 1, direccion: "en_diagonal", volumen_zona: "constante" }, // fuera del enum
    { v: 1, direccion: "hacia_continuo" }, // sin volumen_zona
    { v: 1, volumen_zona: "constante" }, // sin dirección
  ];

  it.each(BASURA.map((raw, i) => [i, raw] as const))(
    "caso %i: degrada a la dureza de siempre, sin avisos ni huecos raros",
    (_i, raw) => {
      const parsed = parseProgressionSemantics(raw);
      expect(parsed).toBeNull();
      const bars = buildLadderBars([rung(1, 0.2), rung(2, 0.6)], parsed);
      expect(bars.policy.measure).toBe("dureza");
      expect(bars.policy.suspect).toBe(false);
      expect(bars.policy.legend).toBe("");
      expect(bars.rows).toHaveLength(2);
    },
  );

  it("con los campos narrativos ausentes la barra sigue funcionando", () => {
    // `esqueleto`/`perilla`/`linealidad`/`nota` son opcionales de verdad: su
    // ausencia degrada a null pero NO invalida los dos ejes.
    const parsed = parseProgressionSemantics({
      v: 1,
      direccion: "hacia_continuo",
      volumen_zona: "creciente",
    });
    expect(parsed).not.toBeNull();
    expect(parsed!.esqueleto).toBeNull();
    expect(parsed!.perilla).toBeNull();
    const bars = buildLadderBars([rung(1, 0.2, 300), rung(2, 0.6, 1200)], parsed);
    expect(bars.policy.measure).toBe("volumen");
  });

  it("flags que no son strings se ignoran sin tumbar la celda", () => {
    const parsed = parseProgressionSemantics({
      v: 1,
      direccion: "hacia_continuo",
      volumen_zona: "constante",
      flags: [null, 7, "dureza_ciega", "", {}],
    });
    expect(parsed!.flags).toEqual(["dureza_ciega"]);
    expect(buildLadderBars([rung(1, 0.2, 10), rung(2, 0.1, 90)], parsed).policy.measure).toBe(
      "volumen",
    );
  });
});
