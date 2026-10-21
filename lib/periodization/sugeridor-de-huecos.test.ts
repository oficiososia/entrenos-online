import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "./resolve-catalog-workout";
import type { SesionTipo } from "./mini-semana";
import { reglaDelRegistro } from "./registro-de-sugerencias";
import {
  casillasParaElSugeridor,
  claveDeHistorial,
  diaDeLaSemanaTipo,
  sugerirParaElHueco,
  type ContextoDelHueco,
  type SesionPuesta,
} from "./sugeridor-de-huecos";

/* Catálogo de juguete: disciplina 1 natación, 2 bici, 3 carrera; zona id = nº; nivel id 14 = N4, 13 = N3. */
function escalera(
  familia: string,
  disciplineId: number,
  zona: number,
  levelId: number,
  primerId: number,
  peldanos: number,
): CatalogBlockRow[] {
  return Array.from({ length: peldanos }, (_, i) => ({
    workoutId: primerId + i,
    disciplineId,
    zoneId: zona,
    zoneCode: `Z${zona}`,
    objectiveId: 1,
    levelId,
    estimatedTss: 40,
    variationIndex: i + 1,
    familyId: familia,
    hardness: null,
    hardnessSpan: null,
    progressionSemantics: null,
    source: "coach_authored",
  }));
}

const INDEX: CatalogBlockRow[] = [
  ...escalera("car-z2", 3, 2, 14, 101, 1),
  ...escalera("car-z5", 3, 5, 14, 201, 6),
  ...escalera("car-z5", 3, 5, 13, 251, 6),
  ...escalera("nat-z2", 1, 2, 14, 301, 1),
  ...escalera("nat-z2b", 1, 2, 14, 311, 1),
  ...escalera("nat-z1", 1, 1, 14, 321, 1),
  ...escalera("bici-z2", 2, 2, 14, 401, 1),
  ...escalera("bici-z2b", 2, 2, 14, 411, 1),
  // Rodajes en Z1 (la zona por defecto de `suave` y `larga` desde el
  // 21-oct-2026: en Cejuela el rodaje es Z1).
  ...escalera("car-z1", 3, 1, 14, 151, 1),
  ...escalera("bici-z1", 2, 1, 14, 431, 1),
];

function sesion(p: Partial<SesionPuesta> & { id: string }): SesionPuesta {
  return {
    fecha: "2026-10-06",
    disciplina: null,
    workoutId: null,
    zona: null,
    esFuerza: false,
    titulo: "Entreno",
    ...p,
  };
}

function contexto(over: Partial<ContextoDelHueco> = {}): ContextoDelHueco {
  return {
    fecha: "2026-10-13",
    diaNombre: "martes",
    semana: {
      deload: false,
      phase: "base",
      loadWeeksInBlock: 3,
      weekInBlock: 2,
      pasosDesdeLaAnterior: 1,
      mismoBloqueQueLaAnterior: true,
      faseCodigo: "base",
      faseNombre: "Base",
    },
    anteriorMismoDia: [],
    anteriorSemana: [],
    estaSemana: [],
    rejilla: null,
    niveles: { natacion: 4, carrera: 4, ciclismo: 4 },
    index: INDEX,
    catalogo: {
      disciplinaIdPorCodigo: new Map([
        ["natacion", 1],
        ["ciclismo", 2],
        ["carrera", 3],
      ]),
      zonaIdPorCodigo: new Map(
        ["natacion", "ciclismo", "carrera"].flatMap((d) =>
          Array.from({ length: 8 }, (_, i) => [`${d}|Z${i + 1}`, i + 1] as [string, number]),
        ),
      ),
      nivelIdPorN: new Map([
        [3, 13],
        [4, 14],
      ]),
      nivelNPorId: new Map([
        [13, 3],
        [14, 4],
      ]),
    },
    historial: new Map(),
    ...over,
  };
}

/** Los textos de sus etiquetas, en orden. */
function textos(s: { etiquetas: Array<{ texto: string }> }): string[] {
  return s.etiquetas.map((e) => e.texto);
}

const SERIES_DEL_MARTES = sesion({
  id: "a-martes",
  fecha: "2026-10-06",
  disciplina: "carrera",
  workoutId: 202,
  zona: "Z5",
  titulo: "Rodaje con series Z5",
});

