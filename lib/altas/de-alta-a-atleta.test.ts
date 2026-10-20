import { describe, expect, it } from "vitest";

import { buildPhysiologyMirror } from "@/lib/athletes/threshold-sync";
import { athleteCreateSchema, athleteThresholdSchema } from "@/lib/schemas";

import { csvDeAltas } from "./csv-de-altas";
import { cuestionarioDePrueba } from "./cuestionario-de-prueba";
import { avisosAntesDeCrear, planDeCreacion } from "./de-alta-a-atleta";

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

  it("un FTP fuera de 0,5-8 W/kg se avisa antes y no se guarda como umbral", () => {
    const c = cuestionarioDePrueba({
      body_weight_kg: 50,
      umbrales: { ftp_watts: 600, threshold_hr: null, max_hr: null, threshold_pace_s_per_km: null, css_swim_s_per_100m: null },
    });
    expect(avisosAntesDeCrear(c)).toEqual(["FTP 600 W con 50 kg = 12 W/kg: no se guarda como umbral, va a las notas."]);
    const plan = planDeCreacion(c, SIN_NIVELES, "2026-10-20");
    expect(plan.umbrales).toEqual([]);
    expect(plan.notas).toBe("Cuestionario de alta (20/10/2026)\nFTP: 600 W (12 W/kg, fuera de rango)");
    expect(avisosAntesDeCrear(cuestionarioDePrueba())).toEqual([]);
  });

  it("el umbral de bici que sale pasa el MISMO esquema del umbral y llega a ftp_watts", () => {
    const plan = planDeCreacion(
      cuestionarioDePrueba({
        umbrales: { ftp_watts: 245, threshold_hr: null, max_hr: null, threshold_pace_s_per_km: null, css_swim_s_per_100m: null },
      }),
      SIN_NIVELES,
      "2026-10-20",
    );
    const bici = plan.umbrales[0]!;
    expect(athleteThresholdSchema.safeParse({ athleteId: "3f2b6c1e-8d4a-4b7e-9c2d-1a2b3c4d5e6f", ...bici }).success).toBe(
      true,
    );
    expect(
      buildPhysiologyMirror({
        code: "ciclismo",
        thresholdPaceSeconds: null,
        thresholdCyclingDecimal: bici.thresholdCyclingDecimal!,
        cyclingWatts: bici.cyclingWatts!,
        bodyWeightKg: 70,
      }),
    ).toEqual({ ftp_watts: 245 });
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
