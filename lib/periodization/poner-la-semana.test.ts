import { describe, expect, it } from "vitest";

import { VISPERA_ACTIVACION_TOPE_MIN } from "./doctrina-dia-de-carrera";
import type { SesionTipo } from "./mini-semana";
import {
  ETIQUETA_DEL_MOTIVO,
  planDePonerLaSemana,
  resumenDePoner,
  type EntradaDePoner,
  type LineaDePoner,
} from "./poner-la-semana";
import type { CatalogBlockRow } from "./resolve-catalog-workout";
import { lesionSinCarrera } from "@/lib/athletes/lesiones/datos-de-prueba";
import type { DecisionPorLesion } from "@/lib/athletes/lesiones/por-lesion";

/**
 * «Poner la semana», lo puro: qué se escribiría en una semana del bloque. Se
 * prueba lo que importa del diseño (propuesta §5.2): el entreno sale de SU
 * biblioteca a SU nivel y el peldaño es el de la semana del bloque; NUNCA se
 * inventa uno (intención); y las guardas I2/I3 mandan sobre la mini semana.
 */

const NATACION = 1;
const CICLISMO = 2;
const CARRERA = 3;
const NIVEL_ID = 7; // n = 6
// Los rodajes y las largas de la biblioteca de prueba están en Z1: su zona por
// defecto desde el 21-oct-2026 (en Cejuela el rodaje es Z1; antes eran Z2).
const ZONA_ID: Record<string, number> = { "natacion|Z1": 11, "natacion|Z2": 12, "ciclismo|Z1": 21, "ciclismo|Z2": 22, "ciclismo|Z4": 24, "carrera|Z2": 32, "carrera|Z4": 34 };

/** Un peldaño de una escalera: `idBase + variationIndex`. */
function escalera(opts: {
  disciplineId: number;
  zoneId: number;
  zoneCode: string;
  idBase: number;
  familyId: string;
  n?: number;
  durS?: number | null;
  /** Otra escalera de la misma celda = otro objetivo (un nivel es UNA escalera). */
  objectiveId?: number;
}): CatalogBlockRow[] {
  return Array.from({ length: opts.n ?? 3 }, (_, i) => ({
    workoutId: opts.idBase + i + 1,
    disciplineId: opts.disciplineId,
    zoneId: opts.zoneId,
    zoneCode: opts.zoneCode,
    objectiveId: opts.objectiveId ?? 1,
    levelId: NIVEL_ID,
    estimatedTss: 50,
    targetDurationS: opts.durS ?? null,
    variationIndex: i + 1,
    familyId: opts.familyId,
    blockId: opts.idBase,
    source: "coach_authored",
  }));
}

const INDEX: CatalogBlockRow[] = [
  // bici Z1: dos escaleras; la de 3 h es la larga
  ...escalera({ disciplineId: CICLISMO, zoneId: 21, zoneCode: "Z1", idBase: 2000, familyId: "c1-corta", durS: 3600 }),
  ...escalera({ disciplineId: CICLISMO, zoneId: 21, zoneCode: "Z1", idBase: 2100, familyId: "c1-larga", durS: 10_800, objectiveId: 2 }),
  // bici Z4
  ...escalera({ disciplineId: CICLISMO, zoneId: 24, zoneCode: "Z4", idBase: 3100, familyId: "c4" }),
  // nado Z1
  ...escalera({ disciplineId: NATACION, zoneId: 11, zoneCode: "Z1", idBase: 4000, familyId: "n1" }),
  // carrera Z4 (hay); carrera Z1 y Z2 NO hay
  ...escalera({ disciplineId: CARRERA, zoneId: 34, zoneCode: "Z4", idBase: 5000, familyId: "r4" }),
];

const CATALOGO: EntradaDePoner["catalogo"] = {
  index: INDEX,
  disciplinaIdPorCodigo: new Map([
    ["natacion", NATACION],
    ["ciclismo", CICLISMO],
    ["carrera", CARRERA],
  ]),
  zonaIdPorCodigo: new Map(Object.entries(ZONA_ID)),
  nivelIdPorN: new Map([[6, NIVEL_ID]]),
  nivelNPorId: new Map([[NIVEL_ID, 6]]),
};

let n = 0;
const ses = (over: Partial<SesionTipo> & Pick<SesionTipo, "dia" | "disciplina" | "tipo">): SesionTipo => ({
  id: `s${++n}`,
  orden: 0,
  zonas: [],
  caracter: null,
  duracionS: null,
  nota: null,
  ...over,
});

