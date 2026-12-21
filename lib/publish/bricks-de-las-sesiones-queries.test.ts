import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { bricksDeLasSesiones } from "./bricks-de-las-sesiones-queries";
import type { AssignmentRow } from "@/lib/periodization/queries";

/** Las columnas de brick: solo se preguntan para sesiones multideporte, y sin migración no hay bricks. */

type Res = { data: unknown; error: { code?: string; message: string } | null };

function cliente(r: Res): { db: SupabaseClient; llamadas: string[] } {
  const llamadas: string[] = [];
  const q = {
    select: () => q,
    in: () => q,
    then: (ok: (v: Res) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r).then(ok, ko),
  };
  const db = {
    from: (t: string) => {
      llamadas.push(t);
      return q;
    },
  } as unknown as SupabaseClient;
  return { db, llamadas };
}

function conSesion(id: string, discs: Array<string | null>): AssignmentRow {
  return {
    id,
    session: {
      id: `ses-${id}`,
      discipline: { id: 2, code: "ciclismo", name: "Ciclismo" },
      segments: discs.map((d, i) => ({ id: `${id}-${i}`, position: i + 1, discipline_code: d })),
    },
  } as unknown as AssignmentRow;
}

describe("bricksDeLasSesiones", () => {
  it("sin sesiones multideporte no pregunta nada", async () => {
    const { db, llamadas } = cliente({ data: [], error: null });
    const r = await bricksDeLasSesiones(db, [conSesion("a", [null, "ciclismo"])]);
    expect(r).toEqual({ ok: true, bricks: new Map() });
    expect(llamadas).toEqual([]);
  });

  it("lee las columnas por segmento", async () => {
    const { db } = cliente({ data: [{ id: "b-1", brick_grupo: 1, brick_vueltas: 3, brick_descanso_s: 180 }], error: null });
    const r = await bricksDeLasSesiones(db, [conSesion("b", [null, "carrera"])]);
    expect(r.ok && r.bricks.get("b-1")).toEqual({ grupo: 1, vueltas: 3, descansoS: 180 });
  });

  it("sin la migración (columna inexistente): sin bricks, todo como hoy", async () => {
    const { db } = cliente({ data: null, error: { code: "42703", message: "column does not exist" } });
    expect(await bricksDeLasSesiones(db, [conSesion("c", [null, "carrera"])])).toEqual({ ok: true, bricks: new Map() });
  });

  it("otro fallo: esas sesiones no se pueden partir", async () => {
    const { db } = cliente({ data: null, error: { code: "57014", message: "timeout" } });
    const r = await bricksDeLasSesiones(db, [conSesion("d", [null, "carrera"])]);
    expect(r).toEqual({ ok: false, sesiones: new Set(["ses-d"]) });
  });
});
