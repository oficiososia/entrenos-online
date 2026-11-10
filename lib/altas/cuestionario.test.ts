import { describe, expect, it } from "vitest";

import { BODY_ZONES, EQUIPMENT_FLAGS, GYM_EQUIPMENT_FLAGS, INJURY_SIDES, INJURY_STATUSES } from "@/lib/athletes/injuries";

import { MODALIDADES_FICHA } from "@/lib/periodization/vocabulario-modalidad";

import {
  CONSENTIMIENTO_VERSION,
  ESTADOS_LESION,
  LADOS_LESION,
  MATERIAL,
  MATERIAL_GYM,
  MODALIDADES,
  RESPONSABLE_DE_LOS_DATOS,
  ZONAS_LESION,
  altaDisponible,
  cuestionarioSchema,
  edadEn,
  envioAltaSchema,
  textoDelConsentimiento,
  type Cuestionario,
  leerCuestionario,
  primerError,
} from "./cuestionario";
import { cuestionarioDePrueba } from "./cuestionario-de-prueba";

describe("el cuestionario de alta", () => {
  it("repite los vocabularios de la ficha (si cambian allí, cambian aquí)", () => {
    expect(ZONAS_LESION).toEqual(BODY_ZONES);
    expect(LADOS_LESION).toEqual(INJURY_SIDES);
    expect(ESTADOS_LESION).toEqual(INJURY_STATUSES);
    expect([...MATERIAL].sort()).toEqual(EQUIPMENT_FLAGS.map((f) => f.key).sort());
    expect([...MATERIAL_GYM].sort()).toEqual(GYM_EQUIPMENT_FLAGS.map((f) => f.key).sort());
  });

  it("admite el mínimo y lo completo", () => {
    expect(cuestionarioSchema.safeParse(cuestionarioDePrueba()).success).toBe(true);
    const completo = cuestionarioDePrueba({
      gender: "female",
      menstrual_cycle_tracking: true,
      body_weight_kg: 58.5,
      includes_gym: true,
      pool_length_m: 50,
      pool_days: [2, 4],
      material: ["rodillo", "potenciometro"],
      material_gym: ["mancuernas"],
      anos: { natacion: 10, ciclismo: 3, carrera: null },
      plataformas: ["strava", "garmin"],
      lesiones: [
        { body_zone: "rodilla", side: "izq", status: "activa", desde: "2026-09-01", hasta: null, notas: null },
        { body_zone: "hombro", side: null, status: "historica", desde: null, hasta: "2025-05-01", notas: "Tendinitis" },
      ],
    });
    expect(cuestionarioSchema.safeParse(completo).success).toBe(true);
  });

  it("rechaza lo incoherente con el campo que falla", () => {
    const fallo = (c: unknown) => {
      const r = cuestionarioSchema.safeParse(c);
      return r.success ? null : primerError(r.error).campo;
    };
    expect(fallo(cuestionarioDePrueba({ email: "luis" }))).toBe("email");
    expect(fallo(cuestionarioDePrueba({ birthdate: "1990-02-30" }))).toBe("birthdate");
    expect(fallo(cuestionarioDePrueba({ available_days: [] }))).toBe("available_days");
    expect(fallo(cuestionarioDePrueba({ available_days: [1, 1] }))).toBe("available_days");
    expect(fallo(cuestionarioDePrueba({ menstrual_cycle_tracking: true }))).toBe("menstrual_cycle_tracking");
    expect(fallo(cuestionarioDePrueba({ material_gym: ["barra"] }))).toBe("material_gym");
    expect(
      fallo(
        cuestionarioDePrueba({
          lesiones: [{ body_zone: "rodilla", side: null, status: "historica", desde: null, hasta: null, notas: null }],
        }),
      ),
    ).toBe("lesiones.0.hasta");
  });

  it("no deja colar claves de más (no viaja nada que el esquema no conozca)", () => {
    expect(cuestionarioSchema.safeParse({ ...cuestionarioDePrueba(), coach_id: "x" }).success).toBe(false);
    expect(leerCuestionario({ ...cuestionarioDePrueba(), is_test: true })).toBeNull();
  });

  it("el envío exige la casilla y la versión del texto, y normaliza el código", () => {
    const datos = cuestionarioDePrueba();
    const v = CONSENTIMIENTO_VERSION;
    expect(
      envioAltaSchema.safeParse({ codigo: "A1B2C3D4E5F6", datos, consentimiento: false, version_consentimiento: v, terminos: true, ia_salud: false }).success,
    ).toBe(false);
    expect(envioAltaSchema.safeParse({ codigo: "A1B2C3D4E5F6", datos, consentimiento: true }).success).toBe(false);
    expect(
      envioAltaSchema.safeParse({ codigo: "A1B2C3D4E5F6", datos, consentimiento: true, version_consentimiento: "otra" }).success,
    ).toBe(false);
    const r = envioAltaSchema.safeParse({ codigo: " A1B2C3D4E5F6 ", datos, consentimiento: true, version_consentimiento: v, terminos: true, ia_salud: false });
    expect(r.success && r.data.codigo).toBe("a1b2c3d4e5f6");
    expect(
      envioAltaSchema.safeParse({ codigo: "../x", datos, consentimiento: true, version_consentimiento: v, terminos: true, ia_salud: false }).success,
    ).toBe(false);
  });

  it("peso y deporte son obligatorios; el deporte, con los valores de athletes.modality", () => {
    expect(MODALIDADES).toEqual(MODALIDADES_FICHA);
    const fallo = (c: unknown) => {
      const r = cuestionarioSchema.safeParse(c);
      return r.success ? null : primerError(r.error).campo;
    };
    expect(fallo({ ...cuestionarioDePrueba(), body_weight_kg: null })).toBe("body_weight_kg");
    expect(fallo({ ...cuestionarioDePrueba(), modality: null })).toBe("modality");
    expect(fallo({ ...cuestionarioDePrueba(), modality: "duathlon" })).toBe("modality");
  });

  it("menor de 14: hace falta su tutor; mayor, no se admite", () => {
    const hace = (anos: number) => `${new Date().getUTCFullYear() - anos}-01-01`;
    const r = (c: Partial<Cuestionario>) => cuestionarioSchema.safeParse(cuestionarioDePrueba(c));
    expect(r({ birthdate: hace(10) }).success).toBe(false);
    expect(r({ birthdate: hace(10), tutor: { nombre: "Marta Gómez" } }).success).toBe(true);
    expect(r({ birthdate: hace(30), tutor: { nombre: "Marta Gómez" } }).success).toBe(false);
    expect(edadEn("2012-10-21", "2026-10-20")).toBe(13);
    expect(edadEn("2012-10-20", "2026-10-20")).toBe(14);
  });

  it("fecha de nacimiento entre 1920 y hace cinco años", () => {
    const r = (birthdate: string) => cuestionarioSchema.safeParse(cuestionarioDePrueba({ birthdate })).success;
    expect(r("1919-12-31")).toBe(false);
    expect(r(`${new Date().getUTCFullYear() - 2}-01-01`)).toBe(false);
    expect(r("1950-06-15")).toBe(true);
  });

  it("el id de intervals.icu solo si dice que lo usa, y con su forma", () => {
    const r = (c: Partial<Cuestionario>) => cuestionarioSchema.safeParse(cuestionarioDePrueba(c)).success;
    expect(r({ plataformas: ["intervals_icu"], intervals_icu_athlete_id: "i664334" })).toBe(true);
    expect(r({ plataformas: ["intervals_icu"], intervals_icu_athlete_id: "https://intervals.icu/x" })).toBe(false);
    expect(r({ plataformas: [], intervals_icu_athlete_id: "i664334" })).toBe(false);
  });

  it("el texto del consentimiento nombra todo lo de salud que se recoge", () => {
    for (const t of [textoDelConsentimiento(false), textoDelConsentimiento(true)]) {
      for (const dato of ["lesiones", "peso", "ciclo menstrual", "notas de salud", "retirar"]) {
        expect(t).toContain(dato);
      }
    }
    expect(textoDelConsentimiento(true)).toContain("tutor");
    expect(altaDisponible()).toBe(RESPONSABLE_DE_LOS_DATOS.trim() !== "");
  });

  it("ya no pregunta horas ni umbrales; un alta v2 se lee quitándoselos y una v1 no", () => {
    const actual = cuestionarioDePrueba();
    for (const k of ["weekly_hours_target", "min_weekly_hours", "max_weekly_hours", "umbrales"]) {
      expect(k in actual).toBe(false);
      expect(cuestionarioSchema.safeParse({ ...actual, [k]: null }).success).toBe(false);
    }
    const v2 = {
      ...actual,
      version: 2,
      weekly_hours_target: 9,
      min_weekly_hours: null,
      max_weekly_hours: null,
      umbrales: { ftp_watts: 245, threshold_hr: null, max_hr: null, threshold_pace_s_per_km: null, css_swim_s_per_100m: null },
    };
    expect(leerCuestionario(v2)).toEqual(actual);
    const v1: Record<string, unknown> = { ...actual, version: 1 };
    for (const k of ["modality", "body_weight_kg", "intervals_icu_athlete_id", "tutor"]) delete v1[k];
    expect(leerCuestionario(v1)).toBeNull();
  });
});
