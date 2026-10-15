import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "./resolve-catalog-workout";
import {
  claveDeHistorial,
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
    expect(primera.porque).toBe("+1 peldaño sobre tu martes de la semana pasada (peldaño 2 → 3 de 6).");
  });

  it("al entrar en un bloque nuevo vuelve a su peldaño (reinicia, como duplicar)", () => {
    const ctx = contexto({ anteriorMismoDia: [SERIES_DEL_MARTES] });
    ctx.semana = { ...ctx.semana, weekInBlock: 1, pasosDesdeLaAnterior: 0, mismoBloqueQueLaAnterior: false };
    const primera = sugerirParaElHueco(ctx)[0]!.sugerencias[0]!;
    expect(primera.workoutId).toBe(202);
    expect(primera.porque).toMatch(/^Bloque nuevo/);
  });

  it("si lo que tenía es de otro nivel, lo dice y no lo cambia", () => {
    const ctx = contexto({
      anteriorMismoDia: [{ ...SERIES_DEL_MARTES, workoutId: 252 }],
    });
    const primera = sugerirParaElHueco(ctx)[0]!.sugerencias[0]!;
    expect(primera.nivel).toBe(3);
    expect(primera.porque).toContain("es de N3 y su nivel en carrera es N4; el salto de nivel lo decides tú");
  });

  it("la fuerza del mismo día se copia con la dosis de la semana del bloque", () => {
    const fuerza = sesion({ id: "f-martes", esFuerza: true, titulo: "3 x 8 (20) ~65% 1RM" });
    const r = sugerirParaElHueco(contexto({ anteriorMismoDia: [fuerza] }));
    expect(r[0]!.disciplina).toBe("fuerza");
    const f = r[0]!.sugerencias[0]!;
    expect(f.copiarDe).toBe("f-martes");
    expect(f.titulo).toMatch(/^Fuerza · /);
    expect(f.porque).toContain("semana 2 del bloque");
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
    expect(foto[0]!.porque).toMatch(/^Tu Foto pide 2 de Z2 en natación esta semana y llevas 1; semana 2 de 3 de carga en Base \(N4[^)]*\)\./);
  });

  it("sin Foto, las zonas de su semana pasada; en descarga nunca por encima del tope", () => {
    const pasada = [sesion({ id: "p1", disciplina: "ciclismo", workoutId: 401, zona: "Z2" })];
    const bici = sugerirParaElHueco(contexto({ anteriorSemana: pasada })).find((d) => d.disciplina === "ciclismo")!;
    expect(bici.sugerencias[0]!.porque).toMatch(/^Sin Foto esta semana: Z2 como en tu semana pasada de bici/);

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
    expect(n3!.porque).toContain("N3; su nivel es N4");
    expect(n3!.porque).not.toContain("a su nivel, N3");
  });
});

describe("sugerirParaElHueco — (d) el historial", () => {
  it("lo que descarta a menudo en esa fase va el último, nunca desaparece, y lo dice", () => {
    const historial = new Map([[claveDeHistorial("base", "natacion", "fam:nat-z2"), { puestas: 0, descartadas: 3 }]]);
    const ctx = contexto({ rejilla: [{ disciplina: "natacion", zona: "Z2", sesiones: 2 }], historial });
    const nat = sugerirParaElHueco(ctx).find((d) => d.disciplina === "natacion")!;
    const ultima = nat.sugerencias[nat.sugerencias.length - 1]!;
    expect(ultima.familia).toBe("fam:nat-z2");
    expect(ultima.porque).toContain("Lo descartas a menudo en Base (3 veces): va el último.");
  });

  it("lo que suele poner sube y lo dice", () => {
    const historial = new Map([[claveDeHistorial("base", "ciclismo", "fam:bici-z2b"), { puestas: 2, descartadas: 0 }]]);
    const ctx = contexto({ rejilla: [{ disciplina: "ciclismo", zona: "Z2", sesiones: 2 }], historial });
    const bici = sugerirParaElHueco(ctx).find((d) => d.disciplina === "ciclismo")!;
    expect(bici.sugerencias[0]!.familia).toBe("fam:bici-z2b");
    expect(bici.sugerencias[0]!.porque).toContain("Lo has puesto 2 veces en Base.");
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

  it("sin fuerza el día anterior, la fuerza dice por qué no hay", () => {
    const fuerza = sugerirParaElHueco(contexto()).find((d) => d.disciplina === "fuerza")!;
    expect(fuerza.sugerencias).toEqual([]);
    expect(fuerza.nota).toMatch(/^Sin fuerza el martes pasado/);
  });
});