describe("sugerirParaElHueco — (a) la semana anterior", () => {
  it("lo del mismo día de la semana pasada, +1 peldaño dentro del bloque, primero y con su porqué", () => {
    const r = sugerirParaElHueco(contexto({ anteriorMismoDia: [SERIES_DEL_MARTES], anteriorSemana: [SERIES_DEL_MARTES] }));
    // La disciplina que tenía ese día va primera.
    expect(r[0]!.disciplina).toBe("carrera");
    const primera = r[0]!.sugerencias[0]!;
    expect(primera.regla).toBe("semana_anterior");
    expect(primera.copiarDe).toBe("a-martes");
    expect(primera.workoutId).toBe(203);
    expect(primera.peldano).toEqual({ de: 2, a: 3, total: 6 });
    expect(textos(primera)).toEqual(["martes pasado", "peldaño 2→3 de 6"]);
  });

  it("al entrar en un bloque nuevo vuelve a su peldaño (reinicia, como duplicar)", () => {
    const ctx = contexto({ anteriorMismoDia: [SERIES_DEL_MARTES] });
    ctx.semana = { ...ctx.semana, weekInBlock: 1, pasosDesdeLaAnterior: 0, mismoBloqueQueLaAnterior: false };
    const primera = sugerirParaElHueco(ctx)[0]!.sugerencias[0]!;
    expect(primera.workoutId).toBe(202);
    expect(textos(primera)).toEqual(["martes pasado", "bloque nuevo", "peldaño 2 de 6"]);
  });

  it("si lo que tenía es de otro nivel, lo dice y no lo cambia", () => {
    const ctx = contexto({
      anteriorMismoDia: [{ ...SERIES_DEL_MARTES, workoutId: 252 }],
    });
    const primera = sugerirParaElHueco(ctx)[0]!.sugerencias[0]!;
    expect(primera.nivel).toBe(3);
    expect(primera.etiquetas).toContainEqual({ texto: "su nivel N4", aviso: true });
  });

  it("la fuerza del mismo día se copia con la dosis de la semana del bloque", () => {
    const fuerza = sesion({ id: "f-martes", esFuerza: true, titulo: "3 x 8 (20) ~65% 1RM" });
    const r = sugerirParaElHueco(contexto({ anteriorMismoDia: [fuerza] }));
    expect(r[0]!.disciplina).toBe("fuerza");
    const f = r[0]!.sugerencias[0]!;
    expect(f.copiarDe).toBe("f-martes");
    expect(f.titulo).toMatch(/^Fuerza · /);
    expect(textos(f)).toEqual(["martes pasado", "semana 2 del bloque"]);
  });
});

describe("sugerirParaElHueco — (b) lo que pide la Foto y (c) el nivel", () => {
  it("las zonas que la Foto pide y faltan, a su nivel, diciendo cuántas lleva", () => {
    const ctx = contexto({
      rejilla: [{ disciplina: "natacion", zona: "Z2", sesiones: 2 }],
      estaSemana: [sesion({ id: "n1", fecha: "2026-10-12", disciplina: "natacion", workoutId: 301, zona: "Z2" })],
    });
    const nat = sugerirParaElHueco(ctx).find((d) => d.disciplina === "natacion")!;
    const foto = nat.sugerencias.filter((s) => s.regla === "fase_y_semana");
    expect(foto.length).toBeGreaterThan(0);
    expect(foto[0]!.zona).toBe("Z2");
    expect(foto[0]!.nivel).toBe(4);
    // «Foto 1/2»: lleva 1 de las 2 que pide. La fase y la semana del bloque
    // las dice la cabecera del panel, no cada sugerencia.
    expect(textos(foto[0]!)[0]).toBe("Foto 1/2");
    expect(textos(foto[1]!)).toEqual(["Foto 1/2", "otra familia"]);
  });

  it("sin Foto, las zonas de su semana pasada; en descarga nunca por encima del tope", () => {
    const pasada = [sesion({ id: "p1", disciplina: "ciclismo", workoutId: 401, zona: "Z2" })];
    const bici = sugerirParaElHueco(contexto({ anteriorSemana: pasada })).find((d) => d.disciplina === "ciclismo")!;
    expect(textos(bici.sugerencias[0]!)).toEqual(["semana pasada"]);

    const ctx = contexto({ anteriorSemana: [sesion({ id: "p2", disciplina: "carrera", workoutId: 202, zona: "Z5" })] });
    ctx.semana = { ...ctx.semana, deload: true };
    const car = sugerirParaElHueco(ctx).find((d) => d.disciplina === "carrera")!;
    for (const s of car.sugerencias) expect(Number(s.zona!.slice(1))).toBeLessThanOrEqual(2);
  });

  it("no repite lo que ya está ese día y no sugiere dos veces la misma familia", () => {
    const ctx = contexto({
      rejilla: [{ disciplina: "ciclismo", zona: "Z2", sesiones: 3 }],
      estaSemana: [sesion({ id: "b1", fecha: "2026-10-13", disciplina: "ciclismo", workoutId: 401, zona: "Z2" })],
    });
    const bici = sugerirParaElHueco(ctx).find((d) => d.disciplina === "ciclismo")!;
    expect(bici.sugerencias.map((s) => s.workoutId)).not.toContain(401);
    const familias = bici.sugerencias.map((s) => s.familia);
    expect(new Set(familias).size).toBe(familias.length);
  });
});

