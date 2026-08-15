/**
 * Tests para lib/library/count-blocks-without-family.ts
 *
 * Fake supabase mínimo con dos tablas (disciplines, workout_blocks).
 * Inyectamos el cliente vía `options.client` para evitar cookies/headers
 * (mismo patrón que fetch-empty-blocks.test.ts).
 */

import { describe, it, expect } from "vitest";
import { fetchBlocksWithoutFamilyCount } from "@/lib/library/count-blocks-without-family";

interface DisciplineRow {
  id: number;
  code: string;
}

interface BlockRow {
  id: number;
  discipline_id: number | null;
  family_id: string | null;
  owner_user_id: string | null;
}

interface FakeDb {
  disciplines: DisciplineRow[];
  workout_blocks: BlockRow[];
  errorOn?: { table: string; message: string };
}

function makeClient(db: FakeDb) {
  function fromBuilder(table: string) {
    interface Filter {
      col: string;
      op: "eq" | "is" | "not-is";
      val: unknown;
    }
    const filters: Filter[] = [];

    const exec = () => {
      if (db.errorOn?.table === table) {
        return Promise.resolve({
          data: null,
          error: { message: db.errorOn.message },
        });
      }
      const source =
        table === "disciplines"
          ? (db.disciplines as unknown as Record<string, unknown>[])
          : (db.workout_blocks as unknown as Record<string, unknown>[]);
      let out = source ?? [];
      for (const f of filters) {
        if (f.op === "eq") out = out.filter((r) => r[f.col] === f.val);
        else if (f.op === "is") out = out.filter((r) => r[f.col] === f.val);
        else if (f.op === "not-is")
          out = out.filter((r) => r[f.col] !== f.val);
      }
      return Promise.resolve({ data: out, error: null });
    };

    const builder = {
      select(_cols: string) {
        void _cols;
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, op: "eq", val });
        return builder;
      },
      is(col: string, val: unknown) {
        filters.push({ col, op: "is", val });
        return builder;
      },
      not(col: string, kind: string, val: unknown) {
        void kind; // siempre "is" en el código real (`.not("owner_user_id", "is", null)`)
        filters.push({ col, op: "not-is", val });
        return builder;
      },
      then(
        onFulfilled?: (v: { data: unknown; error: unknown }) => unknown,
        onRejected?: (e: unknown) => unknown,
      ) {
        return exec().then(onFulfilled, onRejected);
      },
    };
    return builder;
  }
  return {
    from(table: string) {
      return fromBuilder(table);
    },
  };
}

const disciplines: DisciplineRow[] = [
  { id: 1, code: "natacion" },
  { id: 2, code: "ciclismo" },
  { id: 3, code: "carrera" },
];

describe("fetchBlocksWithoutFamilyCount", () => {
  it("cuenta 0 cuando todos los bloques del coach ya tienen family_id", async () => {
    const db: FakeDb = {
      disciplines,
      workout_blocks: [
        { id: 1, discipline_id: 1, family_id: "fam-1", owner_user_id: "u1" },
        { id: 2, discipline_id: 2, family_id: "fam-2", owner_user_id: "u1" },
      ],
    };
    const result = await fetchBlocksWithoutFamilyCount({
      client: makeClient(db),
    });
    expect(result).toEqual({ total: 0, byDiscipline: {} });
  });

  it("cuenta y desglosa por disciplina los bloques sin family_id", async () => {
    const db: FakeDb = {
      disciplines,
      workout_blocks: [
        // sin familia, del coach — cuentan
        { id: 1, discipline_id: 3, family_id: null, owner_user_id: "u1" },
        { id: 2, discipline_id: 3, family_id: null, owner_user_id: "u1" },
        { id: 3, discipline_id: 1, family_id: null, owner_user_id: "u1" },
        // con familia — no cuentan
        { id: 4, discipline_id: 3, family_id: "fam-x", owner_user_id: "u1" },
      ],
    };
    const result = await fetchBlocksWithoutFamilyCount({
      client: makeClient(db),
    });
    expect(result).toEqual({
      total: 3,
      byDiscipline: { carrera: 2, natacion: 1 },
    });
  });

  it("excluye el seed compartido (owner_user_id NULL) aunque le falte family_id", async () => {
    const db: FakeDb = {
      disciplines,
      workout_blocks: [
        { id: 1, discipline_id: 1, family_id: null, owner_user_id: null },
        { id: 2, discipline_id: 1, family_id: null, owner_user_id: "u1" },
      ],
    };
    const result = await fetchBlocksWithoutFamilyCount({
      client: makeClient(db),
    });
    expect(result).toEqual({ total: 1, byDiscipline: { natacion: 1 } });
  });

  it("devuelve total 0 y byDiscipline {} (no throw) si la query falla", async () => {
    const db: FakeDb = {
      disciplines,
      workout_blocks: [],
      errorOn: { table: "workout_blocks", message: "boom" },
    };
    const result = await fetchBlocksWithoutFamilyCount({
      client: makeClient(db),
    });
    expect(result).toEqual({ total: 0, byDiscipline: {} });
  });
});
