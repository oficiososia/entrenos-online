import { describe, expect, it } from "vitest";

import {
  buildIndexCsv,
  buildReadme,
  dayIndex,
  dayLabel,
  PLAN_INDEX_HEADER,
  uniqueName,
  weekCsvFilename,
  weekFolderName,
  weekTag,
  type PlanIndexRow,
} from "@/lib/export/plan-layout";

/* -------------------------------------------------------------------------- */
/* Días y semanas                                                             */
/* -------------------------------------------------------------------------- */

describe("dayLabel", () => {
  it("etiqueta el día de la semana en ASCII (sin acentos)", () => {
    // 2026-08-10 es lunes.
    expect(dayLabel("2026-08-10")).toBe("lun");
    expect(dayLabel("2026-08-12")).toBe("mie");
    expect(dayLabel("2026-08-16")).toBe("dom");
  });

  it("no se desplaza por huso horario (se parsea en UTC)", () => {
    // Si se parsease en local, un huso negativo movería la fecha al día antes.
    expect(dayLabel("2026-01-01")).toBe("jue");
  });

  it("devuelve cadena vacía si la fecha no parsea", () => {
    expect(dayLabel("no-es-fecha")).toBe("");
  });
});

describe("dayIndex", () => {
  it("cuenta desde el week_start del microciclo (1-based)", () => {
    expect(dayIndex("2026-08-10", "2026-08-10")).toBe(1);
    expect(dayIndex("2026-08-10", "2026-08-12")).toBe(3);
    expect(dayIndex("2026-08-10", "2026-08-16")).toBe(7);
  });

  it("respeta semanas que no empiezan en lunes", () => {
    // Semana que arranca en domingo: el domingo es D1, no D7.
    expect(dayIndex("2026-08-09", "2026-08-09")).toBe(1);
    expect(dayIndex("2026-08-09", "2026-08-10")).toBe(2);
  });

  it("cae al día ISO de la semana si no hay week_start", () => {
    expect(dayIndex(null, "2026-08-10")).toBe(1); // lunes
    expect(dayIndex(null, "2026-08-16")).toBe(7); // domingo
  });

  it("cae al día ISO si la fecha queda fuera de la semana declarada", () => {
    // Dato incoherente (assignment fuera de su microciclo): no inventamos un
    // D-9, devolvemos el día de la semana real.
    expect(dayIndex("2026-08-10", "2026-08-25")).toBe(2); // martes
  });
});

describe("weekTag / weekFolderName", () => {
  it("rellena el número de semana a dos dígitos para que ordene solo", () => {
    expect(weekTag(3)).toBe("S03");
    expect(weekTag(12)).toBe("S12");
  });

  it("la carpeta lleva la fecha de inicio de la semana", () => {
    expect(weekFolderName(3, "2026-08-10")).toBe("S03-2026-08-10");
  });

  it("sin fecha de inicio, solo el número", () => {
    expect(weekFolderName(3, null)).toBe("S03");
  });
});

describe("weekCsvFilename", () => {
  // Antes el CSV de una semana se llamaba con la fecha de HOY: exportar las
  // 14 semanas daba 14 «entrenos-semana-2026-10-13(n).csv» indistinguibles
  // (barrido funcional del 13-oct). Ahora se llama como el zip de la semana.
  it("se llama por la semana, como su .zip, no por el día en que se exporta", () => {
    expect(weekCsvFilename(1, "2026-10-19")).toBe("entrenos-S01-2026-10-19.csv");
  });
});

/* -------------------------------------------------------------------------- */
/* Nombres de fichero                                                         */
/* -------------------------------------------------------------------------- */

describe("uniqueName", () => {
  it("deja pasar el primero y sufija los repetidos antes de la extensión", () => {
    const used = new Set<string>();
    expect(uniqueName(used, "S01-D1-lun-nado.zwo")).toBe("S01-D1-lun-nado.zwo");
    expect(uniqueName(used, "S01-D1-lun-nado.zwo")).toBe("S01-D1-lun-nado-2.zwo");
    expect(uniqueName(used, "S01-D1-lun-nado.zwo")).toBe("S01-D1-lun-nado-3.zwo");
  });

  it("funciona con nombres sin extensión", () => {
    const used = new Set<string>(["sesion"]);
    expect(uniqueName(used, "sesion")).toBe("sesion-2");
  });
});

/* -------------------------------------------------------------------------- */
/* Índice                                                                     */
/* -------------------------------------------------------------------------- */

function makeRow(overrides: Partial<PlanIndexRow> = {}): PlanIndexRow {
  return {
    weekNumber: 3,
    weekStart: "2026-08-10",
    weekType: "CARGA",
    dayIndex: 2,
    dayLabel: "mar",
    date: "2026-08-11",
    phaseName: "Build",
    disciplineName: "Carrera",
    sessionName: "Series umbral",
    path: "S03-2026-08-10/S03-D2-mar-carrera-series.zwo",
    format: "zwo",
    ...overrides,
  };
}

describe("buildIndexCsv", () => {
  it("escribe la cabecera y una fila por sesión", () => {
    const csv = buildIndexCsv([makeRow()]);
    const [header, row] = csv.split("\r\n");
    expect(header).toBe(`﻿${PLAN_INDEX_HEADER.join(",")}`);
    expect(row).toBe(
      "S03,2,mar,2026-08-11,CARGA,Build,Carrera,Series umbral,S03-2026-08-10/S03-D2-mar-carrera-series.zwo,zwo",
    );
  });

  it("abre con BOM UTF-8 para que Excel no rompa los acentos", () => {
    // Sin BOM, Excel en Windows lee "Natación" como "NataciÃ³n".
    const csv = buildIndexCsv([makeRow({ disciplineName: "Natación" })]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("Natación");
  });

  it("entrecomilla los nombres con coma (RFC 4180)", () => {
    const csv = buildIndexCsv([makeRow({ sessionName: "Series, largas" })]);
    expect(csv).toContain('"Series, largas"');
  });

  it("deja vacías las celdas sin dato en vez de escribir null", () => {
    const csv = buildIndexCsv([makeRow({ weekType: null, phaseName: null })]);
    expect(csv).not.toContain("null");
    expect(csv.split("\r\n")[1]).toContain(",,,");
  });
});

describe("buildReadme", () => {
  it("separa sesiones del plan de entrenos distintos a importar", () => {
    // Lo que importa al entrenador no es cuántas sesiones tiene el plan, sino
    // cuántas veces va a tener que darle a Import.
    const readme = buildReadme({
      counts: { zwo: 12, text: 4 },
      weeks: 3,
      sessions: 33,
    });
    expect(readme).toContain("33 sesiones en 3 semanas, con 16 entrenos distintos");
    expect(readme).toContain("12 .zwo");
    expect(readme).toContain("4 .txt");
    expect(readme).toContain("12 importaciones");
  });

  it("explica las dos vías de TrainingPeaks", () => {
    const readme = buildReadme({ counts: { zwo: 1, text: 0 }, weeks: 1, sessions: 1 });
    expect(readme).toContain("Training Plan");
    expect(readme).toContain("Apply Plan");
    expect(readme).toContain("_INDICE.csv");
  });

  it("avisa de la puerta equivocada (subir actividad rechaza los .zwo)", () => {
    const readme = buildReadme({ counts: { zwo: 1, text: 0 }, weeks: 1, sessions: 1 });
    expect(readme).toContain("Workout Library");
    expect(readme).toContain("NO es el diálogo de subir actividad");
  });
});