describe("sugerirParaElHueco — el nivel se dice como es", () => {
  it("si su nivel no tiene la celda, la de otro nivel lo dice: nunca «a su nivel» sobre otro nivel", () => {
    const ctx = contexto({
      niveles: { natacion: 4, carrera: 4, ciclismo: 4 },
      rejilla: [{ disciplina: "carrera", zona: "Z5", sesiones: 2 }],
      // Su nivel (N4) en carrera Z5 ya está puesto ese día: queda el N3.
      estaSemana: [sesion({ id: "x", fecha: "2026-10-13", disciplina: "carrera", workoutId: 201, zona: "Z5" })],
      index: INDEX.filter((r) => !(r.familyId === "car-z5" && r.levelId === 14 && r.workoutId !== 201)),
    });
    const car = sugerirParaElHueco(ctx).find((d) => d.disciplina === "carrera")!;
    const n3 = car.sugerencias.find((s) => s.nivel === 3);
    expect(n3).toBeDefined();
    expect(n3!.etiquetas).toContainEqual({ texto: "su nivel N4", aviso: true });
    expect(textos(n3!)).not.toContain("a su nivel");
  });
});

describe("sugerirParaElHueco — (d) el historial", () => {
  it("lo que descarta a menudo en esa fase va el último, nunca desaparece, y lo dice", () => {
    const historial = new Map([[claveDeHistorial("base", "natacion", "fam:nat-z2"), { puestas: 0, descartadas: 3 }]]);
    const ctx = contexto({ rejilla: [{ disciplina: "natacion", zona: "Z2", sesiones: 2 }], historial });
    const nat = sugerirParaElHueco(ctx).find((d) => d.disciplina === "natacion")!;
    const ultima = nat.sugerencias[nat.sugerencias.length - 1]!;
    expect(ultima.familia).toBe("fam:nat-z2");
    expect(ultima.etiquetas).toContainEqual({ texto: "descartado 3×", aviso: true });
  });

  it("lo que suele poner sube y lo dice", () => {
    const historial = new Map([[claveDeHistorial("base", "ciclismo", "fam:bici-z2b"), { puestas: 2, descartadas: 0 }]]);
    const ctx = contexto({ rejilla: [{ disciplina: "ciclismo", zona: "Z2", sesiones: 2 }], historial });
    const bici = sugerirParaElHueco(ctx).find((d) => d.disciplina === "ciclismo")!;
    expect(bici.sugerencias[0]!.familia).toBe("fam:bici-z2b");
    expect(textos(bici.sugerencias[0]!)).toContain("puesto 2×");
  });
});

