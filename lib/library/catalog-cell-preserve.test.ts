/**
 * GUARDAR NO DESTRUYE — el guardarraíl del camino común de escritura.
 *
 * Guardar una celda re-parsea su texto y escribe el resultado encima de la
 * `structure` que ya había. El 2026-08-14 se vio lo que eso significa: siete
 * filas de nado tenían la estructura guardada entera (10.950 m) y el parser
 * solo leía 4.350. La medición sobre las 3.416 filas de producción encontró 19
 * en la misma situación — 16.200 m y 19 pasos a un clic de desaparecer.
 *
 * El guardarraíl anterior (`reparseoDestruyeMedida`) solo miraba `zone_amount`
 * y solo cuando el texto era idéntico: de esas 19 atrapaba 2. Estos tests
 * cubren el nuevo, que compara SIEMPRE y devuelve el número.
 */

import { describe, it, expect } from "vitest";

import { upsertCellCore, setLadderCore, applySwimVariationCore } from "@/lib/library/catalog-cell-core";
import type { WorkoutStructure } from "@/lib/workouts/structure";

const COORD = {
  discipline_code: "natacion" as const,
  zone_code: "Z8",
  objective_code: "desarrollo_generico",
  level_n: 7,
};

/** 3x(3x75 Z8 + 600 Z1) = 2.475 m — la fila #565 de producción, tal cual. */
const GUARDADA: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 3,
      children: [
        { type: "repeat", reps: 3, children: [{ type: "interval", distance_m: 75, target: { zone: "Z8" } }] },
        { type: "interval", distance_m: 600, target: { zone: "Z1" } },
      ],
    },
  ],
};

/** Su texto real: el paréntesis sin cerrar es lo que el parser no digiere. */
const TEXTO = '3x(3x75 c/2:45 Z8 + 600 remadas/técnica/nado Z1';

/* -------------------------------------------------------------------------- */
/* Fake Supabase                                                               */
/* -------------------------------------------------------------------------- */

interface FakeOpts {
  /** Structure ya guardada en el peldaño existente (null = celda vacía). */
  guardada: WorkoutStructure | null;
  /** false = la coordenada no tiene block todavía. */
  blockExiste?: boolean;
}

function buildFake(opts: FakeOpts) {
  const escrituras: Array<{ tabla: string; op: string; payload: unknown }> = [];
  const blockExiste = opts.blockExiste ?? true;

  function from(table: string) {
    if (["disciplines", "zones", "objectives", "athlete_levels"].includes(table)) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        single: () => Promise.resolve({ data: { id: 1, code: "Z8" }, error: null }),
        maybeSingle: () => Promise.resolve({ data: { id: 1, code: "Z8" }, error: null }),
      };
      return chain;
    }

    if (table === "workout_blocks") {
      const selectChain = {
        eq: () => selectChain,
        maybeSingle: () =>
          Promise.resolve({ data: blockExiste ? { id: 555, zones: { code: "Z8" } } : null, error: null }),
        single: () => Promise.resolve({ data: { id: 555 }, error: null }),
      };
      return {
        select: () => selectChain,
        upsert: (payload: unknown) => {
          escrituras.push({ tabla: "workout_blocks", op: "upsert", payload });
          return { select: () => ({ single: () => Promise.resolve({ data: { id: 555 }, error: null }) }) };
        },
        update: (payload: unknown) => {
          escrituras.push({ tabla: "workout_blocks", op: "update", payload });
          return { eq: () => Promise.resolve({ error: null }) };
        },
      };
    }

    if (table === "workouts") {
      const chain = {
        eq: () => chain,
        not: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: () =>
          Promise.resolve({
            data: opts.guardada
              ? { id: 77, block_id: 555, description: TEXTO, zone_amount: 2475, structure: opts.guardada, variation_index: 1 }
              : null,
            error: null,
          }),
      };
      return {
        select: () => chain,
        update: (payload: unknown) => {
          escrituras.push({ tabla: "workouts", op: "update", payload });
          return { eq: () => Promise.resolve({ error: null }) };
        },
        insert: (payload: unknown) => {
          escrituras.push({ tabla: "workouts", op: "insert", payload });
          return { select: () => ({ single: () => Promise.resolve({ data: { id: 9001 }, error: null }) }) };
        },
      };
    }
    throw new Error(`tabla inesperada: ${table}`);
  }

  return { client: { from }, escrituras };
}

