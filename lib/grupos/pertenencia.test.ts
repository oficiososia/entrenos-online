import { describe, expect, it } from "vitest";

import { fetchPertenencia, leerObjetivosEfectivos, parsearPertenencia } from "./pertenencia";
import { resolverCicloDeRecuperacion, fetchCicloDeRecuperacion } from "@/lib/periodization/ciclo-de-recuperacion";

/** Mock por tabla: cada `from(tabla)` devuelve una cadena que resuelve `res`. */
function mock(porTabla: Record<string, (filtros: Array<[string, unknown]>) => { data: unknown; error: unknown }>) {
  return {
    from(tabla: string) {
      const filtros: Array<[string, unknown]> = [];
      const fin = () => {
        const f = porTabla[tabla];
        if (!f) return { data: null, error: { code: "42P01", message: `relation "${tabla}" does not exist` } };
        return f(filtros);
      };
      const cadena = {
        select: () => cadena,
        eq: (col: string, v: unknown) => {
          filtros.push([col, v]);
          return cadena;
        },
        maybeSingle: async () => fin(),
        then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(fin()).then(ok, ko),
      };
      return cadena;
    },
  };
}

const FILA_PERTENENCIA = {
  athlete_id: "a1",
  group_id: "g1",
  ciclo_propio: false,
  objetivos_propios: false,
  dias_horas_propios: false,
  athlete_groups: {
    id: "g1",
    name: "Élite",
    color: "verde",
    recovery_cycle_weeks: 2,
    available_days: [1, 3, 5],
    weekly_hours_target: "9.5",
  },
};

describe("parsearPertenencia", () => {
  it("lee la fila con el grupo embebido", () => {
    expect(parsearPertenencia(FILA_PERTENENCIA)).toEqual({
      grupo: {
        id: "g1",
        nombre: "Élite",
        color: "verde",
        recovery_cycle_weeks: 2,
        available_days: [1, 3, 5],
        weekly_hours_target: 9.5,
      },
      excepciones: { ciclo: false, objetivos: false, diasHoras: false },
    });
  });

  it("una forma rara nunca cuela un grupo", () => {
    expect(parsearPertenencia(null)).toBeNull();
    expect(parsearPertenencia([FILA_PERTENENCIA])).toBeNull();
    expect(parsearPertenencia({ recovery_cycle_weeks_override: 3 })).toBeNull();
    expect(parsearPertenencia({ group_id: "g1", athlete_groups: null })).toBeNull();
  });
});

describe("fetchPertenencia — fail-soft", () => {
  it("tabla sin aplicar ⇒ null (sin grupo)", async () => {
    expect(await fetchPertenencia(mock({}), "a1")).toBeNull();
  });

  it("excepción del cliente ⇒ null", async () => {
    const roto = {
      from: () => {
        throw new Error("boom");
      },
    };
    expect(await fetchPertenencia(roto, "a1")).toBeNull();
  });

  it("con la fila ⇒ la pertenencia", async () => {
    const p = await fetchPertenencia(
      mock({ athlete_group_members: () => ({ data: FILA_PERTENENCIA, error: null }) }),
      "a1",
    );
    expect(p?.grupo.nombre).toBe("Élite");
  });
});

describe("leerObjetivosEfectivos — el sustituto de la consulta directa", () => {
  const propias = [
    { id: "p1", event_date: "2027-05-01", periodization_id: null, distance: "olympic" },
    { id: "p2", event_date: "2027-09-01", periodization_id: "plan-1", distance: "70.3" },
  ];
  const delGrupo = [{ id: "g-a", event_date: "2027-07-12", periodization_id: null, distance: "ironman" }];

  it("sin la migración: las propias, igual que antes", async () => {
    const supabase = mock({
      athlete_goal_events: (f) =>
        f.some(([c]) => c === "group_id")
          ? { data: null, error: { code: "42703", message: "column group_id does not exist" } }
          : { data: propias, error: null },
    });
    const r = await leerObjetivosEfectivos(supabase, "a1", "id, distance");
    expect(r.error).toBeNull();
    expect(r.origen).toBe("ficha");
    expect((r.data ?? []).map((e) => (e as { id: string }).id)).toEqual(["p1", "p2"]);
  });

  it("en grupo: manda el grupo (y la carrera de un plan suyo sigue)", async () => {
    const supabase = mock({
      athlete_group_members: () => ({ data: FILA_PERTENENCIA, error: null }),
      athlete_goal_events: (f) =>
        f.some(([c]) => c === "group_id") ? { data: delGrupo, error: null } : { data: propias, error: null },
    });
    const r = await leerObjetivosEfectivos(supabase, "a1", "id, distance");
    expect(r.origen).toBe("grupo");
    expect((r.data ?? []).map((e) => (e as { id: string }).id)).toEqual(["g-a", "p2"]);
    expect(r.propiasSinUso.map((e) => (e as { id: string }).id)).toEqual(["p1"]);
  });

  it("el error de las propias se devuelve tal cual (cada llamante decide)", async () => {
    const supabase = mock({
      athlete_goal_events: () => ({ data: null, error: { code: "57014", message: "timeout" } }),
    });
    const r = await leerObjetivosEfectivos(supabase, "a1", "id");
    expect(r.data).toBeNull();
    expect(r.error?.message).toBe("timeout");
  });
});

describe("ciclo de recuperación con grupo (el motor)", () => {
  const pertenencia = parsearPertenencia(FILA_PERTENENCIA)!;

  it("manda el grupo sobre la ficha", () => {
    expect(resolverCicloDeRecuperacion(null, { recovery_cycle_weeks: 4 }, pertenencia)).toEqual({
      semanasDeCarga: 2,
      origen: "grupo",
      grupo: "Élite",
    });
  });

  it("el override del plan sigue mandando sobre el grupo", () => {
    expect(
      resolverCicloDeRecuperacion({ recovery_cycle_weeks_override: 3 }, { recovery_cycle_weeks: 4 }, pertenencia),
    ).toEqual({ semanasDeCarga: 3, origen: "plan" });
  });

  it("excepción: su ficha, marcada como excepción", () => {
    const conExcepcion = { ...pertenencia, excepciones: { ...pertenencia.excepciones, ciclo: true } };
    expect(resolverCicloDeRecuperacion(null, { recovery_cycle_weeks: 4 }, conExcepcion)).toEqual({
      semanasDeCarga: 4,
      origen: "excepcion",
      grupo: "Élite",
    });
  });

  it("fetchCicloDeRecuperacion consulta el grupo del atleta del plan", async () => {
    const supabase = mock({
      periodizations: () => ({
        data: { athlete_id: "a1", recovery_cycle_weeks_override: null, athletes: { recovery_cycle_weeks: 4 } },
        error: null,
      }),
      athlete_group_members: () => ({ data: FILA_PERTENENCIA, error: null }),
    });
    expect(await fetchCicloDeRecuperacion(supabase, "plan-1")).toEqual({
      semanasDeCarga: 2,
      origen: "grupo",
      grupo: "Élite",
    });
  });

  it("sin la migración de grupos, la cascada de siempre", async () => {
    const supabase = mock({
      periodizations: () => ({
        data: { athlete_id: "a1", recovery_cycle_weeks_override: null, athletes: { recovery_cycle_weeks: 4 } },
        error: null,
      }),
    });
    expect(await fetchCicloDeRecuperacion(supabase, "plan-1")).toEqual({ semanasDeCarga: 4, origen: "atleta" });
  });
});