describe("sugerirParaElHueco — contrato", () => {
  it("es determinista y respeta los parámetros", () => {
    const ctx = contexto({
      anteriorMismoDia: [SERIES_DEL_MARTES],
      rejilla: [
        { disciplina: "carrera", zona: "Z2", sesiones: 2 },
        { disciplina: "natacion", zona: "Z2", sesiones: 2 },
      ],
    });
    expect(sugerirParaElHueco(ctx)).toEqual(sugerirParaElHueco(ctx));
    for (const d of sugerirParaElHueco(ctx, { maxPorDisciplina: 1 })) {
      expect(d.sugerencias.length).toBeLessThanOrEqual(1);
    }
  });

  it("sin fuerza el día anterior, la fuerza lo dice en una etiqueta; las demás disciplinas no llevan nota", () => {
    const r = sugerirParaElHueco(contexto());
    const fuerza = r.find((d) => d.disciplina === "fuerza")!;
    expect(fuerza.sugerencias).toEqual([]);
    expect(fuerza.nota).toBe("sin fuerza el martes pasado");
    for (const d of r.filter((x) => x.disciplina !== "fuerza")) expect(d.nota).toBeNull();
  });

  it("el porqué va en etiquetas cortas, nunca en frases (16-oct: cero texto explicativo)", () => {
    const ctx = contexto({
      anteriorMismoDia: [SERIES_DEL_MARTES],
      anteriorSemana: [SERIES_DEL_MARTES, sesion({ id: "p1", disciplina: "ciclismo", workoutId: 401, zona: "Z2" })],
      rejilla: [{ disciplina: "natacion", zona: "Z2", sesiones: 2 }],
    });
    const todas = sugerirParaElHueco(ctx).flatMap((d) => d.sugerencias);
    expect(todas.length).toBeGreaterThan(3);
    for (const s of todas) {
      expect(s.etiquetas.length).toBeGreaterThan(0);
      for (const e of s.etiquetas) {
        // Pocas palabras, sin punto ni dos puntos de frase.
        expect(e.texto.split(" ").length).toBeLessThanOrEqual(5);
        expect(e.texto).not.toMatch(/[.:;]/);
        expect(e.texto).not.toMatch(/Lo que pide la semana|Sin Foto|Otra familia para el mismo hueco/);
      }
    }
  });
});

describe("sugerirParaElHueco — (0) el mapa del bloque manda", () => {
  const conZ7 = [...INDEX, ...escalera("car-z7", 3, 7, 14, 501, 3)];
  const deCarrera = (ctx: ContextoDelHueco) => sugerirParaElHueco(ctx).find((d) => d.disciplina === "carrera")!.sugerencias;

  it("con una zona de foco, su entreno de esa zona va PRIMERO, a su nivel, con «mapa: Z5»", () => {
    const s = deCarrera(contexto({ mapaDelBloque: { carrera: { zonas: ["Z5"], sinCarga: false } } }));
    const primera = s[0]!;
    expect(primera.regla).toBe("mapa_del_bloque");
    expect(primera.zona).toBe("Z5");
    expect(primera.nivel).toBe(4);
    expect(primera.workoutId).toBeGreaterThanOrEqual(201);
    expect(primera.workoutId).toBeLessThanOrEqual(206);
    expect(textos(primera)[0]).toBe("mapa: Z5");
    expect(primera.peldano?.total).toBe(6);
  });

  it("gana a lo del mismo día de la semana pasada", () => {
    const s = deCarrera(
      contexto({
        index: conZ7,
        anteriorMismoDia: [SERIES_DEL_MARTES],
        anteriorSemana: [SERIES_DEL_MARTES],
        mapaDelBloque: { carrera: { zonas: ["Z7"], sinCarga: false } },
      }),
    );
    expect(s[0]!.regla).toBe("mapa_del_bloque");
    expect(s[1]!.regla).toBe("semana_anterior");
  });

  it("con dos zonas («Z5,Z7»), una sugerencia por zona, en orden", () => {
    const s = deCarrera(contexto({ index: conZ7, mapaDelBloque: { carrera: { zonas: ["Z5", "Z7"], sinCarga: false } } }));
    expect(s.slice(0, 2).map((x) => [x.regla, x.zona, textos(x)[0]])).toEqual([
      ["mapa_del_bloque", "Z5", "mapa: Z5"],
      ["mapa_del_bloque", "Z7", "mapa: Z7"],
    ]);
  });

  it("«sin carga»: ninguna regla sugiere calidad en esa disciplina (ni el mapa, ni la Foto, ni la semana pasada)", () => {
    const s = deCarrera(
      contexto({
        anteriorMismoDia: [SERIES_DEL_MARTES],
        anteriorSemana: [SERIES_DEL_MARTES],
        rejilla: [
          { disciplina: "carrera", zona: "Z5", sesiones: 1 },
          { disciplina: "carrera", zona: "Z2", sesiones: 2 },
        ],
        mapaDelBloque: { carrera: { zonas: ["Z5"], sinCarga: true } },
      }),
    );
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => x.regla !== "mapa_del_bloque")).toBe(true);
    expect(s.every((x) => Number(x.zona?.slice(1)) < 3)).toBe(true);
  });

  it("en descarga se respeta lo de siempre: el foco por encima del tope no se sugiere", () => {
    const base = contexto();
    base.semana = { ...base.semana, deload: true };
    const conMapa = { ...base, mapaDelBloque: { carrera: { zonas: ["Z5"], sinCarga: false } } };
    expect(sugerirParaElHueco(conMapa)).toEqual(sugerirParaElHueco(base));
  });

  it("en descarga, un foco dentro del tope sí sale", () => {
    const base = contexto();
    base.semana = { ...base.semana, deload: true };
    const s = deCarrera({ ...base, mapaDelBloque: { carrera: { zonas: ["Z2"], sinCarga: false } } });
    expect(s[0]!.regla).toBe("mapa_del_bloque");
    expect(s[0]!.zona).toBe("Z2");
  });

  it("sin casilla (o sin poder leerla) todo es como hoy", () => {
    const conLaPasada = { anteriorMismoDia: [SERIES_DEL_MARTES], anteriorSemana: [SERIES_DEL_MARTES] };
    const hoy = sugerirParaElHueco(contexto(conLaPasada));
    expect(sugerirParaElHueco(contexto({ ...conLaPasada, mapaDelBloque: null }))).toEqual(hoy);
    // La casilla de OTRA disciplina no toca a la carrera.
    const otra = sugerirParaElHueco(contexto({ ...conLaPasada, mapaDelBloque: { natacion: { zonas: ["Z1"], sinCarga: false } } }));
    expect(otra.find((d) => d.disciplina === "carrera")).toEqual(hoy.find((d) => d.disciplina === "carrera"));
  });
});

