import { describe, expect, it } from "vitest";

import type { AthleteDisciplineZones } from "@/lib/athletes/zones-queries";
import {
  disciplineToSport,
  rowsToCsv,
  sessionToPlainText,
  sessionToTPRow,
  TP_CSV_HEADER,
  type ExportSession,
  type TPWorkoutRow,
} from "@/lib/export/trainingpeaks";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

/** Zonas del atleta de carrera (carrera = pace en seg/km). */
const runZones: AthleteDisciplineZones = {
  disciplineId: 3,
  disciplineKind: "carrera",
  thresholdPaceSeconds: 240,
  thresholdCyclingDecimal: null,
  // Z4: umbral. low = más lento (más seg), high = más rápido (menos seg).
  zones: [
    { zoneCode: "Z2", label: "Aeróbico base", low: 320, high: 282 },
    { zoneCode: "Z4", label: "Umbral", low: 258, high: 245 },
  ],
};

const athleteZones: AthleteDisciplineZones[] = [runZones];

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
    const row = sessionToTPRow({ session: makeRunSession(), zones: athleteZones });
    expect(row.day).toBe("2026-06-01");
    expect(row.sport).toBe("Run");
    expect(row.duration_minutes).toBe(60);
    expect(row.phase).toBe("Build");
    expect(row.subtype).toBe("Umbral");
    expect(row.title).toContain("Series umbral");
    expect(row.tss).toBe("");
  });

  it("incluye el rango de ritmo del atleta en la description", () => {
    const row = sessionToTPRow({ session: makeRunSession(), zones: athleteZones });
    // Z4 carrera 240s umbral → formatZoneRange "4:05–4:18 /km".
    expect(row.description).toContain("Z4 → 4:05–4:18 /km");
  });
});

/* -------------------------------------------------------------------------- */
/* sessionToPlainText                                                         */
/* -------------------------------------------------------------------------- */

describe("sessionToPlainText", () => {
  it("incluye los 3 segmentos y un rango de zona de ejemplo", () => {
    const text = sessionToPlainText({
      session: makeRunSession(),
      zones: athleteZones,
    });
    expect(text).toContain("Calentamiento");
    expect(text).toContain("Principal");
    expect(text).toContain("Vuelta a la calma");
    // Rango traducido del atleta presente.
    expect(text).toContain("Z4 → 4:05–4:18 /km");
    // Cabecera con título + fecha.
    expect(text).toContain("Series umbral");
    expect(text).toContain("2026-06-01");
  });

  it("cae a solo la zona si el atleta no tiene umbral para esa disciplina", () => {
    const text = sessionToPlainText({
      session: makeRunSession(),
      zones: [], // sin zonas
    });
    expect(text).toContain("Z4");
    expect(text).not.toContain("→");
  });
});
