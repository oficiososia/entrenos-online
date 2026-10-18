/**
 * Leer la técnica de «Pide un entreno» (`tecnica-queries.ts`): grupo con y sin
 * mesociclo propio, atleta con su grupo, plan del atleta, propiedad
 * (`coach_id`) y fail-soft sin las migraciones. Cliente de mentira.
 */

import { describe, expect, it } from "vitest";

import { leerTecnicaDelPedido } from "./tecnica-queries";

const YO = "coach-1";
const FALTA = { code: "42703", message: "column athletes.tecnica_natacion does not exist" };

type Resp = { data: unknown; error: unknown };

/**
 * Cada consulta es una cadena (`select`, `eq`, `lte`, `gte`, `order`, `limit`,
 * `maybeSingle`); responde lo que diga `responder(tabla, cols, filtros)`.
 */
function cliente(responder: (tabla: string, cols: string, f: Record<string, unknown>) => Resp) {
  const consultas: Array<{ tabla: string; cols: string; f: Record<string, unknown> }> = [];
  const supabase = {
    from: (tabla: string) => ({
      select: (cols: string) => {
        const f: Record<string, unknown> = {};
        const fin = () => {
          consultas.push({ tabla, cols, f });
          return Promise.resolve(responder(tabla, cols, f));
        };
        const q = {
          eq: (c: string, v: unknown) => ((f[c] = v), q),
          lte: (c: string, v: unknown) => ((f[`${c}<=`] = v), q),
          gte: (c: string, v: unknown) => ((f[`${c}>=`] = v), q),
          order: () => q,
          limit: () => fin(),
          maybeSingle: () => fin(),
        };
        return q;
      },
    }),
  };
  return { supabase, consultas };
}

const ok = (data: unknown): Resp => ({ data, error: null });

/** Una base con el grupo g1 (Máster, Patada), su plan p1 y su mesociclo m1 en noviembre. */
function base(opts: { mesoTecnica?: unknown; mesoError?: unknown; atletaTecnica?: unknown; atletaError?: unknown; coachDelGrupo?: string } = {}) {
  return cliente((tabla, cols, f) => {
    if (tabla === "athlete_groups" && cols === "id, name") return ok(f.coach_id === (opts.coachDelGrupo ?? YO) ? { id: "g1", name: "Máster" } : null);
    if (tabla === "athlete_groups" && cols === "tecnica_natacion") return ok({ tecnica_natacion: { carencias: ["patada"] } });
    if (tabla === "periodizations" && cols === "id") return ok(f.group_id === "g1" ? [{ id: "p1" }] : []);
    if (tabla === "periodizations" && cols === "athlete_id, group_id") return ok(f.id === "plan-a1" ? { athlete_id: "a1", group_id: null } : null);
    if (tabla === "mesocycles") {
      if (opts.mesoError) return { data: null, error: opts.mesoError };
      return ok(String(f["start_date<="]) >= "2026-11-01" ? [{ id: "m1", tecnica_natacion: opts.mesoTecnica ?? null }] : []);
    }
    if (tabla === "athletes" && cols === "id, first_name, last_name") return ok(f.coach_id === YO ? { id: "a1", first_name: "Ana", last_name: "García" } : null);
    if (tabla === "athletes" && cols === "tecnica_natacion") {
      return opts.atletaError ? { data: null, error: opts.atletaError } : ok({ tecnica_natacion: opts.atletaTecnica ?? null });
    }
    if (tabla === "athlete_group_members") {
      return ok({ athlete_id: "a1", group_id: "g1", athlete_groups: { id: "g1", name: "Máster", color: "azul" } });
    }
    return ok(null);
  });
}

describe("leerTecnicaDelPedido", () => {
  it("sin para (la biblioteca), nada y sin leer", async () => {
    const { supabase, consultas } = base();
    expect(await leerTecnicaDelPedido(supabase, YO, null, "2026-11-10")).toBeNull();
    expect(consultas).toHaveLength(0);
  });

  it("hueco del grupo, mesociclo que hereda: la del grupo", async () => {
    const { supabase } = base();
    const r = await leerTecnicaDelPedido(supabase, YO, { tipo: "grupo", id: "g1" }, "2026-11-10");
    expect(r).toEqual({ grupo: { nombre: "Máster", tecnica: { carencias: ["patada"], nota: null }, delMesociclo: false }, atleta: null });
  });

  it("hueco del grupo, mesociclo con la suya: la del mesociclo", async () => {
    const { supabase } = base({ mesoTecnica: { carencias: ["respiracion"] } });
    const r = await leerTecnicaDelPedido(supabase, YO, { tipo: "grupo", id: "g1" }, "2026-11-10");
    expect(r?.grupo).toEqual({ nombre: "Máster", tecnica: { carencias: ["respiracion"], nota: null }, delMesociclo: true });
  });

  it("sin la migración del mesociclo (42703), la del grupo como hasta hoy", async () => {
    const { supabase } = base({ mesoError: { code: "42703", message: "column mesocycles.tecnica_natacion does not exist" } });
    const r = await leerTecnicaDelPedido(supabase, YO, { tipo: "grupo", id: "g1" }, "2026-11-10");
    expect(r?.grupo?.delMesociclo).toBe(false);
    expect(r?.grupo?.tecnica.carencias).toEqual(["patada"]);
  });

  it("un grupo de otro entrenador: nada", async () => {
    const { supabase } = base({ coachDelGrupo: "otro" });
    expect(await leerTecnicaDelPedido(supabase, YO, { tipo: "grupo", id: "g1" }, "2026-11-10")).toBeNull();
  });

  it("hueco del atleta (por su plan): foco de su grupo en el mesociclo + sus adaptaciones", async () => {
    const { supabase } = base({ mesoTecnica: { carencias: ["agarre_codo_caido"] }, atletaTecnica: { carencias: ["patada"], nota: "respira a la derecha" } });
    const r = await leerTecnicaDelPedido(supabase, YO, { tipo: "plan", id: "plan-a1" }, "2026-11-10");
    expect(r).toEqual({
      grupo: { nombre: "Máster", tecnica: { carencias: ["agarre_codo_caido"], nota: null }, delMesociclo: true },
      atleta: { nombre: "Ana García", tecnica: { carencias: ["patada"], nota: "respira a la derecha" } },
    });
  });

  it("sin la columna del atleta (42703), sigue con el foco del grupo", async () => {
    const { supabase } = base({ atletaError: FALTA });
    const r = await leerTecnicaDelPedido(supabase, YO, { tipo: "atleta", id: "a1" }, "2026-10-10");
    expect(r).toEqual({ grupo: { nombre: "Máster", tecnica: { carencias: ["patada"], nota: null }, delMesociclo: false }, atleta: null });
  });

  it("un atleta de otro entrenador: nada", async () => {
    const { supabase } = base({ atletaTecnica: { carencias: ["patada"] } });
    expect(await leerTecnicaDelPedido(supabase, "otro", { tipo: "atleta", id: "a1" }, "2026-11-10")).toBeNull();
  });

  it("nunca lanza", async () => {
    const supabase = {
      from: () => {
        throw new Error("caída");
      },
    };
    expect(await leerTecnicaDelPedido(supabase, YO, { tipo: "grupo", id: "g1" }, "2026-11-10")).toBeNull();
  });
});
