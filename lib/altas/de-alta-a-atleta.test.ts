import { describe, expect, it } from "vitest";

import { athleteCreateSchema } from "@/lib/schemas";

import { csvDeAltas } from "./csv-de-altas";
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

  it("el correo corregido manda; el deporte y el id de intervals.icu pasan a la ficha", () => {
    const plan = planDeCreacion(
      cuestionarioDePrueba({ modality: "running_only", plataformas: ["intervals_icu"], intervals_icu_athlete_id: "i664334" }),
      { ...SIN_NIVELES, email: " otro@example.com " },
      "2026-10-20",
    );
    expect(plan.datosAlta.email).toBe("otro@example.com");
    expect(plan.datosAlta.modality).toBe("running_only");
    expect(plan.datosAlta.intervals_icu_athlete_id).toBe("i664334");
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
