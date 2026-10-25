import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import {
  eleccionesSiguenEnSuEscalera,
  filaDeHuecoNuevo,
  lineasDelDestino,
  planDeDuplicarHuecos,
  progresionPorOrdenDelGrupo,
  semanasSiguientes,
  type SemanaDelPlanDelGrupo,
} from "./duplicar-huecos";
import type { HuecoDelGrupo } from "./hueco";

/**
 * «Duplicar semana» del plan del grupo, la regla pura: los huecos tal cual a
 * las semanas siguientes; nada en lo que ya pasó; nada sobre lo tuyo sin la
 * segunda confirmación; y la progresión solo por su enchufe.
 */

const S = (id: string, weekStart: string): SemanaDelPlanDelGrupo => ({ id, weekStart, microcycleType: null });
const ORIGEN = S("s1", "2026-10-19");
const S2 = S("s2", "2026-10-26");
const S3 = S("s3", "2026-11-02");
const S4 = S("s4", "2026-11-09");

function hueco(over: Partial<HuecoDelGrupo> = {}): HuecoDelGrupo {
  return {
    id: "h1",
    microcycleId: ORIGEN.id,
    weekStart: ORIGEN.weekStart,
    dia: 2,
    orden: 0,
    hora: "07:00:00",
    disciplina: "carrera",
    zona: "Z4",
    familyId: "fam",
    peldano: 3,
    workoutId: 501,
    nivelRef: 5,
    titulo: null,
    fijado: false,
    notas: "en pista",
    revision: 4,
    borrado: false,
    carreraId: "carrera-1",
    ...over,
  };
}

const HOY_ANTES = "2026-10-01";

describe("semanasSiguientes", () => {
  it("las N semanas que siguen a la de origen, por lunes, y no más de las que hay", () => {
    const todas = [S3, ORIGEN, S4, S2];
    expect(semanasSiguientes(todas, "s1", 2).map((s) => s.id)).toEqual(["s2", "s3"]);
    expect(semanasSiguientes(todas, "s3", 5).map((s) => s.id)).toEqual(["s4"]);
    expect(semanasSiguientes(todas, "nada", 2)).toEqual([]);
    expect(semanasSiguientes(todas, "s1", 0)).toEqual([]);
  });
});

