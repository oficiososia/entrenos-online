/**
 * progresion-por-orden.test.ts — la sesión avanza por SU orden de la
 * biblioteca (decisión del entrenador, 15-oct-2026), no por dureza.
 *
 * Los casos que pidió: hacia delante, saltar eligiendo, fin de escalera,
 * descarga por debajo de la base, descarga en la base 1, Z1 de un solo peldaño
 * y el reinicio al empezar un bloque nuevo. Y la prueba de que la escalera NO
 * mira la dureza: el p5 de su bici Z6 (dureza 1,0) no se salta.
 */

import { describe, expect, it } from "vitest";

import { pasosRelativosDesdeLaBase, type SemanaDelPlanParaDuplicar } from "./duplicate-week";
import {
  PASOS_POR_ORDEN,
  claveDelNivel,
  escaleraDelNivel,
  ordenarEscalera,
  peldanoDeLaSemana,
} from "./progresion-por-orden";

/** Su nivel con 7 peldaños, ids 101..107 = p1..p7. Desordenado a propósito. */
const ESCALERA = [104, 101, 107, 102, 106, 103, 105].map((id) => ({
  workoutId: id,
  variationIndex: id - 100,
  source: "coach_authored",
}));
const p = (n: number) => 100 + n;

function semana(pasos: number, descarga = false, extra: Partial<Parameters<typeof peldanoDeLaSemana>[0]> = {}) {
  return peldanoDeLaSemana({ escalera: ESCALERA, base: p(2), pasos, descarga, zona: "Z4", ...extra });
}

describe("carga: HACIA DELANTE por su orden", () => {
  it("base p2: +1 → p3, +2 → p4, +3 → p5", () => {
    expect(semana(1)).toMatchObject({ workoutId: p(3), posicion: 3, posicionBase: 2, total: 7, estado: "sube" });
    expect(semana(2)).toMatchObject({ workoutId: p(4), estado: "sube" });
    expect(semana(3)).toMatchObject({ workoutId: p(5), estado: "sube" });
  });

  it("cero pasos es SU peldaño exacto", () => {
    expect(semana(0)).toMatchObject({ workoutId: p(2), estado: "base" });
  });

  it("el paso es un PARÁMETRO: con 2 por semana, salta escalones (p2 → p4 → p6)", () => {
    const dos = { pasosPorOrden: { porSemanaDeCarga: 2 } };
    expect(semana(1, false, dos)).toMatchObject({ workoutId: p(4), estado: "sube" });
    expect(semana(2, false, dos)).toMatchObject({ workoutId: p(6), estado: "sube" });
    expect(PASOS_POR_ORDEN).toEqual({ porSemanaDeCarga: 1, enDescarga: 1 });
  });

  it("NO mira la dureza: su p5 «10’PZ4/bajada…; 1’all out» (dureza 1,0) no se salta", () => {
    // El plan deea0d1f iba p5→p3→p4→p9 eligiendo por dureza. Por su orden, el
    // p5 da p6, p7… pase lo que pase con la dureza (ni siquiera se le pasa).
    const r = peldanoDeLaSemana({
      escalera: ESCALERA.map((x) => ({ ...x, hardness: x.workoutId === p(5) ? 1 : 0.2 })),
      base: p(5),
      pasos: 1,
      descarga: false,
      zona: "Z6",
    });
    expect(r).toMatchObject({ workoutId: p(6), estado: "sube" });
  });
});

