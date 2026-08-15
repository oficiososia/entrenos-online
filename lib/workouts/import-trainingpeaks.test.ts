import { describe, expect, it } from "vitest";

import {
  parseTrainingPeaksPaste,
  sportToDiscipline,
  TP_ALLOWED_COLUMNS,
} from "@/lib/workouts/import-trainingpeaks";

/** Todo el texto de entreno de este fichero es suyo, verbatim de la BD. */

describe("sportToDiscipline — el WorkoutType de TP", () => {
  it("traduce las tres disciplinas del modelo", () => {
    expect(sportToDiscipline("Swim")).toBe("natacion");
    expect(sportToDiscipline("Bike")).toBe("ciclismo");
    expect(sportToDiscipline("Run")).toBe("carrera");
  });

  it("deja fuera lo que no tiene sitio en la cuadrícula", () => {
    for (const t of ["Strength", "Brick", "Custom", "Day Off", "Other"]) {
      expect(sportToDiscipline(t)).toBeNull();
    }
  });
});

describe("parseTrainingPeaksPaste — texto suelto", () => {
  it("lee un entreno suyo y detecta su zona", () => {
    const r = parseTrainingPeaksPaste(`3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1`, {
      discipline: "natacion",
    });
    expect(r.source).toBe("texto");
    expect(r.workouts).toHaveLength(1);
    expect(r.workouts[0].zone).toBe("Z6");
    expect(r.workouts[0].status).toBe("parsed");
    expect(r.workouts[0].notation).toContain("3x(100Z6");
  });

  it("normaliza su notación tipográfica al leerla", () => {
    // Comillas tipográficas del Excel: `’` en vez de `'`.
    const r = parseTrainingPeaksPaste(`12x50 c/1’15`, { discipline: "natacion" });
    expect(r.workouts[0].notation).toBe(`12x50 c/1'15`);
  });

  it("cada línea es un entreno, y lo dice", () => {
    const r = parseTrainingPeaksPaste(
      [`6x50 c/2’`, `8x50 c/1’30`, `12x50 c/1’15`].join("\n"),
      { discipline: "natacion" },
    );
    expect(r.workouts).toHaveLength(3);
    expect(r.notes.join(" ")).toContain("una línea en blanco");
  });

  it("un párrafo con calentamiento + serie elige la SERIE como peldaño", () => {
    const r = parseTrainingPeaksPaste(
      ["Calentamiento 400 Z1", `3x(100Z6 r=100Z1 + 6x25 Z6 C/45" )R=200Z1`, "Vuelta a la calma 200 Z1"].join(
        "\n",
      ) + "\n\n",
      { discipline: "natacion" },
    );
    expect(r.workouts).toHaveLength(1);
    const w = r.workouts[0];
    expect(w.notation).toContain("3x(100Z6");
    expect(w.lines).toHaveLength(3);
    expect(w.lines.filter((l) => l.isMain)).toHaveLength(1);
    expect(w.lines[1].isMain).toBe(true);
    expect(w.warnings.join(" ")).toContain("calentamiento");
  });

  it("no se traga un texto vacío", () => {
    const r = parseTrainingPeaksPaste("   \n  \n ");
    expect(r.workouts).toHaveLength(0);
    expect(r.notes.join(" ")).toContain("no hay nada");
  });

  it("marca lo que no puede leer en vez de fingir que lo entendió", () => {
    const r = parseTrainingPeaksPaste("nadar un rato suave y luego apretar", {
      discipline: "natacion",
    });
    expect(r.workouts[0].status).not.toBe("parsed");
    expect(r.workouts[0].warnings.join(" ")).toMatch(/no se pudo leer|parte/);
  });
});

describe("parseTrainingPeaksPaste — CSV de «Export Data»", () => {
  const csv = [
    `Title,WorkoutType,WorkoutDescription,WorkoutDay,PlannedDuration,HeartRateAverage,Weight`,
    `Serie Z6,Swim,"3x(100Z6 r=100Z1 + 6x25 Z6 C/45"" )R=200Z1",2026-03-02,1.0,148,72`,
    `Rodaje,Run,"3x10' Z4 r=3'",2026-03-04,1.2,155,72`,
    `Fuerza,Strength,"4x8 sentadilla",2026-03-05,0.8,110,72`,
  ].join("\n");

  it("reconoce el CSV por su cabecera, no por las comas", () => {
    const r = parseTrainingPeaksPaste(csv);
    expect(r.source).toBe("csv");
  });

  it("importa nado y carrera, y deja fuera lo que no cabe en la cuadrícula", () => {
    const r = parseTrainingPeaksPaste(csv);
    expect(r.workouts.map((w) => w.discipline)).toEqual(["natacion", "carrera"]);
    expect(r.skipped).toHaveLength(1);
    expect(r.skipped[0].reason).toContain("Strength");
  });

  it("PRIVACIDAD: avisa de que solo ha leído la lista blanca de columnas", () => {
    const r = parseTrainingPeaksPaste(csv);
    const note = r.notes.join(" ");
    expect(note).toContain("solo se han leído");
    for (const c of TP_ALLOWED_COLUMNS) expect(note).toContain(c);
    // HeartRateAverage y Weight están en el CSV y NO deben aparecer en nada
    // de lo que devolvemos.
    expect(JSON.stringify(r)).not.toContain("148");
    expect(JSON.stringify(r)).not.toContain("HeartRateAverage");
  });

  it("conserva título y día como trazabilidad, no como contenido", () => {
    const r = parseTrainingPeaksPaste(csv);
    expect(r.workouts[0].title).toBe("Serie Z6");
    expect(r.workouts[0].day).toBe("2026-03-02");
    expect(r.workouts[0].notation).not.toContain("2026-03-02");
  });

  it("lee las comillas escapadas de RFC 4180 sin romper su notación", () => {
    const r = parseTrainingPeaksPaste(csv);
    expect(r.workouts[0].notation).toContain(`C/45"`);
  });
});
