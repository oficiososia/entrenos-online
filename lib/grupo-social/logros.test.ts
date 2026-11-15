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

describe("gran fondo (una escalera desde el 15-nov-2026)", () => {
  it("distancia Y desnivel en la misma salida, en cada peldaño", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.logros.granFondo.map((g) => g.distanciaM / 1000)).toEqual([80, 100, 130, 160, 200]);
    expect(dar([{ tipo: "gran_fondo", dia: "2026-11-10", valor: 75000, extra: 2500 }])).toEqual([]);
    expect(dar([{ tipo: "gran_fondo", dia: "2026-11-10", valor: 120000, extra: 1400 }])).toEqual(["gran_fondo@ciclismo-80"]);
    expect(dar([{ tipo: "gran_fondo", dia: "2026-11-10", valor: 120000, extra: 1800 }])).toEqual(["gran_fondo@ciclismo-80", "gran_fondo@ciclismo-100"]);
    // Dos salidas: cada peldaño, la primera que llega.
    expect(
      dar([
        { tipo: "gran_fondo", dia: "2026-11-05", valor: 100000, extra: 1600 },
        { tipo: "gran_fondo", dia: "2026-11-12", valor: 165000, extra: 2600 },
      ]),
    ).toEqual(["gran_fondo@ciclismo-80", "gran_fondo@ciclismo-100", "gran_fondo@ciclismo-130", "gran_fondo@ciclismo-160"]);
  });
});

describe("conteos: brick, triatleta, alba, noche", () => {
  it("el día del n-ésimo", () => {
    const brick = Array.from({ length: 10 }, (_, i) => ({ tipo: "brick", dia: `2026-11-${String(i + 3).padStart(2, "0")}`, valor: 1 }));
    expect(dar(brick)).toEqual(["brick@3", "brick@10"]);
    expect(dar(brick.slice(0, 2))).toEqual([]);
    const tri = [2, 9, 16, 19].map((d) => ({ tipo: "triatleta", dia: `2026-11-${String(d).padStart(2, "0")}`, valor: 1 }));
    expect(dar(tri.slice(0, 3))).toEqual([]);
    expect(dar(tri)).toEqual(["triatleta@4"]);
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
  it("1, 2, 3, 5 y 10 años desde el alta, solo los ya cumplidos", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.logros.aniversarioAnios).toEqual([1, 2, 3, 5, 10]);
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
    expect(PARAMETROS_GRUPO_SOCIAL.logros.sesiones).toEqual([50, 150, 400, 800, 1500]);
    expect(dar([], [mes("2026-11", 500)]).filter((x) => x.startsWith("sesiones"))).toEqual(["sesiones@50", "sesiones@150", "sesiones@400"]);
  });
});

describe("días seguidos (retirada el 15-nov-2026: premiaba no descansar)", () => {
  it("ya no se otorga", () => {
    expect(PARAMETROS_GRUPO_SOCIAL.logros.rachaDiasSeOtorga).toBe(false);
    expect(dar([{ tipo: "racha_dias", dia: "2026-11-03", valor: 30 }])).toEqual([]);
  });
  it("con el interruptor encendido, cada racha da los hitos que alcanza, con su inicio en el periodo", () => {
    const p = { ...PARAMETROS_GRUPO_SOCIAL, logros: { ...PARAMETROS_GRUPO_SOCIAL.logros, rachaDiasSeOtorga: true } };
    const r = evaluarInsignias({ ...vacio, logros: [{ tipo: "racha_dias", dia: "2026-11-03", valor: 15 }] }, { hoy: HOY, desde: null, parametros: p });
    expect(r.map((x) => `${x.clave}@${x.periodo}`)).toEqual(["racha_dias@7-2026-11-03", "racha_dias@14-2026-11-03"]);
    // Una racha en curso solo da lo que ya lleva hecho (el 7.º día sería el 21-nov).
    expect(evaluarInsignias({ ...vacio, logros: [{ tipo: "racha_dias", dia: "2026-11-15", valor: 30 }] }, { hoy: HOY, desde: null, parametros: p })).toEqual([]);
  });
});

describe("animador", () => {
  it("aplausos y comentarios dados, acumulados", () => {
    const l: LogroDeBase[] = [
      { tipo: "aplausos_mes", dia: "2026-10-01", valor: 90 },
      { tipo: "aplausos_mes", dia: "2026-11-01", valor: 12 },
      { tipo: "comentarios_mes", dia: "2026-11-01", valor: 10 },
    ];
    expect(dar(l)).toEqual(["animador@aplausos-25", "animador@aplausos-100", "animador@comentarios-10"]);
  });
});

describe("kilómetros del año y desnivel del mes", () => {
  it("km acumulados en el año natural por deporte", () => {
    const l: LogroDeBase[] = [
      { tipo: "km_mes_carrera", dia: "2026-01-01", valor: 300_000 },
      { tipo: "km_mes_carrera", dia: "2026-11-01", valor: 250_000 },
      { tipo: "km_mes_ciclismo", dia: "2026-11-01", valor: 900_000 },
    ];
    expect(dar(l)).toEqual(["km_anio@carrera-250-2026", "km_anio@carrera-500-2026"]);
    expect(dar(l, [], {}, DESDE)).toEqual(["km_anio@carrera-500-2026"]); // el 500 lo cruza en noviembre; el 250, en enero
    expect(dar([{ tipo: "km_mes_carrera", dia: "2026-03-01", valor: 600_000 }], [], {}, DESDE)).toEqual([]); // cruzado en marzo
  });
  it("el año nuevo empieza de cero", () => {
    const l: LogroDeBase[] = [
      { tipo: "km_mes_ciclismo", dia: "2025-12-01", valor: 900_000 },
      { tipo: "km_mes_ciclismo", dia: "2026-01-01", valor: 200_000 },
    ];
    expect(dar(l)).toEqual([]);
  });
  it("desnivel en un mes natural", () => {
    const l: LogroDeBase[] = [
      { tipo: "desn_mes_ciclismo", dia: "2026-11-01", valor: 6200 },
      { tipo: "desn_mes_carrera", dia: "2026-11-01", valor: 800 },
    ];
    expect(dar(l)).toEqual(["desnivel_mes@ciclismo-3000-2026-11", "desnivel_mes@ciclismo-6000-2026-11"]);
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
    expect(tituloDeInsignia("gran_fondo", "ciclismo-130")).toBe("Gran fondo · 130 km");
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
    expect(por["150"]!.progreso).toMatch(/^60 de 150 sesiones$/);
    expect(por["3"]).toBeDefined(); // brick 1 → siguiente 3
    expect(por["ciclismo-5000-2026"]!.fraccion).toBeCloseTo(0.5);
    expect(por["aplausos-25"]!.fraccion).toBeCloseTo(0.8);
    expect(por["comentarios-10"]).toBeDefined();
  });
  it("sin evaluar nada (sin datos) no revienta", () => {
    expect(() => evaluarLogros([], [], HOY, () => undefined)).not.toThrow();
  });
});
