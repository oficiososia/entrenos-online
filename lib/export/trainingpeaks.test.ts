import { describe, expect, it } from "vitest";

import {
  DEFAULT_ZONE_DEFINITIONS,
  disciplineToSport,
  rowsToCsv,
  sessionToPlainText,
  sessionToTPRow,
  TP_CSV_HEADER,
  type ExportSession,
  type TPWorkoutRow,
  type ZoneDefinitionsByDiscipline,
} from "@/lib/export/trainingpeaks";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Definiciones de zona estándar (mismas que el seed de `zone_definitions`).
 * El export NO usa el ritmo absoluto del atleta: solo zona + % del umbral.
 */
const zoneDefs: ZoneDefinitionsByDiscipline = DEFAULT_ZONE_DEFINITIONS;

function makeRunSession(): ExportSession {
  return {
    day: "2026-06-01",
    disciplineCode: "carrera",
    name: "Series umbral",
    notes: "Cuidar la técnica al final.",
    totalDurationSeconds: 3600,
    phaseName: "Build",
    objectiveName: "Umbral",
    segments: [
      {
        kind: "warmup",
        description: "10' suave + movilidad",
        disciplineCode: "carrera",
        zoneCode: "Z2",
        objectiveName: null,
        durationSeconds: 600,
        volumeMeters: null,
      },
      {
        kind: "main",
        description: "5x1000m con 90'' recuperación",
        disciplineCode: "carrera",
        zoneCode: "Z4",
        objectiveName: "Umbral",
        durationSeconds: 2400,
        volumeMeters: 5000,
      },
      {
        kind: "cooldown",
        description: "10' trote regenerativo",
        disciplineCode: "carrera",
        zoneCode: "Z2",
        objectiveName: null,
        durationSeconds: 600,
        volumeMeters: null,
      },
    ],
  };
}

function makeBikeSession(): ExportSession {
  return {
    day: "2026-06-02",
    disciplineCode: "ciclismo",
    name: "VO2max",
    notes: null,
    totalDurationSeconds: 3600,
    phaseName: "Build",
    objectiveName: "VO2max",
    segments: [
      {
        kind: "main",
        description: "6x3' a tope",
        disciplineCode: "ciclismo",
        zoneCode: "Z6",
        objectiveName: "VO2max",
        durationSeconds: 2400,
        volumeMeters: null,
      },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* disciplineToSport                                                          */
/* -------------------------------------------------------------------------- */

describe("disciplineToSport", () => {
  it("mapea las 3 disciplinas al sport de TrainingPeaks", () => {
    expect(disciplineToSport("natacion")).toBe("Swim");
    expect(disciplineToSport("ciclismo")).toBe("Bike");
    expect(disciplineToSport("carrera")).toBe("Run");
  });

  it("devuelve '' para disciplinas desconocidas o vacías", () => {
    expect(disciplineToSport("")).toBe("");
    expect(disciplineToSport("triatlon")).toBe("");
  });
});

/* -------------------------------------------------------------------------- */
/* rowsToCsv — RFC 4180                                                       */
/* -------------------------------------------------------------------------- */

describe("rowsToCsv", () => {
  it("incluye la cabecera exacta de TrainingPeaks", () => {
    const csv = rowsToCsv([]);
    expect(csv).toBe(TP_CSV_HEADER.join(","));
  });

  it("escapa comas, comillas dobles y saltos de línea (RFC 4180)", () => {
    const row: TPWorkoutRow = {
      day: "2026-06-01",
      sport: "Run",
      subtype: "",
      title: "Series, umbral",
      duration_minutes: 60,
      tss: "",
      description: 'Línea 1\nDijo "vamos"\nFin',
      phase: "Build",
    };
    const csv = rowsToCsv([row]);
    const lines = csv.split("\r\n");
    // Cabecera + 1 fila lógica (la descripción multilínea va entrecomillada).
    expect(lines[0]).toBe(TP_CSV_HEADER.join(","));
    // Título con coma → entrecomillado.
    expect(csv).toContain('"Series, umbral"');
    // Comillas internas duplicadas.
    expect(csv).toContain('Dijo ""vamos""');
    // El salto de línea real queda DENTRO del campo entrecomillado.
    expect(csv).toContain('"Línea 1\nDijo ""vamos""\nFin"');
  });

  it("usa CRLF entre registros", () => {
    const row: TPWorkoutRow = {
      day: "2026-06-01",
      sport: "Bike",
      subtype: "",
      title: "Z2 largo",
      duration_minutes: 120,
      tss: "",
      description: "Rodaje suave",
      phase: "",
    };
    const csv = rowsToCsv([row, row]);
    const records = csv.split("\r\n");
    expect(records).toHaveLength(3); // header + 2
  });
});

/* -------------------------------------------------------------------------- */
/* sessionToTPRow                                                             */
/* -------------------------------------------------------------------------- */

describe("sessionToTPRow", () => {
  it("genera una fila con sport, título, duración y fase correctos", () => {
    const row = sessionToTPRow({ session: makeRunSession(), definitions: zoneDefs });
    expect(row.day).toBe("2026-06-01");
    expect(row.sport).toBe("Run");
    expect(row.duration_minutes).toBe(60);
    expect(row.phase).toBe("Build");
    expect(row.subtype).toBe("Umbral");
    expect(row.title).toContain("Series umbral");
    expect(row.tss).toBe("");
  });

  it("expresa la intensidad como zona + % del umbral (carrera → 'umbral')", () => {
    const row = sessionToTPRow({ session: makeRunSession(), definitions: zoneDefs });
    // Z4 carrera: pct 0.94-1.05 → "Z4 (94-105% umbral)". SIN ritmo absoluto.
    expect(row.description).toContain("Z4 (94-105% umbral)");
    expect(row.description).not.toContain("/km");
  });

  it("usa el sufijo 'FTP' para ciclismo", () => {
    const row = sessionToTPRow({ session: makeBikeSession(), definitions: zoneDefs });
    // Z6 ciclismo: pct 1.12-1.20 → "Z6 (112-120% FTP)".
    expect(row.description).toContain("Z6 (112-120% FTP)");
  });

  it("usa DEFAULT_ZONE_DEFINITIONS cuando no se pasan definiciones", () => {
    const row = sessionToTPRow({ session: makeRunSession() });
    expect(row.description).toContain("Z4 (94-105% umbral)");
  });
});

/* -------------------------------------------------------------------------- */
/* sessionToPlainText                                                         */
/* -------------------------------------------------------------------------- */

describe("sessionToPlainText", () => {
  it("incluye los 3 segmentos y la zona + % de ejemplo", () => {
    const text = sessionToPlainText({
      session: makeRunSession(),
      definitions: zoneDefs,
    });
    expect(text).toContain("Calentamiento");
    expect(text).toContain("Principal");
    expect(text).toContain("Vuelta a la calma");
    // Intensidad como zona + % del umbral (no ritmo absoluto).
    expect(text).toContain("Z4 (94-105% umbral)");
    expect(text).not.toContain("/km");
    // Cabecera con título + fecha.
    expect(text).toContain("Series umbral");
    expect(text).toContain("2026-06-01");
  });

  it("cae a solo la zona si no hay definición para esa disciplina/zona", () => {
    const empty: ZoneDefinitionsByDiscipline = new Map();
    const text = sessionToPlainText({
      session: makeRunSession(),
      definitions: empty,
    });
    expect(text).toContain("Z4");
    expect(text).not.toContain("%");
  });
});
