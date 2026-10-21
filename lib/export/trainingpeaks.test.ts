import { describe, expect, it } from "vitest";

import {
  buildExportSessionFromAssignment,
  DEFAULT_ZONE_DEFINITIONS,
  disciplineToSport,
  rowsToCsv,
  sessionToPlainText,
  sessionToTPRow,
  TP_CSV_HEADER,
  type AssignmentLike,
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
    // `planned_tss` es numeric(6,1) en BD → llega con decimal y se redondea.
    plannedTss: 82.6,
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
    // Sin TSS calculado — debe salir celda vacía, NO un 0.
    plannedTss: null,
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
  });

  it("expresa la intensidad como zona + % del umbral (carrera → 'umbral')", () => {
    const row = sessionToTPRow({ session: makeRunSession(), definitions: zoneDefs });
    // Z4 carrera: pct 0.98-1.02 → "Z4 (98-102% umbral)" (zonas de Cejuela por deporte desde el 21-oct-2026 (ZONAS_POR_DEPORTE)). SIN ritmo absoluto.
    expect(row.description).toContain("Z4 (98-102% umbral)");
    expect(row.description).not.toContain("/km");
  });

  it("usa el sufijo 'FTP' para ciclismo", () => {
    const row = sessionToTPRow({ session: makeBikeSession(), definitions: zoneDefs });
    // Z6 ciclismo (PAM): pct 1.23-1.29 → "Z6 (123-129% FTP)".
    expect(row.description).toContain("Z6 (123-129% FTP)");
  });

  it("usa DEFAULT_ZONE_DEFINITIONS cuando no se pasan definiciones", () => {
    const row = sessionToTPRow({ session: makeRunSession() });
    expect(row.description).toContain("Z4 (98-102% umbral)");
  });
});

/* -------------------------------------------------------------------------- */
/* sessionToTPRow — TSS planificado                                           */
/* -------------------------------------------------------------------------- */