describe("saltar ELIGIENDO: lo que elige él manda y el bloque sigue desde ahí", () => {
  it("en la semana +1 elige p6: esa semana es p6", () => {
    expect(semana(1, false, { elegido: p(6) })).toMatchObject({ workoutId: p(6), estado: "elegido" });
  });

  it("la semana +2 sigue desde su p6 (p7), no desde la base (p4)", () => {
    const r = semana(2, false, { desde: { workoutId: p(6), pasos: 1 } });
    expect(r).toMatchObject({ workoutId: p(7), estado: "sube" });
  });

  it("un id REAL de OTRO nivel se ignora y decide la regla", () => {
    // El 9 existe en el índice, pero es del N8: no es un peldaño de este nivel.
    const INDICE = [
      { workoutId: 1, variationIndex: 1, blockId: 10, levelId: 7, source: "coach_authored" },
      { workoutId: 5, variationIndex: 2, blockId: 10, levelId: 7, source: "coach_authored" },
      { workoutId: 9, variationIndex: 1, blockId: 11, levelId: 8, source: "coach_authored" },
    ];
    const escalera = escaleraDelNivel(INDICE, 1);
    expect(INDICE.some((r) => r.workoutId === 9)).toBe(true);
    const r = peldanoDeLaSemana({ escalera, base: 1, pasos: 1, descarga: false, zona: "Z4", elegido: 9 });
    expect(r).toMatchObject({ workoutId: 5, estado: "sube" });
  });

  it("también puede elegir hacia abajo en la descarga", () => {
    expect(semana(1, true, { elegido: p(5) })).toMatchObject({ workoutId: p(5), estado: "elegido" });
  });
});

describe("fin de escalera: se repite el último, nunca se vuelve al 1", () => {
  it("base p6 de 7: +1 → p7 (sube), +2 y +3 → p7 (repite)", () => {
    const desde6 = (pasos: number) =>
      peldanoDeLaSemana({ escalera: ESCALERA, base: p(6), pasos, descarga: false, zona: "Z4" });
    expect(desde6(1)).toMatchObject({ workoutId: p(7), estado: "sube" });
    expect(desde6(2)).toMatchObject({ workoutId: p(7), estado: "repite_fin_de_escalera" });
    expect(desde6(3)).toMatchObject({ workoutId: p(7), estado: "repite_fin_de_escalera" });
  });

  it("si el tope solo RECORTA un salto, ha subido igual (p6 con paso 2 → p7, sube)", () => {
    const r = peldanoDeLaSemana({
      escalera: ESCALERA,
      base: p(6),
      pasos: 1,
      descarga: false,
      zona: "Z4",
      pasosPorOrden: { porSemanaDeCarga: 2 },
    });
    expect(r).toMatchObject({ workoutId: p(7), estado: "sube" });
  });

  it("Z4 con UN solo peldaño: se repite y se dice que es el final, no «por diseño»", () => {
    const r = peldanoDeLaSemana({
      escalera: [{ workoutId: 900, variationIndex: 1, source: "coach_imported" }],
      base: 900,
      pasos: 1,
      descarga: false,
      zona: "Z4",
    });
    expect(r).toMatchObject({ workoutId: 900, estado: "repite_fin_de_escalera" });
  });
});

describe("descarga: HACIA ATRÁS desde la base", () => {
  it("base p4: la descarga es p3, esté a los pasos que esté", () => {
    const base4 = (pasos: number) =>
      peldanoDeLaSemana({ escalera: ESCALERA, base: p(4), pasos, descarga: true, zona: "Z4" });
    expect(base4(3)).toMatchObject({ workoutId: p(3), posicion: 3, estado: "descarga" });
    expect(base4(0)).toMatchObject({ workoutId: p(3), estado: "descarga" });
  });

  it("una elección suya de una semana de carga anterior NO arrastra a la descarga", () => {
    const r = peldanoDeLaSemana({
      escalera: ESCALERA,
      base: p(4),
      pasos: 2,
      descarga: true,
      zona: "Z4",
      desde: { workoutId: p(7), pasos: 1 },
    });
    expect(r).toMatchObject({ workoutId: p(3), estado: "descarga" });
  });

  it("en la base 1 no hay nada debajo: la base", () => {
    const r = peldanoDeLaSemana({ escalera: ESCALERA, base: p(1), pasos: 3, descarga: true, zona: "Z4" });
    expect(r).toMatchObject({ workoutId: p(1), posicion: 1, estado: "descarga" });
  });

  it("el paso de la descarga es un PARÁMETRO (2 por debajo)", () => {
    const r = peldanoDeLaSemana({
      escalera: ESCALERA,
      base: p(5),
      pasos: 0,
      descarga: true,
      zona: "Z4",
      pasosPorOrden: { enDescarga: 2 },
    });
    expect(r).toMatchObject({ workoutId: p(3), estado: "descarga" });
  });
});

