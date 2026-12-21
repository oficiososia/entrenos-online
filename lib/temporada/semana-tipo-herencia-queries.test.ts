import { describe, expect, it } from "vitest";

import { leerNivelesDeArriba } from "./semana-tipo-herencia-queries";

type Res = { data: unknown; error: { message: string; code?: string } | null };

const SIN_TABLA: Res = { data: null, error: { message: 'relation "public.semanas_tipo" does not exist', code: "42P01" } };

/**
 * Un Supabase de mentira: cada tabla responde lo que se le diga, filtrando por
 * `periodization_id`. `semanas_tipo` responde, por defecto, «no existe» (la
 * migración sin aplicar, producción hoy); con `semanasTipo` existe: `planes`
 * responde a la consulta por `periodization_id` y `entrenador` a la de `coach_id`.
 */
function falso(tablas: {
  plan: Res;
  pines?: Record<string, Res>;
  entrenador?: Res;
  semanasTipo?: { planes: Res; entrenador: Res };
}) {
  const consultadas: string[] = [];
  return {
    consultadas,
    from(tabla: string) {
      consultadas.push(tabla);
      let filtro: string | null = null;
      let porEntrenador = false;
      const q = {
        select: () => q,
        eq: (_c: string, v: string) => {
          filtro = v;
          return q;
        },
        in: () => q,
        not: () => {
          porEntrenador = true;
          return q;
        },
        maybeSingle: () => Promise.resolve(tablas.plan),
        then: (ok: (r: Res) => unknown, ko?: (e: unknown) => unknown) => {
          const r =
            tabla === "semanas_tipo"
              ? tablas.semanasTipo
                ? porEntrenador
                  ? tablas.semanasTipo.entrenador
                  : tablas.semanasTipo.planes
                : SIN_TABLA
              : tabla === "periodization_day_preferences"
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

const fila = (dueno: { periodization_id?: string; coach_id?: string }, day_of_week: number, orden: number, discipline: string, tipo: string, zonas: string | null = null) => ({
  id: `${dueno.periodization_id ?? dueno.coach_id}-${day_of_week}-${orden}`,
  coach_id: dueno.coach_id ?? null,
  periodization_id: dueno.periodization_id ?? null,
  day_of_week,
  orden,
  discipline,
  tipo,
  zonas,
  caracter: null,
  duracion_s: null,
  nota: null,
});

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

  it("sin la tabla `semanas_tipo` (migración sin aplicar) lee las de siempre", async () => {
    const sb = falso({
      plan: { data: { id: "p", group_id: null, group_plan_id: null }, error: null },
      pines: { p: { data: [pin("carrera", "larga", 7)], error: null } },
    });
    const r = await leerNivelesDeArriba(sb, "p");
    expect(r.ok && r.niveles.temporada?.map((s) => [s.dia, s.disciplina, s.tipo])).toEqual([[7, "carrera", "larga"]]);
    expect(sb.consultadas).toContain("semanas_tipo");
    expect(sb.consultadas).toContain("periodization_day_preferences");
  });
});

describe("leerNivelesDeArriba con la tabla `semanas_tipo`", () => {
  it("lee temporada, grupo y entrenador de la tabla, con sus zonas, y no toca las viejas", async () => {
    const sb = falso({
      plan: { data: { id: "p", group_id: null, group_plan_id: "pg" }, error: null },
      // Si leyera las viejas, saldría esto: no debe.
      pines: { p: { data: [pin("natacion", "larga", 1)], error: null } },
      semanasTipo: {
        planes: { data: [fila({ periodization_id: "pg" }, 6, 0, "ciclismo", "larga", "Z1"), fila({ periodization_id: "pg" }, 2, 0, "carrera", "series", "Z4,Z5")], error: null },
        entrenador: { data: [fila({ coach_id: "c" }, 3, 0, "natacion", "series")], error: null },
      },
    });
    const r = await leerNivelesDeArriba(sb, "p");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.niveles.temporada).toBeNull(); // sin filas: hereda la del grupo
    expect(r.niveles.grupo?.map((s) => [s.dia, s.disciplina, s.tipo, s.zonas])).toEqual([
      [2, "carrera", "series", ["Z4", "Z5"]],
      [6, "ciclismo", "larga", ["Z1"]],
    ]);
    expect(r.niveles.entrenador?.map((s) => [s.dia, s.disciplina])).toEqual([[3, "natacion"]]);
    expect(r.noLeidos).toEqual([]);
    expect(sb.consultadas).not.toContain("periodization_day_preferences");
    expect(sb.consultadas).not.toContain("coach_week_pattern");
  });

  it("un fallo de la tabla (que sí existe) es «no leído», no vacío ni vuelta a las viejas", async () => {
    const sb = falso({
      plan: { data: { id: "pg", group_id: "g", group_plan_id: null }, error: null },
      semanasTipo: {
        planes: { data: null, error: { message: "caída" } },
        entrenador: { data: [], error: null },
      },
    });
    const r = await leerNivelesDeArriba(sb, "pg");
    expect(r.ok && r.noLeidos).toEqual(["grupo"]);
    if (!r.ok) return;
    expect(r.niveles.grupo).toBeUndefined();
    expect(r.niveles.entrenador).toBeNull();
    expect(sb.consultadas).not.toContain("periodization_day_preferences");
  });
});