type Db = Parameters<typeof upsertCellCore>[0];

/* -------------------------------------------------------------------------- */

describe("guardar no destruye — upsertCellCore", () => {
  it("para el guardado cuando el re-parseo perdería el entreno, y NO escribe nada", async () => {
    const fake = buildFake({ guardada: GUARDADA });
    const res = await upsertCellCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      TEXTO,
      "coach_authored",
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.perdida?.metros).toBe(2475);
    // Ni el block ni el peldaño: la celda queda EXACTAMENTE como estaba.
    expect(fake.escrituras).toHaveLength(0);
  });

  it("el aviso lleva el número, no un «puede perderse información»", async () => {
    const fake = buildFake({ guardada: GUARDADA });
    const res = await upsertCellCore(fake.client as unknown as Db, "user-1", COORD, TEXTO, "coach_authored");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("2.475 m");
  });

  it("con la confirmación del entrenador sí escribe: manda él, no el guardarraíl", async () => {
    const fake = buildFake({ guardada: GUARDADA });
    const res = await upsertCellCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      TEXTO,
      "coach_authored",
      undefined,
      { confirmarPerdida: true },
    );
    expect(res.ok).toBe(true);
    expect(fake.escrituras.some((e) => e.tabla === "workouts" && e.op === "update")).toBe(true);
  });

  it("una celda vacía se guarda sin fricción: no hay nada que perder", async () => {
    const fake = buildFake({ guardada: null, blockExiste: false });
    const res = await upsertCellCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      "8x100Z8 r=30\"",
      "coach_authored",
    );
    expect(res.ok).toBe(true);
  });

  it("no estorba cuando el texto nuevo mide MÁS que lo guardado", async () => {
    const pequena: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 100, target: { zone: "Z8" } }],
    };
    const fake = buildFake({ guardada: pequena });
    const res = await upsertCellCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      "8x100Z8 r=30\"",
      "coach_authored",
    );
    expect(res.ok).toBe(true);
  });
});

describe("guardar no destruye — setLadderCore", () => {
  it("no deja la escalera a medias: corta antes de escribir el primer peldaño", async () => {
    const fake = buildFake({ guardada: GUARDADA });
    const res = await setLadderCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      [
        { peldano: 1, text: "8x100Z8" },
        { peldano: 2, text: TEXTO },
      ],
      "coach_authored",
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("peldaño");
    expect(fake.escrituras).toHaveLength(0);
  });
});

describe("guardar no destruye — applySwimVariationCore (modo replace)", () => {
  it("una propuesta del copiloto más corta que el original no lo pisa en silencio", async () => {
    const fake = buildFake({ guardada: GUARDADA });
    const propuesta: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 400, target: { zone: "Z8" } }],
    };
    const res = await applySwimVariationCore(
      fake.client as unknown as Db,
      77,
      "replace",
      "4x100Z8",
      propuesta,
    );
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.perdida?.metros).toBe(2075);
    expect(fake.escrituras).toHaveLength(0);
  });

  it("el modo variación INSERTA y por tanto nunca destruye", async () => {
    const fake = buildFake({ guardada: GUARDADA });
    const propuesta: WorkoutStructure = {
      version: 1,
      steps: [{ type: "interval", distance_m: 400, target: { zone: "Z8" } }],
    };
    const res = await applySwimVariationCore(
      fake.client as unknown as Db,
      77,
      "variation",
      "4x100Z8",
      propuesta,
    );
    expect(res.ok).toBe(true);
  });
});
