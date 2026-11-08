import { describe, expect, it } from "vitest";

import { evaluarInsignias, separarRecords, tituloDeInsignia, type EntradaInsignias } from "@/lib/grupo-social/insignias";
import { evaluarLogros, proximosLogros, type LogroDeBase } from "@/lib/grupo-social/logros";
import { PARAMETROS_GRUPO_SOCIAL } from "@/lib/grupo-social/parametros";

const HOY = "2026-11-20";
const DESDE = PARAMETROS_GRUPO_SOCIAL.inicioInsignias; // 2026-11-02

const vacio: EntradaInsignias = { semanas: [], meses: [], records: [], ganadas: [] };
const dar = (logros: LogroDeBase[], meses: EntradaInsignias["meses"] = [], extra: Partial<EntradaInsignias> = {}, desde: string | null = null) =>
  evaluarInsignias({ ...vacio, ...extra, logros, meses }, { hoy: HOY, desde })
    .filter((x) => x.clave !== "mes_record" && x.clave !== "mes_constante")
    .map((x) => `${x.clave}@${x.periodo}`);
const mes = (m: string, hechas: number) => ({ mes: m, segundos: 0, planificadas: hechas, hechas });

describe("separarRecords", () => {
  it("separa distancia, desnivel por salida y logros, y descarta lo que no encaja", () => {
    const r = separarRecords([
      { deporte: "natacion", dia: "2026-11-03", metros: 2000 },
      { deporte: "desnivel_ciclismo", dia: "2026-11-03", metros: 900 },
      { deporte: "tiempo_ciclismo", dia: "2026-11-04", metros: 7300 },
      { deporte: "gran_fondo", dia: "2026-11-05", metros: 120000, extra: 1800 },
      { deporte: "brick", dia: "2026-11-06" },
      { deporte: "remo", dia: "2026-11-06", metros: 1 },
      { deporte: "brick", dia: "mal" },
      null,
    ]);
    expect(r.records).toEqual([{ deporte: "natacion", dia: "2026-11-03", metros: 2000 }]);
    expect(r.desniveles).toEqual([{ deporte: "ciclismo", dia: "2026-11-03", metros: 900 }]);
    expect(r.logros.map((l) => l.tipo)).toEqual(["tiempo_ciclismo", "gran_fondo", "brick"]);
    expect(r.logros[1]).toEqual({ tipo: "gran_fondo", dia: "2026-11-05", valor: 120000, extra: 1800 });
  });
});

describe("salida larga (tiempo en una sola actividad)", () => {
  it("da cada hito que cruza una actividad, por deporte", () => {
    const r = dar([{ tipo: "tiempo_ciclismo", dia: "2026-11-10", valor: 11000 }, { tipo: "tiempo_natacion", dia: "2026-11-11", valor: 3500 }]);
    expect(r).toEqual(["salida_larga@ciclismo-7200", "salida_larga@ciclismo-10800"]);
  });
  it("lo cruzado antes del lanzamiento no se otorga", () => {
    expect(dar([{ tipo: "tiempo_carrera", dia: "2026-10-20", valor: 6000 }], [], {}, DESDE)).toEqual([]);
    expect(dar([{ tipo: "tiempo_carrera", dia: "2026-10-20", valor: 6000 }, { tipo: "tiempo_carrera", dia: "2026-11-09", valor: 7300 }], [], {}, DESDE)).toEqual([
      "salida_larga@carrera-7200",
    ]);
  });
});

describe("gran fondo", () => {
  it("100 km Y 1500 m de desnivel en la misma salida", () => {
    expect(dar([{ tipo: "gran_fondo", dia: "2026-11-10", valor: 120000, extra: 1400 }])).toEqual([]);
    expect(dar([{ tipo: "gran_fondo", dia: "2026-11-10", valor: 90000, extra: 2500 }])).toEqual([]);
    expect(dar([{ tipo: "gran_fondo", dia: "2026-11-10", valor: 120000, extra: 1800 }])).toEqual(["gran_fondo@ciclismo"]);
  });
});