/** Lunes 2026-11-02; hoy = domingo anterior, así que todo es futuro salvo que se diga. */
function entrada(sesiones: SesionTipo[], over: Partial<EntradaDePoner> = {}): EntradaDePoner {
  return {
    sesiones,
    weekStart: "2026-11-02",
    semana: { deload: false, phase: "base", loadWeeksInBlock: 3, weekInBlock: 1 },
    hoy: "2026-11-01",
    diasEntrenables: null,
    diasDePiscina: null,
    reserva: null,
    yaPuesto: [],
    catalogo: CATALOGO,
    niveles: { natacion: 6, ciclismo: 6, carrera: 6 },
    ...over,
  };
}

const una = (e: EntradaDePoner): LineaDePoner => planDePonerLaSemana(e)[0]!;

describe("el entreno sale de su biblioteca, a su nivel y en el peldaño de su semana", () => {
  it("semana 1 del bloque: el primer peldaño; semana 2: el siguiente (por SU orden)", () => {
    const s = ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] });
    const l1 = una(entrada([s]));
    expect(l1).toMatchObject({ estado: "poner", workoutId: 3101, peldano: 1, totalPeldanos: 3, zona: "Z4" });
    const l2 = una(entrada([s], { semana: { deload: false, phase: "base", loadWeeksInBlock: 3, weekInBlock: 2 } }));
    expect(l2).toMatchObject({ estado: "poner", workoutId: 3102, peldano: 2 });
    expect(l2.escalera).toEqual([3101, 3102, 3103]);
  });

  it("«Repite» (22-oct-2026): la semana 3 toma el peldaño de la 2, y la 1 se queda en el primero", () => {
    const s = ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] });
    const semana = (weekInBlock: number) => ({ deload: false, phase: "base" as const, loadWeeksInBlock: 3, weekInBlock });
    expect(una(entrada([s], { semana: semana(3), repetir: true })).workoutId).toBe(una(entrada([s], { semana: semana(2) })).workoutId);
    expect(una(entrada([s], { semana: semana(3) })).workoutId).toBe(3103);
    expect(una(entrada([s], { semana: semana(1), repetir: true })).workoutId).toBe(3101);
    // La descarga baja igual con «Repite».
    const dcg = { deload: true, phase: "base" as const, loadWeeksInBlock: 3, weekInBlock: 4 };
    expect(una(entrada([s], { semana: dcg, repetir: true })).workoutId).toBe(una(entrada([s], { semana: dcg })).workoutId);
  });

  it("el mesociclo pone desde dónde empieza (23-oct-2026): en un específico la semana 1 no es el primero", () => {
    const s = ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] });
    const l = una(entrada([s], { semana: { deload: false, phase: "build", loadWeeksInBlock: 3, weekInBlock: 1 } }));
    expect(l.workoutId).toBe(3102);
  });

  it("en la semana de descarga el peldaño baja uno", () => {
    const s = ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] });
    const dcg = una(entrada([s], { semana: { deload: true, phase: "base", loadWeeksInBlock: 3, weekInBlock: 3 } }));
    expect(dcg.peldano).toBeLessThan(3);
  });

  it("la larga toma la escalera más larga de sus zonas (Z1 por defecto)", () => {
    const l = una(entrada([ses({ dia: 7, disciplina: "ciclismo", tipo: "larga" })]));
    expect(l.estado).toBe("poner");
    expect(l.workoutId).toBe(2101);
    expect(l.zona).toBe("Z1");
  });

  it("lo que elige él en la tabla manda, si es de SU escalera; si no, se ignora", () => {
    const s = ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] });
    expect(una(entrada([s], { elecciones: new Map([[s.id, 3103]]) })).workoutId).toBe(3103);
    expect(una(entrada([s], { elecciones: new Map([[s.id, 4001]]) })).workoutId).toBe(3101);
  });

  it("es determinista: mismos datos, mismas líneas", () => {
    const sesiones = [
      ses({ dia: 1, disciplina: "natacion", tipo: "suave" }),
      ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] }),
      ses({ dia: 3, disciplina: "carrera", tipo: "series", zonas: ["Z4"] }),
    ];
    expect(planDePonerLaSemana(entrada(sesiones))).toEqual(planDePonerLaSemana(entrada(sesiones)));
  });

  it("sigue el orden de la mini semana (día y orden), no el de la lista", () => {
    const a = ses({ dia: 5, disciplina: "natacion", tipo: "suave" });
    const b = ses({ dia: 1, disciplina: "natacion", tipo: "suave" });
    expect(planDePonerLaSemana(entrada([a, b])).map((l) => l.sesionId)).toEqual([b.id, a.id]);
  });
});

