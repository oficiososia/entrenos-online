/**
 * INSERTAR PELDAÑOS: que «guardado» signifique guardado.
 *
 * ── El fallo real que estas pruebas vigilan ────────────────────────────────
 * PostgREST devuelve **200 con cero filas** cuando una policy no deja pasar la
 * escritura. Le pasó a los nombres de las piezas esta misma semana con
 * `workout_sessions_owner_update`, que no tiene rama para `owner_user_id is
 * null`: la pantalla decía «guardado» y no se había guardado nada. Aquí la
 * escritura toca el catálogo COMPARTIDO, así que cero filas afectadas tiene que
 * ser un fallo — y con el número de las que sí entraron, no un «algo ha ido
 * mal».
 *
 * ── Por qué se puede probar sin base ───────────────────────────────────────
 * `insertarPeldanos` recibe el cliente como PARÁMETRO. Eso no es casualidad de
 * diseño: es lo que permite ponerle delante un cliente que responde lo que
 * responde Postgres en los casos raros, que es donde vive el fallo.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const syncBlockLadderMechanic = vi.fn();
vi.mock("@/lib/library/block-hardness-sync", () => ({
  syncBlockLadderMechanic: (...args: unknown[]) => syncBlockLadderMechanic(...args),
}));

import { insertarPeldanos } from "@/lib/library/insertar-peldanos";
import { TOPE_ESPINA } from "@/lib/library/crecer-rejilla";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/* -------------------------------------------------------------------------- */
/* Un cliente de mentira que responde como responde Postgres                  */
/* -------------------------------------------------------------------------- */

interface Guion {
  /** El `variation_index` más alto que ya tiene el bloque. `null` = ninguno. */
  ultimo: number | null;
  /** Qué devuelve cada INSERT, en orden. `[]` = 200 con cero filas. */
  respuestas: Array<{ data: Array<{ id: number }> | null; error: { message: string } | null }>;
}

function clienteFalso(guion: Guion) {
  const insertados: Array<Record<string, unknown>> = [];
  let iInsert = 0;

  const lectura = {
    select: () => lectura,
    eq: () => lectura,
    not: () => lectura,
    order: () => lectura,
    limit: () => lectura,
    maybeSingle: async () => ({
      data: guion.ultimo === null ? null : { variation_index: guion.ultimo },
      error: null,
    }),
  };

  const cliente = {
    from: () => ({
      ...lectura,
      insert: (fila: Record<string, unknown>) => {
        insertados.push(fila);
        const r = guion.respuestas[iInsert++] ?? { data: [{ id: 900 + iInsert }], error: null };
        return { select: async () => r };
      },
    }),
  };

  return { cliente: cliente as unknown as SupabaseClient<Database>, insertados };
}

const PARAMS = {
  blockId: 261,
  disciplina: "natacion" as const,
  zona: "Z8",
  source: "coach_approved" as const,
};

beforeEach(() => {
  syncBlockLadderMechanic.mockReset();
  syncBlockLadderMechanic.mockResolvedValue(undefined);
});

/* ========================================================================== */

