/**
 * Las TRES altas reales «para completar» del grupo que se atascaron el
 * 24-oct-2026, con sus `datos` tal cual llegaron (anonimizados: sin nombres ni
 * correos; marcas y notas, resumidas). Dos traían días, gimnasio y piscina
 * vacíos (de grupo: lo pone el grupo) y no se podían leer; la tercera se leía,
 * pero «Completar ficha» salía «Datos no válidos» porque las elecciones de la
 * revisión se validaban con un `z.record` exhaustivo.
 */
import { describe, expect, it } from "vitest";

import { athleteUpdateSchema } from "@/lib/schemas";

import { cambiosAlCompletar, compararConLaFicha, eleccionesAlCompletarSchema, type FichaParaCompletar } from "./completar-ficha";
import { leerCuestionario } from "./cuestionario";

const comun = {
  version: 3,
  tutor: null,
  gender: "male",
  modality: "triathlon",
  salud_notas: null,
  material_notas: null,
  intervals_icu_athlete_id: null,
  menstrual_cycle_tracking: false,
  plataformas: ["strava", "garmin"],
  first_name: "Atleta",
  email: "atleta@example.com",
};

const SIN_DIAS_1 = {
  ...comun,
  last_name: "Uno",
  anos: { carrera: 4, ciclismo: 7, natacion: 2 },
  reloj: "Garmin",
  marcas: "10k 31:15\nNadando 2.200 a 1:28",
  lesiones: [
    { side: "izq", desde: "2026-02-08", hasta: "2026-04-10", notas: "Rodillo a los 3 días", status: "historica", body_zone: "otra" },
    { side: "izq", desde: "2026-08-16", hasta: null, notas: "Rotura de fibras del sóleo", status: "recuperandose", body_zone: "gemelo_soleo" },
  ],
  material: ["rodillo", "bici_exterior", "potenciometro", "entorno_cuestas"],
  birthdate: "2000-06-20",
  pool_days: [],
  includes_gym: false,
  material_gym: [],
  pool_length_m: null,
  available_days: [],
  body_weight_kg: 66.6,
};

const SIN_DIAS_2 = {
  ...comun,
  last_name: "Dos",
  anos: { carrera: 8, ciclismo: 8, natacion: 18 },
  reloj: "Garmin Forerunner 55 y Garmin Edge 830",
  marcas: "10km: 36,24\n400m: 4,32",
  lesiones: [
    { side: "izq", desde: "2025-04-29", hasta: "2025-06-01", notas: "Fisura de hombro", status: "historica", body_zone: "hombro" },
    { side: "izq", desde: "2026-10-17", hasta: null, notas: "Líquido en el aquiles", status: "recuperandose", body_zone: "tobillo" },
  ],
  material: ["rodillo", "bici_exterior", "potenciometro", "pulsometro", "entorno_cuestas"],
  birthdate: "2006-08-17",
  pool_days: [],
  includes_gym: false,
  material_gym: [],
  pool_length_m: null,
  available_days: [],
  body_weight_kg: 81,
};

const CON_TODO = {
  ...comun,
  last_name: "Tres",
  anos: { carrera: 3, ciclismo: 3, natacion: 14 },
  reloj: "Garmin Forerruner 255",
  marcas: "100 libre 53” 200 libre 1’57”\n20’ 385w\n10k 30’41”",
  lesiones: [{ side: "bilateral", desde: "2026-03-23", hasta: "2026-06-01", notas: "Edemas óseos en ambas tibias", status: "historica", body_zone: "otra" }],
  material: ["rodillo", "bici_exterior", "potenciometro", "pulsometro", "entorno_cuestas"],
  birthdate: "2001-05-21",
  pool_days: [1, 2, 3, 4, 5, 6, 7],
  includes_gym: true,
  material_gym: ["barra", "mancuernas", "maquina", "polea", "gomas", "cajon", "comba", "barra_fija"],
  pool_length_m: 25,
  available_days: [1, 2, 3, 4, 5, 6, 7],
  body_weight_kg: 74,
};

/** La ficha como la dejó el importador (nombre, apellidos y correo). */
const ficha = (last_name: string): FichaParaCompletar => ({
  id: "3f2b6c1e-8d4a-4b7e-9c2d-1a2b3c4d5e6f",
  first_name: "Atleta",
  last_name,
  email: "atleta@example.com",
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
});

const HOY = "2026-10-24";

describe("las tres altas reales del grupo", () => {
  it.each([
    ["sin días 1", SIN_DIAS_1],
    ["sin días 2", SIN_DIAS_2],
    ["con todo", CON_TODO],
  ])("«%s» se lee como de grupo y también sin saberlo", (_, datos) => {
    expect(leerCuestionario(datos, { deGrupo: true })).not.toBeNull();
    expect(leerCuestionario(datos)).not.toBeNull();
  });

  it.each([
    ["sin días 1", SIN_DIAS_1],
    ["sin días 2", SIN_DIAS_2],
    ["con todo", CON_TODO],
  ])("«%s» se completa: sin días, gimnasio ni piscina, y lo demás pasa el esquema de la ficha", (_, datos) => {
    const c = leerCuestionario(datos, { deGrupo: true })!;
    const f = ficha(datos.last_name);
    const campos = compararConLaFicha(c, f, HOY, { deGrupo: true }).map((x) => x.campo);
    expect(campos).not.toContain("available_days");
    expect(campos).not.toContain("includes_gym");
    expect(campos).not.toContain("pool_length_m");
    const cambios = cambiosAlCompletar(c, f, {}, HOY, { deGrupo: true });
    expect(cambios.piscina).toBeUndefined();
    expect(Object.keys(cambios.equipamiento ?? {})).not.toContain("pool_days");
    expect(athleteUpdateSchema.partial().safeParse(cambios.athletes).success).toBe(true);
    expect(cambios.lesiones).toHaveLength(datos.lesiones.length);
  });

  it("las elecciones de la revisión son parciales: vacías o con un campo, valen", () => {
    expect(eleccionesAlCompletarSchema.safeParse({}).success).toBe(true);
    expect(eleccionesAlCompletarSchema.safeParse({ body_weight_kg: "nuevo" }).success).toBe(true);
    expect(eleccionesAlCompletarSchema.safeParse({ inventado: "nuevo" }).success).toBe(false);
    expect(eleccionesAlCompletarSchema.safeParse({ body_weight_kg: "otro" }).success).toBe(false);
  });
});
