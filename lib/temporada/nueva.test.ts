import { describe, expect, it } from "vitest";

import { templateToPlanDraft } from "@/lib/periodization/plan-templates";

import { anclaDeLaPlantilla, bloquesDeLaPlantilla, bloquesDesplazados, inicioParaLaCarrera, origenesDeLaNueva, semanasDeLaTemporada } from "./nueva";

describe("inicioParaLaCarrera", () => {
  it("la última semana es la de la carrera; sin carrera, el lunes de hoy", () => {
    // Carrera el domingo 23-may-2027 → su lunes es el 17; 12 semanas → empieza el 1-mar.
    expect(inicioParaLaCarrera({ carrera: "2027-05-23", semanas: 12, hoy: "2026-12-20" })).toBe("2027-03-01");
    expect(inicioParaLaCarrera({ carrera: "2027-05-17", semanas: 1, hoy: "2026-12-20" })).toBe("2027-05-17");
    expect(inicioParaLaCarrera({ carrera: null, semanas: 12, hoy: "2026-12-20" })).toBe("2026-12-14");
  });

  it("semanas enteras de lunes a domingo", () => {
    expect(semanasDeLaTemporada("2027-01-04", "2027-01-31")).toBe(4);
    expect(semanasDeLaTemporada("2027-01-06", "2027-01-10")).toBe(1);
  });
});

describe("origenesDeLaNueva", () => {
  it("atleta: dice por qué no vale cada origen", () => {
    const o = origenesDeLaNueva({ dueno: "atleta", grupoConTemporada: false, otrosConTemporada: 2, plantillas: null });
    expect(o.map((x) => [x.origen, x.noDisponible])).toEqual([
      ["vacia", ""],
      ["grupo", "No está en un grupo con temporada"],
      ["atleta", ""],
      ["plantilla", "Las plantillas aún no están disponibles"],
    ]);
    expect(origenesDeLaNueva({ dueno: "atleta", grupoConTemporada: true, otrosConTemporada: 0, plantillas: 0 }).map((x) => x.noDisponible)).toEqual([
      "",
      "",
      "Ningún otro atleta tiene temporada",
      "No tienes plantillas",
    ]);
  });

  it("grupo: solo vacía", () => {
    const o = origenesDeLaNueva({ dueno: "grupo", grupoConTemporada: true, otrosConTemporada: 3, plantillas: 4 });
    expect(o.filter((x) => !x.noDisponible).map((x) => x.origen)).toEqual(["vacia"]);
  });
});

describe("vista previa", () => {
  it("los bloques de otro atleta se mueven enteros a la fecha nueva", () => {
    const v = bloquesDesplazados(
      [
        { inicio: "2026-09-07", fin: "2026-10-04", phase_code: "especifico", objetivo: null },
        { inicio: "2026-08-03", fin: "2026-09-06", phase_code: "base", objetivo: "Base" },
      ],
      "2027-03-01",
    );
    expect(v).toEqual([
      { nombre: "Base", fase: "base", inicio: "2027-03-01", fin: "2027-04-04", semanas: 5 },
      { nombre: "Bloque 2", fase: "especifico", inicio: "2027-04-05", fin: "2027-05-02", semanas: 4 },
    ]);
    expect(bloquesDesplazados([], "2027-03-01")).toEqual([]);
  });

  it("los de una plantilla se ponen seguidos desde el inicio", () => {
    const v = bloquesDeLaPlantilla(
      [
        { position: 2, phase_code: "pico", weeks: 2, coach_block_objective: null },
        { position: 1, phase_code: "base", weeks: 3, coach_block_objective: "Base" },
      ],
      "2027-03-03",
    );
    expect(v).toEqual([
      { nombre: "Base", fase: "base", inicio: "2027-03-01", fin: "2027-03-21", semanas: 3 },
      { nombre: "Bloque 2", fase: "pico", inicio: "2027-03-22", fin: "2027-04-04", semanas: 2 },
    ]);
  });
});

describe("anclaDeLaPlantilla (M7: lo creado = la vista previa)", () => {
  const bloques = [
    { position: 0, phase_code: "base", weeks: 3, coach_block_objective: "Base" },
    { position: 1, phase_code: "especifico", weeks: 2, coach_block_objective: "Construcción" },
  ];

  it("con la carrera en SÁBADO, el plan creado empieza el mismo lunes que la vista previa", () => {
    // Carrera el sábado 6-feb-2027; 5 semanas → la vista previa empieza el lunes 4-ene.
    const carrera = "2027-02-06";
    const inicio = inicioParaLaCarrera({ carrera, semanas: 5, hoy: "2026-12-20" });
    const vista = bloquesDeLaPlantilla(bloques, inicio);
    expect(vista.map((b) => [b.inicio, b.fin])).toEqual([
      ["2027-01-04", "2027-01-24"],
      ["2027-01-25", "2027-02-07"],
    ]);

    const r = templateToPlanDraft({ name: "P", blocks: bloques }, { athleteId: "a1", anchor: anclaDeLaPlantilla(inicio) });
    if (!r.ok) throw new Error("borrador");
    expect(r.draft.start_date).toBe(vista[0]!.inicio);
    expect(r.draft.mesocycles.map((m) => [m.start_date, m.end_date])).toEqual(vista.map((b) => [b.inicio, b.fin]));
  });

  it("sin carrera, el lunes de esta semana", () => {
    expect(anclaDeLaPlantilla(inicioParaLaCarrera({ carrera: null, semanas: 5, hoy: "2026-12-20" }))).toEqual({ kind: "start", date: "2026-12-14" });
  });
});