describe("I5 — nunca se inventa un entreno", () => {
  it("sin entreno suyo en esa celda: intención con su título, sin workout", () => {
    const l = una(entrada([ses({ dia: 3, disciplina: "carrera", tipo: "suave" })]));
    expect(l).toMatchObject({ estado: "intencion", motivo: "sin_entreno", workoutId: null, texto: "Carrera · suave" });
  });

  it("una series sin zona puesta no tiene celda que buscar: intención", () => {
    const l = una(entrada([ses({ dia: 2, disciplina: "ciclismo", tipo: "series" })]));
    expect(l).toMatchObject({ estado: "intencion", motivo: "sin_zona", workoutId: null });
  });

  it("con varias zonas prueba cada una en su orden", () => {
    const l = una(entrada([ses({ dia: 3, disciplina: "carrera", tipo: "series", zonas: ["Z2", "Z4"] })]));
    expect(l).toMatchObject({ estado: "poner", zona: "Z4" });
  });
});

describe("multi-zona: el orden y el reparto del motor", () => {
  const catalogoCon = (filas: CatalogBlockRow[]): EntradaDePoner["catalogo"] => ({
    ...CATALOGO,
    index: filas,
    zonaIdPorCodigo: new Map([...Object.entries(ZONA_ID), ["carrera|Z6", 36]]),
  });
  const z6 = escalera({ disciplineId: CARRERA, zoneId: 36, zoneCode: "Z6", idBase: 6000, familyId: "r6" });
  const z4a = escalera({ disciplineId: CARRERA, zoneId: 34, zoneCode: "Z4", idBase: 5000, familyId: "r4" });
  const z4b = escalera({ disciplineId: CARRERA, zoneId: 34, zoneCode: "Z4", idBase: 5100, familyId: "r4b", objectiveId: 2 });

  it("Z4+Z6 sin entreno en Z4 toma el de Z6", () => {
    const cat = catalogoCon(z6);
    const l = una(entrada([ses({ dia: 3, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] })], { catalogo: cat }));
    expect(l).toMatchObject({ estado: "poner", zona: "Z6" });
  });

  it("Z4+Z6 sin entreno en ninguna: intención, nunca se inventa", () => {
    const cat = catalogoCon([]);
    const l = una(entrada([ses({ dia: 3, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] })], { catalogo: cat }));
    expect(l).toMatchObject({ estado: "intencion", motivo: "sin_entreno", workoutId: null });
  });

  it("dos Z4+Z6 de la misma disciplina se reparten como el motor: una en Z4 y otra en Z6", () => {
    const cat = catalogoCon([...z4a, ...z4b, ...z6]);
    const ls = planDePonerLaSemana(
      entrada(
        [
          ses({ dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] }),
          ses({ dia: 4, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] }),
        ],
        { catalogo: cat },
      ),
    );
    expect(ls.map((l) => l.zona)).toEqual(["Z4", "Z6"]);
  });

  it("la de una sola zona se queda su celda y la multi-zona va a la otra", () => {
    const cat = catalogoCon([...z4a, ...z4b, ...z6]);
    const ls = planDePonerLaSemana(
      entrada(
        [
          ses({ dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] }),
          ses({ dia: 4, disciplina: "carrera", tipo: "series", zonas: ["Z4"] }),
        ],
        { catalogo: cat },
      ),
    );
    expect(ls.map((l) => l.zona)).toEqual(["Z6", "Z4"]);
  });
});

