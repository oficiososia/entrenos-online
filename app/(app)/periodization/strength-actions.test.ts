/**
 * Tests de las server actions de fuerza (strength-actions.ts).
 *
 * Mismo patrón de mocks que edit-assignment-actions.test.ts:
 *  - next/cache → revalidatePath espiado
 *  - createClient → fake Supabase inyectable (vi.hoisted + supabaseRef)
 *
 * Lo que se fija aquí:
 *  1. La VALIDACIÓN por régimen (spec-v3 §2.5): reps XOR duration_s; %1RM solo
 *     en `carga`. Es la invariante central de `strength_session_items`.
 *  2. `ord` por defecto = max(ord) + 1 al añadir.
 *  3. `reorderStrengthItems` reescribe `ord` en DOS pasadas sin violar el
 *     unique(assignment_id, ord).
 *  4. Fail-soft ante tabla sin desplegar (42P01) → mensaje de no-desplegado.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const supabaseRef = vi.hoisted(() => ({ client: null as unknown }));

// La puerta de entrenador (`requireCoach`, auditoría oct-2026 A3): aquí
// siempre un entrenador; la puerta tiene sus propios tests en lib/auth.test.ts.
vi.mock("@/lib/auth", () => ({
  requireCoach: vi.fn(async () => ({ id: "coach-1" })),
  getCurrentCoach: vi.fn(async () => ({ id: "coach-1" })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => supabaseRef.client),
}));

import {
  addStrengthItem,
  updateStrengthItem,
  deleteStrengthItem,
  reorderStrengthItems,
  listStrengthExercises,
} from "./strength-actions";

const ASSIGNMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PERIO_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

/** Ejercicios del catálogo, uno por régimen relevante. */
const EXERCISES: Record<number, { regimen: string }> = {
  1: { regimen: "carga" }, // sentadilla
  2: { regimen: "reps" }, // flexiones
  3: { regimen: "tiempo" }, // plancha
  4: { regimen: "contactos" }, // salto
};

interface ItemRow {
  id: number;
  assignment_id: string;
  exercise_id: number;
  ord: number;
  sets: number;
  reps: number | null;
  duration_s: number | null;
  pct_1rm: number | null;
  rest_s: number;
  principal: boolean;
  note: string | null;
}

/**
 * Fake Supabase con estado: mantiene una tabla de items en memoria y aplica las
 * ops de insert/update/delete que las actions ejecutan. Cada llamada a `from`
 * arma una cadena que recuerda los filtros `.eq` para resolver `.maybeSingle`,
 * `.update` y `.delete`.
 */