describe("casillasParaElSugeridor", () => {
  it("traduce las casillas del bloque: zonas (una o varias) y «sin carga»; lo demás no cuenta", () => {
    expect(
      casillasParaElSugeridor({
        carrera: { fase: "base", zona_foco: ["Z5", "Z7"] },
        natacion: { carga: "sin_carga" },
        ciclismo: { fase: "base" },
        gimnasio: { fase: "mxs" },
      }),
    ).toEqual({ carrera: { zonas: ["Z5", "Z7"], sinCarga: false }, natacion: { zonas: [], sinCarga: true } });
    expect(casillasParaElSugeridor({})).toBeNull();
    expect(casillasParaElSugeridor(null)).toBeNull();
    expect(casillasParaElSugeridor({ carrera: null })).toBeNull();
  });
});

describe("reglaDelRegistro", () => {
  it("la regla del mapa se registra como «fase_y_semana» (el CHECK del registro no la admite); las demás, tal cual", () => {
    expect(reglaDelRegistro("mapa_del_bloque")).toBe("fase_y_semana");
    expect(reglaDelRegistro("mini_semana")).toBe("fase_y_semana");
    expect(reglaDelRegistro("semana_anterior")).toBe("semana_anterior");
  });
});

describe("sugerirParaElHueco — (S) la semana tipo", () => {
  const de = (ctx: ContextoDelHueco, d: string) => sugerirParaElHueco(ctx).find((x) => x.disciplina === d)!.sugerencias;
  const RODAJE_DEL_MARTES = sesion({ id: "a-rodaje", disciplina: "carrera", workoutId: 101, zona: "Z2", titulo: "Rodaje" });
  const FOTO = [
    { disciplina: "carrera", zona: "Z2", sesiones: 2 },
    { disciplina: "carrera", zona: "Z5", sesiones: 1 },
  ];

  it("diaDeLaSemanaTipo: las preferencias del plan → el papel del día por disciplina", () => {
    const prefs = [
      { disciplineCode: "carrera", slotKind: "calidad" as const, dayOfWeek: 2 },
      { disciplineCode: "carrera", slotKind: "calidad" as const, dayOfWeek: 4 },
      { disciplineCode: "ciclismo", slotKind: "larga" as const, dayOfWeek: 7 },
      { disciplineCode: "gimnasio", slotKind: "calidad" as const, dayOfWeek: 2 },
    ];
    expect(diaDeLaSemanaTipo(prefs, 2)).toEqual({ carrera: { larga: false, calidad: true } });
    expect(diaDeLaSemanaTipo(prefs, 7)).toEqual({ ciclismo: { larga: true, calidad: false } });
    expect(diaDeLaSemanaTipo(prefs, 3)).toBeNull();
  });

  it("día de CALIDAD: la calidad sube por encima del rodaje de la semana pasada, con «día de calidad»", () => {
    const base = { anteriorMismoDia: [RODAJE_DEL_MARTES], anteriorSemana: [RODAJE_DEL_MARTES], rejilla: FOTO };
    expect(de(contexto(base), "carrera")[0]!.regla).toBe("semana_anterior");
    const s = de(contexto({ ...base, semanaTipo: { carrera: { larga: false, calidad: true } } }), "carrera");
    expect(s[0]!.zona).toBe("Z5");
    expect(textos(s[0]!)[0]).toBe("día de calidad");
    // El rodaje sigue ahí, sin la etiqueta.
    const rodaje = s.find((x) => x.regla === "semana_anterior")!;
    expect(textos(rodaje)).not.toContain("día de calidad");
  });

  it("día de CALIDAD sin calidad a la vista: propone la zona de calidad de su semana pasada", () => {
    const jueves = sesion({ id: "a-jueves", fecha: "2026-10-08", disciplina: "carrera", workoutId: 203, zona: "Z5" });
    const soloZ2 = [{ disciplina: "carrera", zona: "Z2", sesiones: 2 }];
    const sin = de(contexto({ anteriorSemana: [RODAJE_DEL_MARTES], rejilla: soloZ2 }), "carrera");
    expect(sin.every((x) => Number(x.zona?.slice(1)) < 3)).toBe(true);
    const s = de(
      contexto({
        anteriorSemana: [RODAJE_DEL_MARTES, jueves],
        rejilla: soloZ2,
        semanaTipo: { carrera: { larga: false, calidad: true } },
      }),
      "carrera",
    );
    expect(s[0]!.zona).toBe("Z5");
    expect(s[0]!.nivel).toBe(4);
    expect(textos(s[0]!)[0]).toBe("día de calidad");
  });

  it("día de CALIDAD: el mapa sigue mandando", () => {
    const conZ7 = [...INDEX, ...escalera("car-z7", 3, 7, 14, 501, 3)];
    const s = de(
      contexto({
        index: conZ7,
        anteriorMismoDia: [SERIES_DEL_MARTES],
        anteriorSemana: [SERIES_DEL_MARTES],
        mapaDelBloque: { carrera: { zonas: ["Z7"], sinCarga: false } },
        semanaTipo: { carrera: { larga: false, calidad: true } },
      }),
      "carrera",
    );
    expect(s[0]!.regla).toBe("mapa_del_bloque");
    expect(textos(s[0]!)).toEqual(expect.arrayContaining(["día de calidad", "mapa: Z7"]));
    expect(s[1]!.regla).toBe("semana_anterior");
  });

  it("día de CALIDAD con «sin carga» en el mapa: ninguna calidad", () => {
    const s = de(
      contexto({
        anteriorSemana: [SERIES_DEL_MARTES],
        rejilla: FOTO,
        mapaDelBloque: { carrera: { zonas: [], sinCarga: true } },
        semanaTipo: { carrera: { larga: false, calidad: true } },
      }),
      "carrera",
    );
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => Number(x.zona?.slice(1)) < 3)).toBe(true);
  });

  it("día de la LARGA: su sesión larga en Z1-Z2 de su biblioteca, la escalera más larga, primera y con «día de larga»", () => {
    const larga = escalera("bici-larga", 2, 2, 14, 451, 3).map((r, i) => ({ ...r, objectiveId: 7, targetDurationS: 3 * 3600 + i * 900 }));
    const corta = escalera("bici-corta", 2, 2, 14, 461, 3).map((r) => ({ ...r, objectiveId: 8, targetDurationS: 3600 }));
    const index = [...INDEX, ...larga, ...corta];
    const s = de(contexto({ index, semanaTipo: { ciclismo: { larga: true, calidad: false } } }), "ciclismo");
    expect(s[0]!.workoutId).toBeGreaterThanOrEqual(451);
    expect(s[0]!.workoutId).toBeLessThanOrEqual(453);
    expect(s[0]!.zona).toBe("Z2");
    expect(textos(s[0]!)[0]).toBe("día de larga");
    expect(s[0]!.peldano?.total).toBe(3);
    // Sin semana tipo, no hay «día de larga».
    expect(de(contexto({ index }), "ciclismo").some((x) => textos(x).includes("día de larga"))).toBe(false);
  });

  it("día de la LARGA: si ese día la semana pasada ya era Z1-Z2, esa es su larga y no se propone otra", () => {
    const larga = escalera("bici-larga", 2, 2, 14, 451, 3).map((r) => ({ ...r, objectiveId: 7, targetDurationS: 4 * 3600 }));
    const domingo = sesion({ id: "a-domingo", disciplina: "ciclismo", workoutId: 401, zona: "Z2", titulo: "Fondo" });
    const s = de(
      contexto({
        index: [...INDEX, ...larga],
        anteriorMismoDia: [domingo],
        anteriorSemana: [domingo],
        semanaTipo: { ciclismo: { larga: true, calidad: false } },
      }),
      "ciclismo",
    );
    expect(s[0]!.copiarDe).toBe("a-domingo");
    expect(textos(s[0]!)[0]).toBe("día de larga");
    expect(s.filter((x) => textos(x).includes("día de larga"))).toHaveLength(1);
  });

  it("sin semana tipo (o sin leerla) todo es como hoy", () => {
    const base = { anteriorMismoDia: [SERIES_DEL_MARTES], anteriorSemana: [SERIES_DEL_MARTES], rejilla: FOTO };
    expect(sugerirParaElHueco(contexto({ ...base, semanaTipo: null }))).toEqual(sugerirParaElHueco(contexto(base)));
  });
});

