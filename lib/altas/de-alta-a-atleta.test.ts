import { describe, expect, it } from "vitest";

import { athleteCreateSchema } from "@/lib/schemas";

import { csvDeAltas } from "./csv-de-altas";
import { seccionesDelAlta } from "./campos-del-alta";
import { leerCuestionario } from "./cuestionario";
import { cuestionarioDePrueba } from "./cuestionario-de-prueba";
import { planDeCreacion } from "./de-alta-a-atleta";

const SIN_NIVELES = { niveles: { natacion: null, ciclismo: null, carrera: null } };

describe("de un alta a una ficha", () => {
  it("lo básico pasa el MISMO esquema del alta de atletas", () => {
    const plan = planDeCreacion(cuestionarioDePrueba({ body_weight_kg: 70 }), SIN_NIVELES, "2026-10-20");
    const r = athleteCreateSchema.safeParse(plan.datosAlta);
    expect(r.success).toBe(true);
    expect(plan.notas).toBeNull();
    expect(plan.equipamiento).toBeNull();
  });

  it("el correo corregido manda; el deporte pasa a la ficha y el id de intervals.icu NO", () => {
    const plan = planDeCreacion(
      cuestionarioDePrueba({ modality: "running_only", plataformas: ["intervals_icu"], intervals_icu_athlete_id: "i664334" }),
      { ...SIN_NIVELES, email: " otro@example.com " },
      "2026-10-20",
    );
    expect(plan.datosAlta.email).toBe("otro@example.com");
    expect(plan.datosAlta.modality).toBe("running_only");
    // Lo teclea el atleta: con la clave global del entrenador no se fía (auditoría 31-oct, A1).
    expect(plan.datosAlta.intervals_icu_athlete_id).toBeNull();
    expect(athleteCreateSchema.safeParse(plan.datosAlta).success).toBe(true);
  });

  it("los años cuelgan del nivel: con nivel a su fila, sin nivel a las notas", () => {
    const plan = planDeCreacion(
      cuestionarioDePrueba({ anos: { natacion: 10, ciclismo: 2, carrera: null }, marcas: "10K 42:10", plataformas: ["strava"] }),
      { niveles: { natacion: 6, ciclismo: null, carrera: null } },
      "2026-10-20",
    );
    expect(plan.anos).toEqual([{ disciplineId: 1, years: 10 }]);
    expect(plan.datosAlta.level_natacion).toBe(6);
    expect(plan.notas).toBe("Cuestionario de alta (20/10/2026)\nAños: bici 2\nMarcas: 10K 42:10\nPlataformas: Strava");
  });

  it("material, días de piscina y lesiones con las columnas de la ficha", () => {
    const plan = planDeCreacion(
      cuestionarioDePrueba({
        includes_gym: true,
        material: ["rodillo"],
        material_gym: ["gomas"],
        pool_days: [4, 2],
        pool_length_m: 50,
        lesiones: [{ body_zone: "hombro", side: "der", status: "historica", desde: null, hasta: "2025-05-01", notas: "Tendinitis" }],
      }),
      SIN_NIVELES,
      "2026-10-20",
    );
    expect(plan.equipamiento).toEqual({ rodillo: true, gomas: true, pool_days: [2, 4] });
    expect(plan.piscina).toBe(50);
    expect(plan.lesiones).toEqual([
      { body_zone: "hombro", side: "der", status: "historica", started_on: null, resolved_on: "2025-05-01", notes: "Tendinitis" },
    ]);
  });
});

