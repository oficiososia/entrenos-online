import { describe, expect, it } from "vitest";

import { fetchPertenencia, olvidarDeteccionDelRangoDelGrupo, parsearPertenencia } from "./pertenencia";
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
        min_weekly_hours: null,
        max_weekly_hours: null,
      },
      excepciones: { ciclo: false, diasHoras: false },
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

describe("fetchPertenencia — el rango del grupo, con y sin su migración", () => {
  /** Una BD que conoce (o no) `min/max_weekly_hours`; cuenta las selects. */
  function bd(conRango: boolean) {
    const selects: string[] = [];
    const fila = { ...FILA_PERTENENCIA, athlete_groups: { ...FILA_PERTENENCIA.athlete_groups, ...(conRango ? { min_weekly_hours: 6, max_weekly_hours: "13" } : {}) } };
    const cliente = {
      from() {
        let cols = "";
        const cadena = {
          select: (c: string) => {
            cols = c;
            selects.push(c);
            return cadena;
          },
          eq: () => cadena,
          maybeSingle: async () =>
            !conRango && /min_weekly_hours/.test(cols)
              ? { data: null, error: { code: "42703", message: "column athlete_groups_1.min_weekly_hours does not exist" } }
              : { data: fila, error: null },
        };
        return cadena;
      },
    };
    return { cliente, selects };
  }

  it("con la migración: trae mínimo y máximo", async () => {
    olvidarDeteccionDelRangoDelGrupo();
    const { cliente, selects } = bd(true);
    const p = await fetchPertenencia(cliente, "a1");
    expect(p?.grupo).toMatchObject({ weekly_hours_target: 9.5, min_weekly_hours: 6, max_weekly_hours: 13 });
    expect(selects).toHaveLength(1);
  });

  it("sin ella: el grupo SIGUE estando (sin mínimo ni máximo), y el 42703 se detecta una sola vez", async () => {
    olvidarDeteccionDelRangoDelGrupo();
    const { cliente, selects } = bd(false);
    const p = await fetchPertenencia(cliente, "a1");
    expect(p?.grupo).toMatchObject({ nombre: "Élite", weekly_hours_target: 9.5, min_weekly_hours: null, max_weekly_hours: null });
    expect(selects).toHaveLength(2);
    const otra = await fetchPertenencia(cliente, "a1");
    expect(otra?.grupo.nombre).toBe("Élite");
    // La segunda lectura ya va directa sin el rango: una select más, no dos.
    expect(selects).toHaveLength(3);
    expect(selects[2]).not.toMatch(/min_weekly_hours/);
    olvidarDeteccionDelRangoDelGrupo();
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