describe("insertarPeldanos — cero filas afectadas es un FALLO", () => {
  it("un INSERT que devuelve cero filas NO se cuenta como guardado", async () => {
    const { cliente } = clienteFalso({
      ultimo: 3,
      respuestas: [{ data: [{ id: 501 }], error: null }, { data: [], error: null }],
    });

    const r = await insertarPeldanos(cliente, {
      ...PARAMS,
      textos: ['10x25Z8 r=60"', '5x50Z8 r=90"'],
    });

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("no ha afectado a ninguna fila");
    // Y dice CUÁNTOS entraron: sin esa cifra, quien lo lee no sabe si tiene que
    // borrar algo antes de reintentar.
    expect(r.escritos).toBe(1);
    expect(r.error).toContain("1 de 2");
  });

  it("con todo bien, devuelve los peldaños escritos y sus índices consecutivos", async () => {
    const { cliente, insertados } = clienteFalso({
      ultimo: 3,
      respuestas: [
        { data: [{ id: 501 }], error: null },
        { data: [{ id: 502 }], error: null },
      ],
    });

    const r = await insertarPeldanos(cliente, {
      ...PARAMS,
      textos: ['10x25Z8 r=60"', '5x50Z8 r=90"'],
    });

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Los índices salen de `max+1`, que es lo que hay que borrar para deshacer.
    expect(r.escritos.map((e) => e.variation_index)).toEqual([4, 5]);
    expect(r.escritos.map((e) => e.workout_id)).toEqual([501, 502]);
    expect(insertados.map((f) => f["variation_index"])).toEqual([4, 5]);
    // La procedencia viaja: lo escribió el motor, pero él lo aprobó.
    expect(insertados.every((f) => f["source"] === "coach_approved")).toBe(true);
    // La mecánica de la escalera se recalcula UNA vez para todo el lote.
    expect(syncBlockLadderMechanic).toHaveBeenCalledTimes(1);
  });

  it("una celda SIN peldaños empieza en el 1, no en el 0 ni en el 2", async () => {
    const { cliente, insertados } = clienteFalso({ ultimo: null, respuestas: [] });
    const r = await insertarPeldanos(cliente, { ...PARAMS, textos: ['10x25Z8 r=60"'] });
    expect(r.ok).toBe(true);
    expect(insertados[0]!["variation_index"]).toBe(1);
  });

  it("EL TOPE DE LA ESPINA se comprueba ANTES: ni un INSERT si no caben todos", async () => {
    const { cliente, insertados } = clienteFalso({ ultimo: TOPE_ESPINA - 1, respuestas: [] });

    const r = await insertarPeldanos(cliente, {
      ...PARAMS,
      textos: ['10x25Z8 r=60"', '5x50Z8 r=90"'],
    });

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("No caben");
    expect(r.error).toContain("workouts_variation_index_check");
    // NO se deja media columna puesta: no se ha escrito ni uno.
    expect(insertados).toHaveLength(0);
    expect(r.escritos).toBe(0);
    expect(syncBlockLadderMechanic).not.toHaveBeenCalled();
  });

  it("...y sí escribe cuando caben justos — la condición puede ser falsa", async () => {
    const { cliente, insertados } = clienteFalso({
      ultimo: TOPE_ESPINA - 1,
      respuestas: [{ data: [{ id: 777 }], error: null }],
    });
    const r = await insertarPeldanos(cliente, { ...PARAMS, textos: ['10x25Z8 r=60"'] });
    expect(r.ok).toBe(true);
    expect(insertados).toHaveLength(1);
    expect(insertados[0]!["variation_index"]).toBe(TOPE_ESPINA);
  });

  it("un error de Postgres dice cuántos habían entrado antes de romperse", async () => {
    const { cliente } = clienteFalso({
      ultimo: 0,
      respuestas: [
        { data: [{ id: 601 }], error: null },
        { data: null, error: { message: "duplicate key value violates unique constraint" } },
      ],
    });

    const r = await insertarPeldanos(cliente, {
      ...PARAMS,
      textos: ['10x25Z8 r=60"', '5x50Z8 r=90"'],
    });

    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.escritos).toBe(1);
    expect(r.error).toContain("duplicate key");
    expect(r.error).toContain("1 de 2");
  });

  it("sin textos no se escribe nada y se dice, en vez de devolver un éxito vacío", async () => {
    const { cliente, insertados } = clienteFalso({ ultimo: 0, respuestas: [] });
    const r = await insertarPeldanos(cliente, { ...PARAMS, textos: ["", "   "] });
    expect(r.ok).toBe(false);
    expect(insertados).toHaveLength(0);
  });
});

/* ========================================================================== */

describe("insertarPeldanos — el candado del `unparsed` también al ESCRIBIR", () => {
  it("un texto que el parser NO sabe medir no deja contexto guardado", async () => {
    // Cuando el parser no descompone nada, devuelve por `executionNotes` el
    // TEXTO ENTERO. Persistirlo sería fatal: `contextoDeEjecucion` prefiere lo
    // persistido sobre lo derivado, así que el candado de la LECTURA quedaría
    // puenteado y la descripción entera se repetiría dentro de los laps del
    // atleta — justo lo que ese candado existe para evitar.
    const { cliente, insertados } = clienteFalso({
      ultimo: 0,
      respuestas: [{ data: [{ id: 700 }], error: null }],
    });

    const r = await insertarPeldanos(cliente, { ...PARAMS, textos: ["open water"] });

    expect(r.ok).toBe(true);
    expect(insertados[0]!["structure"]).toBeNull();
    expect(insertados[0]!["execution_notes"]).toBeUndefined();
  });

  it("con estructura medida, el contexto SÍ se guarda: es la mitad útil", async () => {
    const { cliente, insertados } = clienteFalso({
      ultimo: 0,
      respuestas: [{ data: [{ id: 701 }], error: null }],
    });

    const r = await insertarPeldanos(cliente, {
      ...PARAMS,
      textos: ['4x50/10\" + 500 remadas/técnica/nado Z1'],
    });

    expect(r.ok).toBe(true);
    expect(insertados[0]!["structure"]).not.toBeNull();
    expect(insertados[0]!["execution_notes"]).toContain("remadas");
  });
});