describe("planDeDuplicarHuecos", () => {
  it("copia el hueco ENTERO, tal cual, a cada semana vacía (mismo peldaño)", () => {
    const origen = [hueco({ duracionPedidaS: 5400 }), hueco({ id: "h2", dia: 2, orden: 1, disciplina: "gimnasio", workoutId: null, familyId: null, peldano: null, nivelRef: null, titulo: "Fuerza A", fijado: true, carreraId: null })];
    const plan = planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: origen,
      destinos: [S2, S3],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
    });
    expect(plan.crea).toBe(4);
    expect(plan.quita).toBe(0);
    expect(plan.destinos.map((d) => d.estado)).toEqual(["copiar", "copiar"]);
    expect(plan.destinos[0]!.nuevos[0]).toEqual({
      origenId: "h1",
      microcycleId: "s2",
      dia: 2,
      orden: 0,
      hora: "07:00:00",
      disciplina: "carrera",
      zona: "Z4",
      familyId: "fam",
      peldano: 3,
      workoutId: 501,
      nivelRef: 5,
      titulo: null,
      fijado: false,
      notas: "en pista",
      carreraId: "carrera-1",
      // La duración que pidió («Pide un entreno») viaja con la copia.
      duracionPedidaS: 5400,
      // La distancia que pidió, igual (aquí, ninguna).
      distanciaPedidaM: null,
      // Y el marco que editó en «lo que se copia» (aquí, ninguno).
      marcoEditado: null,
      // Y su tipo de sesión (aquí, ninguno).
      tipoSesion: null,
      // Sin «Progresar» no se pregunta a la política.
      motivo: null,
    });
    // El orden del día se conserva (días dobles).
    expect(plan.destinos[1]!.nuevos.map((h) => [h.origenId, h.orden])).toEqual([
      ["h1", 0],
      ["h2", 1],
    ]);
  });

  it("una semana con huecos tuyos NO se toca sin la segunda confirmación", () => {
    const suyo = hueco({ id: "ya", microcycleId: "s2", weekStart: S2.weekStart, dia: 5 });
    const plan = planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: [hueco()],
      destinos: [S2, S3],
      existentes: new Map([["s2", [suyo]]]),
      hoy: HOY_ANTES,
      sustituir: false,
    });
    expect(plan.destinos[0]).toMatchObject({ estado: "ocupada", quitables: 1, nuevos: [], aQuitar: [] });
    expect(plan.destinos[1]!.estado).toBe("copiar");
    expect(plan.ocupadas).toBe(1);
    expect(plan.quita).toBe(0);
  });

  it("con la confirmación, sustituye: quita los suyos y entran las copias", () => {
    const suyo = hueco({ id: "ya", microcycleId: "s2", weekStart: S2.weekStart, dia: 5 });
    const plan = planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: [hueco()],
      destinos: [S2],
      existentes: new Map([["s2", [suyo]]]),
      hoy: HOY_ANTES,
      sustituir: true,
    });
    expect(plan.destinos[0]).toMatchObject({ estado: "sustituir", aQuitar: ["ya"] });
    expect(plan.destinos[0]!.nuevos).toHaveLength(1);
    expect(plan.quita).toBe(1);
  });

  it("lo que ya pasó no se toca: la semana vivida entera, y los días pasados de la semana en curso", () => {
    // Hoy es el jueves 29-oct: S2 (26-oct) está en curso; ORIGEN ya pasó.
    const hoy = "2026-10-29";
    const pasadoEnS2 = hueco({ id: "lunes-s2", microcycleId: "s2", weekStart: S2.weekStart, dia: 1 });
    const futuroEnS2 = hueco({ id: "sabado-s2", microcycleId: "s2", weekStart: S2.weekStart, dia: 6 });
    const plan = planDeDuplicarHuecos({
      origen: S("s0", "2026-10-12"),
      huecosDelOrigen: [hueco({ dia: 2 }), hueco({ id: "h2", dia: 5 }), hueco({ id: "h3", dia: 7 })],
      destinos: [ORIGEN, S2],
      existentes: new Map([["s2", [pasadoEnS2, futuroEnS2]]]),
      hoy,
      sustituir: true,
    });
    const [vivida, enCurso] = plan.destinos;
    expect(vivida).toMatchObject({ estado: "pasada", nuevos: [], aQuitar: [] });
    // Martes 27 ya pasó: no entra; viernes 30 y domingo 1 sí.
    expect(enCurso!.nuevos.map((h) => h.dia)).toEqual([5, 7]);
    expect(enCurso!.saltadosPorPasados).toBe(1);
    // Solo se quita lo de hoy en adelante: el lunes ya pasó y se queda.
    expect(enCurso!.aQuitar).toEqual(["sabado-s2"]);
  });

  it("los huecos borrados del origen no se copian", () => {
    const plan = planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: [hueco(), hueco({ id: "muerto", borrado: true })],
      destinos: [S2],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
    });
    expect(plan.destinos[0]!.nuevos.map((h) => h.origenId)).toEqual(["h1"]);
  });

  describe("el enchufe de la progresión (`elegirPeldano`)", () => {
    const base = {
      origen: ORIGEN,
      destinos: [S2, S3],
      existentes: new Map<string, HuecoDelGrupo[]>(),
      hoy: HOY_ANTES,
      sustituir: false,
    };

    it("sin política: el mismo peldaño y el mismo entreno", () => {
      const plan = planDeDuplicarHuecos({ ...base, huecosDelOrigen: [hueco()] });
      expect(plan.destinos.map((d) => [d.nuevos[0]!.peldano, d.nuevos[0]!.workoutId])).toEqual([
        [3, 501],
        [3, 501],
      ]);
    });

    it("con política: el peldaño elegido y el entreno de referencia de ese peldaño, semana a semana", () => {
      const vistos: Array<[string, number]> = [];
      const plan = planDeDuplicarHuecos({
        ...base,
        huecosDelOrigen: [hueco()],
        elegirPeldano: (h, semana) => {
          vistos.push([semana.id, semana.pasos]);
          return (h.peldano ?? 1) + semana.pasos;
        },
        referenciaEnPeldano: (_h, p) => 500 + p,
      });
      expect(vistos).toEqual([
        ["s2", 1],
        ["s3", 2],
      ]);
      expect(plan.destinos.map((d) => [d.nuevos[0]!.peldano, d.nuevos[0]!.workoutId, d.progresados])).toEqual([
        [4, 504, 1],
        [5, 505, 1],
      ]);
    });

    it("no se pregunta por huecos fijados ni sin escalera; y si la escalera no tiene ese peldaño, se queda el de origen", () => {
      let preguntas = 0;
      const plan = planDeDuplicarHuecos({
        ...base,
        destinos: [S2],
        huecosDelOrigen: [
          hueco({ id: "fijado", fijado: true }),
          hueco({ id: "libre", familyId: null, peldano: null, workoutId: null, titulo: "Test" }),
          hueco({ id: "corta" }),
        ],
        elegirPeldano: () => {
          preguntas += 1;
          return 9;
        },
        referenciaEnPeldano: () => null,
      });
      expect(preguntas).toBe(1);
      expect(plan.destinos[0]!.nuevos.find((h) => h.origenId === "corta")).toMatchObject({ peldano: 3, workoutId: 501 });
      expect(plan.destinos[0]!.progresados).toBe(0);
    });
  });
});

