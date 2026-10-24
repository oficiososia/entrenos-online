import { describe, expect, it } from "vitest";

import {
  coberturaDeAtleta,
  lunesDe,
  MAX_DIAS_POR_DESCARGA,
  partirEnDescargas,
  rangoAExportar,
  semanasConHueco,
} from "./cobertura";

// Viernes 24-oct-2026; su lunes es el 20.
const HOY = "2026-10-24";

describe("lunesDe", () => {
  it("el lunes de la semana (el domingo es del lunes anterior)", () => {
    expect(lunesDe("2026-10-24")).toBe("2026-10-19");
    expect(lunesDe("2026-10-19")).toBe("2026-10-19");
    expect(lunesDe("2026-10-25")).toBe("2026-10-19");
  });
});

describe("semanasConHueco", () => {
  it("una semana con plan pasado y nada hecho es hueco; una a medias, no", () => {
    const planificados = ["2026-10-06", "2026-10-08", "2026-10-13", "2026-10-15"];
    const hechos = ["2026-10-15"]; // la del 13 tiene algo hecho
    expect(semanasConHueco(planificados, hechos, HOY)).toEqual(["2026-10-05"]);
  });

  it("lo planificado HOY o después no cuenta (aún puede hacerlo)", () => {
    expect(semanasConHueco(["2026-10-24", "2026-10-26"], [], HOY)).toEqual([]);
    expect(semanasConHueco(["2026-10-23"], [], HOY)).toEqual(["2026-10-19"]);
  });

  it("un hecho cualquier día de la semana la cubre, aunque no sea el día planificado", () => {
    expect(semanasConHueco(["2026-10-13"], ["2026-10-18"], HOY)).toEqual([]);
  });

  it("solo se miran las últimas N semanas", () => {
    expect(semanasConHueco(["2026-01-05", "2026-10-13"], [], HOY, 12)).toEqual(["2026-10-12"]);
    expect(semanasConHueco(["2026-10-06"], [], HOY, 2)).toEqual([]);
  });

  it("varias, en orden", () => {
    expect(semanasConHueco(["2026-10-13", "2026-09-29", "2026-09-30"], [], HOY)).toEqual(["2026-09-28", "2026-10-12"]);
  });
});

describe("partirEnDescargas — TP no da más de 12 meses por descarga", () => {
  it("un rango corto es una descarga", () => {
    expect(partirEnDescargas("2026-10-01", HOY)).toEqual([{ desde: "2026-10-01", hasta: HOY }]);
  });

  it("una temporada entera (365 días) es UNA descarga; uno más, dos contiguas", () => {
    expect(partirEnDescargas("2025-11-01", "2026-10-31")).toHaveLength(1);
    expect(partirEnDescargas("2025-10-31", "2026-10-31")).toEqual([
      { desde: "2025-10-31", hasta: "2026-10-30" },
      { desde: "2026-10-31", hasta: "2026-10-31" },
    ]);
  });

  it("ningún trozo pasa del máximo y no se solapan ni dejan hueco", () => {
    const t = partirEnDescargas("2023-11-01", HOY);
    for (const d of t) {
      const dias = (Date.parse(d.hasta) - Date.parse(d.desde)) / 86_400_000 + 1;
      expect(dias).toBeLessThanOrEqual(MAX_DIAS_POR_DESCARGA);
    }
    for (let i = 1; i < t.length; i++) {
      expect(Date.parse(t[i].desde) - Date.parse(t[i - 1].hasta)).toBe(86_400_000);
    }
    expect(t[0].desde).toBe("2023-11-01");
    expect(t[t.length - 1].hasta).toBe(HOY);
  });
});

describe("rangoAExportar", () => {
  it("desde el día de la última importada (incluido: repetirlo no duplica) hasta hoy", () => {
    expect(rangoAExportar("2026-10-10", [], HOY)).toEqual([{ desde: "2026-10-10", hasta: HOY }]);
  });

  it("un hueco anterior a la última importada adelanta el desde a su lunes", () => {
    expect(rangoAExportar("2026-10-10", ["2026-09-28"], HOY)).toEqual([{ desde: "2026-09-28", hasta: HOY }]);
  });

  it("sin nada de TP: desde el primer hueco; sin huecos, desde el inicio de la temporada (1-nov)", () => {
    expect(rangoAExportar(null, ["2026-10-05"], HOY)).toEqual([{ desde: "2026-10-05", hasta: HOY }]);
    expect(rangoAExportar(null, [], HOY)).toEqual([{ desde: "2025-11-01", hasta: HOY }]);
  });
});

describe("coberturaDeAtleta", () => {
  it("junta la última importada, los huecos y lo que hay que pedir", () => {
    expect(
      coberturaDeAtleta({ ultimaDeTp: "2026-10-01", planificados: ["2026-10-13", "2026-10-14"], hechos: ["2026-10-01"] }, HOY),
    ).toEqual({
      ultimaDeTp: "2026-10-01",
      semanasConHueco: ["2026-10-12"],
      descargas: [{ desde: "2026-10-01", hasta: HOY }],
    });
  });
});
