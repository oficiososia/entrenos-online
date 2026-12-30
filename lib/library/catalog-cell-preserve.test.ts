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

import { escribirPeldanoCore, setLadderCore, applySwimVariationCore } from "@/lib/library/catalog-cell-core";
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
  /**
   * El TEXTO que hay guardado en la fila. Por defecto el mismo que se va a
   * guardar — el caso de «abrir y pulsar Guardar sin tocar nada». Ponlo
   * distinto para simular que el entrenador ha EDITADO el texto.
   */
  descripcionGuardada?: string;
  /** `structure_status` de la fila guardada. */
  statusGuardado?: string;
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
        // `delBloque`: el primer bloque del nivel (order + limit).
        order: () => selectChain,
        limit: () => selectChain,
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
          const r = { data: [{ id: 555 }], error: null };
          return {
            eq: () => ({
              select: () => Promise.resolve(r),
              then: (ok: (v: unknown) => unknown) => Promise.resolve(r).then(ok),
            }),
          };
        },
        insert: (payload: unknown) => {
          escrituras.push({ tabla: "workout_blocks", op: "insert", payload });
          return { select: () => Promise.resolve({ data: [{ id: 555 }], error: null }) };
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
            // `escribirPeldanoCore` relee lo escrito: tras un INSERT, la fila nueva.
            data: opts.guardada
              ? {
                  id: 77,
                  block_id: 555,
                  description: opts.descripcionGuardada ?? TEXTO,
                  zone_amount: 2475,
                  structure: opts.guardada,
                  structure_status: opts.statusGuardado ?? "manual",
                  variation_index: 1,
                }
              : escrituras.some((e) => e.tabla === "workouts" && e.op === "insert")
                ? { id: 9001 }
                : null,
            error: null,
          }),
        // La espina (`espinaDelBloque`): el peldaño 1 guardado, si lo hay.
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve({
            data: opts.guardada
              ? [{ id: 77, variation_index: 1, description: opts.descripcionGuardada ?? TEXTO }]
              : [],
            error: null,
          }).then(ok),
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

type Db = Parameters<typeof escribirPeldanoCore>[0];

/* -------------------------------------------------------------------------- */