function makeFake(opts: {
  items?: ItemRow[];
  missingItemsTable?: boolean;
  missingCatalog?: boolean;
} = {}) {
  const items: ItemRow[] = opts.items ? opts.items.map((i) => ({ ...i })) : [];
  let nextId = Math.max(0, ...items.map((i) => i.id)) + 1;
  const missingErr = { code: "42P01", message: 'relation "x" does not exist' };

  const client = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let orderDesc = false;
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      chain.select = self;
      chain.eq = (col: string, val: unknown) => {
        filters[col] = val;
        return chain;
      };
      chain.in = self;
      chain.limit = self;
      chain.order = (_c: string, o?: { ascending?: boolean }) => {
        orderDesc = o?.ascending === false;
        return chain;
      };

      const matches = (r: ItemRow) =>
        Object.entries(filters).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v);

      if (table === "strength_session_items") {
        if (opts.missingItemsTable) {
          const err = () => Promise.resolve({ data: null, error: missingErr });
          chain.maybeSingle = err;
          chain.single = err;
          chain.insert = () => ({ select: () => ({ single: err }) });
          chain.update = () => chain;
          chain.delete = () => chain;
          chain.then = (res: (v: unknown) => void) =>
            Promise.resolve({ data: null, error: missingErr }).then(res);
          return chain;
        }
        chain.maybeSingle = () => {
          const found = items.filter(matches);
          let row: ItemRow | undefined = found[0];
          if (orderDesc && found.length > 0) {
            row = [...found].sort((a, b) => b.ord - a.ord)[0];
          }
          if (!row) return Promise.resolve({ data: null, error: null });
          // Enriquecer con el nested que resolveItem/updateStrengthItem esperan.
          const nested = {
            ...row,
            workout_assignments: {
              microcycles: { mesocycles: { periodization_id: PERIO_ID } },
            },
            strength_exercises: EXERCISES[row.exercise_id]
              ? { regimen: EXERCISES[row.exercise_id]!.regimen }
              : null,
          };
          return Promise.resolve({ data: nested, error: null });
        };
        chain.insert = (row: Omit<ItemRow, "id">) => ({
          select: () => ({
            single: () => {
              // unique(assignment_id, ord)
              if (items.some((i) => i.assignment_id === row.assignment_id && i.ord === row.ord)) {
                return Promise.resolve({ data: null, error: { code: "23505", message: "dup" } });
              }
              const created: ItemRow = { id: nextId++, ...row } as ItemRow;
              items.push(created);
              return Promise.resolve({ data: { id: created.id }, error: null });
            },
          }),
        });
        chain.update = (patch: Partial<ItemRow>) => {
          chain.then = (res: (v: unknown) => void) => {
            const target = items.filter(matches);
            // Simular el unique: si el nuevo ord choca con otra fila de la misma
            // asignación, error 23505.
            if (patch.ord != null) {
              for (const t of target) {
                if (
                  items.some(
                    (i) => i !== t && i.assignment_id === t.assignment_id && i.ord === patch.ord,
                  )
                ) {
                  return Promise.resolve({ error: { code: "23505", message: "dup" } }).then(res);
                }
              }
            }
            for (const t of target) Object.assign(t, patch);
            return Promise.resolve({ error: null }).then(res);
          };
          return chain;
        };
        chain.delete = () => {
          chain.then = (res: (v: unknown) => void) => {
            for (let i = items.length - 1; i >= 0; i--) if (matches(items[i]!)) items.splice(i, 1);
            return Promise.resolve({ error: null }).then(res);
          };
          return chain;
        };
        // await sobre un select sin single (reorder owned-list)
        chain.then = (res: (v: unknown) => void) =>
          Promise.resolve({ data: items.filter(matches).map((i) => ({ id: i.id })), error: null }).then(res);
        return chain;
      }

      if (table === "workout_assignments") {
        chain.maybeSingle = () => {
          if (filters.id !== ASSIGNMENT_ID) return Promise.resolve({ data: null, error: null });
          return Promise.resolve({
            data: {
              id: ASSIGNMENT_ID,
              microcycles: { mesocycles: { periodization_id: PERIO_ID } },
            },
            error: null,
          });
        };
        return chain;
      }

      if (table === "strength_exercises") {
        chain.maybeSingle = () => {
          if (opts.missingCatalog) return Promise.resolve({ data: null, error: missingErr });
          const ex = EXERCISES[filters.id as number];
          return Promise.resolve({ data: ex ? { regimen: ex.regimen } : null, error: null });
        };
        // Listado del catálogo (listStrengthExercises): await sobre el chain.
        chain.then = (res: (v: unknown) => void) => {
          if (opts.missingCatalog) {
            return Promise.resolve({ data: null, error: missingErr }).then(res);
          }
          const rows = Object.entries(EXERCISES).map(([id, ex]) => ({
            id: Number(id),
            code: `ex-${id}`,
            name: `Ejercicio ${id}`,
            pattern: "empuje",
            regimen: ex.regimen,
          }));
          return Promise.resolve({ data: rows, error: null }).then(res);
        };
        return chain;
      }

      throw new Error(`fake: tabla inesperada ${table}`);
    },
  };

  supabaseRef.client = client;
  return { items };
}

beforeEach(() => {
  supabaseRef.client = null;
});

/* -------------------------------------------------------------------------- */
/* addStrengthItem                                                             */
/* -------------------------------------------------------------------------- */

describe("addStrengthItem", () => {
  it("añade una línea de carga con %1RM y ord = max+1", async () => {
    const { items } = makeFake({
      items: [
        { id: 10, assignment_id: ASSIGNMENT_ID, exercise_id: 1, ord: 1, sets: 4, reps: 5, duration_s: null, pct_1rm: 80, rest_s: 150, principal: true, note: null },
      ],
    });
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 2, // reps
      sets: 3,
      reps: 12,
      rest_s: 60,
    });
    expect(res.ok).toBe(true);
    // El nuevo va al ord 2.
    const added = items.find((i) => i.exercise_id === 2);
    expect(added?.ord).toBe(2);
    expect(added?.pct_1rm).toBeNull();
    expect(added?.duration_s).toBeNull();
  });

  it("rechaza %1RM en un ejercicio por repeticiones (invariante de doctrina)", async () => {
    makeFake();
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 2, // reps
      sets: 3,
      reps: 12,
      pct_1rm: 70,
      rest_s: 60,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/%1RM solo tiene sentido/i);
  });

  it("un ejercicio de tiempo exige duration_s y descarta reps", async () => {
    const { items } = makeFake();
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 3, // tiempo
      sets: 3,
      duration_s: 45,
      rest_s: 60,
    });
    expect(res.ok).toBe(true);
    const added = items.find((i) => i.exercise_id === 3);
    expect(added?.duration_s).toBe(45);
    expect(added?.reps).toBeNull();
  });

  it("un ejercicio de tiempo SIN duración se rechaza", async () => {
    makeFake();
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 3,
      sets: 3,
      rest_s: 60,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/duración/i);
  });

  it("assignmentId no-uuid se rechaza sin tocar la BD", async () => {
    makeFake();
    const res = await addStrengthItem("no-uuid", { exercise_id: 1, sets: 4, reps: 5, rest_s: 120 });
    expect(res.ok).toBe(false);
  });

  it("fail-soft: tabla sin desplegar → mensaje de no-desplegado", async () => {
    makeFake({ missingItemsTable: true });
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 1,
      sets: 4,
      reps: 5,
      pct_1rm: 80,
      rest_s: 120,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/todavía no está disponible/i);
  });
});