describe("lo individual no se pisa: un hueco con cambios individuales no se sustituye", () => {
  // En S2 el martes de carrera lo tienen cambiado a mano 2 atletas; el viernes no.
  const conCambios = hueco({ id: "cambiado", microcycleId: "s2", weekStart: S2.weekStart, dia: 2, disciplina: "carrera" });
  const sinCambios = hueco({ id: "limpio", microcycleId: "s2", weekStart: S2.weekStart, dia: 5, disciplina: "ciclismo" });
  const origen = [
    hueco({ id: "o-mar-carrera", dia: 2, disciplina: "carrera" }),
    hueco({ id: "o-mar-gym", dia: 2, orden: 1, disciplina: "gimnasio", workoutId: null, familyId: null, peldano: null, titulo: "Fuerza A", fijado: true }),
    hueco({ id: "o-vie", dia: 5, disciplina: "ciclismo" }),
  ];
  const plan = (sustituir: boolean) =>
    planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: origen,
      destinos: [S2],
      existentes: new Map([["s2", [conCambios, sinCambios]]]),
      hoy: HOY_ANTES,
      sustituir,
      cambios: new Map([["cambiado", 2]]),
    });

  it("se queda con sus cambios, la copia de su día y su disciplina no entra, y el resto sí", () => {
    const d = plan(true).destinos[0]!;
    expect(d).toMatchObject({ estado: "sustituir", aQuitar: ["limpio"], conservados: ["cambiado"], cambiosIndividuales: 2, chocan: 1, quitables: 1 });
    // El gimnasio del martes (otra disciplina) y el viernes sí entran.
    expect(d.nuevos.map((h) => h.origenId)).toEqual(["o-mar-gym", "o-vie"]);
  });

  it("la vista previa cuenta los cambios individuales también antes de confirmar", () => {
    const p = plan(false);
    expect(p.destinos[0]).toMatchObject({ estado: "ocupada", quitables: 1, cambiosIndividuales: 2, aQuitar: [] });
    expect(p.cambiosIndividuales).toBe(2);
  });
});