describe("sugerirParaElHueco — (M) la mini semana del bloque manda", () => {
  const de = (ctx: ContextoDelHueco, d: string) => sugerirParaElHueco(ctx).find((x) => x.disciplina === d)!.sugerencias;
  const tipo = (o: Partial<SesionTipo> & { id: string }): SesionTipo => ({
    dia: 2,
    orden: 0,
    disciplina: "carrera",
    tipo: "series",
    zonas: [],
    caracter: null,
    duracionS: null,
    nota: null,
    ...o,
  });
  const conZ7 = [...INDEX, ...escalera("car-z7", 3, 7, 14, 501, 3)];
  const FOTO = [
    { disciplina: "carrera", zona: "Z2", sesiones: 2 },
    { disciplina: "carrera", zona: "Z5", sesiones: 1 },
  ];

  it("su sesión del día va PRIMERA, con su zona, a su nivel, el peldaño de su semana y «mini semana»", () => {
    const s = de(contexto({ miniSemanaDelDia: [tipo({ id: "m1", zonas: ["Z5"], caracter: "especifico" })] }), "carrera");
    expect(s[0]!.regla).toBe("mini_semana");
    expect(s[0]!.zona).toBe("Z5");
    expect(s[0]!.nivel).toBe(4);
    expect(s[0]!.peldano?.total).toBe(6);
    expect(textos(s[0]!).slice(0, 2)).toEqual(["mini semana", "específico"]);
  });

  it("manda sobre el mapa; lo del mismo día de la semana pasada, si ya era su zona, sube y es ella", () => {
    const s = de(
      contexto({
        index: conZ7,
        anteriorMismoDia: [SERIES_DEL_MARTES],
        anteriorSemana: [SERIES_DEL_MARTES],
        mapaDelBloque: { carrera: { zonas: ["Z7"], sinCarga: false } },
        miniSemanaDelDia: [tipo({ id: "m1", zonas: ["Z5"] })],
      }),
      "carrera",
    );
    // Lo del martes pasado YA era esa zona: ESO es su sesión de la mini semana
    // (sube, con su etiqueta) y no se propone otra al lado.
    expect(s[0]!.regla).toBe("semana_anterior");
    expect(s[0]!.zona).toBe("Z5");
    expect(textos(s[0]!)[0]).toBe("mini semana");
    expect(s.filter((x) => x.zona === "Z5" && x.regla === "mini_semana")).toHaveLength(0);
    expect(s.map((x) => x.regla)).toContain("mapa_del_bloque");
  });

  it("el mapa no repite la zona que la mini semana ya trae", () => {
    const s = de(
      contexto({
        index: conZ7,
        mapaDelBloque: { carrera: { zonas: ["Z5", "Z7"], sinCarga: false } },
        miniSemanaDelDia: [tipo({ id: "m1", zonas: ["Z5"] })],
      }),
      "carrera",
    );
    expect(s.filter((x) => x.zona === "Z5" && x.regla === "mapa_del_bloque")).toHaveLength(0);
    expect(s.filter((x) => x.regla === "mapa_del_bloque").map((x) => x.zona)).toEqual(["Z7"]);
  });

  it("sin zona escrita, `suave` entiende Z1; `series` sin zona usa la calidad de su semana pasada o la de por defecto", () => {
    const suave = de(contexto({ miniSemanaDelDia: [tipo({ id: "m1", tipo: "suave" })] }), "carrera");
    expect(suave[0]!.regla).toBe("mini_semana");
    expect(suave[0]!.zona).toBe("Z1");
    const jueves = sesion({ id: "a-jueves", fecha: "2026-10-08", disciplina: "carrera", workoutId: 203, zona: "Z5" });
    const series = de(contexto({ anteriorSemana: [jueves], miniSemanaDelDia: [tipo({ id: "m1" })] }), "carrera");
    expect(series[0]!.regla).toBe("mini_semana");
    expect(series[0]!.zona).toBe("Z5");
  });

  it("la `larga` es la escalera más larga de su biblioteca en su zona", () => {
    const larga = escalera("bici-larga", 2, 2, 14, 451, 3).map((r, i) => ({ ...r, objectiveId: 7, targetDurationS: 3 * 3600 + i * 900 }));
    const corta = escalera("bici-corta", 2, 2, 14, 461, 3).map((r) => ({ ...r, objectiveId: 8, targetDurationS: 3600 }));
    const s = de(
      contexto({
        index: [...INDEX, ...larga, ...corta],
        miniSemanaDelDia: [tipo({ id: "m1", disciplina: "ciclismo", tipo: "larga", zonas: ["Z2"] })],
      }),
      "ciclismo",
    );
    expect(s[0]!.regla).toBe("mini_semana");
    expect(s[0]!.workoutId).toBeGreaterThanOrEqual(451);
    expect(s[0]!.workoutId).toBeLessThanOrEqual(453);
    expect(textos(s[0]!)[0]).toBe("mini semana");
  });

  it("solo sugiere de las sesiones de ESA disciplina; el gimnasio no es de catálogo", () => {
    const ctx = contexto({
      miniSemanaDelDia: [tipo({ id: "m1", disciplina: "ciclismo", tipo: "suave" }), tipo({ id: "m2", disciplina: "gimnasio", tipo: "gym", orden: 1 })],
    });
    expect(de(ctx, "carrera").some((x) => x.regla === "mini_semana")).toBe(false);
    expect(de(ctx, "ciclismo")[0]!.regla).toBe("mini_semana");
    expect(de(ctx, "fuerza").some((x) => x.regla === "mini_semana")).toBe(false);
  });

  it("«sin carga» en el mapa: su sesión de calidad no se sugiere; la descarga topa la zona", () => {
    const sinCarga = de(
      contexto({
        mapaDelBloque: { carrera: { zonas: [], sinCarga: true } },
        miniSemanaDelDia: [tipo({ id: "m1", zonas: ["Z5"] })],
      }),
      "carrera",
    );
    expect(sinCarga.some((x) => x.regla === "mini_semana")).toBe(false);
    const descarga = de(
      contexto({
        semana: { ...contexto().semana, deload: true },
        miniSemanaDelDia: [tipo({ id: "m1", zonas: ["Z5"] })],
      }),
      "carrera",
    );
    expect(descarga.some((x) => x.regla === "mini_semana")).toBe(false);
  });

  it("EN ESE BLOQUE la semana tipo no se evalúa; sin mini semana, sí", () => {
    const semanaTipo = { carrera: { larga: false, calidad: true } };
    const base = { anteriorSemana: [SERIES_DEL_MARTES], rejilla: FOTO, semanaTipo };
    const conMini = de(contexto({ ...base, miniSemanaDelDia: [tipo({ id: "m1", tipo: "suave" })] }), "carrera");
    expect(conMini.some((x) => textos(x).includes("día de calidad"))).toBe(false);
    const sinMini = de(contexto({ ...base, miniSemanaDelDia: null }), "carrera");
    expect(sinMini.some((x) => textos(x).includes("día de calidad"))).toBe(true);
  });

  it("una mini semana propia con ese día VACÍO no cambia lo demás (y `null` es como hoy)", () => {
    const base = { anteriorMismoDia: [SERIES_DEL_MARTES], anteriorSemana: [SERIES_DEL_MARTES], rejilla: FOTO };
    expect(sugerirParaElHueco(contexto({ ...base, miniSemanaDelDia: null }))).toEqual(sugerirParaElHueco(contexto(base)));
    expect(sugerirParaElHueco(contexto({ ...base, miniSemanaDelDia: [] })).flatMap((d) => d.sugerencias)).toEqual(
      sugerirParaElHueco(contexto(base)).flatMap((d) => d.sugerencias),
    );
  });
});