/* -------------------------------------------------------------------------- */
/* updateStrengthItem                                                          */
/* -------------------------------------------------------------------------- */

describe("updateStrengthItem", () => {
  const seed = (): ItemRow[] => [
    { id: 10, assignment_id: ASSIGNMENT_ID, exercise_id: 1, ord: 1, sets: 4, reps: 5, duration_s: null, pct_1rm: 80, rest_s: 150, principal: true, note: null },
  ];

  it("cambia sets/pct_1rm/nota de una línea de carga", async () => {
    const { items } = makeFake({ items: seed() });
    const res = await updateStrengthItem(10, { sets: 5, pct_1rm: 85, note: "Serie tope" });
    expect(res.ok).toBe(true);
    const row = items.find((i) => i.id === 10)!;
    expect(row.sets).toBe(5);
    expect(row.pct_1rm).toBe(85);
    expect(row.note).toBe("Serie tope");
  });

  it("no deja meter %1RM en una línea de reps al editar", async () => {
    makeFake({
      items: [
        { id: 11, assignment_id: ASSIGNMENT_ID, exercise_id: 2, ord: 1, sets: 3, reps: 12, duration_s: null, pct_1rm: null, rest_s: 60, principal: false, note: null },
      ],
    });
    const res = await updateStrengthItem(11, { pct_1rm: 70 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/%1RM solo tiene sentido/i);
  });

  it("ítem inexistente → error, sin romper", async () => {
    makeFake({ items: seed() });
    const res = await updateStrengthItem(999, { sets: 3 });
    expect(res.ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* deleteStrengthItem                                                          */
/* -------------------------------------------------------------------------- */

describe("deleteStrengthItem", () => {
  it("borra la línea", async () => {
    const { items } = makeFake({
      items: [
        { id: 10, assignment_id: ASSIGNMENT_ID, exercise_id: 1, ord: 1, sets: 4, reps: 5, duration_s: null, pct_1rm: 80, rest_s: 150, principal: true, note: null },
      ],
    });
    const res = await deleteStrengthItem(10);
    expect(res.ok).toBe(true);
    expect(items.find((i) => i.id === 10)).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* reorderStrengthItems                                                        */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* listStrengthExercises — catálogo para el selector de "añadir ejercicio"     */
/* -------------------------------------------------------------------------- */

describe("listStrengthExercises", () => {
  it("devuelve el catálogo con id/name/pattern/regimen para el selector", async () => {
    makeFake();
    const res = await listStrengthExercises();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data!.length).toBe(Object.keys(EXERCISES).length);
      expect(res.data![0]).toHaveProperty("id");
      expect(res.data![0]).toHaveProperty("name");
      expect(res.data![0]).toHaveProperty("regimen");
    }
  });

  it("fail-soft: catálogo sin desplegar → mensaje de no-desplegado", async () => {
    makeFake({ missingCatalog: true });
    const res = await listStrengthExercises();
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/todavía no está disponible/i);
  });
});

describe("reorderStrengthItems", () => {
  const three = (): ItemRow[] => [
    { id: 10, assignment_id: ASSIGNMENT_ID, exercise_id: 1, ord: 1, sets: 4, reps: 5, duration_s: null, pct_1rm: 80, rest_s: 150, principal: true, note: null },
    { id: 11, assignment_id: ASSIGNMENT_ID, exercise_id: 2, ord: 2, sets: 3, reps: 12, duration_s: null, pct_1rm: null, rest_s: 60, principal: false, note: null },
    { id: 12, assignment_id: ASSIGNMENT_ID, exercise_id: 3, ord: 3, sets: 3, reps: null, duration_s: 45, pct_1rm: null, rest_s: 60, principal: false, note: null },
  ];

  it("reordena 3 ítems sin violar el unique(assignment_id, ord)", async () => {
    const { items } = makeFake({ items: three() });
    // Nuevo orden: 12, 10, 11.
    const res = await reorderStrengthItems(ASSIGNMENT_ID, [12, 10, 11]);
    expect(res.ok).toBe(true);
    const ordById = new Map(items.map((i) => [i.id, i.ord]));
    expect(ordById.get(12)).toBe(1);
    expect(ordById.get(10)).toBe(2);
    expect(ordById.get(11)).toBe(3);
    // ords finales 1..n sin repetidos.
    const ords = items.map((i) => i.ord).sort((a, b) => a - b);
    expect(ords).toEqual([1, 2, 3]);
  });

  it("rechaza una lista con ids que no son de la asignación", async () => {
    makeFake({ items: three() });
    const res = await reorderStrengthItems(ASSIGNMENT_ID, [10, 11, 999]);
    expect(res.ok).toBe(false);
  });

  it("rechaza una lista con repetidos", async () => {
    makeFake({ items: three() });
    const res = await reorderStrengthItems(ASSIGNMENT_ID, [10, 10, 11]);
    expect(res.ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* LA INVARIANTE DEL `principal`                                               */
/* -------------------------------------------------------------------------- */

/**
 * `principal` no es una etiqueta decorativa: significa "el que toma la escalera
 * MEDIDA del entrenador" (así lo dice el comentario de la columna en la
 * migración), y esa escalera son `series × repeticiones @ %1RM, R:descanso` —
 * cuatro números que una plancha no tiene. El motor ya lo exigía
 * (`buildStrengthSession`: `isPrincipal = … && exercise.regimen === "carga"`);
 * este editor era el ÚNICO escritor que no lo comprobaba, y la casilla estaba
 * disponible para cualquier régimen.
 *
 * Lo que costaba dejarlo abierto: "duplicar y progresar" re-dosifica al
 * principal con la escalera, y un principal de tiempo salía con `reps` Y
 * `duration_s`, violaba `strength_item_reps_xor_duration` y —como el INSERT de
 * los ejercicios es un SOLO LOTE— la semana destino se quedaba sin gimnasio
 * ENTERO, en silencio. La invariante se cierra en los dos sitios: aquí para que
 * no nazcan filas así, y en `redosificarFuerza` para que las que ya existen en
 * producción no tumben nada.
 */
describe("la invariante del `principal`: solo un ejercicio de CARGA la toma", () => {
  it("añadir una PLANCHA marcada principal se rechaza", async () => {
    const { items } = makeFake();
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 3, // tiempo
      sets: 3,
      duration_s: 45,
      rest_s: 60,
      principal: true,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/ejercicio de carga/i);
    expect(items).toHaveLength(0);
  });

  it("añadir un ejercicio por REPETICIONES marcado principal se rechaza", async () => {
    makeFake();
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 2, // reps
      sets: 3,
      reps: 15,
      rest_s: 60,
      principal: true,
    });
    expect(res.ok).toBe(false);
  });

  it("la misma plancha SIN marcar principal entra sin problema", async () => {
    const { items } = makeFake();
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 3,
      sets: 3,
      duration_s: 45,
      rest_s: 60,
    });
    expect(res.ok).toBe(true);
    expect(items).toHaveLength(1);
    expect(items[0]!.principal).toBe(false);
  });

  it("un ejercicio de CARGA sí puede ser principal", async () => {
    const { items } = makeFake();
    const res = await addStrengthItem(ASSIGNMENT_ID, {
      exercise_id: 1, // carga
      sets: 4,
      reps: 5,
      pct_1rm: 80,
      rest_s: 150,
      principal: true,
    });
    expect(res.ok).toBe(true);
    expect(items[0]!.principal).toBe(true);
  });

  it("ASCENDER una plancha existente a principal se rechaza y no la toca", async () => {
    const { items } = makeFake({
      items: [
        { id: 12, assignment_id: ASSIGNMENT_ID, exercise_id: 3, ord: 1, sets: 3, reps: null, duration_s: 45, pct_1rm: null, rest_s: 60, principal: false, note: null },
      ],
    });
    const res = await updateStrengthItem(12, { principal: true });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/ejercicio de carga/i);
    expect(items.find((i) => i.id === 12)!.principal).toBe(false);
  });

  it("DEGRADAR a no-principal siempre se puede, sea del régimen que sea", async () => {
    const { items } = makeFake({
      items: [
        { id: 13, assignment_id: ASSIGNMENT_ID, exercise_id: 3, ord: 1, sets: 3, reps: null, duration_s: 45, pct_1rm: null, rest_s: 60, principal: true, note: null },
      ],
    });
    const res = await updateStrengthItem(13, { principal: false });
    expect(res.ok).toBe(true);
    expect(items.find((i) => i.id === 13)!.principal).toBe(false);
  });
});
