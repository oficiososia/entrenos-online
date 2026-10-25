import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { atletaDelMicrociclo, biciEnRodilloDeLasFechas } from "./bici-en-rodillo-queries";

/** Las fechas de la bici en rodillo, leídas UNA vez para el reloj y para «Copiar». */

type Res = { data: unknown; error: { code?: string; message: string } | null };

function cliente(o: { rpc?: Res; tablas?: Record<string, Res> }): SupabaseClient {
  const consulta = (r: Res) => {
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      maybeSingle: async () => r,
      then: (ok: (v: Res) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r).then(ok, ko),
    };
    return q;
  };
  return {
    rpc: async () => o.rpc ?? { data: [], error: null },
    from: (t: string) => consulta(o.tablas?.[t] ?? { data: [], error: null }),
  } as unknown as SupabaseClient;
}

const CLAVICULA = {
  rpc: {
    data: [{ id: "l1", athlete_id: "yo", body_zone: "clavicula", status: "activa", etapa_actual_id: "e1", started_on: "2020-01-01" }],
    error: null,
  },
  tablas: {
    injury_stages: {
      data: [
        {
          id: "e1",
          injury_id: "l1",
          athlete_id: "yo",
          orden: 1,
          etapa: "aguda",
          inicio_previsto: "2020-01-01",
          inicio_real: "2020-01-01",
          fin_previsto: "2099-12-31",
          fin_real: null,
          restrictions: ["solo_rodillo"],
          solo_aviso: [],
          politica: {},
        },
      ],
      error: null,
    },
  },
};

describe("biciEnRodilloDeLasFechas", () => {
  it("con la clavícula en solo_rodillo, todas las fechas en las que rige", async () => {
    const r = await biciEnRodilloDeLasFechas(cliente(CLAVICULA), "yo", "atleta", ["2098-01-05", "2098-01-06"]);
    expect(r).toEqual({ ok: true, fechas: new Set(["2098-01-05", "2098-01-06"]) });
  });

  it("sin lesiones, ninguna", async () => {
    expect(await biciEnRodilloDeLasFechas(cliente({}), "yo", "atleta", ["2098-01-05"])).toEqual({ ok: true, fechas: new Set() });
  });

  it("si no se pueden leer, ok:false (nunca «sin lesiones»)", async () => {
    const r = await biciEnRodilloDeLasFechas(cliente({ rpc: { data: null, error: { code: "57014", message: "timeout" } } }), "yo", "atleta", ["2098-01-05"]);
    expect(r.ok).toBe(false);
  });
});

describe("atletaDelMicrociclo", () => {
  it("lee el atleta de la periodización de la semana", async () => {
    const supa = cliente({ tablas: { microcycles: { data: { mesocycle: { periodization: { athlete_id: "a1" } } }, error: null } } });
    expect(await atletaDelMicrociclo(supa, "mc")).toEqual({ ok: true, athleteId: "a1" });
  });
  it("un plan de grupo (sin atleta) da null; un fallo, ok:false", async () => {
    const grupo = cliente({ tablas: { microcycles: { data: { mesocycle: { periodization: { athlete_id: null } } }, error: null } } });
    expect(await atletaDelMicrociclo(grupo, "mc")).toEqual({ ok: true, athleteId: null });
    const fallo = cliente({ tablas: { microcycles: { data: null, error: { message: "x" } } } });
    expect((await atletaDelMicrociclo(fallo, "mc")).ok).toBe(false);
  });
});
