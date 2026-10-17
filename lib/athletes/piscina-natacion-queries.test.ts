/**
 * Leer y guardar la piscina (`piscina-natacion-queries.ts`), CON y SIN la
 * columna (migración 20261017230000 sin aplicar ⇒ 42703 ⇒ aviso), y la
 * piscina del turno de Swim Pro / «Pide un entreno».
 */

import { describe, expect, it, vi } from "vitest";

import {
  MENSAJE_PISCINA_PENDIENTE,
  guardarPiscinaNatacion,
  leerPiscinaDelTurno,
  leerPiscinaNatacion,
} from "./piscina-natacion-queries";
import { leerPiscina, piscinaParaGuardar } from "./piscina-natacion";

const FALTA = { code: "42703", message: "column athletes.pool_length_m does not exist" };

function cliente(resp: { select?: { data: unknown; error: unknown }; update?: { data: unknown; error: unknown } }) {
  const updates: Array<{ tabla: string; valores: unknown; id: unknown }> = [];
  const selects: Array<{ tabla: string; cols: string; id: unknown }> = [];
  const supabase = {
    from: (tabla: string) => ({
      select: (cols: string) => ({
        eq: (_c: string, id: unknown) => {
          selects.push({ tabla, cols, id });
          return { maybeSingle: async () => resp.select ?? { data: null, error: null } };
        },
      }),
      update: (valores: unknown) => ({
        eq: (_c: string, id: unknown) => ({
          select: async () => {
            updates.push({ tabla, valores, id });
            return resp.update ?? { data: [{ id }], error: null };
          },
        }),
      }),
    }),
  };
  return { supabase, updates, selects };
}

describe("el modelo", () => {
  it("solo 25 o 50; lo demás es nada", () => {
    expect(leerPiscina(50)).toBe(50);
    expect(leerPiscina("25")).toBe(25);
    expect(leerPiscina(33)).toBeNull();
    expect(leerPiscina(null)).toBeNull();
    expect(piscinaParaGuardar(null)).toEqual({ ok: true, valor: null });
    expect(piscinaParaGuardar(33).ok).toBe(false);
  });
});

describe("guardarPiscinaNatacion", () => {
  it("con la columna, escribe 50 en el atleta", async () => {
    const { supabase, updates } = cliente({});
    expect(await guardarPiscinaNatacion(supabase, "athletes", "a1", 50)).toEqual({ ok: true, piscina: 50 });
    expect(updates).toEqual([{ tabla: "athletes", id: "a1", valores: { pool_length_m: 50 } }]);
  });

  it("null la borra, en el grupo", async () => {
    const { supabase, updates } = cliente({});
    await guardarPiscinaNatacion(supabase, "athlete_groups", "g1", null);
    expect(updates[0]).toEqual({ tabla: "athlete_groups", id: "g1", valores: { pool_length_m: null } });
  });

  it("sin la columna, no rompe y devuelve el aviso", async () => {
    const { supabase } = cliente({ update: { data: null, error: FALTA } });
    expect(await guardarPiscinaNatacion(supabase, "athletes", "a1", 25)).toEqual({ ok: false, error: MENSAJE_PISCINA_PENDIENTE, pendiente: true });
  });

  it("una piscina que no es de 25 ni de 50 no llega a la base", async () => {
    const { supabase, updates } = cliente({});
    expect((await guardarPiscinaNatacion(supabase, "athletes", "a1", 33)).ok).toBe(false);
    expect(updates).toHaveLength(0);
  });

  it("nunca lanza", async () => {
    const supabase = { from: vi.fn(() => { throw new Error("caída"); }) };
    expect(await guardarPiscinaNatacion(supabase, "athletes", "a1", 50)).toEqual({ ok: false, error: "caída" });
  });
});

describe("leerPiscinaNatacion", () => {
  it("con la columna, lo guardado", async () => {
    const { supabase } = cliente({ select: { data: { pool_length_m: 50 }, error: null } });
    expect(await leerPiscinaNatacion(supabase, "athletes", "a1")).toEqual({ estado: "ok", piscina: 50 });
  });

  it("sin la columna, `pendiente`", async () => {
    const { supabase } = cliente({ select: { data: null, error: FALTA } });
    expect(await leerPiscinaNatacion(supabase, "athletes", "a1")).toEqual({ estado: "pendiente" });
  });
});

describe("leerPiscinaDelTurno", () => {
  it("el grupo manda sobre el atleta", async () => {
    const { supabase, selects } = cliente({ select: { data: { pool_length_m: 50 }, error: null } });
    expect(await leerPiscinaDelTurno(supabase, { athleteId: "a1", groupId: "g1" })).toEqual({ piscina: 50, aviso: null });
    expect(selects).toEqual([{ tabla: "athlete_groups", cols: "pool_length_m", id: "g1" }]);
  });

  it("sin turno, nada y sin leer", async () => {
    const { supabase, selects } = cliente({});
    expect(await leerPiscinaDelTurno(supabase, {})).toEqual({ piscina: null, aviso: null });
    expect(selects).toHaveLength(0);
  });

  it("sin la columna, nada con aviso (se usa 25)", async () => {
    const { supabase } = cliente({ select: { data: null, error: FALTA } });
    const r = await leerPiscinaDelTurno(supabase, { athleteId: "a1" });
    expect(r.piscina).toBeNull();
    expect(r.aviso).toMatch(/20261017230000_piscina_natacion/);
  });
});