describe("conteos: brick, triatleta, alba, noche", () => {
  it("el día del n-ésimo", () => {
    const brick = [1, 2, 3, 4, 5].map((i) => ({ tipo: "brick", dia: `2026-11-0${i + 2}`, valor: 1 }));
    expect(dar(brick)).toEqual(["brick@1", "brick@5"]);
    expect(dar([{ tipo: "triatleta", dia: "2026-11-09", valor: 1 }])).toEqual(["triatleta@1"]);
    const alba = Array.from({ length: 10 }, (_, i) => ({ tipo: "alba", dia: `2026-11-${String(i + 3).padStart(2, "0")}`, valor: 1 }));
    expect(dar(alba)).toEqual(["horario@alba-10"]);
    expect(dar(alba.slice(0, 9))).toEqual([]);
    const noche = Array.from({ length: 10 }, (_, i) => ({ tipo: "noche", dia: `2026-11-${String(i + 3).padStart(2, "0")}`, valor: 1 }));
    expect(dar(noche)).toEqual(["horario@noche-10"]);
  });
  it("lo ya cruzado antes del lanzamiento no se reparte", () => {
    const brick = [{ tipo: "brick", dia: "2026-10-01", valor: 1 }];
    expect(dar(brick, [], {}, DESDE)).toEqual([]);
  });
});

describe("aniversario", () => {
  it("1, 2, 3 y 5 años desde el alta, solo los ya cumplidos", () => {
    expect(dar([{ tipo: "alta", dia: "2024-11-10", valor: 0 }])).toEqual(["aniversario@1", "aniversario@2"]);
    expect(dar([{ tipo: "alta", dia: "2024-11-25", valor: 0 }])).toEqual(["aniversario@1"]);
    expect(dar([{ tipo: "alta", dia: "2024-11-10", valor: 0 }], [], {}, DESDE)).toEqual(["aniversario@2"]); // el 1.º fue en 2025
  });
});

describe("sesiones hechas (acumulado por meses del plan)", () => {
  it("da el hito en el mes del cruce; el de antes del lanzamiento no", () => {
    expect(dar([], [mes("2026-08", 30), mes("2026-09", 15), mes("2026-10", 10)], {}, DESDE)).toEqual([]); // 55: se cruzó en septiembre
    expect(dar([], [mes("2026-09", 45), mes("2026-10", 3), mes("2026-11", 4)], {}, DESDE)).toEqual(["sesiones@50"]); // se cruza en noviembre
  });
  it("cada escalón de la escalera", () => {
    expect(dar([], [mes("2026-11", 300)]).filter((x) => x.startsWith("sesiones"))).toEqual(["sesiones@50", "sesiones@100", "sesiones@250"]);
  });
});

describe("días seguidos", () => {
  it("cada racha da los hitos que alcanza, con su inicio en el periodo", () => {
    expect(dar([{ tipo: "racha_dias", dia: "2026-11-03", valor: 15 }])).toEqual(["racha_dias@7-2026-11-03", "racha_dias@14-2026-11-03"]);
    expect(dar([{ tipo: "racha_dias", dia: "2026-11-03", valor: 6 }])).toEqual([]);
  });
  it("una racha en curso solo da lo que ya lleva hecho", () => {
    expect(dar([{ tipo: "racha_dias", dia: "2026-11-15", valor: 30 }])).toEqual([]); // el 7.º día sería el 21-nov
    expect(dar([{ tipo: "racha_dias", dia: "2026-11-14", valor: 7 }])).toEqual(["racha_dias@7-2026-11-14"]);
  });
});

describe("animador", () => {
  it("aplausos y comentarios dados, acumulados", () => {
    const l: LogroDeBase[] = [
      { tipo: "aplausos_mes", dia: "2026-10-01", valor: 40 },
      { tipo: "aplausos_mes", dia: "2026-11-01", valor: 12 },
      { tipo: "comentarios_mes", dia: "2026-11-01", valor: 10 },
    ];
    expect(dar(l)).toEqual(["animador@aplausos-50"]);
  });
});