describe("Z1/Z2 de un solo peldaño: se repite POR DISEÑO", () => {
  const solo = [{ workoutId: 500, variationIndex: 1, source: "coach_authored" }];
  it("carga y descarga: el mismo, y se dice por qué", () => {
    for (const descarga of [false, true]) {
      const r = peldanoDeLaSemana({ escalera: solo, base: 500, pasos: 2, descarga, zona: "Z1" });
      expect(r).toMatchObject({ workoutId: 500, total: 1, estado: "repite_por_diseno" });
    }
  });

  it("Z2 con varios peldaños SÍ avanza por su orden", () => {
    const r = peldanoDeLaSemana({ escalera: ESCALERA, base: p(2), pasos: 1, descarga: false, zona: "Z2" });
    expect(r).toMatchObject({ workoutId: p(3), estado: "sube" });
  });
});

describe("bloque NUEVO: reinicia en el peldaño que puso él", () => {
  // 3+1 y luego otro bloque de 2 semanas de carga. La base es la semana 1.
  const PLAN: SemanaDelPlanParaDuplicar[] = [
    { id: "s1", week_start: "2026-01-05", mesocycle_id: "M1", deload: false },
    { id: "s2", week_start: "2026-01-12", mesocycle_id: "M1", deload: false },
    { id: "s3", week_start: "2026-01-19", mesocycle_id: "M1", deload: false },
    { id: "s4", week_start: "2026-01-26", mesocycle_id: "M1", deload: true },
    { id: "s5", week_start: "2026-02-02", mesocycle_id: "M2", deload: false },
    { id: "s6", week_start: "2026-02-09", mesocycle_id: "M2", deload: false },
  ];

  it("p2 → p3, p4, descarga p1 | bloque nuevo: p2 otra vez, luego p3", () => {
    const entregado = PLAN.slice(1).map((s) =>
      peldanoDeLaSemana({
        escalera: ESCALERA,
        base: p(2),
        pasos: pasosRelativosDesdeLaBase(PLAN, "2026-01-05", s.week_start),
        descarga: s.deload,
        zona: "Z4",
      }),
    );
    expect(entregado.map((r) => r!.posicion)).toEqual([3, 4, 1, 2, 3]);
    expect(entregado.map((r) => r!.estado)).toEqual(["sube", "sube", "descarga", "base", "sube"]);
  });
});

describe("la escalera es la de SU nivel, en su orden", () => {
  const INDICE = [
    { workoutId: 3, variationIndex: 3, blockId: 10, familyId: "f", levelId: 7 },
    { workoutId: 1, variationIndex: 1, blockId: 10, familyId: "f", levelId: 7 },
    { workoutId: 2, variationIndex: null, blockId: 10, familyId: "f", levelId: 7 }, // colgada
    { workoutId: 9, variationIndex: 1, blockId: 11, familyId: "f", levelId: 8 }, // otro nivel
    { workoutId: 5, variationIndex: 2, blockId: 10, familyId: "f", levelId: 7 },
  ];

  it("por bloque, ordenada por variation_index y sin las colgadas", () => {
    expect(escaleraDelNivel(INDICE, 3).map((r) => r.workoutId)).toEqual([1, 5, 3]);
    expect(ordenarEscalera(INDICE).map((r) => r.workoutId)).toEqual([1, 9, 5, 3]);
  });

  it("sin block_id cae a familia × nivel; sin ninguno, no hay escalera", () => {
    expect(claveDelNivel({ blockId: null, familyId: "f", levelId: 7 })).toBe("f:f|7");
    expect(claveDelNivel({ blockId: null, familyId: null, levelId: 7 })).toBeNull();
    expect(escaleraDelNivel([{ workoutId: 1, variationIndex: 1, levelId: 7 }], 1)).toEqual([]);
  });

  it("una base que no está en la escalera no se inventa: null", () => {
    expect(peldanoDeLaSemana({ escalera: ESCALERA, base: 4242, pasos: 1, descarga: false, zona: "Z4" })).toBeNull();
  });
});

