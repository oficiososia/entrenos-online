import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { leerLesionesParaElReloj } from "@/lib/athletes/injuries-queries";
import { eventosDeLaSemana, LesionesIlegibles } from "./eventos-de-la-semana";
import type { AssignmentRow } from "@/lib/periodization/queries";

/**
 * Las lesiones de lo que viaja al reloj, leídas por las DOS puertas (24-oct,
 * bici «En rodillo» de la clavícula): el entrenador por su RLS, el atleta por
 * `fn_mis_lesiones()` + sus etapas. Y si no se pueden leer, no se publica.
 */

type Res = { data: unknown; error: { code?: string; message: string } | null };

/** Un cliente mínimo: `rpc` y `from(t).select().eq().in()` devuelven lo dado. */
function cliente(o: { rpc?: Res; tablas?: Record<string, Res> }): SupabaseClient {
  const consulta = (r: Res) => {
    const q = {
      select: () => q,
      eq: () => q,
      in: () => q,
      then: (ok: (v: Res) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(r).then(ok, ko),
    };
    return q;
  };
  return {
    rpc: async () => o.rpc ?? { data: [], error: null },
    from: (t: string) => consulta(o.tablas?.[t] ?? { data: [], error: null }),
  } as unknown as SupabaseClient;
}

const ETAPA = {
  id: "e1",
  injury_id: "l1",
  athlete_id: "yo",
  orden: 1,
  etapa: "aguda",
  inicio_previsto: "2026-10-01",
  inicio_real: "2026-10-01",
  fin_previsto: "2026-11-30",
  fin_real: null,
  restrictions: ["sin:natacion", "solo_rodillo"],
  solo_aviso: [],
  politica: {},
};

describe("leerLesionesParaElReloj", () => {
  it("el atleta: por fn_mis_lesiones (solo las suyas en vigor) y sus etapas", async () => {
    const r = await leerLesionesParaElReloj(
      cliente({
        rpc: {
          data: [
            { id: "l1", athlete_id: "yo", body_zone: "clavicula", status: "activa", etapa_actual_id: "e1", started_on: "2026-10-01" },
            { id: "l2", athlete_id: "yo", body_zone: "rodilla", status: "historica", etapa_actual_id: null },
          ],
          error: null,
        },
        tablas: { injury_stages: { data: [ETAPA], error: null } },
      }),
      "yo",
      "atleta",
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lesiones.map((l) => l.id)).toEqual(["l1"]);
    expect(r.lesiones[0]!.etapas[0]!.restrictions).toContain("solo_rodillo");
    expect(r.lesiones[0]!.notes).toBeNull();
  });

  it("el atleta: un fallo de la función o de sus etapas es ok:false (nunca «sin lesiones»)", async () => {
    expect((await leerLesionesParaElReloj(cliente({ rpc: { data: null, error: { code: "42501", message: "denied" } } }), "yo", "atleta")).ok).toBe(false);
    const sinEtapas = cliente({
      rpc: { data: [{ id: "l1", athlete_id: "yo", body_zone: "clavicula", status: "activa" }], error: null },
      tablas: { injury_stages: { data: null, error: { code: "57014", message: "timeout" } } },
    });
    expect((await leerLesionesParaElReloj(sinEtapas, "yo", "atleta")).ok).toBe(false);
  });

  it("el entrenador: un fallo de verdad es ok:false; la tabla sin desplegar, ninguna", async () => {
    const fallo = cliente({ tablas: { athlete_injuries: { data: null, error: { code: "57014", message: "timeout" } } } });
    expect((await leerLesionesParaElReloj(fallo, "a1", "entrenador")).ok).toBe(false);
    const sinTabla = cliente({ tablas: { athlete_injuries: { data: null, error: { code: "42P01", message: "relation does not exist" } } } });
    expect(await leerLesionesParaElReloj(sinTabla, "a1", "entrenador")).toEqual({ ok: true, lesiones: [] });
  });
});

describe("eventosDeLaSemana", () => {
  it("sin poder leer sus lesiones, lanza LesionesIlegibles y no compone nada", async () => {
    const supa = cliente({ rpc: { data: null, error: { code: "42501", message: "denied" } } });
    await expect(eventosDeLaSemana(supa, [] as AssignmentRow[], null, { athleteId: "yo", quien: "atleta" })).rejects.toBeInstanceOf(LesionesIlegibles);
  });

  it("sin lesiones y sin asignaciones, ningún evento", async () => {
    expect(await eventosDeLaSemana(cliente({}), [] as AssignmentRow[], null, { athleteId: "yo", quien: "atleta" })).toEqual({ events: [], fallidas: {} });
  });
});
