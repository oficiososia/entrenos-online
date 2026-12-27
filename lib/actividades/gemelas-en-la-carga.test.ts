/**
 * Lo que suma el entrenador (carga, horas y km) cuenta UNA vez la salida que el
 * atleta subió a mano y que intervals.icu trajo después. Toda suma en TypeScript
 * sale de `leerActividades`: aquí se comprueba esa lectura y, encima, la del PMC
 * (`leerCargaDeAtletas`), que pide solo las columnas de la carga.
 */
import { describe, expect, it } from "vitest";

import { leerActividades, type ClienteActividades } from "./leer";
import { leerCargaDeAtletas } from "./metrics-sql";

const SESION = "20000000-0000-0000-0000-000000000001";
const subida = {
  id: "i8052707780070870", athlete_id: "a1", source: "NEXO_FIT", start_date: "2026-12-10T07:00:00+00:00", start_date_local: "2026-12-10T08:00:00+00:00",
  type: "Run", moving_time_s: 3600, elapsed_time_s: 3700, distance_m: 10000, tss: 70, matched_assignment_id: SESION, manual_pair: true,
};
const traida = {
  ...subida, id: "i90000001", source: "GARMIN_CONNECT", start_date: "2026-12-10T07:00:12+00:00", start_date_local: "2026-12-10T08:00:12+00:00",
  moving_time_s: 3610, distance_m: 10020, tss: 71, matched_assignment_id: null, manual_pair: false,
};
const tarde = { ...traida, id: "i90000002", start_date: "2026-12-10T18:00:00+00:00", start_date_local: "2026-12-10T19:00:00+00:00", moving_time_s: 1800, elapsed_time_s: 1800, distance_m: 5000, tss: 30 };

/** Devuelve SOLO las columnas pedidas, como PostgREST: si a la regla le falta una, se nota. */
function cliente(filas: ReadonlyArray<Record<string, unknown>>): ClienteActividades {
  const from = (tabla: string) => {
    let columnas: string[] = [];
    let desde = 0;
    const api: Record<string, unknown> = {};
    for (const m of ["in", "eq", "gte", "lte", "lt", "not", "is", "or", "order", "limit"]) api[m] = () => api;
    api.select = (s: string) => {
      columnas = s.replace(/\([^)]*\)/g, "").split(",").map((c) => c.trim());
      return api;
    };
    api.range = (d: number) => {
      desde = d;
      return api;
    };
    api.then = (ok: (v: unknown) => unknown) => {
      const suyas = tabla === "intervals_activities" && desde === 0 ? filas : [];
      return Promise.resolve({ data: suyas.map((f) => Object.fromEntries(columnas.filter((c) => c in f).map((c) => [c, f[c]]))), error: null }).then(ok);
    };
    return api;
  };
  return { from } as unknown as ClienteActividades;
}

describe("la misma salida, subida y traída, en lo que suma el entrenador", () => {
  it("horas y km: una vez, con los datos de la traída y la sesión de la subida", async () => {
    const r = await leerActividades(cliente([subida, traida, tarde]), { athleteIds: ["a1"] });
    if (!r.ok) throw new Error(r.error);
    expect(r.actividades.reduce((s, a) => s + (a.moving_time_s ?? 0), 0)).toBe(3610 + 1800);
    expect(r.actividades.reduce((s, a) => s + (a.distance_m ?? 0), 0)).toBe(10020 + 5000);
    expect(r.actividades.find((a) => a.id === "i90000001")).toMatchObject({ matched_assignment_id: SESION, manual_pair: true });
  });

  it("la carga del PMC: una vez, aunque lea solo sus columnas", async () => {
    const r = await leerCargaDeAtletas(cliente([subida, traida, tarde]) as never, ["a1"], "2026-01-01");
    expect(r?.get("a1")?.actividades.map((a) => a.tss).sort()).toEqual([30, 71]);
  });
});
