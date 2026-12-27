import { describe, expect, it } from "vitest";

import { athleteUpdateSchema } from "@/lib/schemas";

import { cambiosAlCompletar, compararConLaFicha, type FichaParaCompletar } from "./completar-ficha";
import { cuestionarioDePrueba } from "./cuestionario-de-prueba";

/** Una ficha como la deja el importador de TrainingPeaks: nombre, apellidos, email y los valores por defecto. */
function fichaImportada(cambios: Partial<FichaParaCompletar> = {}): FichaParaCompletar {
  return {
    id: "3f2b6c1e-8d4a-4b7e-9c2d-1a2b3c4d5e6f",
    first_name: "Luis",
    last_name: "Gómez Ruiz",
    email: "luis@example.com",
    birthdate: null,
    gender: null,
    body_weight_kg: null,
    modality: "triathlon",
    available_days: null,
    includes_gym: false,
    menstrual_cycle_tracking: false,
    pool_length_m: null,
    intervals_icu_athlete_id: null,
    equipment_profile: null,
    athlete_coach_notes: null,
    ...cambios,
  };
}

const HOY = "2026-10-20";

describe("completar una ficha que ya existe", () => {
  it("lo vacío se rellena y lo igual no se toca", () => {
    const filas = compararConLaFicha(cuestionarioDePrueba({ pool_length_m: 50 }), fichaImportada(), HOY);
    const por = Object.fromEntries(filas.map((f) => [f.campo, f.caso]));
    expect(por).toMatchObject({
      first_name: "igual",
      last_name: "igual",
      email: "igual",
      birthdate: "rellenar",
      gender: "rellenar",
      body_weight_kg: "rellenar",
      modality: "igual",
      available_days: "rellenar",
      includes_gym: "igual",
      pool_length_m: "rellenar",
    });
    const cambios = cambiosAlCompletar(cuestionarioDePrueba({ pool_length_m: 50 }), fichaImportada(), {}, HOY);
    expect(cambios.athletes).toEqual({ birthdate: "1990-03-12", gender: "male", body_weight_kg: 70, available_days: [1, 3, 5] });
    expect(cambios.piscina).toBe(50);
  });

  it("lo distinto lo elige el entrenador; si no elige, se queda lo que tenía", () => {
    const ficha = fichaImportada({ body_weight_kg: 72, email: "LUIS@example.com", modality: "running_only" });
    const c = cuestionarioDePrueba({ body_weight_kg: 70 });
    const filas = compararConLaFicha(c, ficha, HOY);
    expect(filas.find((f) => f.campo === "body_weight_kg")).toEqual({
      campo: "body_weight_kg",
      etiqueta: "Peso",
      antes: "72 kg",
      nuevo: "70 kg",
      caso: "distinto",
    });
    // El correo con otras mayúsculas es el mismo.
    expect(filas.find((f) => f.campo === "email")?.caso).toBe("igual");
    expect(cambiosAlCompletar(c, ficha, {}, HOY).athletes).not.toHaveProperty("body_weight_kg");
    const elegido = cambiosAlCompletar(c, ficha, { body_weight_kg: "nuevo", modality: "antes" }, HOY).athletes;
    expect(elegido.body_weight_kg).toBe(70);
    expect(elegido).not.toHaveProperty("modality");
  });

  it("lo que escribe pasa el esquema de la ficha", () => {
    const { athletes } = cambiosAlCompletar(cuestionarioDePrueba(), fichaImportada(), {}, HOY);
    const r = athleteUpdateSchema.partial().safeParse(athletes);
    expect(r.success).toBe(true);
  });

  it("el material se suma sin pisar y las notas van debajo de las suyas", () => {
    const ficha = fichaImportada({ equipment_profile: { rodillo: false, pool_days: [2] }, athlete_coach_notes: { notes: "Viene de TP." } });
    const c = cuestionarioDePrueba({ material: ["rodillo", "potenciometro"], pool_days: [1, 4], marcas: "10K 42:10" });
    const cambios = cambiosAlCompletar(c, ficha, {}, HOY);
    expect(cambios.equipamiento).toEqual({ rodillo: false, pool_days: [2], potenciometro: true });
    expect(cambios.notas).toBe("Viene de TP.\n\nCuestionario de alta (20/10/2026)\nMarcas: 10K 42:10");
    expect(cambiosAlCompletar(cuestionarioDePrueba(), fichaImportada({ equipment_profile: { rodillo: true } }), {}, HOY).equipamiento).toBeNull();
  });
});

describe("completar la ficha de un atleta de grupo", () => {
  const delGrupo = { available_days: [1, 2, 4], includes_gym: true, material_gym: ["barra"], pool_length_m: 50, pool_days: [3] } as const;
  const c = cuestionarioDePrueba({ ...delGrupo, material_gym: ["barra"], available_days: [1, 2, 4], pool_days: [3] });

  it("ni propone días, gimnasio ni piscina (los pone el grupo), aunque el alta los traiga", () => {
    const campos = compararConLaFicha(c, fichaImportada(), HOY, { deGrupo: true }).map((f) => f.campo);
    expect(campos).not.toContain("available_days");
    expect(campos).not.toContain("includes_gym");
    expect(campos).not.toContain("pool_length_m");
    expect(campos).toContain("birthdate");
  });

  it("ni los escribe: ni columnas, ni piscina, ni días de piscina ni material de gimnasio", () => {
    const cambios = cambiosAlCompletar(c, fichaImportada(), { available_days: "nuevo", includes_gym: "nuevo" }, HOY, { deGrupo: true });
    expect(cambios.athletes).not.toHaveProperty("available_days");
    expect(cambios.athletes).not.toHaveProperty("includes_gym");
    expect(cambios.piscina).toBeUndefined();
    expect(cambios.equipamiento).toBeNull();
  });

  it("el material de casa sí se suma", () => {
    const conRodillo = cuestionarioDePrueba({ material: ["rodillo"] });
    expect(cambiosAlCompletar(conRodillo, fichaImportada(), {}, HOY, { deGrupo: true }).equipamiento).toEqual({ rodillo: true });
  });

  it("suelto, sí los propone", () => {
    const campos = compararConLaFicha(c, fichaImportada(), HOY).map((f) => f.campo);
    expect(campos).toEqual(expect.arrayContaining(["available_days", "includes_gym", "pool_length_m"]));
  });
});
