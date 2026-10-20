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
    expect(plan.fc).toBeNull();
    expect(plan.umbrales).toEqual([]);
  });

  it("los umbrales van a su disciplina; el FTP con peso, en W/kg y vatios", () => {
    const plan = planDeCreacion(
      cuestionarioDePrueba({
        body_weight_kg: 70,
        umbrales: { ftp_watts: 245, threshold_hr: 170, max_hr: 190, threshold_pace_s_per_km: 250, css_swim_s_per_100m: 100 },
      }),
      SIN_NIVELES,
      "2026-10-20",
    );
    expect(plan.umbrales).toEqual([
      { disciplineId: 1, thresholdPaceSeconds: 100 },
      { disciplineId: 2, thresholdCyclingDecimal: 3.5, cyclingWatts: 245 },
      { disciplineId: 3, thresholdPaceSeconds: 250 },
    ]);
    expect(plan.fc).toEqual({ thresholdHr: 170, maxHr: 190 });
  });

  it("sin peso el FTP no se inventa: va a las notas", () => {
    const plan = planDeCreacion(
      cuestionarioDePrueba({
        umbrales: { ftp_watts: 245, threshold_hr: null, max_hr: null, threshold_pace_s_per_km: null, css_swim_s_per_100m: null },
      }),
      SIN_NIVELES,
      "2026-10-20",
    );
    expect(plan.umbrales).toEqual([]);
    expect(plan.notas).toBe("Cuestionario de alta (20/10/2026)\nFTP: 245 W (sin peso para pasarlo a W/kg)");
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
        cuestionario: cuestionarioDePrueba({ gender: "female", marcas: "10K, 42:10\nmedia 1:35" }),
      },
      { estado: "pendiente", enviadaEn: "2026-10-19T10:00:00Z", cuestionario: null },
    ]);
    const [cabecera, primera] = csv.split("\r\n");
    expect(cabecera!.split(",").slice(0, 4)).toEqual(["estado", "enviada", "nombre", "apellidos"]);
    expect(cabecera).toContain("ciclo");
    expect(primera).toContain('"10K, 42:10\nmedia 1:35"');
    const ultima = csv.split("\r\n").at(-1)!;
    expect(ultima.split(",").length).toBe(cabecera!.split(",").length);
    expect(ultima.startsWith("pendiente,2026-10-19,")).toBe(true);
  });
});