describe("kilómetros del año y desnivel del mes", () => {
  it("km acumulados en el año natural por deporte", () => {
    const l: LogroDeBase[] = [
      { tipo: "km_mes_carrera", dia: "2026-01-01", valor: 300_000 },
      { tipo: "km_mes_carrera", dia: "2026-11-01", valor: 250_000 },
      { tipo: "km_mes_ciclismo", dia: "2026-11-01", valor: 1_000_000 },
    ];
    expect(dar(l)).toEqual(["km_anio@carrera-500-2026"]);
    expect(dar(l, [], {}, DESDE)).toEqual(["km_anio@carrera-500-2026"]); // lo cruza en noviembre
    expect(dar([{ tipo: "km_mes_carrera", dia: "2026-03-01", valor: 600_000 }], [], {}, DESDE)).toEqual([]); // cruzado en marzo
  });
  it("el año nuevo empieza de cero", () => {
    const l: LogroDeBase[] = [
      { tipo: "km_mes_ciclismo", dia: "2025-12-01", valor: 1_900_000 },
      { tipo: "km_mes_ciclismo", dia: "2026-01-01", valor: 200_000 },
    ];
    expect(dar(l)).toEqual([]);
  });
  it("desnivel en un mes natural", () => {
    const l: LogroDeBase[] = [
      { tipo: "desn_mes_ciclismo", dia: "2026-11-01", valor: 5200 },
      { tipo: "desn_mes_carrera", dia: "2026-11-01", valor: 800 },
    ];
    expect(dar(l)).toEqual(["desnivel_mes@ciclismo-2500-2026-11", "desnivel_mes@ciclismo-5000-2026-11"]);
    expect(dar([{ tipo: "desn_mes_ciclismo", dia: "2026-10-01", valor: 9000 }], [], {}, DESDE)).toEqual([]);
  });
});

describe("títulos", () => {
  it("se leen bien", () => {
    expect(tituloDeInsignia("salida_larga", "ciclismo-10800")).toBe("3 h seguidas en bici");
    expect(tituloDeInsignia("salida_larga", "natacion-5400")).toBe("1,5 h seguidas nadando");
    expect(tituloDeInsignia("brick", "1")).toBe("Tu primer brick");
    expect(tituloDeInsignia("brick", "5")).toBe("5 bricks");
    expect(tituloDeInsignia("aniversario", "2")).toBe("2 años entrenando");
    expect(tituloDeInsignia("horario", "alba-10")).toBe("10 amaneceres entrenando");
    expect(tituloDeInsignia("racha_dias", "14-2026-11-03")).toBe("14 días seguidos");
    expect(tituloDeInsignia("animador", "aplausos-50")).toBe("50 aplausos a tu grupo");
    expect(tituloDeInsignia("km_anio", "ciclismo-5000-2026")).toMatch(/^5\.?000 km en bici en 2026$/);
    expect(tituloDeInsignia("desnivel_mes", "carrera-2500-2026-11")).toMatch(/^\+2\.?500 m en un mes corriendo$/);
    expect(tituloDeInsignia("gran_fondo", "ciclismo")).toBe("Gran fondo");
    expect(tituloDeInsignia("sesiones", "rara-x")).toBe("Sesiones hechas");
  });
});

describe("próximos", () => {
  it("sesiones, brick, triatleta, km del año y animador", () => {
    const p = proximosLogros(
      [
        { tipo: "brick", dia: "2026-11-03", valor: 1 },
        { tipo: "km_mes_ciclismo", dia: "2026-11-01", valor: 2_500_000 },
        { tipo: "aplausos_mes", dia: "2026-11-01", valor: 20 },
      ],
      [mes("2026-11", 60)],
      HOY,
    );
    const por = Object.fromEntries(p.map((x) => [x.periodo, x]));
    expect(por["100"]!.progreso).toMatch(/^60 de 100 sesiones$/);
    expect(por["5"]).toBeDefined(); // brick 1 → siguiente 5
    expect(por["ciclismo-5000-2026"]!.fraccion).toBeCloseTo(0.5);
    expect(por["aplausos-50"]!.fraccion).toBeCloseTo(0.4);
    expect(por["comentarios-25"]).toBeDefined();
  });
  it("sin evaluar nada (sin datos) no revienta", () => {
    expect(() => evaluarLogros([], [], HOY, () => undefined)).not.toThrow();
  });
});