describe("el CSV de la bandeja", () => {
  it("una columna por campo, las mismas en todas las filas, y escapa comas y saltos", () => {
    const csv = csvDeAltas([
      {
        estado: "pendiente",
        enviadaEn: "2026-10-20T10:00:00Z",
        consentimientoEn: "2026-10-20T10:00:00Z",
        consentimientoVersion: "salud-2026-10-20",
        cuestionario: cuestionarioDePrueba({ gender: "female", marcas: "10K, 42:10\nmedia 1:35" }),
      },
      { estado: "pendiente", enviadaEn: "2026-10-19T10:00:00Z", consentimientoEn: "2026-10-19T10:00:00Z", consentimientoVersion: null, cuestionario: null },
    ]);
    const [cabecera, primera] = csv.split("\r\n");
    expect(cabecera!.split(",").slice(0, 6)).toEqual(["estado", "enviada", "consentimiento", "version_consentimiento", "nombre", "apellidos"]);
    expect(cabecera).toContain("ciclo");
    expect(primera).toContain('"10K, 42:10\nmedia 1:35"');
    const ultima = csv.split("\r\n").at(-1)!;
    expect(ultima.split(",").length).toBe(cabecera!.split(",").length);
    expect(ultima.startsWith("pendiente,2026-10-19,")).toBe(true);
  });
});

describe("el CSV no ejecuta fórmulas", () => {
  it("una celda que empieza por = + - @ sale con apóstrofo", () => {
    const csv = csvDeAltas([
      {
        estado: "pendiente",
        enviadaEn: "2026-10-20T10:00:00Z",
        consentimientoEn: "2026-10-20T10:00:00Z",
        consentimientoVersion: "salud-2026-10-20",
        cuestionario: cuestionarioDePrueba({ first_name: '=HYPERLINK("http://x")', marcas: "+34 600", reloj: "@coros" }),
      },
    ]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain(",'+34 600,");
    expect(csv).toContain(",'@coros,");
    expect(csv).toContain(",2026-10-20,salud-2026-10-20,");
  });
});

describe("el alta de un atleta de grupo", () => {
  const delGrupo = cuestionarioDePrueba({ available_days: [1, 2, 4], includes_gym: true, material_gym: ["barra"], pool_length_m: 50, pool_days: [3] });

  it("se lee con lo que manda el grupo vacío, aunque lo trajera", () => {
    const c = leerCuestionario(delGrupo, { deGrupo: true });
    expect(c).toMatchObject({ available_days: [], includes_gym: false, material_gym: [], pool_length_m: null, pool_days: [] });
    expect(leerCuestionario(delGrupo)).toMatchObject({ available_days: [1, 2, 4], pool_length_m: 50 });
  });

  it("un alta sin días (enviada como de grupo) se lee también sin saber el grupo", () => {
    expect(leerCuestionario({ ...delGrupo, available_days: [] })).toMatchObject({ available_days: [], pool_length_m: null });
  });

  it("la ficha nace con lo de siempre: sin días (los siete del alta), sin gimnasio, sin piscina", () => {
    const c = leerCuestionario(delGrupo, { deGrupo: true })!;
    const plan = planDeCreacion(c, SIN_NIVELES, "2026-10-24");
    expect(plan.datosAlta).not.toHaveProperty("available_days");
    expect(plan.datosAlta.includes_gym).toBe(false);
    expect(plan.piscina).toBeNull();
    expect(plan.equipamiento).toBeNull();
    const r = athleteCreateSchema.safeParse(plan.datosAlta);
    expect(r.success).toBe(true);
    expect(r.data?.available_days).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("la revisión no enseña días, gimnasio ni piscina; el CSV los deja vacíos", () => {
    const c = leerCuestionario(delGrupo, { deGrupo: true })!;
    const campos = seccionesDelAlta(c, { deGrupo: true }).flatMap((s) => s.campos);
    for (const k of ["dias", "gimnasio", "piscina", "dias_piscina", "material_gym"]) {
      expect(campos.find((x) => x.clave === k)?.valor).toBe("");
    }
    const csv = csvDeAltas([
      { estado: "pendiente", enviadaEn: "2026-10-24T10:00:00Z", consentimientoEn: "2026-10-24T10:00:00Z", consentimientoVersion: "v", cuestionario: c, deGrupo: true },
    ]);
    expect(csv.split("\r\n")[0]).toContain("gimnasio");
    expect(csv).not.toContain("Sí");
  });
});