describe("«Sustituir N» cuenta solo lo que se puede quitar", () => {
  it("en la semana en curso, lo de días ya pasados ni se quita ni ocupa", () => {
    // Jueves 29-oct: S2 en curso. Solo tiene un hueco el lunes (pasado).
    const plan = planDeDuplicarHuecos({
      origen: S("s0", "2026-10-12"),
      huecosDelOrigen: [hueco({ dia: 6 })],
      destinos: [S2],
      existentes: new Map([["s2", [hueco({ id: "lunes", microcycleId: "s2", weekStart: S2.weekStart, dia: 1 })]]]),
      hoy: "2026-10-29",
      sustituir: false,
    });
    expect(plan.destinos[0]).toMatchObject({ estado: "copiar", quitables: 0, aQuitar: [] });
    expect(plan.destinos[0]!.nuevos).toHaveLength(1);
    expect(plan.ocupadas).toBe(0);
  });
});

describe("«Progresar» en el grupo: la política del entrenador sobre la escalera del hueco", () => {
  // Su escalera de N5: 6 peldaños, ids 701..706 = p1..p6, todos suyos menos el p5.
  const NIVEL_5 = 55;
  const indice: CatalogBlockRow[] = [1, 2, 3, 4, 5, 6].map((n) => ({
    workoutId: 700 + n,
    disciplineId: 3,
    zoneId: 4,
    zoneCode: "Z4",
    objectiveId: 1,
    levelId: NIVEL_5,
    estimatedTss: 50,
    variationIndex: n,
    familyId: "fam",
    blockId: 70,
    source: n === 5 ? "machine_generated" : "coach_authored",
  }));
  // Un 3+1: origen y dos semanas de carga, y la descarga, en el mismo bloque.
  const SEMANAS: SemanaDelPlanDelGrupo[] = [
    { id: "s1", weekStart: "2026-10-19", microcycleType: "CARGA", mesocycleId: "M1", descarga: false },
    { id: "s2", weekStart: "2026-10-26", microcycleType: "CARGA", mesocycleId: "M1", descarga: false },
    { id: "s3", weekStart: "2026-11-02", microcycleType: "CARGA", mesocycleId: "M1", descarga: false },
    { id: "s4", weekStart: "2026-11-09", microcycleType: "REC", mesocycleId: "M1", descarga: true },
  ];
  const politica = progresionPorOrdenDelGrupo({ index: indice, levelIdByN: new Map([[5, NIVEL_5]]), semanas: SEMANAS, origen: SEMANAS[0]! });
  const duplicar = (huecos: HuecoDelGrupo[]) =>
    planDeDuplicarHuecos({
      origen: SEMANAS[0]!,
      huecosDelOrigen: huecos,
      destinos: SEMANAS.slice(1),
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      ...politica,
    });

  it("un 3+1 desde el peldaño p: p+1, p+2 y la descarga a p−1; el fijado no se mueve", () => {
    const plan = duplicar([
      hueco({ id: "series", familyId: "fam", peldano: 2, workoutId: 702, nivelRef: 5 }),
      hueco({ id: "test", dia: 4, familyId: "fam", peldano: 2, workoutId: 702, nivelRef: 5, fijado: true }),
    ]);
    const de = (id: string) => plan.destinos.map((d) => d.nuevos.find((h) => h.origenId === id)!);
    expect(de("series").map((h) => [h.peldano, h.workoutId])).toEqual([
      [3, 703],
      [4, 704],
      [1, 701],
    ]);
    expect(de("test").map((h) => [h.peldano, h.workoutId])).toEqual([
      [2, 702],
      [2, 702],
      [2, 702],
    ]);
    expect(plan.destinos.map((d) => d.progresados)).toEqual([1, 1, 1]);
    expect(plan.destinos.map((d) => d.descarga)).toEqual([false, false, true]);
  });

  it("solo por SUS peldaños: desde el p4 salta el p5 de máquina (p6) y la descarga es su p3", () => {
    const plan = duplicar([hueco({ id: "series", familyId: "fam", peldano: 4, workoutId: 704, nivelRef: 5 })]);
    expect(plan.destinos.map((d) => d.nuevos[0]!.peldano)).toEqual([6, 6, 3]);
  });

  describe("lo que eliges en la tabla (el selector de cada semana × hueco)", () => {
    const eleccionesDe = (xs: Array<[string, string, number]>) => {
      const m = new Map<string, Map<string, number>>();
      for (const [semana, origen, workoutId] of xs) m.set(semana, new Map([...(m.get(semana) ?? []), [origen, workoutId]]));
      return m;
    };
    const conElecciones = (huecos: HuecoDelGrupo[], xs: Array<[string, string, number]>) =>
      planDeDuplicarHuecos({
        origen: SEMANAS[0]!,
        huecosDelOrigen: huecos,
        destinos: SEMANAS.slice(1),
        existentes: new Map(),
        hoy: HOY_ANTES,
        sustituir: false,
        ...progresionPorOrdenDelGrupo({
          index: indice,
          levelIdByN: new Map([[5, NIVEL_5]]),
          semanas: SEMANAS,
          origen: SEMANAS[0]!,
          elecciones: eleccionesDe(xs),
        }),
      });
    const series = () => hueco({ id: "series", familyId: "fam", peldano: 2, workoutId: 702, nivelRef: 5 });
    const test = () => hueco({ id: "test", dia: 4, familyId: "fam", peldano: 2, workoutId: 702, nivelRef: 5, fijado: true });

    it("manda en su semana (también un peldaño de máquina, elegido a mano); la carga siguiente sigue desde ahí y la descarga baja uno de SU base", () => {
      const plan = conElecciones([series()], [["s2", "series", 705]]);
      expect(plan.destinos.map((d) => [d.nuevos[0]!.peldano, d.nuevos[0]!.workoutId, d.nuevos[0]!.motivo])).toEqual([
        [5, 705, "elegido"],
        [6, 706, "sube"],
        [1, 701, "descarga"],
      ]);
    });

    it("un hueco fijado nunca se elige: la elección que le llegue se ignora y su tabla no lleva selector", () => {
      const plan = conElecciones([test()], [["s2", "test", 705]]);
      expect(plan.destinos.map((d) => [d.nuevos[0]!.peldano, d.nuevos[0]!.workoutId, d.nuevos[0]!.motivo])).toEqual([
        [2, 702, null],
        [2, 702, null],
        [2, 702, null],
      ]);
      const [linea] = lineasDelDestino(plan.destinos[0]!, () => "b:70", new Map([[702, "6x400 Z4"]]));
      expect(linea).toMatchObject({ sourceId: "test", escalera: null, motivo: "fijado", workoutId: 702, titulo: "6x400 Z4" });
    });

    it("la huella cubre lo que eliges: elegir el mismo peldaño que pone la regla también la cambia", () => {
      const sinElegir = conElecciones([series()], []);
      const mismoQueLaRegla = conElecciones([series()], [["s2", "series", 703]]);
      expect(mismoQueLaRegla.destinos[0]!.nuevos[0]).toMatchObject({ peldano: 3, workoutId: 703, motivo: "elegido" });
      expect(sinElegir.destinos[0]!.nuevos[0]).toMatchObject({ peldano: 3, workoutId: 703, motivo: "sube" });
      expect(mismoQueLaRegla.huella).not.toBe(sinElegir.huella);
      expect(conElecciones([series()], [["s2", "series", 703]]).huella).toBe(mismoQueLaRegla.huella);
    });

    it("una elección que no es de su escalera la ignora la regla y la escritura la rechaza", () => {
      const ajena = conElecciones([series()], [["s2", "series", 999]]);
      expect(ajena.huella).toBe(conElecciones([series()], []).huella);
      const { escaleraDelHueco } = progresionPorOrdenDelGrupo({ index: indice, levelIdByN: new Map([[5, NIVEL_5]]), semanas: SEMANAS, origen: SEMANAS[0]! });
      expect(eleccionesSiguenEnSuEscalera(eleccionesDe([["s2", "series", 705]]), [series(), test()], escaleraDelHueco)).toBe(true);
      expect(eleccionesSiguenEnSuEscalera(eleccionesDe([["s2", "series", 999]]), [series(), test()], escaleraDelHueco)).toBe(false);
      expect(eleccionesSiguenEnSuEscalera(eleccionesDe([["s2", "test", 705]]), [series(), test()], escaleraDelHueco)).toBe(false);
      expect(eleccionesSiguenEnSuEscalera(eleccionesDe([["s2", "otro", 705]]), [series(), test()], escaleraDelHueco)).toBe(false);
    });

    it("la tabla de una semana: selector solo en el hueco con escalera y sin fijar, con su día", () => {
      const libre = hueco({ id: "fuerza", dia: 5, disciplina: "gimnasio", familyId: null, peldano: null, workoutId: null, titulo: "Fuerza A" });
      const plan = conElecciones([series(), test(), libre], []);
      const lineas = lineasDelDestino(plan.destinos[0]!, () => "b:70", new Map([[702, "6x400 Z4"]]));
      expect(lineas.map((l) => [l.sourceId, l.fecha, l.escalera, l.workoutId, l.motivo, l.titulo])).toEqual([
        ["series", "2026-10-27", "b:70", 703, "sube", null],
        ["test", "2026-10-29", null, 702, "fijado", "6x400 Z4"],
        ["fuerza", "2026-10-30", null, null, "no_es_de_catalogo", "Fuerza A"],
      ]);
    });
  });

  it("una semana de ENTRADA (la primera del ciclo siguiente) vuelve a su peldaño y corta la cadena de lo que eligió", () => {
    const CON_ENTRADA: SemanaDelPlanDelGrupo[] = [
      { id: "s1", weekStart: "2026-10-19", microcycleType: "CARGA", mesocycleId: "M1", descarga: false },
      { id: "s2", weekStart: "2026-10-26", microcycleType: "CARGA", mesocycleId: "M1", descarga: false },
      { id: "s3", weekStart: "2026-11-02", microcycleType: "ENTRADA", mesocycleId: "M1", descarga: false },
      { id: "s4", weekStart: "2026-11-09", microcycleType: "CARGA", mesocycleId: "M1", descarga: false },
      { id: "s5", weekStart: "2026-11-16", microcycleType: "CARGA", mesocycleId: "M1", descarga: false },
    ];
    const plan = planDeDuplicarHuecos({
      origen: CON_ENTRADA[0]!,
      huecosDelOrigen: [hueco({ id: "series", familyId: "fam", peldano: 2, workoutId: 702, nivelRef: 5 })],
      destinos: CON_ENTRADA.slice(1),
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      ...progresionPorOrdenDelGrupo({
        index: indice,
        levelIdByN: new Map([[5, NIVEL_5]]),
        semanas: CON_ENTRADA,
        origen: CON_ENTRADA[0]!,
        elecciones: new Map([["s2", new Map([["series", 704]])]]),
      }),
    });
    expect(plan.destinos.map((d) => [d.nuevos[0]!.peldano, d.nuevos[0]!.workoutId])).toEqual([
      [4, 704], // elegido
      [2, 702], // ENTRADA: su peldaño base
      [3, 703], // +1 desde la ENTRADA, no desde lo elegido
      [4, 704], // +2
    ]);
  });

  it("la huella cambia si cambia lo que se escribiría, y es la misma con los mismos datos", () => {
    const huecos = [hueco({ id: "series", familyId: "fam", peldano: 2, workoutId: 702, nivelRef: 5 })];
    expect(duplicar(huecos).huella).toBe(duplicar(huecos).huella);
    const sinProgresar = planDeDuplicarHuecos({
      origen: SEMANAS[0]!,
      huecosDelOrigen: huecos,
      destinos: SEMANAS.slice(1),
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
    });
    expect(sinProgresar.huella).not.toBe(duplicar(huecos).huella);
  });
});