describe("I2 — nunca en lo vivido ni encima de lo suyo", () => {
  it("una semana que ya pasó entera no se toca", () => {
    const l = una(entrada([ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] })], { hoy: "2026-11-16" }));
    expect(l).toMatchObject({ estado: "omitida", motivo: "vivida" });
  });

  it("en la semana en curso, los días de antes de hoy no; hoy y los siguientes sí", () => {
    const sesiones = [
      ses({ dia: 1, disciplina: "natacion", tipo: "suave" }),
      ses({ dia: 3, disciplina: "natacion", tipo: "suave" }),
      ses({ dia: 4, disciplina: "natacion", tipo: "suave" }),
    ];
    const ls = planDePonerLaSemana(entrada(sesiones, { hoy: "2026-11-04" }));
    expect(ls.map((l) => l.motivo ?? l.estado)).toEqual(["vivida", "poner", "poner"]);
  });

  it("un día con una sesión de esa disciplina se salta; otra disciplina no", () => {
    const sesiones = [ses({ dia: 2, disciplina: "natacion", tipo: "suave" }), ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] })];
    const ls = planDePonerLaSemana(entrada(sesiones, { yaPuesto: [{ dia: 2, disciplina: "natacion" }] }));
    expect(ls[0]).toMatchObject({ estado: "omitida", motivo: "ya_hay" });
    expect(ls[1]!.estado).toBe("poner");
  });

  it("repetirlo sobre lo ya puesto no duplica: todo sale 'ya hay'", () => {
    const sesiones = [ses({ dia: 2, disciplina: "natacion", tipo: "suave" }), ses({ dia: 4, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] })];
    const primera = planDePonerLaSemana(entrada(sesiones));
    const yaPuesto = primera.filter((l) => l.estado === "poner").map((l) => ({ dia: l.dia, disciplina: l.disciplina }));
    const segunda = planDePonerLaSemana(entrada(sesiones, { yaPuesto }));
    expect(segunda.every((l) => l.estado === "omitida" && l.motivo === "ya_hay")).toBe(true);
  });
});

describe("I3 — mandan los días, la piscina y las carreras", () => {
  it("un día en que no entrena no se pone", () => {
    const l = una(entrada([ses({ dia: 6, disciplina: "natacion", tipo: "suave" })], { diasEntrenables: [1, 2, 3, 4, 5] }));
    expect(l).toMatchObject({ estado: "omitida", motivo: "no_entrena" });
  });

  it("el nado solo va los días con piscina; la bici no lo nota", () => {
    const sesiones = [ses({ dia: 2, disciplina: "natacion", tipo: "suave" }), ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] })];
    const ls = planDePonerLaSemana(entrada(sesiones, { diasDePiscina: [1, 3] }));
    expect(ls[0]).toMatchObject({ estado: "omitida", motivo: "sin_piscina" });
    expect(ls[1]!.estado).toBe("poner");
  });

  it("el día de la carrera no se entrena", () => {
    const l = una(entrada([ses({ dia: 7, disciplina: "carrera", tipo: "series", zonas: ["Z4"] })], { reserva: { diasReservados: [7], diasBlindados: [], diasSoloSuaves: [] } }));
    expect(l).toMatchObject({ estado: "omitida", motivo: "dia_de_carrera" });
  });

  it("la víspera: solo UNA activación suave y corta; series y larga no", () => {
    const reserva = { diasReservados: [], diasBlindados: [6], diasSoloSuaves: [] };
    const sesiones = [
      ses({ dia: 6, orden: 0, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] }),
      ses({ dia: 6, orden: 1, disciplina: "ciclismo", tipo: "larga" }),
      ses({ dia: 6, orden: 2, disciplina: "natacion", tipo: "suave", duracionS: 3600 }),
      ses({ dia: 6, orden: 3, disciplina: "carrera", tipo: "suave", zonas: ["Z2"] }),
    ];
    const ls = planDePonerLaSemana(entrada(sesiones, { reserva }));
    expect(ls.map((l) => l.motivo ?? l.estado)).toEqual(["vispera", "vispera", "poner", "vispera"]);
    // la activación se recorta al tope de doctrina
    expect(ls[2]!.duracionS).toBe(VISPERA_ACTIVACION_TOPE_MIN * 60);
  });

  it("la transición suave: nada por encima de Z2 (series fuera, suave dentro)", () => {
    const reserva = { diasReservados: [], diasBlindados: [], diasSoloSuaves: [3] };
    const sesiones = [
      ses({ dia: 3, orden: 0, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] }),
      ses({ dia: 3, orden: 1, disciplina: "natacion", tipo: "suave" }),
    ];
    const ls = planDePonerLaSemana(entrada(sesiones, { reserva }));
    expect(ls[0]).toMatchObject({ estado: "omitida", motivo: "transicion" });
    expect(ls[1]!.estado).toBe("poner");
  });
});

describe("el gimnasio y las duraciones", () => {
  it("el gimnasio no se pone aquí: lo siembra la fuerza", () => {
    const l = una(entrada([ses({ dia: 2, disciplina: "gimnasio", tipo: "gym" })]));
    expect(l).toMatchObject({ estado: "omitida", motivo: "gimnasio", workoutId: null });
  });

  it("la duración de la sesión viaja; sin ella, null (la del entreno)", () => {
    const a = ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"], duracionS: 5400 });
    const b = ses({ dia: 4, disciplina: "natacion", tipo: "suave" });
    const [la, lb] = planDePonerLaSemana(entrada([a, b]));
    expect(la!.duracionS).toBe(5400);
    expect(lb!.duracionS).toBeNull();
  });

  it("el enganche de las horas (duracionDe) manda sobre la de la sesión", () => {
    const a = ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"], duracionS: 5400 });
    const l = una(entrada([a], { duracionDe: () => 3600 }));
    expect(l.duracionS).toBe(3600);
  });
});

