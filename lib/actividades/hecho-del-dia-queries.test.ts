import { describe, expect, it, vi } from "vitest";

import { leerSesionesMarcadas, tramoConDatos } from "./hecho-del-dia-queries";

/** Cliente falso: por tabla, la fila más antigua y la más reciente. */
function cliente(porTabla: Record<string, { asc: string | null; desc: string | null } | "error">) {
  return {
    from: (tabla: string) => {
      let asc = true;
      const q = {
        select: () => q,
        eq: () => q,
        not: () => q,
        order: (_: string, o: { ascending: boolean }) => {
          asc = o.ascending;
          return q;
        },
        limit: async () => {
          const t = porTabla[tabla];
          if (t === "error") return { data: null, error: { message: "boom" } };
          const f = asc ? t?.asc : t?.desc;
          return { data: f ? [{ start_date_local: f }] : [], error: null };
        },
      };
      return q;
    },
  } as never;
}

describe("tramoConDatos", () => {
  it("la primera y la última de las DOS fuentes", async () => {
    const r = await tramoConDatos(
      cliente({
        intervals_activities: { asc: "2026-10-22T07:00:00", desc: "2026-10-24T08:00:00" },
        trainingpeaks_activities: { asc: "2025-01-03T00:00:00", desc: "2026-10-20T00:00:00" },
      }),
      "a",
    );
    expect(r).toEqual({ primera: "2025-01-03", ultima: "2026-10-24" });
  });
  it("sin ninguna actividad: null; si una lectura falla: undefined (no se cambia nada)", async () => {
    expect(await tramoConDatos(cliente({}), "a")).toBeNull();
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await tramoConDatos(cliente({ intervals_activities: "error" }), "a")).toBeUndefined();
  });
});

describe("leerSesionesMarcadas", () => {
  function clienteDeFilas(filas: unknown[]) {
    const q = {
      select: () => q,
      in: () => q,
      eq: () => q,
      gte: () => q,
      lte: () => q,
      order: () => q,
      range: async () => ({ data: filas, error: null }),
    };
    return { from: () => q } as never;
  }
  const atleta = { microcycles: { mesocycles: { periodizations: { athlete_id: "a" } } } };
  const fila = (f: Record<string, unknown>) => ({
    status: "completed",
    planned_duration_s: null,
    planned_distance_m: null,
    planned_tss: null,
    custom_description: null,
    workouts: null,
    workout_sessions: null,
    strength_session_items: [],
    ...atleta,
    ...f,
  });
  it("el deporte del Libre por su cabecera, la fuerza, y lo de la fila sobre lo del bloque", async () => {
    const r = await leerSesionesMarcadas(
      clienteDeFilas([
        fila({ id: "nado", scheduled_date: "2026-10-26", planned_duration_s: 3117, planned_distance_m: "3200", custom_description: "Natación\n6x100" }),
        fila({ id: "fuerza", scheduled_date: "2026-10-26", planned_duration_s: 2700, custom_description: "Fuerza · 3 x 8" }),
        fila({
          id: "bici",
          scheduled_date: "2026-10-25",
          planned_tss: "55.0",
          workouts: { workout_blocks: { target_duration_seconds: 5400, target_volume_meters: null, disciplines: { code: "ciclismo" } } },
        }),
      ]),
      ["a"],
    );
    expect(r.ok && r.porAtleta.get("a")).toEqual([
      { id: "nado", fecha: "2026-10-26", status: "completed", disciplina: "natacion", esFuerza: false, duracionS: 3117, metros: 3200, tss: null },
      { id: "fuerza", fecha: "2026-10-26", status: "completed", disciplina: null, esFuerza: true, duracionS: 2700, metros: null, tss: null },
      { id: "bici", fecha: "2026-10-25", status: "completed", disciplina: "ciclismo", esFuerza: false, duracionS: 5400, metros: null, tss: 55 },
    ]);
  });
});