describe("filaDeHuecoNuevo", () => {
  it("los nombres de `group_plan_slots`; `carrera_id` solo si lo lleva", () => {
    const plan = planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: [hueco(), hueco({ id: "h2", carreraId: null })],
      destinos: [S2],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
    });
    const [conCarrera, sinCarrera] = plan.destinos[0]!.nuevos.map((h) => filaDeHuecoNuevo("plan-1", h));
    expect(conCarrera).toMatchObject({ periodization_id: "plan-1", microcycle_id: "s2", day_of_week: 2, peldano: 3, workout_id: 501, carrera_id: "carrera-1" });
    expect(sinCarrera).not.toHaveProperty("carrera_id");
  });

  it("`duracion_pedida_s` solo si la lleva (sin la migración, la fila no la nombra)", () => {
    const plan = planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: [hueco({ duracionPedidaS: 7200 }), hueco({ id: "h2" })],
      destinos: [S2],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
    });
    const [conDuracion, sinDuracion] = plan.destinos[0]!.nuevos.map((h) => filaDeHuecoNuevo("plan-1", h));
    expect(conDuracion).toMatchObject({ duracion_pedida_s: 7200 });
    expect(sinDuracion).not.toHaveProperty("duracion_pedida_s");
  });

  it("`distancia_pedida_m` viaja con la copia, solo si la lleva", () => {
    const plan = planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: [hueco({ distanciaPedidaM: 3000 }), hueco({ id: "h2" })],
      destinos: [S2],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
    });
    const [conDistancia, sinDistancia] = plan.destinos[0]!.nuevos.map((h) => filaDeHuecoNuevo("plan-1", h));
    expect(conDistancia).toMatchObject({ distancia_pedida_m: 3000 });
    expect(sinDistancia).not.toHaveProperty("distancia_pedida_m");
  });

  it("`marco_editado` viaja con la copia, solo si lo lleva", () => {
    const marco = { antes: ["30’ Z1-Z2", "15’ progresivo"], despues: ["10’ Z1"] };
    const plan = planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: [hueco({ marcoEditado: marco }), hueco({ id: "h2" })],
      destinos: [S2],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
    });
    const [conMarco, sinMarco] = plan.destinos[0]!.nuevos.map((h) => filaDeHuecoNuevo("plan-1", h));
    expect(conMarco).toMatchObject({ marco_editado: marco });
    expect(sinMarco).not.toHaveProperty("marco_editado");
  });

  it("`tipo_sesion` viaja con la copia: el gimnasio sigue siendo gimnasio (con y sin «Progresar»)", () => {
    // El caso real (plan del grupo, 25-oct-2026): los dos de gimnasio nacían con
    // `tipo_sesion` null en la semana duplicada y «Aplicar» tenía que deducirlo.
    const gym = hueco({ id: "g1", disciplina: "fuerza", zona: null, familyId: null, peldano: null, workoutId: null, fijado: true, titulo: "Gimnasio", tipoSesion: "gym" });
    for (const progresar of [false, true]) {
      const plan = planDeDuplicarHuecos({
        origen: ORIGEN,
        huecosDelOrigen: [gym, hueco({ id: "h2" })],
        destinos: [S2, S3],
        existentes: new Map(),
        hoy: HOY_ANTES,
        sustituir: false,
        ...(progresar ? { elegirPeldano: () => 4, referenciaEnPeldano: () => 777 } : {}),
      });
      for (const d of plan.destinos) {
        const [conTipo, sinTipo] = d.nuevos.map((h) => filaDeHuecoNuevo("plan-1", h));
        expect(conTipo).toMatchObject({ tipo_sesion: "gym", titulo: "Gimnasio" });
        expect(sinTipo).not.toHaveProperty("tipo_sesion");
      }
    }
  });
});
