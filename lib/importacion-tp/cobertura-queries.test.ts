import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "./bd-falsa";
import { hoyEnMadrid, leerCobertura } from "./cobertura-queries";

// Ids y nombres INVENTADOS. Hoy: viernes 24-oct-2026.
const COACH = "coach-1";
const HOY = "2026-10-24";
const atletas = [
  { id: "a1", nombre: "Ana", apellidos: "Muestra" },
  { id: "a2", nombre: "Bea", apellidos: "Soto" },
  { id: "a3", nombre: "Cleo", apellidos: "Vidal" }, // sin nada: no sale
];

function baseDeDatos(): BdFalsa {
  return new BdFalsa({
    periodizations: [
      { id: "p1", athlete_id: "a1" },
      { id: "p2", athlete_id: "a2" },
    ],
    mesocycles: [
      { id: "m1", periodization_id: "p1" },
      { id: "m2", periodization_id: "p2" },
    ],
    microcycles: [
      { id: "s1-1005", mesocycle_id: "m1", week_start: "2026-10-05" },
      { id: "s1-1012", mesocycle_id: "m1", week_start: "2026-10-12" },
      { id: "s2-1012", mesocycle_id: "m2", week_start: "2026-10-12" },
      { id: "s2-1019", mesocycle_id: "m2", week_start: "2026-10-19" },
    ],
    workout_assignments: [
      // Ana: semana del 5 con plan y nada hecho (hueco); la del 12 la cubre una actividad.
      { id: "w1", microcycle_id: "s1-1005", scheduled_date: "2026-10-07", status: "planned" },
      { id: "w2", microcycle_id: "s1-1012", scheduled_date: "2026-10-14", status: "planned" },
      // Bea: la del 12, marcada como hecha (no es hueco); la del 19, plan para mañana (no cuenta).
      { id: "w3", microcycle_id: "s2-1012", scheduled_date: "2026-10-13", status: "completed" },
      { id: "w4", microcycle_id: "s2-1019", scheduled_date: "2026-10-25", status: "planned" },
    ],
    strava_activities: [],
    intervals_activities: [],
    trainingpeaks_activities: [
      { id: "t1", athlete_id: "a1", huella: "h1", importacion_id: "imp", workout_day: "2026-10-01", start_date_local: "2026-10-01T00:00:00+00:00", sport_type: "Run", moving_time_s: 3600, datos: {} },
      { id: "t2", athlete_id: "a1", huella: "h2", importacion_id: "imp", workout_day: "2026-10-15", start_date_local: "2026-10-15T00:00:00+00:00", sport_type: "Run", moving_time_s: 3600, datos: {} },
    ],
  });
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("leerCobertura", () => {
  it("por atleta: la última de TP, sus semanas con hueco y lo que hay que pedir; primero los que tienen hueco", async () => {
    const r = await leerCobertura(baseDeDatos().cliente(), COACH, atletas, HOY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.atletas.map((a) => a.atletaId)).toEqual(["a1", "a2"]);
    const [ana, bea] = r.atletas;
    expect(ana).toMatchObject({
      nombre: "Ana Muestra",
      ultimaDeTp: "2026-10-15",
      semanasConHueco: ["2026-10-05"],
      // El hueco del 5 es anterior a la última importada: se pide desde su lunes.
      descargas: [{ desde: "2026-10-05", hasta: HOY }],
    });
    expect(bea).toMatchObject({ ultimaDeTp: null, semanasConHueco: [], descargas: [{ desde: "2025-11-01", hasta: HOY }] });
  });

  it("si una lectura falla, la tabla dice que no se pudo leer (nunca huecos inventados)", async () => {
    const bd = baseDeDatos();
    bd.fallar("workout_assignments", "select", { code: "57014", message: "statement timeout" });
    const r = await leerCobertura(bd.cliente(), COACH, atletas, HOY);
    expect(r.ok).toBe(false);
  });

  it("sin atletas no consulta nada", async () => {
    const bd = baseDeDatos();
    expect(await leerCobertura(bd.cliente(), COACH, [], HOY)).toEqual({ ok: true, hoy: HOY, atletas: [] });
    expect(bd.hechas("select", "periodizations")).toHaveLength(0);
  });
});

describe("hoyEnMadrid", () => {
  it("el día en Madrid, no en UTC", () => {
    expect(hoyEnMadrid(new Date("2026-10-24T22:30:00Z"))).toBe("2026-10-25");
    expect(hoyEnMadrid(new Date("2026-10-24T12:00:00Z"))).toBe("2026-10-24");
  });
});