describe("sessionToTPRow — tss", () => {
  it("emite el TSS planificado redondeado a entero", () => {
    // planned_tss es numeric(6,1): 82.6 → "83" (TP espera un entero).
    const row = sessionToTPRow({ session: makeRunSession() });
    expect(row.tss).toBe("83");
  });

  it("emite un entero tal cual, sin decimales", () => {
    const session = { ...makeRunSession(), plannedTss: 74 };
    expect(sessionToTPRow({ session }).tss).toBe("74");
  });

  it("emite celda VACÍA cuando no hay TSS calculado (nunca 0)", () => {
    // Un 0 le diría a TP que la sesión no genera carga; "desconocido" no es eso.
    const row = sessionToTPRow({ session: makeBikeSession() });
    expect(row.tss).toBe("");
    expect(row.tss).not.toBe("0");
  });

  it("distingue un 0 real almacenado de un TSS desconocido", () => {
    const session = { ...makeRunSession(), plannedTss: 0 };
    expect(sessionToTPRow({ session }).tss).toBe("0");
  });

  it("cae a celda vacía si el valor no es finito", () => {
    const session = { ...makeRunSession(), plannedTss: Number.NaN };
    expect(sessionToTPRow({ session }).tss).toBe("");
  });

  it("aterriza en la columna 'tss' del CSV", () => {
    const row: TPWorkoutRow = {
      day: "2026-06-01",
      sport: "Run",
      subtype: "",
      title: "Series umbral",
      duration_minutes: 60,
      tss: "83",
      description: "Rodaje",
      phase: "Build",
    };
    // Campos sin comas ni saltos → el split ingenuo es seguro aquí.
    const fields = rowsToCsv([row]).split("\r\n")[1].split(",");
    expect(fields[TP_CSV_HEADER.indexOf("tss")]).toBe("83");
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
    expect(text).toContain("Z4 (98-102% umbral)");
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

/* -------------------------------------------------------------------------- */
/* (d) El export usa el calentamiento/vuelta a la calma EFECTIVOS             */
/* -------------------------------------------------------------------------- */

const GEN_WARMUP = "400m suave (lo mete el generador de natación)";
const GEN_COOLDOWN = "200m espalda floja";
const COACH_WARMUP = "300m progresivos + 4x50 técnica";
const COACH_COOLDOWN = "150m a elección";

/** Sesión de natación con calentamiento/vuelta a la calma propios (segmentos internos). */
function makeSwimAssignment(
  overrides: Pick<
    AssignmentLike,
    "override_warmup_session" | "override_cooldown_session"
  > = {},
): AssignmentLike {
  return {
    scheduled_date: "2026-06-03",
    custom_description: null,
    planned_tss: 45,
    workout: null,
    session: {
      name: "Natación umbral",
      notes: null,
      total_duration_estimate_s: 3600,
      discipline: { code: "natacion" },
      segments: [
        {
          segment_kind: "warmup",
          position: 0,
          custom_description: GEN_WARMUP,
          duration_seconds: 600,
          volume_meters: 400,
          workout: null,
        },
        {
          segment_kind: "main",
          position: 1,
          custom_description: "8x100 Z4 con 20''",
          duration_seconds: 1800,
          volume_meters: 800,
          workout: null,
        },
        {
          segment_kind: "cooldown",
          position: 2,
          custom_description: GEN_COOLDOWN,
          duration_seconds: 300,
          volume_meters: 200,
          workout: null,
        },
      ],
    },
    ...overrides,
  };
}

/** Pieza de override: una `workout_sessions` (piece_kind) con su único segmento. */
function piece(kind: "warmup" | "cooldown", description: string) {
  return {
    segments: [
      {
        segment_kind: kind,
        position: 1,
        custom_description: description,
        duration_seconds: 480,
        volume_meters: 300,
        workout: null,
      },
    ],
  };
}

const countOccurrences = (haystack: string, needle: string) =>
  haystack.split(needle).length - 1;

describe("buildExportSessionFromAssignment — nombre", () => {
  /** Assignment de workout de catálogo (sin sesión compuesta). */
  function makeWorkoutAssignment(description: string): AssignmentLike {
    return {
      scheduled_date: "2026-09-08",
      custom_description: null,
      planned_tss: 47,
      session: null,
      workout: {
        id: 2489,
        description,
        block: {
          target_duration_seconds: 4560,
          target_volume_meters: null,
          disc_code: "ciclismo",
          zone_code: "Z1",
          obj_name: "Activar y recuperar",
        },
      },
    };
  }

  it("un workout de catálogo se titula con disciplina, objetivo Y descripción", () => {
    // Sin la descripción, tres entrenos distintos del mismo bloque llegarían a
    // la biblioteca de TrainingPeaks llamados "Ciclismo · Activar y recuperar".
    const a = buildExportSessionFromAssignment(makeWorkoutAssignment("76' continuo Z1"))!;
    const b = buildExportSessionFromAssignment(makeWorkoutAssignment("53' continuo Z1"))!;
    expect(a.name).toBe("Ciclismo · Activar y recuperar · 76' continuo Z1");
    expect(b.name).not.toBe(a.name);
  });

  it("un entreno libre se titula con su propio texto", () => {
    const session = buildExportSessionFromAssignment({
      scheduled_date: "2026-09-08",
      custom_description: "3 x 8 (20) ~65% 1RM. R:1m30",
      planned_tss: null,
      workout: null,
      session: null,
    })!;
    expect(session.name).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
  });
});

describe("buildExportSessionFromAssignment — override de calentamiento/vuelta a la calma", () => {
  it("(regresión) sin override exporta los segmentos originales de la sesión", () => {
    const session = buildExportSessionFromAssignment(makeSwimAssignment())!;
    expect(session.segments.map((s) => s.kind)).toEqual([
      "warmup",
      "main",
      "cooldown",
    ]);
    expect(session.segments[0].description).toBe(GEN_WARMUP);
    expect(session.segments[2].description).toBe(GEN_COOLDOWN);
  });

  it("exporta el calentamiento del OVERRIDE, no el original", () => {
    const session = buildExportSessionFromAssignment(
      makeSwimAssignment({ override_warmup_session: piece("warmup", COACH_WARMUP) }),
    )!;
    const warmups = session.segments.filter((s) => s.kind === "warmup");
    // Exactamente UNO — el override sustituye, no se añade.
    expect(warmups).toHaveLength(1);
    expect(warmups[0].description).toBe(COACH_WARMUP);
    expect(session.segments.map((s) => s.description)).not.toContain(GEN_WARMUP);
    // El resto de la sesión intacto y en orden.
    expect(session.segments.map((s) => s.kind)).toEqual([
      "warmup",
      "main",
      "cooldown",
    ]);
    expect(session.segments[2].description).toBe(GEN_COOLDOWN);
  });

  it("exporta la vuelta a la calma del OVERRIDE, no la original", () => {
    const session = buildExportSessionFromAssignment(
      makeSwimAssignment({
        override_cooldown_session: piece("cooldown", COACH_COOLDOWN),
      }),
    )!;
    const cooldowns = session.segments.filter((s) => s.kind === "cooldown");
    expect(cooldowns).toHaveLength(1);
    expect(cooldowns[0].description).toBe(COACH_COOLDOWN);
    expect(session.segments.map((s) => s.description)).not.toContain(GEN_COOLDOWN);
    // El calentamiento original sigue ahí (los overrides son independientes).
    expect(session.segments[0].description).toBe(GEN_WARMUP);
  });

  it("el texto para TrainingPeaks lleva UN solo calentamiento, el del coach", () => {
    const session = buildExportSessionFromAssignment(
      makeSwimAssignment({
        override_warmup_session: piece("warmup", COACH_WARMUP),
        override_cooldown_session: piece("cooldown", COACH_COOLDOWN),
      }),
    )!;
    const text = sessionToPlainText({ session });
    expect(countOccurrences(text, "Calentamiento")).toBe(1);
    expect(countOccurrences(text, "Vuelta a la calma")).toBe(1);
    expect(text).toContain(COACH_WARMUP);
    expect(text).toContain(COACH_COOLDOWN);
    expect(text).not.toContain(GEN_WARMUP);
    expect(text).not.toContain(GEN_COOLDOWN);
  });

  it("la fila CSV también lleva el calentamiento efectivo", () => {
    const session = buildExportSessionFromAssignment(
      makeSwimAssignment({ override_warmup_session: piece("warmup", COACH_WARMUP) }),
    )!;
    const row = sessionToTPRow({ session });
    expect(row.description).toContain(COACH_WARMUP);
    expect(row.description).not.toContain(GEN_WARMUP);
  });
});

/* -------------------------------------------------------------------------- */
/* La cabecera y el cuerpo no pueden decir duraciones distintas               */
/* -------------------------------------------------------------------------- */

describe("buildExportSessionFromAssignment — texto conciliado con la duración del plan", () => {
  /**
   * Testigo real: jueves 5-feb-2026 de «IM ancla · batería itv1diff». El
   * catálogo dice 12.480 s y escribe «208' continuo Z2»; el plan fija 10.800 s.
   * El export mandaba `totalDurationSeconds: 10800` (la buena) junto a
   * `description: "208' continuo Z2"` (la vieja): al atleta le llegaba una
   * cabecera de 3h sobre un cuerpo que le pedía 208 minutos.
   */
  const imAncla = (planned: number | null): AssignmentLike => ({
    scheduled_date: "2026-02-05",
    custom_description: null,
    planned_tss: 142,
    planned_duration_s: planned,
    session: null,
    workout: {
      id: 2553,
      description: "208' continuo Z2",
      block: {
        target_duration_seconds: 12480,
        target_volume_meters: null,
        disc_code: "ciclismo",
        zone_code: "Z2",
        obj_name: "Resistencia",
      },
    },
  });

  it("el cuerpo dice los MISMOS minutos que la cabecera", () => {
    const session = buildExportSessionFromAssignment(imAncla(10800))!;
    expect(session.totalDurationSeconds).toBe(10800);
    expect(session.segments[0]!.description).toBe("180' continuo Z2");
    const text = sessionToPlainText({ session });
    expect(text).toContain("180' continuo Z2");
    expect(text).not.toContain("208'");
  });

  it("el TÍTULO tampoco puede contradecir a su propia duración", () => {
    const session = buildExportSessionFromAssignment(imAncla(10800))!;
    expect(session.name).toContain("180' continuo Z2");
    expect(session.name).not.toContain("208'");
  });

  it("la fila CSV: duración y descripción coinciden", () => {
    const row = sessionToTPRow({
      session: buildExportSessionFromAssignment(imAncla(10800))!,
    });
    expect(row.duration_minutes).toBe(180);
    expect(row.description).toContain("180' continuo Z2");
    expect(row.description).not.toContain("208'");
  });

  it("sin duración de plan el texto del catálogo sale INTACTO", () => {
    const session = buildExportSessionFromAssignment(imAncla(null))!;
    expect(session.totalDurationSeconds).toBe(12480);
    expect(session.segments[0]!.description).toBe("208' continuo Z2");
  });

  it("SU notación compuesta no se reescribe: sale entera y con el aviso", () => {
    const suyo = '30\' suaves + 6x40" progresivos + 5\' suaves';
    const session = buildExportSessionFromAssignment({
      scheduled_date: "2026-04-25",
      custom_description: null,
      planned_duration_s: 900,
      session: null,
      workout: {
        id: 3554,
        description: suyo,
        block: {
          target_duration_seconds: 2340,
          target_volume_meters: null,
          disc_code: "carrera",
          zone_code: "Z1",
          obj_name: "Rodaje",
        },
      },
    })!;
    expect(session.segments[0]!.description).toBe(suyo);
    const text = sessionToPlainText({ session });
    expect(text).toContain(suyo);
    // …y el atleta se entera de que el plan fija otra dosis.
    expect(text).toContain("El plan fija 15'");
  });
});

describe("buildExportSessionFromAssignment — el marco editado («Pide un entreno»)", () => {
  const MARCO = { antes: ["30’ Z1-Z2", "15’ progresivo"], despues: ["30’ Z1-Z2", "10’ Z1"] };
  function fila(description: string, marco: AssignmentLike["marco_editado"]): AssignmentLike {
    return {
      scheduled_date: "2026-10-20",
      custom_description: null,
      planned_tss: null,
      planned_duration_s: 7200,
      marco_editado: marco,
      session: null,
      workout: {
        id: 501,
        description,
        block: { target_duration_seconds: null, target_volume_meters: null, disc_code: "ciclismo", zone_code: "Z4", obj_name: "Desarrollo" },
      },
    };
  }

  it("con el marco: su antes, la principal de SU fila y su después; también en el texto entero", () => {
    const s = buildExportSessionFromAssignment(fila("3x6' PZ4 r=4' PZ1", MARCO))!;
    expect(s.segments.map((x) => [x.kind, x.description])).toEqual([
      ["warmup", "30’ Z1-Z2\n15’ progresivo"],
      ["main", "3x6' PZ4 r=4' PZ1"],
      ["cooldown", "30’ Z1-Z2\n10’ Z1"],
    ]);
    const texto = sessionToPlainText({ session: s });
    expect(texto).toContain("15’ progresivo");
    expect(texto).toContain("3x6' PZ4 r=4' PZ1");
    // Otro nivel, otra principal; el mismo marco.
    const otro = buildExportSessionFromAssignment(fila("2x6' PZ4 r=4' PZ1", MARCO))!;
    expect(otro.segments.map((x) => x.description)).toEqual(["30’ Z1-Z2\n15’ progresivo", "2x6' PZ4 r=4' PZ1", "30’ Z1-Z2\n10’ Z1"]);
  });

  it("sin el marco, la principal sola (como siempre)", () => {
    const s = buildExportSessionFromAssignment(fila("3x6' PZ4 r=4' PZ1", null))!;
    expect(s.segments.map((x) => x.kind)).toEqual(["main"]);
  });
});
