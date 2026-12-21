import { describe, expect, it } from "vitest";

import { leerNivelesDeArriba } from "./semana-tipo-herencia-queries";

type Res = { data: unknown; error: { message: string; code?: string } | null };

/** Un Supabase de mentira: cada tabla responde lo que se le diga, filtrando por `periodization_id`. */
function falso(tablas: {
  plan: Res;
  pines?: Record<string, Res>;
  entrenador?: Res;
}) {
  return {
    from(tabla: string) {
      let filtro: string | null = null;
      const q = {
        select: () => q,
        eq: (_c: string, v: string) => {
          filtro = v;
          return q;
        },
        maybeSingle: () => Promise.resolve(tablas.plan),
        then: (ok: (r: Res) => unknown, ko?: (e: unknown) => unknown) => {
          const r =
            tabla === "periodization_day_preferences"
              ? (tablas.pines?.[filtro ?? ""] ?? { data: [], error: null })
              : tabla === "coach_week_pattern"
                ? (tablas.entrenador ?? { data: [], error: null })
                : { data: null, error: { message: "tabla inesperada" } };
          return Promise.resolve(r).then(ok, ko);
        },
      };
      return q;
    },
  };
}

const pin = (code: string, slot_kind: string, day_of_week: number) => ({ slot_kind, day_of_week, disciplines: { code } });

describe("leerNivelesDeArriba", () => {
  it("atleta en grupo: su temporada (vacía → hereda), la del grupo y la del entrenador, como sesiones", async () => {
    const r = await leerNivelesDeArriba(
      falso({
        plan: { data: { id: "p", group_id: null, group_plan_id: "pg" }, error: null },
        pines: { p: { data: [], error: null }, pg: { data: [pin("ciclismo", "larga", 6)], error: null } },
        entrenador: { data: [pin("carrera", "calidad", 2)], error: null },
      }),
      "p",
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dueno).toBe("atleta_en_grupo");
    expect(r.niveles.temporada).toBeNull();
    expect(r.niveles.grupo?.map((s) => [s.dia, s.disciplina, s.tipo])).toEqual([[6, "ciclismo", "larga"]]);
    expect(r.niveles.entrenador?.map((s) => [s.dia, s.disciplina, s.tipo])).toEqual([[2, "carrera", "series"]]);
    expect(r.noLeidos).toEqual([]);
  });

  it("plan de grupo: sus pines son el nivel grupo; sin la tabla del entrenador, no la tiene (y no es un fallo)", async () => {
    const r = await leerNivelesDeArriba(
      falso({
        plan: { data: { id: "pg", group_id: "g", group_plan_id: null }, error: null },
        pines: { pg: { data: [pin("natacion", "calidad", 3)], error: null } },
        entrenador: { data: null, error: { message: "no existe", code: "42P01" } },
      }),
      "pg",
    );
    expect(r.ok && r.dueno).toBe("grupo");
    if (!r.ok) return;
    expect(r.niveles.grupo).toHaveLength(1);
    expect(r.niveles.temporada).toBeUndefined();
    expect(r.niveles.entrenador).toBeUndefined();
    expect(r.noLeidos).toEqual([]);
  });

  it("un nivel que falla queda como «hereda» y se dice; el plan que falla es ok: false", async () => {
    const r = await leerNivelesDeArriba(
      falso({
        plan: { data: { id: "p", group_id: null, group_plan_id: null }, error: null },
        pines: { p: { data: null, error: { message: "caída" } } },
        entrenador: { data: null, error: { message: "caída" } },
      }),
      "p",
    );
    expect(r.ok && r.noLeidos).toEqual(["temporada", "entrenador"]);
    const sinPlan = await leerNivelesDeArriba(falso({ plan: { data: null, error: { message: "caída" } } }), "p");
    expect(sinPlan).toEqual({ ok: false, error: "caída" });
  });
});
