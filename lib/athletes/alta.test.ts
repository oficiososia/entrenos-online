import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BdFalsa } from "@/lib/importacion-tp/bd-falsa";
import { crearAtleta } from "./alta";

/**
 * El alta de un atleta, SIN pasar por el formulario ni por Next: es el camino
 * que comparten el diálogo «Nuevo atleta» (`createAthlete`, probada aparte en
 * `app/(app)/athletes/create-athlete.test.ts`) y el alta en bloque del
 * importador. Lo que se fija aquí es que los dos crean EXACTAMENTE lo mismo.
 */

const COACH = "coach-1";

const catalogos = () => ({
  disciplines: [
    { id: 1, code: "natacion" },
    { id: 2, code: "ciclismo" },
    { id: 3, code: "carrera" },
  ],
  athlete_levels: Array.from({ length: 10 }, (_, i) => ({ id: 100 + i + 1, n: i + 1 })),
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("crearAtleta — lo mismo por el formulario que en bloque", () => {
  it("con solo nombre, apellidos y email, la fila es la del formulario dejado en sus valores por defecto", async () => {
    // Lo que el diálogo manda con todo por defecto: siete días, triatlón, sin gimnasio.
    const formulario = new BdFalsa();
    await crearAtleta(formulario.cliente(), COACH, {
      first_name: "Ana",
      last_name: "Pérez",
      email: "ana@ejemplo.test",
      birthdate: "",
      level_natacion: "",
      level_ciclismo: "",
      level_carrera: "",
      available_days: ["1", "2", "3", "4", "5", "6", "7"],
      weekly_hours_target: "",
      recovery_cycle_weeks: "",
      min_weekly_hours: "",
      max_weekly_hours: "",
      modality: "triathlon",
      includes_gym: "false",
      body_weight_kg: "",
      performance_limiter_swim: "",
      performance_limiter_bike: "",
      performance_limiter_run: "",
      gender: "",
      menstrual_cycle_tracking: "false",
      intervals_icu_athlete_id: "",
    });
    const enBloque = new BdFalsa();
    const r = await crearAtleta(enBloque.cliente(), COACH, {
      first_name: "Ana",
      last_name: "Pérez",
      email: "ana@ejemplo.test",
    });
    expect(r.ok).toBe(true);

    const deForm = formulario.hechas("insert", "athletes")[0].valor as Record<string, unknown>;
    const deBloque = enBloque.hechas("insert", "athletes")[0].valor as Record<string, unknown>;
    // La modalidad: el formulario la manda («triathlon») y el bloque deja la de la columna (que es esa misma).
    const { modality, ...restoDelForm } = deForm;
    expect(modality).toBe("triathlon");
    expect(deBloque).toEqual(restoDelForm);
    expect(deBloque).toMatchObject({
      coach_id: COACH,
      first_name: "Ana",
      last_name: "Pérez",
      email: "ana@ejemplo.test",
      available_days: [1, 2, 3, 4, 5, 6, 7],
      includes_gym: false,
      menstrual_cycle_tracking: false,
    });
  });

  it("sin niveles escribe UNA tabla (athletes) y no lee los catálogos", async () => {
    const bd = new BdFalsa({ ...catalogos() });
    const r = await crearAtleta(bd.cliente(), COACH, { first_name: "Ana", last_name: "Pérez" });
    expect(r).toMatchObject({ ok: true, nombre: "Ana Pérez" });

    const escritas = new Set(bd.consultas.filter((c) => c.op !== "select").map((c) => c.tabla));
    expect([...escritas]).toEqual(["athletes"]);
    expect(bd.consultas.filter((c) => c.op === "select")).toEqual([]);
    expect(bd.filas("athletes")).toHaveLength(1);
  });

  it("con niveles escribe además athlete_discipline_levels, con los ids del catálogo", async () => {
    const bd = new BdFalsa({ ...catalogos() });
    const r = await crearAtleta(bd.cliente(), COACH, {
      first_name: "Ana",
      last_name: "Pérez",
      level_natacion: "4",
      level_carrera: "2",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(bd.filas("athlete_discipline_levels")).toEqual([
      { athlete_id: r.id, discipline_id: 1, level_id: 104 },
      { athlete_id: r.id, discipline_id: 3, level_id: 102 },
    ]);
  });

  it("el alta devuelve el id y el nombre del atleta creado", async () => {
    const bd = new BdFalsa();
    const r = await crearAtleta(bd.cliente(), COACH, { first_name: " Ana ", last_name: " Pérez " });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.id).toBe(String(bd.filas("athletes")[0].id));
    expect(r.nombre).toBe("Ana Pérez");
  });
});

describe("crearAtleta — lo que no se crea", () => {
  it.each([
    [{ first_name: "", last_name: "Pérez" }, "El nombre es obligatorio"],
    [{ first_name: "Ana", last_name: "" }, "Los apellidos son obligatorios"],
    [{ first_name: "Ana", last_name: "Pérez", email: "no-es-un-email" }, "Email no válido"],
    [
      { first_name: "Ana", last_name: "Pérez", weekly_hours_target: "5", min_weekly_hours: "8" },
      "El mínimo no puede superar a las horas/semana.",
    ],
  ])("datos inválidos %#: error claro y NADA escrito", async (datos, mensaje) => {
    const bd = new BdFalsa();
    const r = await crearAtleta(bd.cliente(), COACH, datos);
    expect(r).toEqual({ ok: false, error: mensaje });
    expect(bd.consultas).toEqual([]);
  });

  it("si el INSERT del atleta falla: error y nada más escrito", async () => {
    const bd = new BdFalsa();
    bd.fallar("athletes", "insert", { code: "23505", message: "duplicate key value violates unique constraint" });
    const r = await crearAtleta(bd.cliente(), COACH, { first_name: "Ana", last_name: "Pérez", email: "a@ejemplo.test" });
    expect(r).toEqual({ ok: false, error: "No hemos podido crear el atleta. Inténtalo de nuevo." });
    expect(bd.filas("athletes")).toEqual([]);
  });

  it("dos altas con el mismo email: la segunda la para el índice único y no deja ficha", async () => {
    const bd = new BdFalsa();
    await crearAtleta(bd.cliente(), COACH, { first_name: "Ana", last_name: "Pérez", email: "Padre@Ejemplo.test" });
    const r = await crearAtleta(bd.cliente(), COACH, { first_name: "Bea", last_name: "Pérez", email: "padre@ejemplo.test" });
    expect(r).toEqual({ ok: false, campo: "email", error: "Ese correo ya lo tiene otro atleta. Corrígelo." });
    expect(bd.filas("athletes")).toHaveLength(1);
  });

  it("un nivel que no está en el catálogo: no se crea el atleta", async () => {
    const bd = new BdFalsa({ ...catalogos(), athlete_levels: [{ id: 101, n: 1 }] });
    const r = await crearAtleta(bd.cliente(), COACH, { first_name: "Ana", last_name: "Pérez", level_carrera: "9" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("carrera");
    expect(r.error).toContain("No se ha creado el atleta");
    expect(bd.filas("athletes")).toEqual([]);
  });

  it("si los niveles fallan, el atleta se DESHACE (no queda una ficha a medias)", async () => {
    const bd = new BdFalsa({ ...catalogos() });
    bd.fallar("athlete_discipline_levels", "insert", { code: "23503", message: "foreign key violation" });
    const r = await crearAtleta(bd.cliente(), COACH, { first_name: "Ana", last_name: "Pérez", level_ciclismo: "6" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("El atleta no se ha creado");
    expect(r.atletaSueltoId).toBeUndefined();
    expect(bd.filas("athletes")).toEqual([]);
  });

  it("si además no se puede deshacer, avisa y devuelve el id de la ficha que queda suelta", async () => {
    const bd = new BdFalsa({ ...catalogos() });
    bd.fallar("athlete_discipline_levels", "insert", { message: "boom" });
    bd.fallar("athletes", "delete", { code: "42501", message: "permission denied for table athletes" });
    const r = await crearAtleta(bd.cliente(), COACH, { first_name: "Ana", last_name: "Pérez", level_ciclismo: "6" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toContain("se ha quedado creado SIN niveles");
    expect(r.error).toContain("Ana Pérez");
    expect(r.atletaSueltoId).toBe(String(bd.filas("athletes")[0].id));
  });
});
