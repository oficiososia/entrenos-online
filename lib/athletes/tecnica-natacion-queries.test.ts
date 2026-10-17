/**
 * Leer y guardar la técnica de natación (`tecnica-natacion-queries.ts`), CON y
 * SIN la columna (migración 20261017220000 sin aplicar ⇒ 42703 ⇒ aviso).
 */

import { describe, expect, it, vi } from "vitest";

import {
  MENSAJE_TECNICA_PENDIENTE,
  guardarTecnicaNatacion,
  leerTecnicaDelTurno,
  leerTecnicaNatacion,
} from "./tecnica-natacion-queries";

const FALTA = { code: "42703", message: "column athletes.tecnica_natacion does not exist" };

/** Cliente de mentira: cada tabla responde lo que se le diga a select/update. */
function cliente(resp: {
  select?: Record<string, { data: unknown; error: unknown }>;
  update?: { data: unknown; error: unknown };
}) {
  const updates: Array<{ tabla: string; valores: unknown; id: unknown }> = [];
  const selects: Array<{ tabla: string; cols: string }> = [];
  const supabase = {
    from: (tabla: string) => ({
      select: (cols: string) => {
        selects.push({ tabla, cols });
        const r = resp.select?.[`${tabla}:${cols}`] ?? { data: null, error: null };
        return { eq: () => ({ maybeSingle: async () => r }) };
      },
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

describe("guardarTecnicaNatacion", () => {
  it("con la columna, escribe lo validado", async () => {
    const { supabase, updates } = cliente({});
    const r = await guardarTecnicaNatacion(supabase, "athletes", "a1", { carencias: ["patada", "agarre_codo_caido"], nota: "" });
    expect(r).toEqual({ ok: true, tecnica: { carencias: ["agarre_codo_caido", "patada"], nota: null } });
    expect(updates).toEqual([
      { tabla: "athletes", id: "a1", valores: { tecnica_natacion: { carencias: ["agarre_codo_caido", "patada"], nota: null } } },
    ]);
  });

  it("vacía, escribe null en el grupo", async () => {
    const { supabase, updates } = cliente({});
    await guardarTecnicaNatacion(supabase, "athlete_groups", "g1", { carencias: [], nota: " " });
    expect(updates[0]).toEqual({ tabla: "athlete_groups", id: "g1", valores: { tecnica_natacion: null } });
  });

  it("sin la columna, no rompe y devuelve el aviso", async () => {
    const { supabase } = cliente({ update: { data: null, error: FALTA } });
    const r = await guardarTecnicaNatacion(supabase, "athletes", "a1", { carencias: ["patada"] });
    expect(r).toEqual({ ok: false, error: MENSAJE_TECNICA_PENDIENTE, pendiente: true });
  });

  it("una clave desconocida no llega a la base", async () => {
    const { supabase, updates } = cliente({});
    const r = await guardarTecnicaNatacion(supabase, "athletes", "a1", { carencias: ["inventada"] });
    expect(r.ok).toBe(false);
    expect(updates).toHaveLength(0);
  });

  it("si no actualiza ninguna fila, lo dice", async () => {
    const { supabase } = cliente({ update: { data: [], error: null } });
    const r = await guardarTecnicaNatacion(supabase, "athlete_groups", "g1", { carencias: ["patada"] });
    expect(r).toEqual({ ok: false, error: "No encuentro ese grupo." });
  });

  it("nunca lanza", async () => {
    const supabase = { from: vi.fn(() => { throw new Error("caída"); }) };
    const r = await guardarTecnicaNatacion(supabase, "athletes", "a1", { carencias: ["patada"] });
    expect(r).toEqual({ ok: false, error: "caída" });
  });
});

describe("leerTecnicaNatacion", () => {
  it("con la columna", async () => {
    const { supabase } = cliente({
      select: { "athletes:tecnica_natacion": { data: { tecnica_natacion: { carencias: ["respiracion"] } }, error: null } },
    });
    expect(await leerTecnicaNatacion(supabase, "athletes", "a1")).toEqual({
      estado: "ok",
      tecnica: { carencias: ["respiracion"], nota: null },
    });
  });

  it("sin la columna ⇒ pendiente", async () => {
    const { supabase } = cliente({ select: { "athletes:tecnica_natacion": { data: null, error: FALTA } } });
    expect(await leerTecnicaNatacion(supabase, "athletes", "a1")).toEqual({ estado: "pendiente" });
  });

  it("otro error ⇒ error", async () => {
    const { supabase } = cliente({ select: { "athletes:tecnica_natacion": { data: null, error: { code: "500", message: "x" } } } });
    expect(await leerTecnicaNatacion(supabase, "athletes", "a1")).toEqual({ estado: "error", mensaje: "x" });
  });
});

describe("leerTecnicaDelTurno", () => {
  const conTodo = () =>
    cliente({
      select: {
        "athletes:tecnica_natacion": { data: { tecnica_natacion: { carencias: ["patada"] } }, error: null },
        "athletes:first_name, last_name": { data: { first_name: "Ana", last_name: "García" }, error: null },
        "athlete_groups:tecnica_natacion": { data: { tecnica_natacion: { carencias: ["respiracion"] } }, error: null },
        "athlete_groups:name": { data: { name: "Máster" }, error: null },
      },
    });

  it("del atleta", async () => {
    const { supabase } = conTodo();
    expect(await leerTecnicaDelTurno(supabase, { athleteId: "a1" })).toEqual({
      tecnica: { carencias: ["patada"], nota: null },
      de: "Ana García",
      aviso: null,
    });
  });

  it("en el grupo, las del grupo (manda sobre el atleta)", async () => {
    const { supabase, selects } = conTodo();
    const r = await leerTecnicaDelTurno(supabase, { athleteId: "a1", groupId: "g1" });
    expect(r.tecnica?.carencias).toEqual(["respiracion"]);
    expect(r.de).toBe("el grupo Máster");
    expect(selects.some((s) => s.tabla === "athletes")).toBe(false);
  });

  it("en el grupo sin nada guardado, ninguna (no mira a los atletas)", async () => {
    const { supabase, selects } = cliente({
      select: { "athlete_groups:tecnica_natacion": { data: { tecnica_natacion: null }, error: null } },
    });
    expect(await leerTecnicaDelTurno(supabase, { athleteId: "a1", groupId: "g1" })).toEqual({ tecnica: null, de: null, aviso: null });
    expect(selects.some((s) => s.tabla === "athletes")).toBe(false);
  });

  it("sin la columna, nada y un aviso", async () => {
    const { supabase } = cliente({ select: { "athletes:tecnica_natacion": { data: null, error: FALTA } } });
    const r = await leerTecnicaDelTurno(supabase, { athleteId: "a1" });
    expect(r.tecnica).toBeNull();
    expect(r.aviso).toMatch(/20261017220000_tecnica_natacion/);
  });

  it("sin turno, nada", async () => {
    const { supabase, selects } = cliente({});
    expect(await leerTecnicaDelTurno(supabase, {})).toEqual({ tecnica: null, de: null, aviso: null });
    expect(selects).toHaveLength(0);
  });
});