describe("SOLO SUS PELDAÑOS: los de máquina no se recorren solos (dueño, 15-oct-2026)", () => {
  const C = "coach_authored";
  const M = "machine_generated";
  /** Un nivel de 10 peldaños, ids 201..210 = p1..p10, con la procedencia de cada uno. */
  const nivel = (fuentes: readonly (string | null)[]) =>
    fuentes.map((source, i) => ({ workoutId: 201 + i, variationIndex: i + 1, source }));
  const q = (n: number) => 200 + n;
  const en = (escalera: ReturnType<typeof nivel>, base: number, pasos: number, descarga = false, extra = {}) =>
    peldanoDeLaSemana({ escalera, base, pasos, descarga, zona: "Z4", ...extra });

  it("C1 y luego M2..M10 (como los bloques 295–302): desde p1 las semanas de carga REPITEN p1", () => {
    const e = nivel([C, M, M, M, M, M, M, M, M, M]);
    for (const pasos of [1, 2, 3]) {
      expect(en(e, q(1), pasos)).toMatchObject({ workoutId: q(1), posicion: 1, total: 10, estado: "repite_sin_suyos" });
    }
  });

  it("M1..M9 y luego C10 (como los bloques 1–6): la descarga desde p10 se queda en p10, no en el M9", () => {
    const e = nivel([M, M, M, M, M, M, M, M, M, C]);
    expect(en(e, q(10), 3, true)).toMatchObject({ workoutId: q(10), estado: "repite_sin_suyos" });
    // Y la carga desde p10 es el final de la escalera.
    expect(en(e, q(10), 1)).toMatchObject({ workoutId: q(10), estado: "repite_fin_de_escalera" });
  });

  it("mixto: la carga salta los de máquina y la descarga baja a SU peldaño anterior", () => {
    // p1 C · p2 M · p3 C · p4 null (no consta = máquina) · p5 C · p6 M · p7 C
    const e = nivel([C, M, C, null, C, M, C]);
    expect([1, 2, 3, 4].map((k) => en(e, q(1), k)!.posicion)).toEqual([3, 5, 7, 7]);
    expect(en(e, q(1), 4)!.estado).toBe("repite_fin_de_escalera");
    // Descarga desde la base ORIGINAL p5: su anterior es el p3, no el p4.
    expect(en(e, q(5), 2, true)).toMatchObject({ workoutId: q(3), estado: "descarga" });
    // Con paso 2 por semana: dos de SUS peldaños (p1 → p5).
    expect(en(e, q(1), 1, false, { pasosPorOrden: { porSemanaDeCarga: 2 } })!.posicion).toBe(5);
  });

  it("aprobado NO es suyo (aprobar no es escribir); uno de máquina entra SOLO si lo elige, y la cadena sigue desde ahí", () => {
    const e = nivel([C, M, C, M, "coach_approved"]);
    expect(en(e, q(1), 1)).toMatchObject({ workoutId: q(3), estado: "sube" });
    // Pasado su p3 solo quedan de máquina (el aprobado incluido): se repite.
    expect(en(e, q(3), 1)).toMatchObject({ workoutId: q(3), estado: "repite_sin_suyos" });
    expect(en(e, q(1), 1, false, { elegido: q(2) })).toMatchObject({ workoutId: q(2), estado: "elegido" });
    // Eligió el M2 en la +1: la +2 sigue por SUS peldaños desde ahí (p3).
    expect(en(e, q(1), 2, false, { desde: { workoutId: q(2), pasos: 1 } })).toMatchObject({ workoutId: q(3) });
  });

  it("un nivel SIN ningún peldaño suyo: la sesión se repite, en carga y en descarga", () => {
    const e = nivel([M, M, M, M]);
    expect(en(e, q(2), 1)).toMatchObject({ workoutId: q(2), estado: "repite_sin_suyos" });
    expect(en(e, q(2), 1, true)).toMatchObject({ workoutId: q(2), estado: "repite_sin_suyos" });
  });
});