describe("el resumen", () => {
  it("cuenta lo que se pone, las intenciones y las omitidas por motivo", () => {
    const sesiones = [
      ses({ dia: 1, disciplina: "natacion", tipo: "suave" }),
      ses({ dia: 2, disciplina: "carrera", tipo: "suave" }),
      ses({ dia: 6, disciplina: "natacion", tipo: "suave" }),
      ses({ dia: 3, disciplina: "gimnasio", tipo: "gym" }),
    ];
    const r = resumenDePoner(planDePonerLaSemana(entrada(sesiones, { diasEntrenables: [1, 2, 3, 4, 5] })));
    expect(r).toEqual({ poner: 1, intencion: 1, omitidas: 2, porMotivo: { no_entrena: 1, gimnasio: 1 }, porLesion: 0, porLesionPorDecidir: 0, porLesionQuitadas: 0 });
  });

  it("todo motivo tiene su etiqueta corta", () => {
    for (const m of ["vivida", "no_entrena", "sin_piscina", "dia_de_carrera", "vispera", "transicion", "ya_hay", "gimnasio", "sin_zona", "sin_entreno"] as const) {
      expect(ETIQUETA_DEL_MOTIVO[m]).toBeTruthy();
    }
  });
});

describe("por lesión (gestión de lesiones L3): DESPUÉS de elegir el peldaño", () => {
  const sinCarrera = (objetivo: "mantener_forma" | null = "mantener_forma") =>
    lesionSinCarrera({ objetivo_gestion: objetivo, started_on: "2026-10-20" }, { inicio_previsto: "2026-10-20", inicio_real: "2026-10-20" });
  const lesion = (objetivo: "mantener_forma" | null = "mantener_forma", decisiones?: Map<string, DecisionPorLesion>) => ({
    lesiones: [sinCarrera(objetivo)],
    diasDePiscina: null,
    catalogo: {
      index: INDEX,
      levelIdByN: new Map([[6, NIVEL_ID]]),
      discCodigoPorId: new Map([
        [NATACION, "natacion"],
        [CICLISMO, "ciclismo"],
        [CARRERA, "carrera"],
      ]),
      niveles: { natacion: 6, ciclismo: 6, carrera: 6 },
      nivelPorDefecto: 6,
    },
    hoy: "2026-11-01",
    ...(decisiones ? { decisiones } : {}),
  });
  const series = () => ses({ dia: 3, disciplina: "carrera", tipo: "series", zonas: ["Z4"] });

  it("el peldaño es el de siempre y lo adaptado es otro entreno suyo, aceptado con plan de gestión", () => {
    const s = series();
    const sin = una(entrada([s]));
    const l = una(entrada([s], { lesion: lesion() }));
    expect(l.workoutId).toBe(sin.workoutId);
    expect(l.peldano).toBe(sin.peldano);
    expect(l.porLesion?.resultado).toMatchObject({ tipo: "poner", accion: "sustituir", disciplina: "ciclismo", zona: "Z4" });
    expect(l.porLesion?.resultado && l.porLesion.resultado.tipo === "poner" ? l.porLesion.resultado.workoutId : null).toBe(3101);
    expect(resumenDePoner([l])).toMatchObject({ poner: 1, porLesion: 1, porLesionPorDecidir: 0, porLesionQuitadas: 0 });
  });

  it("sin plan de gestión queda por decidir (no se escribe) y lo que él decide manda", () => {
    const s = series();
    const l = una(entrada([s], { lesion: lesion(null) }));
    expect(l.porLesion?.resultado).toBeNull();
    expect(resumenDePoner([l]).porLesionPorDecidir).toBe(1);
    const q = una(entrada([s], { lesion: lesion(null, new Map([[s.id, { tipo: "quitar" }]])) }));
    expect(q.porLesion?.resultado).toEqual({ tipo: "quitar", accion: "quitar" });
    expect(resumenDePoner([q]).porLesionQuitadas).toBe(1);
  });

  it("lo que la lesión no toca no lleva nada", () => {
    const l = una(entrada([ses({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] })], { lesion: lesion() }));
    expect(l.porLesion).toBeUndefined();
  });
});