describe("guardar no destruye — escribirPeldanoCore", () => {
  it("para el guardado cuando el re-parseo perdería el entreno, y NO escribe nada", async () => {
    const fake = buildFake({ guardada: GUARDADA });
    const res = await escribirPeldanoCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      1,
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
    const res = await escribirPeldanoCore(fake.client as unknown as Db, "user-1", COORD, 1, TEXTO, "coach_authored");
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("2.475 m");
  });

  it("con la confirmación del entrenador sí escribe: manda él, no el guardarraíl", async () => {
    const fake = buildFake({ guardada: GUARDADA });
    const res = await escribirPeldanoCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      1,
      TEXTO,
      "coach_authored",
      { confirmarPerdida: true },
    );
    expect(res.ok).toBe(true);
    expect(fake.escrituras.some((e) => e.tabla === "workouts" && e.op === "update")).toBe(true);
  });

  it("una celda vacía se guarda sin fricción: no hay nada que perder", async () => {
    const fake = buildFake({ guardada: null, blockExiste: false });
    const res = await escribirPeldanoCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      1,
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
    const res = await escribirPeldanoCore(
      fake.client as unknown as Db,
      "user-1",
      COORD,
      1,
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

/* -------------------------------------------------------------------------- */
/* SI EL TEXTO NO CAMBIA, MANDA LA GUARDADA                                    */
/* -------------------------------------------------------------------------- */

/**
 * El hueco que `perdidaAlGuardar` dejaba abierto A PROPOSITO: una estructura
 * DISTINTA pero no MENOR. Su texto `4x100 Z8` se re-parsea a cuatro cienes
 * pelados; lo guardado son los mismos cuatro cienes CON el estilo. Ni un metro
 * menos, asi que el guardarrail de la perdida no salta — y hasta hoy el estilo
 * se iba en silencio en cuanto alguien abria la celda y pulsaba Guardar.
 *
 * Medido sobre las 3.416 filas de produccion (`scripts/eval/_bajada-radio.ts` (archivo 2026-10-11-scripts-versionados),
 * 2026-08-28): 171 filas (5,0%) MIDEN distinto al re-parsear su propio texto.
 */
const TEXTO_SIMPLE = "4x100 Z8";

/** Lo guardado: cuatro cienes de Z8 A CROL Y CON PALAS. */
const CON_RIQUEZA: WorkoutStructure = {
  version: 1,
  steps: [
    {
      type: "repeat",
      reps: 4,
      children: [
        { type: "interval", distance_m: 100, target: { zone: "Z8" }, stroke: "crol", equipment: ["palas"] },
      ],
    },
  ],
};

describe("si el texto no cambia, manda la estructura guardada — escribirPeldanoCore", () => {
  it("guardar el MISMO texto NO pisa la estructura guardada con el re-parseo", async () => {
    const fake = buildFake({ guardada: CON_RIQUEZA, descripcionGuardada: TEXTO_SIMPLE });
    const res = await escribirPeldanoCore(
      fake.client as unknown as Db,
      "u1",
      COORD,
      1,
      TEXTO_SIMPLE,
      "coach_authored",
    );

    expect(res.ok).toBe(true);
    const update = fake.escrituras.find((e) => e.tabla === "workouts" && e.op === "update");
    expect(update).toBeDefined();
    // La escrita es la GUARDADA, con su estilo y su material intactos.
    expect((update!.payload as { structure: WorkoutStructure }).structure).toEqual(CON_RIQUEZA);
  });

  it("y lo DICE: conservar no puede ser una decision en silencio", async () => {
    const fake = buildFake({ guardada: CON_RIQUEZA, descripcionGuardada: TEXTO_SIMPLE });
    const res = await escribirPeldanoCore(
      fake.client as unknown as Db,
      "u1",
      COORD,
      1,
      TEXTO_SIMPLE,
      "coach_authored",
    );
    expect(res.ok && res.aviso).toBeTruthy();
    expect(res.ok && res.aviso).toMatch(/conservado/i);
  });

  it("conserva tambien el structure_status: un `manual` no se degrada al guardar", async () => {
    const fake = buildFake({
      guardada: CON_RIQUEZA,
      descripcionGuardada: TEXTO_SIMPLE,
      statusGuardado: "manual",
    });
    await escribirPeldanoCore(fake.client as unknown as Db, "u1", COORD, 1, TEXTO_SIMPLE, "coach_authored");
    const update = fake.escrituras.find((e) => e.tabla === "workouts" && e.op === "update");
    expect((update!.payload as { structure_status: string }).structure_status).toBe("manual");
  });

  it("la cabecera del block se alinea: peldano y block no pueden quedar con estructuras distintas", async () => {
    const fake = buildFake({ guardada: CON_RIQUEZA, descripcionGuardada: TEXTO_SIMPLE });
    await escribirPeldanoCore(fake.client as unknown as Db, "u1", COORD, 1, TEXTO_SIMPLE, "coach_authored");
    // La ÚLTIMA escritura de la ESTRUCTURA de la cabecera: la primera es la del
    // guardado; la que cuenta es cómo queda.
    const alineado = fake.escrituras
      .filter((e) => e.tabla === "workout_blocks" && e.op === "update" && "structure" in (e.payload as object))
      .at(-1);
    expect(alineado).toBeDefined();
    expect((alineado!.payload as { structure: WorkoutStructure }).structure).toEqual(CON_RIQUEZA);
  });

  it("SI EL ENTRENADOR EDITA EL TEXTO, manda el re-parseo — el caso legitimo no se rompe", async () => {
    const fake = buildFake({ guardada: CON_RIQUEZA, descripcionGuardada: "2x100 Z8" });
    const res = await escribirPeldanoCore(
      fake.client as unknown as Db,
      "u1",
      COORD,
      1,
      TEXTO_SIMPLE,
      "coach_authored",
    );
    expect(res.ok).toBe(true);
    expect(res.ok && res.aviso).toBeUndefined();
    const update = fake.escrituras.find((e) => e.tabla === "workouts" && e.op === "update");
    // Cuatro cienes PELADOS: el texto es la fuente cuando el texto cambia.
    expect((update!.payload as { structure: WorkoutStructure }).structure).not.toEqual(CON_RIQUEZA);
  });

  it("con `confirmarPerdida` manda el, como en el otro guardarrail", async () => {
    const fake = buildFake({ guardada: CON_RIQUEZA, descripcionGuardada: TEXTO_SIMPLE });
    const res = await escribirPeldanoCore(
      fake.client as unknown as Db,
      "u1",
      COORD,
      1,
      TEXTO_SIMPLE,
      "coach_authored",
      { confirmarPerdida: true },
    );
    expect(res.ok).toBe(true);
    expect(res.ok && res.aviso).toBeUndefined();
    const update = fake.escrituras.find((e) => e.tabla === "workouts" && e.op === "update");
    expect((update!.payload as { structure: WorkoutStructure }).structure).not.toEqual(CON_RIQUEZA);
  });

  it("EL OTRO GUARDARRAIL SIGUE MANDANDO: si el re-parseo ENCOGE, se para aunque el texto sea el mismo", async () => {
    // Aqui el texto tampoco ha cambiado, pero lo que se perderia son 2.475 m.
    // Conservar en silencio le quitaria al entrenador la ocasion de mirar por
    // que su texto ya no se lee entero: se para y se le da el numero.
    const fake = buildFake({ guardada: GUARDADA });
    const res = await escribirPeldanoCore(fake.client as unknown as Db, "u1", COORD, 1, TEXTO, "coach_authored");
    expect(res.ok).toBe(false);
    expect(fake.escrituras.filter((e) => e.tabla === "workouts")).toHaveLength(0);
  });
});
