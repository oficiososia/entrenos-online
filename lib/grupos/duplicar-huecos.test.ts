import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import {
  edicionesPorSemana,
  eleccionesSiguenEnSuEscalera,
  enlacesDeLosTextos,
  filaDeHuecoNuevo,
  lineasDelDestino,
  planDeDuplicarHuecos,
  progresionDeTextosDelGrupo,
  progresionPorOrdenDelGrupo,
  semanasAnteriores,
  semanasQueLeeLaProgresion,
  semanasSiguientes,
  seriesDeLosTextos,
  type SemanaDelPlanDelGrupo,
} from "./duplicar-huecos";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { formasNuevas, medirForma, type FormaDelRepertorio } from "./forma-nueva";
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
      // Sin «Progresar» no se pregunta a la política (ni a la de los textos).
      motivo: null,
      motivoDelTexto: null,
      porQue: null,
      // Lo de cada nivel viaja con la copia (aquí, ninguno).
      ajustesPorNivel: null,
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

describe("«Progresar» los huecos de TEXTO (decisión del 25-oct-2026)", () => {
  // La semana del 19-oct del grupo, tal cual (los textos que llegan de TP), en
  // un bloque de base: el 26-oct es la siguiente de carga del mismo bloque.
  const BLOQUE = "bloque-base";
  const semanas: SemanaDelPlanDelGrupo[] = [
    { id: "s19", weekStart: "2026-10-19", microcycleType: "CARGA", mesocycleId: BLOQUE, descarga: false, fase: "base" },
    { id: "s26", weekStart: "2026-10-26", microcycleType: "CARGA", mesocycleId: BLOQUE, descarga: false, fase: "base" },
    { id: "s02", weekStart: "2026-11-02", microcycleType: "IMPACTO", mesocycleId: BLOQUE, descarga: false, fase: "base" },
    { id: "s09", weekStart: "2026-11-09", microcycleType: "REC", mesocycleId: BLOQUE, descarga: true, fase: "base" },
  ];
  const texto = (
    id: string,
    dia: number,
    disciplina: string,
    titulo: string,
    duracionPedidaS: number,
    distanciaPedidaM: number | null = null,
    tipoSesion: "gym" | null = null,
  ) =>
    hueco({
      id,
      microcycleId: "s19",
      weekStart: "2026-10-19",
      dia,
      disciplina,
      zona: null,
      familyId: null,
      peldano: null,
      workoutId: null,
      nivelRef: null,
      fijado: true,
      titulo,
      notas: null,
      carreraId: null,
      duracionPedidaS,
      distanciaPedidaM,
      tipoSesion,
    });
  const SEMANA_19 = [
    texto("c40a", 1, "carrera", "Carrera\n40'Z1", 2400, 8738),
    texto("gymA", 1, "gimnasio", "Fuerza · 3 x 8 (20) ~65% 1RM. R:1m30\nTrabajo acumulado", 2700, null, "gym"),
    texto("b90", 2, "ciclismo", "Ciclismo\n90'Z1", 5400),
    texto("cPROG", 3, "carrera", `Carrera\n16'Z1 4x40" PROG 3x1'Z5/1'Z1/1'Z6/1'Z1/30"Z7/1'Z1 10'Z1`, 3000, 10121),
    texto("n1", 3, "natacion", `Natación\n6x100/10" 75Z1-25DESC 8x100/10" AL N1BZO 8x50/10" PROG 1-3 (Z1-Z2)`, 2682, 3000),
    texto("rod", 4, "ciclismo", "Ciclismo · RODILLO\n4x22' faciles.", 6000),
    texto("c40b", 5, "carrera", "Carrera\n40'Z1", 2400, 8738),
    texto("b170", 6, "ciclismo", "Ciclismo\n170'Z1", 10200),
    texto("c65", 7, "carrera", "Carrera\n65'Z1", 3900, 14200),
  ];
  const tituloDe = (id: string) => SEMANA_19.find((h) => h.id === id)!.titulo;
  const plan = (destinos: SemanaDelPlanDelGrupo[]) =>
    planDeDuplicarHuecos({
      origen: semanas[0]!,
      huecosDelOrigen: SEMANA_19,
      destinos,
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo({ semanas, origen: semanas[0]! }),
    });
  const porId = (d: ReturnType<typeof plan>["destinos"][number]) => new Map(d.nuevos.map((n) => [n.origenId, n]));

  it("el 26-oct: suben la bici de 170’ y la carrera de 65’; la de cambios de ritmo no (3→4 vueltas pasa su techo por su propia razón, 4-nov-2026); lo demás, igual", () => {
    const p = plan([semanas[1]!]);
    const n = porId(p.destinos[0]!);
    expect(n.get("b170")).toMatchObject({ titulo: "Ciclismo\n180'Z1", duracionPedidaS: 10800, motivoDelTexto: "sube_rodaje_largo", fijado: true });
    expect(n.get("c65")).toMatchObject({ titulo: "Carrera\n70'Z1", duracionPedidaS: 4200, distanciaPedidaM: 15290, motivoDelTexto: "sube_rodaje_largo" });
    expect(n.get("cPROG")!.titulo).toBe(tituloDe("cPROG"));
    expect(n.get("cPROG")!.motivoDelTexto).toBe("meseta");
    for (const id of ["c40a", "c40b", "b90", "rod"]) {
      expect(n.get(id)).toMatchObject({ titulo: tituloDe(id), motivoDelTexto: "rodaje_corto" });
    }
    expect(n.get("n1")!.titulo).toBe(tituloDe("n1"));
    // El gimnasio no es un texto que se suba aquí, y sigue siendo gimnasio.
    expect(n.get("gymA")).toMatchObject({ titulo: tituloDe("gymA"), tipoSesion: "gym", motivoDelTexto: null });
    expect(p.progresados).toBe(2);
  });

  it("la tabla enseña lo que sube sin la marca «fijado»", () => {
    const p = plan([semanas[1]!]);
    const lineas = lineasDelDestino(p.destinos[0]!, () => null, new Map());
    const de = (id: string) => lineas.find((l) => l.sourceId === id)!;
    expect(de("b170")).toMatchObject({ motivo: "sube", titulo: "Ciclismo\n180'Z1" });
    expect(de("c40a").motivo).toBe("fijado");
  });

  it("dos semanas de carga desde la base suben dos pasos, y la descarga se copia igual", () => {
    const p = plan([semanas[1]!, semanas[2]!, semanas[3]!]);
    expect(porId(p.destinos[1]!).get("b170")!.titulo).toBe("Ciclismo\n195'Z1");
    expect(porId(p.destinos[2]!).get("b170")).toMatchObject({ titulo: "Ciclismo\n170'Z1", motivoDelTexto: "descarga" });
  });

  it("sin la progresión de textos se copian idénticos, como antes", () => {
    const p = planDeDuplicarHuecos({ origen: semanas[0]!, huecosDelOrigen: SEMANA_19, destinos: [semanas[1]!], existentes: new Map(), hoy: HOY_ANTES, sustituir: false });
    for (const n of p.destinos[0]!.nuevos) expect(n.titulo).toBe(tituloDe(n.origenId));
  });

  it("un texto que es un peldaño SUYO se enlaza y sube por su escalera (sigue fijado: el mismo para todos)", () => {
    const fila = (workoutId: number, vi: number) =>
      ({
        workoutId,
        disciplineId: 2,
        zoneId: 4,
        zoneCode: "Z4",
        objectiveId: 1,
        levelId: 55,
        estimatedTss: null,
        variationIndex: vi,
        familyId: "fam-z4",
        source: "coach_imported",
        zoneAmount: 1200 + vi * 240,
        measureUnit: "s",
        hardness: 0.5,
      }) as CatalogBlockRow;
    const index = [fila(901, 1), fila(902, 2), fila(903, 3)];
    const h = texto("z4", 2, "ciclismo", "Ciclismo\n3x8' Z4 r=2'", 5400);
    const textos = new Map([
      [901, "3x8' Z4 r=2'"],
      [902, "3x10' Z4 r=2'"],
      [903, "3x12' Z4 r=2'"],
    ]);
    const enlaces = enlacesDeLosTextos({ huecos: [h], index, textos, discIdPorCodigo: new Map([["ciclismo", 2]]), nByLevelId: new Map([[55, 5]]) });
    expect(enlaces.get("z4")).toEqual({ familyId: "fam-z4", peldano: 1, workoutId: 901, nivelRef: 5 });
    const politica = progresionPorOrdenDelGrupo({ index, levelIdByN: new Map([[5, 55]]), semanas, origen: semanas[0]! });
    const p = planDeDuplicarHuecos({
      origen: semanas[0]!,
      huecosDelOrigen: [h],
      destinos: [semanas[1]!],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo({ semanas, origen: semanas[0]!, enlaces, progresion: politica }),
    });
    expect(p.destinos[0]!.nuevos[0]).toMatchObject({ familyId: "fam-z4", workoutId: 902, peldano: 2, nivelRef: 5, fijado: true, titulo: null, motivo: "sube" });
  });
});

describe("«Progresar» un texto por SU SERIE: meseta y racha antes que las reglas (25-oct-2026)", () => {
  // Las semanas reales del grupo (Adarraga), con los textos que llegaron de TP.
  const B = "bloque";
  const sem = (id: string, weekStart: string, descarga = false): SemanaDelPlanDelGrupo => ({
    id,
    weekStart,
    microcycleType: descarga ? "REC" : "CARGA",
    mesocycleId: B,
    descarga,
    fase: "base",
  });
  const semanas = [
    sem("s28", "2026-09-28"),
    sem("s05", "2026-10-05"),
    sem("s12", "2026-10-12"),
    sem("s19", "2026-10-19"),
    sem("s26", "2026-10-26"),
    sem("s02", "2026-11-02", true),
  ];
  const t = (
    semana: string,
    id: string,
    dia: number,
    disciplina: string,
    titulo: string,
    duracionPedidaS: number | null = null,
    distanciaPedidaM: number | null = null,
  ) =>
    hueco({
      id,
      microcycleId: semana,
      weekStart: semanas.find((s) => s.id === semana)!.weekStart,
      dia,
      disciplina,
      zona: null,
      familyId: null,
      peldano: null,
      workoutId: null,
      nivelRef: null,
      fijado: true,
      titulo,
      notas: null,
      duracionPedidaS,
      distanciaPedidaM,
    });
  const nado = (n: number) =>
    `Natación\n4x150/10" pa AL Z1 2x ${n}x75/10" 25Z1-25PN ESP-25Z1 ${n}x25/10" PROG 1-4 -------- 2x ${n}x25/30" SUB OND 200z1 respc3/c5`;
  const historial = new Map<string, HuecoDelGrupo[]>([
    ["s28", [t("s28", "a1", 1, "carrera", "Carrera\n30'Z1"), t("s28", "a2", 2, "ciclismo", "Ciclismo\n90'Z1"), t("s28", "a3", 6, "ciclismo", "Ciclismo\n120'Z1"), t("s28", "a4", 5, "natacion", nado(4))]],
    ["s05", [t("s05", "b1", 1, "carrera", "Carrera\n30'Z1"), t("s05", "b5", 5, "carrera", "Carrera\n30'Z1"), t("s05", "b2", 2, "ciclismo", "Ciclismo\n90'Z1"), t("s05", "b3", 6, "ciclismo", "Ciclismo\n135'Z1"), t("s05", "b4", 5, "natacion", nado(4))]],
    ["s12", [t("s12", "c1", 1, "carrera", "Carrera\n35'Z1"), t("s12", "c5", 5, "carrera", "Carrera\n35'Z1"), t("s12", "c2", 2, "ciclismo", "Ciclismo\n90'Z1"), t("s12", "c3", 7, "ciclismo", "Ciclismo\n160'Z1"), t("s12", "c4", 5, "natacion", nado(6))]],
  ]);
  const ORIGEN_19 = [
    t("s19", "lun", 1, "carrera", "Carrera\n40'Z1", 2400, 8738),
    t("s19", "vie", 5, "carrera", "Carrera\n40'Z1", 2400, 8738),
    t("s19", "mar", 2, "ciclismo", "Ciclismo\n90'Z1", 5400),
    t("s19", "sab", 6, "ciclismo", "Ciclismo\n170'Z1", 10200),
    t("s19", "nado", 5, "natacion", nado(8), 2842, 3000),
  ];
  const plan = (destinos: SemanaDelPlanDelGrupo[], conHistorial = true) =>
    planDeDuplicarHuecos({
      origen: semanas[3]!,
      huecosDelOrigen: ORIGEN_19,
      destinos,
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo({
        semanas,
        origen: semanas[3]!,
        huecosDelOrigen: ORIGEN_19,
        ...(conHistorial ? { historial } : {}),
      }),
    });
  const porId = (p: ReturnType<typeof plan>, i = 0) => new Map(p.destinos[i]!.nuevos.map((n) => [n.origenId, n]));

  it("semanasAnteriores: las de antes, de la más reciente hacia atrás, sin las de descarga", () => {
    const conDescarga = [semanas[0]!, semanas[1]!, sem("sR", "2026-10-12", true), semanas[3]!];
    expect(semanasAnteriores(conDescarga, semanas[3]!).map((s) => s.id)).toEqual(["s05", "s28"]);
    expect(semanasAnteriores(semanas, semanas[3]!).map((s) => s.id)).toEqual(["s12", "s05", "s28"]);
  });

  it("RACHA: los rodajes de 30→35→40’ y el nado de 4→6→8 reps repiten su paso; MESETA: la bici de 90’ se copia", () => {
    const n = porId(plan([semanas[4]!]));
    expect(n.get("lun")).toMatchObject({ titulo: "Carrera\n45'Z1", duracionPedidaS: 2700, motivoDelTexto: "racha", porQue: "racha" });
    expect(n.get("vie")).toMatchObject({ titulo: "Carrera\n45'Z1", porQue: "racha" });
    expect(n.get("nado")).toMatchObject({ titulo: nado(10), motivoDelTexto: "racha", porQue: "racha", distanciaPedidaM: 3500 });
    expect(n.get("mar")).toMatchObject({ titulo: "Ciclismo\n90'Z1", motivoDelTexto: "meseta", porQue: "meseta" });
  });

  // Hasta el 7-nov-2026 (+25 y +10 no eran «el mismo paso») lo decidían las reglas; su decisión: dos subidas
  // seguidas del mismo número son tendencia, y se repite la menor.
  it("TENDENCIA: el largo de bici (+15, +25, +10) sube dos semanas seguidas → repite el paso menor (+10’)", () => {
    expect(porId(plan([semanas[4]!])).get("sab")).toMatchObject({
      titulo: "Ciclismo\n180'Z1",
      motivoDelTexto: "racha",
      porQue: "racha",
    });
  });

  it("la tabla dice quién lo decidió, en una palabra", () => {
    const lineas = lineasDelDestino(plan([semanas[4]!]).destinos[0]!, () => null, new Map());
    const de = (id: string) => lineas.find((l) => l.sourceId === id)!;
    expect(de("vie")).toMatchObject({ motivo: "sube", porQue: "racha" });
    expect(de("mar")).toMatchObject({ motivo: "fijado", porQue: "meseta" });
    expect(de("sab").porQue).toBe("racha");
  });

  it("en la descarga no decide la serie (las reglas la copian igual), y sin historial deciden las reglas", () => {
    const p = plan([semanas[4]!, semanas[5]!]);
    expect(porId(p, 1).get("vie")).toMatchObject({ titulo: "Carrera\n40'Z1", motivoDelTexto: "descarga", porQue: "regla" });
    const sin = porId(plan([semanas[4]!], false));
    expect(sin.get("vie")).toMatchObject({ titulo: "Carrera\n40'Z1", motivoDelTexto: "rodaje_corto", porQue: "regla" });
  });
});

describe("planDeDuplicarHuecos — lo que él edita en la vista previa", () => {
  const texto = hueco({
    id: "t1",
    dia: 1,
    workoutId: null,
    familyId: null,
    peldano: null,
    nivelRef: null,
    titulo: "Carrera\n40'Z1",
    fijado: true,
    duracionPedidaS: 2400,
    carreraId: null,
  });
  const peldano = hueco({ id: "p1", dia: 3 });
  const base = {
    origen: ORIGEN,
    huecosDelOrigen: [texto, peldano],
    destinos: [S2, S3],
    existentes: new Map(),
    hoy: HOY_ANTES,
    sustituir: false,
    // La «progresión» de prueba: el texto sube a 45'.
    progresarTexto: () => ({ tipo: "texto" as const, titulo: "Carrera\n45'Z1", duracionPedidaS: 2700, distanciaPedidaM: null, motivo: "racha" as const, cambia: true }),
  };

  it("«Igual» la deja como la semana de origen; «Quitar» no la deja entrar y la enseña tachada; solo en SU semana", () => {
    const plan = planDeDuplicarHuecos({
      ...base,
      ediciones: edicionesPorSemana([
        { semana: "s2", origen: "t1", accion: "igual" },
        { semana: "s2", origen: "p1", accion: "quitar" },
      ]),
    });
    const [s2, s3] = plan.destinos;
    expect(s2!.nuevos.map((n) => [n.origenId, n.titulo, n.duracionPedidaS, n.editado])).toEqual([["t1", "Carrera\n40'Z1", 2400, "igual"]]);
    expect(s2!.fuera!.map((n) => n.origenId)).toEqual(["p1"]);
    expect(s3!.nuevos.map((n) => [n.origenId, n.titulo ?? n.workoutId])).toEqual([
      ["t1", "Carrera\n45'Z1"],
      ["p1", 501],
    ]);
    const lineas = lineasDelDestino(s2!, () => null, new Map());
    expect(lineas.map((l) => [l.sourceId, l.fuera ?? false, l.editado ?? null])).toEqual([
      ["t1", false, "igual"],
      ["p1", true, null],
    ]);
  });

  it("«Texto»: otro texto (deja de ser de la biblioteca), otra duración; lo que no dice, lo que llevaba", () => {
    const plan = planDeDuplicarHuecos({
      ...base,
      ediciones: edicionesPorSemana([
        { semana: "s2", origen: "t1", accion: "texto", duracionS: 3120 },
        { semana: "s2", origen: "p1", accion: "texto", titulo: "8x1' Z5" },
      ]),
    });
    const n = plan.destinos[0]!.nuevos;
    expect(n[0]).toMatchObject({ titulo: "Carrera\n45'Z1", duracionPedidaS: 3120, editado: "texto", porQue: null });
    expect(n[1]).toMatchObject({ titulo: "8x1' Z5", workoutId: null, familyId: null, peldano: null, editado: "texto" });
  });

  it("la huella cambia con lo editado: lo que se enseñó es lo que se escribe", () => {
    const sin = planDeDuplicarHuecos(base);
    const con = planDeDuplicarHuecos({ ...base, ediciones: edicionesPorSemana([{ semana: "s2", origen: "p1", accion: "quitar" }]) });
    expect(con.huella).not.toBe(sin.huella);
    expect(con.crea).toBe(sin.crea - 1);
  });

  it("«dia»: la copia va a otro día con lo que diga su acción (la propuesta, «igual» o un texto) y entra en la huella", () => {
    const sin = planDeDuplicarHuecos(base);
    const plan = planDeDuplicarHuecos({
      ...base,
      ediciones: edicionesPorSemana([
        { semana: "s2", origen: "t1", accion: "poner", dia: 5 },
        { semana: "s2", origen: "p1", accion: "texto", titulo: "8x1' Z5", dia: 6 },
        { semana: "s3", origen: "t1", accion: "igual", dia: 2 },
      ]),
    });
    const [s2, s3] = plan.destinos;
    expect(s2!.nuevos.map((n) => [n.origenId, n.dia, n.titulo, n.editado ?? null])).toEqual([
      ["t1", 5, "Carrera\n45'Z1", "poner"],
      ["p1", 6, "8x1' Z5", "texto"],
    ]);
    expect(s3!.nuevos.find((n) => n.origenId === "t1")).toMatchObject({ dia: 2, titulo: "Carrera\n40'Z1", editado: "igual" });
    expect(plan.huella).not.toBe(sin.huella);
    expect(filaDeHuecoNuevo("plan", s2!.nuevos[0]!)).toMatchObject({ day_of_week: 5 });
  });

  it("«dia»: un día que ya pasó, o el de un hueco que se queda con cambios individuales de su deporte, no cuenta", () => {
    // Hoy es el miércoles de s2: el lunes ya pasó.
    const hoy = "2026-10-28";
    const conservado = hueco({ id: "c1", microcycleId: "s2", dia: 6, disciplina: "carrera" });
    const plan = planDeDuplicarHuecos({
      ...base,
      huecosDelOrigen: [hueco({ id: "p1", dia: 4 })],
      destinos: [S2],
      hoy,
      sustituir: true,
      existentes: new Map([["s2", [conservado]]]),
      cambios: new Map([["c1", 1]]),
      ediciones: edicionesPorSemana([{ semana: "s2", origen: "p1", accion: "poner", dia: 1 }]),
    });
    expect(plan.destinos[0]!.nuevos.map((n) => n.dia)).toEqual([4]);
    const alSabado = planDeDuplicarHuecos({
      ...base,
      huecosDelOrigen: [hueco({ id: "p1", dia: 4 })],
      destinos: [S2],
      hoy,
      sustituir: true,
      existentes: new Map([["s2", [conservado]]]),
      cambios: new Map([["c1", 1]]),
      ediciones: edicionesPorSemana([{ semana: "s2", origen: "p1", accion: "poner", dia: 6 }]),
    });
    expect(alSabado.destinos[0]!.nuevos.map((n) => n.dia)).toEqual([4]);
  });

  it("«dia» fuera de 1…7, o con «quitar», no cuenta", () => {
    const m = edicionesPorSemana([
      { semana: "s2", origen: "t1", accion: "poner", dia: 8 },
      { semana: "s2", origen: "p1", accion: "quitar", dia: 3 },
      { semana: "s2", origen: "x1", accion: "poner", dia: 2.5 },
    ]);
    expect(m.size).toBe(0);
  });

  it("las ediciones malformadas no cuentan", () => {
    const m = edicionesPorSemana([
      { semana: "s2", origen: "t1", accion: "borrar" as never },
      { semana: "s2", origen: "t1", accion: "texto", titulo: "   " },
    ]);
    expect(m.size).toBe(0);
  });

  it("lo de cada nivel viaja con la copia (y a la fila nueva)", () => {
    const conAjuste = hueco({ ajustesPorNivel: { "3": { workoutId: 301 } } });
    const plan = planDeDuplicarHuecos({ ...base, huecosDelOrigen: [conAjuste], destinos: [S2] });
    const n = plan.destinos[0]!.nuevos[0]!;
    expect(n.ajustesPorNivel).toEqual({ "3": { workoutId: 301 } });
    expect(filaDeHuecoNuevo("plan", n)).toMatchObject({ ajustes_por_nivel: { "3": { workoutId: 301 } } });
  });
});

describe("«Progresar» a una semana de IMPACTO: la calidad sube también (decisión del 29-oct-2026)", () => {
  // Adarraga: 19-oct CARGA, 26-oct CARGA (la que se duplica), 2-nov IMPACTO, 9-nov REC.
  const B = "bloque";
  const sem = (id: string, weekStart: string, microcycleType: string, descarga = false): SemanaDelPlanDelGrupo => ({
    id,
    weekStart,
    microcycleType,
    mesocycleId: B,
    descarga,
    fase: "base",
  });
  const S19 = sem("s19", "2026-10-19", "CARGA");
  const S26 = sem("s26", "2026-10-26", "CARGA");
  const IMPACTO = sem("s02", "2026-11-02", "IMPACTO");
  const CARGA = sem("s02", "2026-11-02", "CARGA");
  const REC = sem("s09", "2026-11-09", "REC", true);
  const t = (semana: SemanaDelPlanDelGrupo, id: string, dia: number, disciplina: string, titulo: string, duracionPedidaS: number) =>
    hueco({
      id,
      microcycleId: semana.id,
      weekStart: semana.weekStart,
      dia,
      disciplina,
      zona: null,
      familyId: null,
      peldano: null,
      workoutId: null,
      nivelRef: null,
      fijado: true,
      titulo,
      notas: null,
      duracionPedidaS,
    });
  const MIERCOLES = `Carrera\n12' Z1\n4x30" Progresivos\n2x(3x100Z8 r=2')R=5'Z1\n2x2'Z6/2' suaves\n10' suaves`;
  // La misma semana dos veces seguidas: su serie dice MESETA en todo.
  const semana = (s: SemanaDelPlanDelGrupo, p: string) => [
    t(s, `${p}-x`, 3, "carrera", MIERCOLES, 3690),
    t(s, `${p}-j`, 4, "ciclismo", `Ciclismo\n2x(6x10" ALL OUT)`, 5160),
    t(s, `${p}-v`, 5, "carrera", `Carrera\n6x40" Progresivos`, 3120),
    t(s, `${p}-m`, 2, "ciclismo", "Ciclismo\n100'Z1", 6000),
  ];
  const ORIGEN = semana(S26, "o");
  const plan = (destino: SemanaDelPlanDelGrupo) => {
    const semanas = [S19, S26, destino, REC];
    return planDeDuplicarHuecos({
      origen: S26,
      huecosDelOrigen: ORIGEN,
      destinos: [destino],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo({
        semanas,
        origen: S26,
        huecosDelOrigen: ORIGEN,
        historial: new Map([["s19", semana(S19, "a")]]),
      }),
    });
  };
  const porId = (p: ReturnType<typeof plan>) => new Map(p.destinos[0]!.nuevos.map((n) => [n.origenId, n]));

  it("en IMPACTO la meseta de su serie no frena la calidad: sube un paso por su palanca", () => {
    const n = porId(plan(IMPACTO));
    // La Z8 no cabe por su propia razón (metros sin ritmo, 4-nov-2026): sube un minuto la Z6, y su duración con él.
    expect(n.get("o-x")).toMatchObject({ titulo: MIERCOLES.replace("2x2'Z6", "2x3'Z6"), duracionPedidaS: 3810, motivoDelTexto: "sube_palanca", porQue: "regla" });
    // 3x(…) pasaría su techo (+50 % de lo que lee el lector): una repetición dentro (2-nov-2026).
    expect(n.get("o-j")).toMatchObject({ titulo: `Ciclismo\n2x(7x10" ALL OUT)`, duracionPedidaS: 5180, motivoDelTexto: "sube_palanca" });
    expect(n.get("o-v")).toMatchObject({ titulo: `Carrera\n7x40" Progresivos`, duracionPedidaS: 3160, motivoDelTexto: "sube_palanca" });
    // El rodaje sigue a su serie: meseta.
    expect(n.get("o-m")).toMatchObject({ titulo: "Ciclismo\n100'Z1", motivoDelTexto: "meseta", porQue: "meseta" });
  });

  it("en CARGA, como antes: su serie dice meseta y todo se copia igual", () => {
    const n = porId(plan(CARGA));
    for (const id of ["o-x", "o-j", "o-v", "o-m"]) {
      expect(n.get(id)).toMatchObject({ titulo: ORIGEN.find((h) => h.id === id)!.titulo, motivoDelTexto: "meseta" });
    }
  });

  it("en la descarga no se inventa nada", () => {
    const n = porId(plan(REC));
    for (const id of ["o-x", "o-j", "o-v", "o-m"]) {
      expect(n.get(id)).toMatchObject({ titulo: ORIGEN.find((h) => h.id === id)!.titulo, motivoDelTexto: "descarga" });
    }
  });
});

describe("lineasDelDestino — lo que sale al sustituir (31-oct-2026, «sí, sustituir y retocar»)", () => {
  const T = (id: string, dia: number, disciplina: string, titulo: string, orden = 0) =>
    hueco({ id, dia, orden, disciplina, titulo, workoutId: null, familyId: null, peldano: null, nivelRef: null, fijado: true, carreraId: null, zona: null });
  const plan = (sustituir: boolean) =>
    planDeDuplicarHuecos({
      origen: ORIGEN,
      huecosDelOrigen: [T("o-nado", 2, "natacion", "5x400/20\" Z2 BR PA"), T("o-bici", 3, "ciclismo", "180'Z1")],
      destinos: [S2],
      existentes: new Map([
        [
          "s2",
          [
            { ...T("ya-nado", 2, "natacion", "4x400/20\" Z2"), microcycleId: "s2", weekStart: S2.weekStart },
            { ...T("ya-carrera", 4, "carrera", "45'Z1"), microcycleId: "s2", weekStart: S2.weekStart },
            { ...T("ya-ref", 3, "ciclismo", null as unknown as string), workoutId: 900, microcycleId: "s2", weekStart: S2.weekStart },
          ],
        ],
      ]),
      hoy: HOY_ANTES,
      sustituir,
    });

  it("cada copia lleva lo que sale de su día y su disciplina; lo que sale sin copia va en su propia línea", () => {
    const d = plan(true).destinos[0]!;
    expect(d.sustituidos?.map((h) => h.id).sort()).toEqual(["ya-carrera", "ya-nado", "ya-ref"]);
    const lineas = lineasDelDestino(d, () => null, new Map([[900, "3x20'Z3"]]));
    expect(lineas.map((l) => [l.sourceId, l.antes ?? null, l.sale ?? false])).toEqual([
      ["o-nado", "4x400/20\" Z2", false],
      // Un hueco de la biblioteca enseña su entreno.
      ["o-bici", "3x20'Z3", false],
      ["sale:ya-carrera", null, true],
    ]);
    expect(lineas[2]).toMatchObject({ titulo: "45'Z1", fecha: "2026-10-29", workoutId: null, escalera: null });
  });

  it("sin «Sustituir» la semana se queda como está: no hay nada que comparar", () => {
    const d = plan(false).destinos[0]!;
    expect(d.estado).toBe("ocupada");
    expect(d.sustituidos ?? []).toEqual([]);
    expect(lineasDelDestino(d, () => null, new Map())).toEqual([]);
  });
});

describe("«Otra forma» respeta la doctrina sobre la sesión FINAL (2-nov-2026)", () => {
  const SEM: SemanaDelPlanDelGrupo[] = [
    { id: "o", weekStart: "2026-10-19", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
    { id: "d", weekStart: "2026-10-26", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
  ];
  const deTexto = (id: string, disciplina: string, titulo: string, duracionPedidaS: number, distanciaPedidaM: number | null = null) =>
    hueco({ id, microcycleId: "o", weekStart: "2026-10-19", dia: 3, disciplina, zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo, notas: null, carreraId: null, duracionPedidaS, distanciaPedidaM });
  const forma = (clave: string, texto: string, disciplina: string, distanciaM: number | null = null) =>
    medirForma({ clave, origen: "corpus", disciplina, texto, duracionS: 3600, distanciaM, workoutId: null })!;
  const plan = (h: HuecoDelGrupo, repertorio: FormaDelRepertorio[]) =>
    planDeDuplicarHuecos({
      origen: SEM[0]!,
      huecosDelOrigen: [h],
      destinos: [SEM[1]!],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      formas: { repertorio, series: new Map([[h.id, [partirLibre(h.titulo!).cuerpo, partirLibre(h.titulo!).cuerpo]]]) },
    }).destinos[0]!.nuevos[0]!;

  it("una forma que pasa su techo medido (+40 % en carrera corta) no es la propuesta ni una alternativa", () => {
    const h = deTexto("x", "carrera", "Carrera\n10'Z1 4x3' Z4/2' 10'Z1", 2400);
    const larga = forma("a-larga", "20'Z1 12' Z4 20'Z1", "carrera");
    const cabe = forma("b-cabe", "10'Z1 2x(3x2' Z4/1') 10'Z1", "carrera");
    // Las dos son de su repertorio para esta serie (misma función y zona).
    expect(formasNuevas({ actual: { texto: "10'Z1 4x3' Z4/2' 10'Z1", disciplina: "carrera" }, repertorio: [larga, cabe] }).map((x) => x.clave)).toEqual(["a-larga", "b-cabe"]);
    const c = plan(h, [larga, cabe]);
    expect(c.porQue).toBe("forma");
    expect(c.titulo).toBe("Carrera\n10'Z1 2x(3x2' Z4/1') 10'Z1");
    expect(c.alternativas?.map((a) => a.clave)).toEqual(["b-cabe", "progresada"]);
  });

  it("la red sobre lo compuesto: una etapa que se salta el techo (25’ → 35’) deja la copia como el origen", () => {
    const h = deTexto("r", "carrera", "Carrera\n25' continuos", 1500);
    const c = planDeDuplicarHuecos({
      origen: SEM[0]!,
      huecosDelOrigen: [h],
      destinos: [SEM[1]!],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: () => ({ tipo: "texto", titulo: "Carrera\n35' continuos", duracionPedidaS: 2100, distanciaPedidaM: null, motivo: "sube_palanca", cambia: true }),
    }).destinos[0]!;
    expect(c.nuevos[0]).toMatchObject({ titulo: "Carrera\n25' continuos", duracionPedidaS: 1500, motivoDelTexto: "meseta" });
    expect(c.progresados).toBe(0);
  });

  it("un nado suave no cambia sus zonas por otra forma (la técnica Z1-Z2 no se queda en Z1)", () => {
    const N = `6x100/10" 3Z1-1EST\n2x800 LOCOMOTOR Z1-Z2\n200Z1`;
    const h = deTexto("n", "natacion", `Natación\n${N}`, 2160, 2400);
    const soloZ1 = forma("a-solo-z1", `4x200/10" 75Z1-25 MAX DESL.\n1400 AL PA Z1\n200Z1`, "natacion", 2400);
    const conZ2 = forma("b-con-z2", `6x100/10" 3Z1-1EST\n4x400 PROG Z1-Z2\n200Z1`, "natacion", 2400);
    const nuevas = formasNuevas({ actual: { texto: N, disciplina: "natacion", distanciaM: 2400 }, repertorio: [soloZ1, conZ2] }).map((x) => x.clave);
    expect(nuevas).toContain("a-solo-z1");
    const c = plan(h, [soloZ1, conZ2]);
    expect(c.alternativas?.map((a) => a.clave) ?? []).not.toContain("a-solo-z1");
    expect(c.titulo).not.toContain("1400 AL PA Z1");
  });

  it("otra forma no clona otra sesión de la semana ni repite la que ya eligió otro hueco (el juez ciego: el mismo nado el lunes y el jueves)", () => {
    const A = `8x100/10" 3Z1-1EST\n2x800 LOCOMOTOR Z1-Z2\n200Z1`;
    const B = `6x100/10" 3Z1-1EST\n4x400 PROG Z1-Z2\n200Z1`;
    const C = `2x 4x100/10" 3Z1-1EST\n2x400 PROG Z1-Z2\n200Z1`;
    // El lector no lee «1600 LOCOMOTOR» suelto (mide 1.000 de sus 2.600 m de TP): mandan los de TP (4-nov-2026).
    const D = `4x200/10" 3Z1-1EST\n1600 LOCOMOTOR Z1-Z2\n200Z1`;
    const h1 = { ...deTexto("lun", "natacion", `Natación\n${A}`, 2160, 2600), dia: 1 };
    const h2 = { ...deTexto("jue", "natacion", `Natación\n${B}`, 2160, 2600), dia: 4 };
    const h3 = { ...deTexto("vie", "natacion", `Natación\n${A}`, 2160, 2600), dia: 5 };
    const rep = [forma("a-b", B, "natacion", 2600), forma("b-c", C, "natacion", 2600), forma("c-d", D, "natacion", 2600)];
    const cuerpo = (h: HuecoDelGrupo) => partirLibre(h.titulo!).cuerpo;
    const d = planDeDuplicarHuecos({
      origen: SEM[0]!,
      huecosDelOrigen: [h1, h2, h3],
      destinos: [SEM[1]!],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      formas: { repertorio: rep, series: new Map([h1, h3].map((h) => [h.id, [cuerpo(h), cuerpo(h)]] as const)) },
    }).destinos[0]!;
    const por = new Map(d.nuevos.map((n) => [n.origenId, n]));
    // B es la sesión del jueves: no es «otra forma» del lunes (ni la propuesta ni una alternativa).
    const lun = por.get("lun")!;
    const vie = por.get("vie")!;
    expect(lun.titulo).toBe(`Natación\n${C}`);
    expect(lun.alternativas?.map((a) => a.clave)).not.toContain("a-b");
    // El viernes repetía la del lunes: no la misma que ya tiene el lunes. Y D, que el lector lee a medias
    // («1600 LOCOMOTOR»), no entra en ninguna (ronda 3b): no se puede verificar ni medir.
    expect(vie.titulo).not.toBe(lun.titulo);
    expect([lun, vie].flatMap((n) => [n.titulo, ...(n.alternativas ?? []).map((a) => a.titulo)])).not.toContain(`Natación\n${D}`);
  });
});

describe("«Otra forma» sostiene su origen, no copia bloques y dura lo que escribe (4-nov-2026, el juez ciego de la ronda 3)", () => {
  const SEM: SemanaDelPlanDelGrupo[] = [
    { id: "o", weekStart: "2026-11-02", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
    { id: "d", weekStart: "2026-11-09", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
    { id: "n", weekStart: "2026-11-09", microcycleType: "CARGA", mesocycleId: "otro", descarga: false, fase: "base" },
  ];
  const nado = (id: string, dia: number, cuerpo: string, duracionPedidaS: number, distanciaPedidaM: number) =>
    hueco({ id, microcycleId: "o", weekStart: "2026-11-02", dia, disciplina: "natacion", zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo: `Natación\n${cuerpo}`, notas: null, carreraId: null, duracionPedidaS, distanciaPedidaM });
  const forma = (clave: string, texto: string, distanciaM: number, duracionS = 5400) =>
    medirForma({ clave, origen: "corpus", disciplina: "natacion", texto, duracionS, distanciaM, workoutId: null })!;
  // Caso 7 del banco: el lunes y el viernes reales.
  const LUNES = `6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1 6x100/10" 1- 50 PN LAT C6 PAT/50 PROG 1- RESP C3-C5 8x50/10" prog 1-4 4x400/20" BR PA 200Z1`;
  const VIERNES = `6x100/10" 3Z1-1EST 6x100/10" AL 1- RESP C3/C5 1- PN 4 POS. 2x100/20" PROG 2x800 LOCOMOTOR Z1-Z2 200Z1`;
  const lun = nado("lun", 1, LUNES, 2909, 3400);
  const vie = nado("vie", 5, VIERNES, 2677, 3200);
  const plan = (repertorio: FormaDelRepertorio[], destino = SEM[1]!) =>
    planDeDuplicarHuecos({
      origen: SEM[0]!,
      huecosDelOrigen: [lun, vie],
      destinos: [destino],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      formas: { repertorio, series: new Map([[vie.id, [VIERNES, VIERNES]]]) },
    }).destinos[0]!.nuevos.find((n) => n.origenId === "vie")!;

  it("la que copia el calentamiento del lunes o mide la mitad no es la propuesta; la que lo sostiene, sí, con la duración de sus metros", () => {
    const conElDelLunes = forma("a-lunes", `6x100/10" AL pa 1- M/ESP/BZ/CR 1- 25 SUB/50Z1 6x100/10" 1- 50 PN LAT C6 PAT/50 PROG 1- RESP C3-C5 8x50/10" prog 1-4 3X (1BRPA-1PA-1N) 300/30" Z2 200/30 Z2 100/10" Z2 100Z1`, 3400);
    const mitad = forma("b-mitad", `8x75/10" AL. 3Z1-1EST 8x100/10" 1- RESP C3/C5 1- PN 4 POS. 8x25/10" PROG 1-4 200Z1`, 3300);
    const buena = forma("c-buena", `8x100/10" 3Z1-1EST 4x100/10" AL 1- RESP C3/C5 1- PN 4 POS. 2x100/20" PROG 1-4 2x800 LOCOMOTOR Z1-Z2 200Z1`, 3200);
    const c = plan([conElDelLunes, mitad, buena]);
    expect(c).toMatchObject({ porQue: "forma", titulo: `Natación\n${buena.texto}` });
    expect(c.alternativas?.map((a) => a.clave)).toEqual(["c-buena", "progresada"]);
    // Sus 3.200 m al ritmo de nado de la semana (la mediana de sus nados, s/m), no los 90’ que traía.
    const metros = 3200;
    const ritmo = [2909 / 3400, 2677 / 3200].sort((a, b) => a - b)[0]!;
    expect(c.distanciaPedidaM).toBe(metros);
    expect(c.duracionPedidaS).toBe(Math.round(metros * ritmo));
  });

  it("la primera semana de un BLOQUE NUEVO no crece: una forma +12 % no entra (en el mismo bloque, sí)", () => {
    // 3.600 m frente a 3.200 (+12,5 %): cabe en su techo de una semana de carga, no en la primera de un bloque.
    const mas = forma("d-mas", `8x100/10" 3Z1-1EST 6x100/10" AL 1- RESP C3/C5 1- PN 4 POS. 4x100/20" PROG 1-4 2x800 LOCOMOTOR Z1-Z2 200Z1`, 3600);
    expect(plan([mas]).porQue).toBe("forma");
    expect(plan([mas], SEM[2]!)).toMatchObject({ titulo: vie.titulo, porQue: null });
  });
});

describe("Un texto que no cambia de valor no cambia de escritura (4-nov-2026, caso 1 del banco)", () => {
  it("«4KM Z4» enlaza con su peldaño «4000Z4», pero si su escalera lo deja en el mismo, se queda su texto", () => {
    const SEM: SemanaDelPlanDelGrupo[] = [
      { id: "o", weekStart: "2026-11-02", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
      { id: "d", weekStart: "2026-11-09", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
    ];
    const h = hueco({ id: "km", microcycleId: "o", weekStart: "2026-11-02", dia: 3, disciplina: "carrera", zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo: "Carrera\n4KM Z4", notas: null, carreraId: null, duracionPedidaS: 3020 });
    const enlaces = new Map([["km", { familyId: "fam", peldano: 1, workoutId: 77, nivelRef: 5 }]]);
    // Su escalera no sube (el mismo peldaño).
    const progresion = { elegirPeldano: () => ({ peldano: 1, motivo: "repite_fin_de_escalera" as const }), referenciaEnPeldano: () => 77 };
    const n = planDeDuplicarHuecos({
      origen: SEM[0]!,
      huecosDelOrigen: [h],
      destinos: [SEM[1]!],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo({ semanas: SEM, origen: SEM[0]!, enlaces, progresion }),
    }).destinos[0]!.nuevos[0]!;
    expect(n).toMatchObject({ titulo: "Carrera\n4KM Z4", workoutId: null, familyId: null, duracionPedidaS: 3020 });
  });

  it("y quieto en su peldaño no rota a otra forma ni dice que la regla lo cambió (ronda 3b)", () => {
    const SEM: SemanaDelPlanDelGrupo[] = [
      { id: "o", weekStart: "2026-11-02", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
      { id: "d", weekStart: "2026-11-09", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
    ];
    const h = hueco({ id: "z4", microcycleId: "o", weekStart: "2026-11-02", dia: 3, disciplina: "carrera", zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo: "Carrera\n10'Z1 4x5'Z4/2' 10'Z1", notas: null, carreraId: null, duracionPedidaS: 3000 });
    const enlaces = new Map([["z4", { familyId: "fam", peldano: 2, workoutId: 78, nivelRef: 5 }]]);
    const progresion = { elegirPeldano: () => ({ peldano: 2, motivo: "repite_fin_de_escalera" as const }), referenciaEnPeldano: () => 78 };
    const otra = medirForma({ clave: "otra", origen: "corpus", disciplina: "carrera", texto: "10'Z1 5x4'Z4/1'30 10'Z1", duracionS: 3000, distanciaM: null, workoutId: null })!;
    const n = planDeDuplicarHuecos({
      origen: SEM[0]!,
      huecosDelOrigen: [h],
      destinos: [SEM[1]!],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo({ semanas: SEM, origen: SEM[0]!, enlaces, progresion }),
      formas: { repertorio: [otra], series: new Map([["z4", ["10'Z1 4x5'Z4/2' 10'Z1", "10'Z1 4x5'Z4/2' 10'Z1"]]]) },
    }).destinos[0]!.nuevos[0]!;
    expect(n).toMatchObject({ titulo: h.titulo, porQue: null, motivo: "repite_fin_de_escalera" });
    expect(n.alternativas).toBeUndefined();
  });
});

describe("Una semana de TEST no se repite ni se progresa (ronda 3b, caso 1 del banco)", () => {
  const SEM: SemanaDelPlanDelGrupo[] = [
    { id: "a", weekStart: "2026-10-26", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
    { id: "o", weekStart: "2026-11-02", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
    { id: "d", weekStart: "2026-11-09", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
  ];
  const t = (semana: SemanaDelPlanDelGrupo, id: string, dia: number, disciplina: string, titulo: string, duracionPedidaS: number) =>
    hueco({ id, microcycleId: semana.id, weekStart: semana.weekStart, dia, disciplina, zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo, notas: null, carreraId: null, duracionPedidaS });
  const FARLEK = "Carrera · FARLEK\n20'Z1 5x(2'Z4-1'Z1-2x30\"Z5/30\"Z1-2'Z1) 10'Z1";
  const origen = [
    t(SEM[1]!, "km", 3, "carrera", "Carrera · PRUEBA 3\n4KM Z4", 3020),
    t(SEM[1]!, "pmax", 5, "ciclismo", "Ciclismo · PRUEBA 4\n10x 5\" PMAX 15\"Z6 1' Z1 2'Z2", 5600),
  ];
  const historial = new Map([["a", [t(SEM[0]!, "far", 3, "carrera", FARLEK, 3900), t(SEM[0]!, "nad", 5, "natacion", "Natación\n8x100 Z1", 3000)]]]);
  const plan = () =>
    planDeDuplicarHuecos({
      origen: SEM[1]!,
      huecosDelOrigen: origen,
      destinos: [SEM[2]!],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo({ semanas: SEM, origen: SEM[1]!, huecosDelOrigen: origen, historial }),
    }).destinos[0]!;

  it("el test vuelve a la sesión de entrenamiento de ese día y deporte de la semana de antes, tal cual", () => {
    const n = new Map(plan().nuevos.map((x) => [x.origenId, x]));
    expect(n.get("km")).toMatchObject({ titulo: FARLEK, duracionPedidaS: 3900, motivoDelTexto: "test" });
  });

  it("si no la hay pero su semana tiene un rodaje de bici: ese rodaje, a lo que duraba el test y en su grano (ronda 4b, el C1)", () => {
    const conRodaje = [...origen, t(SEM[1]!, "sab", 6, "ciclismo", "Ciclismo\n120'Z1", 7200)];
    const d = planDeDuplicarHuecos({
      origen: SEM[1]!,
      huecosDelOrigen: conRodaje,
      destinos: [SEM[2]!],
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo({ semanas: SEM, origen: SEM[1]!, huecosDelOrigen: conRodaje, historial }),
    }).destinos[0]!;
    // 93’ de test → 90’ (de 15’ en 15’), el viernes, en vez de quedarse la bici corta.
    expect(d.nuevos.find((x) => x.origenId === "pmax")).toMatchObject({ dia: 5, titulo: "Ciclismo\n90'Z1", duracionPedidaS: 5400, motivoDelTexto: "test_sin_sesion" });
  });

  it("si no la hay (ningún ciclismo el viernes de antes), no entra: queda fuera con su porqué y «Poner» la devuelve (ronda 4, C1)", () => {
    const d = plan();
    expect(d.nuevos.some((x) => x.origenId === "pmax")).toBe(false);
    expect((d.fuera ?? []).find((x) => x.origenId === "pmax")).toMatchObject({ titulo: origen[1]!.titulo, motivoDelTexto: "test_sin_sesion", fueraPorVolumen: true });
  });
});

describe("Lo que cuenta el volumen es lo que se escribe (ronda 3b)", () => {
  it("la sesión nueva de una hermana que choca con un hueco que se queda: la de ORIGEN, la que contó", () => {
    const SEM: SemanaDelPlanDelGrupo[] = [
      { id: "o", weekStart: "2026-11-02", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
      { id: "d", weekStart: "2026-11-09", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
    ];
    const c = (id: string, dia: number, titulo: string, dur: number, disciplina = "carrera") =>
      hueco({ id, microcycleId: "o", weekStart: "2026-11-02", dia, disciplina, zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo, notas: null, carreraId: null, duracionPedidaS: dur });
    const origen = [c("c1", 1, "Carrera\n40'Z1", 2400), c("c5", 5, "Carrera\n40'Z1", 2400), c("b2", 2, "Ciclismo\n90'Z1", 5400, "ciclismo")];
    // El lunes del destino ya tiene una carrera con cambios individuales: la copia del lunes choca.
    const queda = hueco({ id: "x", microcycleId: "d", weekStart: "2026-11-09", dia: 1, disciplina: "carrera", zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo: "Carrera\n30'Z1", notas: null, carreraId: null, duracionPedidaS: 1800 });
    const d = planDeDuplicarHuecos({
      origen: SEM[0]!,
      huecosDelOrigen: origen,
      destinos: [SEM[1]!],
      existentes: new Map([["d", [queda]]]),
      hoy: HOY_ANTES,
      sustituir: true,
      cambios: new Map([["x", 1]]),
      // La regla sube la carrera del lunes (la que choca).
      progresarTexto: (h) =>
        h.id === "c1"
          ? { tipo: "texto", titulo: "Carrera\n45'Z1", duracionPedidaS: 2700, distanciaPedidaM: null, motivo: "sube_palanca", cambia: true }
          : { tipo: "texto", titulo: h.titulo!, duracionPedidaS: h.duracionPedidaS ?? null, distanciaPedidaM: null, motivo: "rodaje_corto", cambia: false },
      volumen: {
        horasOrigen: { carrera: 1.33, ciclismo: 1.5 },
        horasPorSemana: new Map([["d", { carrera: 2.4, ciclismo: 1.5 }]]),
        frecuencia: { carrera: 3, ciclismo: 1 },
      },
    }).destinos[0]!;
    const nueva = d.nuevos.find((x) => x.nueva);
    expect(nueva).toMatchObject({ titulo: "Carrera\n40'Z1", duracionPedidaS: 2400 });
    // Lo escrito (las copias que entran) más lo que se queda (sus 30’) es lo que contó el volumen.
    expect(d.volumen!.escritaS + 1800).toBe(d.volumen!.propuestaS);
  });

  it("y la doctrina de cada destino se mide con sus pasos desde la base (0 en un bloque nuevo), los que usa «Revisar con IA»", () => {
    const SEM: SemanaDelPlanDelGrupo[] = [
      { id: "o", weekStart: "2026-11-02", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
      { id: "d", weekStart: "2026-11-09", microcycleType: "CARGA", mesocycleId: "b", descarga: false, fase: "base" },
      { id: "n", weekStart: "2026-11-16", microcycleType: "CARGA", mesocycleId: "otro", descarga: false, fase: "base" },
    ];
    const h = hueco({ id: "r", microcycleId: "o", weekStart: "2026-11-02", dia: 1, disciplina: "carrera", titulo: "Carrera\n40'Z1", familyId: null, peldano: null, workoutId: null, fijado: true });
    const p = planDeDuplicarHuecos({ origen: SEM[0]!, huecosDelOrigen: [h], destinos: [SEM[1]!, SEM[2]!], existentes: new Map(), hoy: HOY_ANTES, sustituir: false });
    expect(p.destinos.map((x) => x.pasosDesdeLaBase)).toEqual([1, 0]);
  });
});

/*
 * Adarraga, PRODUCCIÓN (3-nov-2026): duplicar la 2-nov (IMPACTO) a la 9-nov
 * (CARGA), que ya tenía su semana escrita y tres carreras con cambios
 * individuales. Los textos, los suyos de TP.
 */
describe("Adarraga 2-nov → 9-nov: ninguna sesión desaparece en silencio y su serie manda sobre «otra forma»", () => {
  const B = "bloque";
  const sem = (id: string, weekStart: string, microcycleType: string): SemanaDelPlanDelGrupo => ({
    id,
    weekStart,
    microcycleType,
    mesocycleId: B,
    descarga: false,
    fase: "base",
  });
  const semanas = [sem("s19", "2026-10-19", "CARGA"), sem("s26", "2026-10-26", "CARGA"), sem("s02", "2026-11-02", "IMPACTO"), sem("s09", "2026-11-09", "CARGA")];
  const [S19, S26, S02, S09] = semanas as [SemanaDelPlanDelGrupo, SemanaDelPlanDelGrupo, SemanaDelPlanDelGrupo, SemanaDelPlanDelGrupo];
  const t = (s: SemanaDelPlanDelGrupo, id: string, dia: number, disciplina: string, titulo: string, duracionPedidaS: number | null = null, distanciaPedidaM: number | null = null) =>
    hueco({ id, microcycleId: s.id, weekStart: s.weekStart, dia, disciplina, zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo, notas: null, carreraId: null, duracionPedidaS, distanciaPedidaM });
  const cuerpo = (h: HuecoDelGrupo) => partirLibre(h.titulo!).cuerpo;

  const SERIE_MX = (z8: string, z6: number) => `Carrera\n12' Z1\n4x30" Progresivos\n2x(${z8} r=2')R=5'Z1\n${z6}x2'Z6/2' suaves\n5' suaves`;
  const MIERCOLES = `Natación\n4x150/15" 50Z1-25BZ\n8x50/10" 25PMD-25prog\n4x150/15" AL VML\n8x25/10" Prog 1-4\n4x150/15" 25 sensaciones - 25 Z1\n8x50/10" 25X-25Z1`;
  const JUEVES = (n: number) =>
    `Natación\n2x200/20" pa tubo\n2x\n4x25/20" AL OND SUB\n2x100/10" VML\n200/20" resp c3/c5\n6x50/10" 1Z1-1PROGZ3\n-----\n${n}x75/10" Z2\n-----\n200Z1`;
  const JUEVES_19 = `Natación\n12x50/10" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x300/10 MAT CRUZ 12x50/10" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 8x50/10" PROG 1-3 2x300/10 MAT CRUZ`;

  describe("BUG 1: las carreras que chocan con un hueco que se queda van a `fuera` con su porqué", () => {
    const origen = [
      t(S02, "lun-carrera", 1, "carrera", "Carrera\n50'Z1", 3000, 10900),
      t(S02, "mie-carrera", 3, "carrera", SERIE_MX(`4x20"Z8`, 3), 3940, 14200),
      t(S02, "mie-nado", 3, "natacion", MIERCOLES, 3220, 2800),
      t(S02, "vie-carrera", 5, "carrera", `Carrera\n6x40" Progresivos`, 3420, 12800),
      t(S02, "mar-bici", 2, "ciclismo", "Ciclismo\n100'Z1", 6000),
    ];
    // Su 9-nov: las tres carreras con cambios individuales (se quedan) y lo demás (se sustituye).
    const suyas = [
      t(S09, "d-lun-carrera", 1, "carrera", "Carrera\n50'Z1", 3000, 10900),
      t(S09, "d-mie-carrera", 3, "carrera", SERIE_MX(`3x30"Z8`, 4), 3960, 14600),
      t(S09, "d-vie-carrera", 5, "carrera", `Carrera\n6x40" Progresivos`, 3720, 14000),
      t(S09, "d-mie-nado", 3, "natacion", MIERCOLES, 3220, 2800),
      t(S09, "d-mar-bici", 2, "ciclismo", "Ciclismo\n100'Z1", 6000),
    ];
    const cambios = new Map([
      ["d-lun-carrera", 1],
      ["d-mie-carrera", 1],
      ["d-vie-carrera", 1],
    ]);
    const plan = (extra: Partial<Parameters<typeof planDeDuplicarHuecos>[0]> = {}) =>
      planDeDuplicarHuecos({ origen: S02, huecosDelOrigen: origen, destinos: [S09], existentes: new Map([["s09", suyas]]), hoy: HOY_ANTES, sustituir: true, cambios, ...extra }).destinos[0]!;

    it("cada sesión del origen está en `nuevos` o en `fuera`; las tres carreras, fuera por cambios individuales", () => {
      const d = plan();
      expect(d.chocan).toBe(3);
      expect([...d.nuevos, ...(d.fuera ?? [])].map((n) => n.origenId).sort()).toEqual(origen.map((h) => h.id).sort());
      expect((d.fuera ?? []).map((n) => [n.origenId, n.fueraPor])).toEqual([
        ["lun-carrera", "cambios_individuales"],
        ["mie-carrera", "cambios_individuales"],
        ["vie-carrera", "cambios_individuales"],
      ]);
      expect(d.nuevos.map((n) => n.origenId)).toEqual(["mar-bici", "mie-nado"]);
    });

    it("«Poner» no la mete: lo individual no se pisa", () => {
      const ediciones = edicionesPorSemana([{ semana: "s09", origen: "lun-carrera", accion: "poner" }]);
      const d = plan({ ediciones });
      expect(d.nuevos.map((n) => n.origenId)).not.toContain("lun-carrera");
      expect((d.fuera ?? []).find((n) => n.origenId === "lun-carrera")?.fueraPor).toBe("cambios_individuales");
    });

    it("la vista previa la enseña con lo que se queda en su día", () => {
      const lineas = lineasDelDestino(plan(), () => null, new Map());
      expect(lineas.find((l) => l.sourceId === "mie-carrera")).toMatchObject({ fuera: true, fueraPor: "cambios_individuales", queda: SERIE_MX(`3x30"Z8`, 4) });
      expect(lineas.filter((l) => l.fueraPor).map((l) => l.sourceId)).toEqual(["lun-carrera", "mie-carrera", "vie-carrera"]);
    });

    it("el volumen cuenta lo que se queda, y una CARGA tras un IMPACTO (menos horas en el mapa) no pierde una sesión", () => {
      // El mapa baja un 4 % (la CARGA tras el IMPACTO): no es una descarga.
      const d = plan({
        volumen: {
          horasOrigen: { natacion: 1, ciclismo: 2, carrera: 3 },
          horasPorSemana: new Map([["s09", { natacion: 0.96, ciclismo: 1.92, carrera: 2.88 }]]),
        },
      });
      const suma = origen.reduce((n, h) => n + (h.duracionPedidaS ?? 0), 0);
      expect(d.volumen?.progresadaS).toBe(suma - (3000 + 3940 + 3420) + (3000 + 3960 + 3720));
      expect((d.fuera ?? []).filter((n) => !n.fueraPor)).toEqual([]);
      expect(d.nuevos.map((n) => n.origenId)).toEqual(["mar-bici", "mie-nado"]);
    });
  });

  describe("BUG 2: si su serie decide (meseta o racha), sigue su serie y no rota", () => {
    const forma = (clave: string, texto: string, disciplina: string, distanciaM: number | null = null) =>
      medirForma({ clave, origen: "corpus", disciplina, texto, duracionS: 3600, distanciaM, workoutId: null })!;
    // Las mismas piezas en otro orden: otra forma de su repertorio, misma función, mismos metros.
    const MIERCOLES_OTRA = `8x50/10" 25PMD-25prog\n4x150/15" 50Z1-25BZ\n8x25/10" Prog 1-4\n4x150/15" AL VML\n8x50/10" 25X-25Z1\n4x150/15" 25 sensaciones - 25 Z1`;
    // (Su 6x50 con la Z3, dentro de su `2x` como en el jueves: fuera, la Z3 se queda en la mitad y otra forma no baja
    // su calidad, 4-nov-2026.)
    const JUEVES_OTRA = `2x200/20" pa tubo\n2x\n6x50/10" 1Z1-1PROGZ3\n4x25/20" AL OND SUB\n2x100/10" VML\n200/20" resp c3/c5\n-----\n15x75/10" Z2\n-----\n200Z1`;
    const repertorio = [forma("mie-otra", MIERCOLES_OTRA, "natacion", 2800), forma("jue-otra", JUEVES_OTRA, "natacion", 3400)];

    const plan = (origen: HuecoDelGrupo[], historial: Map<string, HuecoDelGrupo[]>) => {
      const base = { semanas, origen: S02, huecosDelOrigen: origen, historial };
      return planDeDuplicarHuecos({
        origen: S02,
        huecosDelOrigen: origen,
        destinos: [S09],
        existentes: new Map(),
        hoy: HOY_ANTES,
        sustituir: false,
        progresarTexto: progresionDeTextosDelGrupo(base),
        formas: { repertorio, series: seriesDeLosTextos(base) },
      }).destinos[0]!;
    };

    it("MESETA de un NADO idéntico dos semanas (el miércoles, 26-oct y 2-nov): rota a otra forma con sus mismos metros (ronda 4, doctrina #12)", () => {
      const mie = t(S02, "mie", 3, "natacion", MIERCOLES, 3220, 2800);
      // Precondición: su repertorio SÍ trae otra forma para él.
      expect(formasNuevas({ actual: { texto: cuerpo(mie), disciplina: "natacion", distanciaM: 2800 }, repertorio }).map((x) => x.clave)).toContain("mie-otra");
      const d = plan([mie], new Map([["s26", [t(S26, "mie26", 3, "natacion", MIERCOLES, 3220, 2800)]]]));
      expect(d.nuevos[0]).toMatchObject({ titulo: `Natación
${MIERCOLES_OTRA}`, porQue: "forma", distanciaPedidaM: 2800 });
      // La suya, como alternativa.
      expect(d.nuevos[0]!.alternativas?.some((a) => a.origen === "progresada" && a.titulo === MIERCOLES)).toBe(true);
    });

    it("una meseta de una sola semana (sin la anterior igual) no rota: su serie aún no dice «copiado»", () => {
      const mie = t(S02, "mie", 3, "natacion", MIERCOLES, 3220, 2800);
      const d = plan([mie], new Map());
      expect(d.nuevos[0]!.titulo).toBe(MIERCOLES);
    });

    it("RACHA (+2 dos semanas seguidas): repite su paso y no rota", () => {
      const jue = t(S02, "jue", 4, "natacion", JUEVES(14), 3768, 3250);
      const historial = new Map([
        ["s26", [t(S26, "jue26", 4, "natacion", JUEVES(12), 3189, 3100)]],
        ["s19", [t(S19, "jue19", 4, "natacion", JUEVES(10), 3000, 2950)]],
      ]);
      const d = plan([jue], historial);
      expect(d.nuevos[0]).toMatchObject({ titulo: JUEVES(16), motivoDelTexto: "racha", porQue: "racha" });
      expect(d.nuevos[0]!.alternativas).toBeUndefined();
    });

    it("un salto suelto no es su serie (doctrina #7): el jueves real (el 19-oct era otro nado; 12→14 una vez) sí rota", () => {
      const jue = t(S02, "jue", 4, "natacion", JUEVES(14), 3768, 3250);
      const historial = new Map([
        ["s26", [t(S26, "jue26", 4, "natacion", JUEVES(12), 3189, 3100)]],
        ["s19", [t(S19, "jue19", 4, "natacion", JUEVES_19, 2496, 2800)]],
      ]);
      const d = plan([jue], historial);
      expect(d.nuevos[0]!.motivoDelTexto).not.toBe("racha");
      expect(d.nuevos[0]!.porQue).toBe("forma");
    });
  });
});

describe("Bloque nuevo TRAS UNA DESCARGA → PUNTO MEDIO entre su base y su impacto (7-nov-2026, textos del caso 11)", () => {
  // Adarraga: el bloque B1 empieza el 28-sep (su base) y acaba en el IMPACTO del 12-oct. En el caso 11 real el 19-oct
  // ya empieza B2 (sin descarga); con descarga, el 19-oct es la REC de B1 y B2 empieza el 26-oct.
  const sem = (id: string, weekStart: string, microcycleType: string, mesocycleId: string): SemanaDelPlanDelGrupo => ({
    id,
    weekStart,
    microcycleType,
    mesocycleId,
    descarga: microcycleType === "REC",
    fase: "base",
  });
  const comunes = [sem("s28", "2026-09-28", "CARGA", "B1"), sem("o05", "2026-10-05", "CARGA", "B1"), sem("o12", "2026-10-12", "IMPACTO", "B1")];
  const [S28, O05, O12] = comunes as [SemanaDelPlanDelGrupo, SemanaDelPlanDelGrupo, SemanaDelPlanDelGrupo];
  const R19 = sem("r19", "2026-10-19", "REC", "B1");
  const C26 = sem("c26", "2026-10-26", "CARGA", "B2");
  const O19 = sem("o19", "2026-10-19", "CARGA", "B2");
  const t = (s: SemanaDelPlanDelGrupo, id: string, dia: number, disciplina: string, titulo: string, duracionPedidaS: number | null = null, distanciaPedidaM: number | null = null) =>
    hueco({ id, microcycleId: s.id, weekStart: s.weekStart, dia, disciplina, zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo, notas: null, carreraId: null, duracionPedidaS, distanciaPedidaM });
  // 2026-09-28 CARGA
  const S28_H = [
    t(S28, "s28-1-car", 1, "carrera", "Carrera\n30'Z1", 1800, 6554),
    t(S28, "s28-1-nat", 1, "natacion", "Natación\n2X 8x75/15\" 1-Z1 1-M/BZ/ESP 8x25/10\" 1-PN OND 1-PN PROG 200/20\" TUBO pa", 1978, 2000),
    t(S28, "s28-2-cic", 2, "ciclismo", "Ciclismo\n90'Z1", 5400, null),
    t(S28, "s28-3-car", 3, "carrera", "Carrera\n16'Z1 4x40\" PROG 8x1'Z5/1'Z1 10'Z1", 3000, 10260),
    t(S28, "s28-3-nat", 3, "natacion", "Natación\n3x100/10\" 75Z1-25DESC 6x100/10\" AL N1BZO 6x50/10\" PROG 1-3 (Z1-Z2) 6x100/10\" br pa tubo (25 REM-25Z1) 6x50/10\" PROG 1-3 (Z1-Z2)", 1881, 2100),
    t(S28, "s28-4-cic", 4, "ciclismo", "Ciclismo\n4x15' faciles.", 4320, null),
    t(S28, "s28-4-nat", 4, "natacion", "Natación\n12x50/10\" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x200/10 MAT CRUZ 12x50/10\" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 2x200/10 MAT CRUZ", 1804, 2000),
    t(S28, "s28-5-car", 5, "carrera", "Carrera\n20'Z1 3x4'Z4/2' 10'Z1", 2880, 10700),
    t(S28, "s28-5-nat", 5, "natacion", "Natación\n4x150/10\" pa AL Z1 2x 4x75/10\" 25Z1-25PN ESP-25Z1 4x25/10\" PROG 1-4 -------- 2x 4x25/30\" SUB OND 200z1 respc3/c5", 1834, 2000),
    t(S28, "s28-6-cic", 6, "ciclismo", "Ciclismo\n120'Z1", 7200, null),
  ];
  // 2026-10-05 CARGA
  const O05_H = [
    t(O05, "o05-1-car", 1, "carrera", "Carrera\n30'Z1", 1800, 6554),
    t(O05, "o05-1-nat", 1, "natacion", "Natación\n2X 8x75/15\" 1-Z1 1-M/BZ/ESP 8x25/10\" 1-PN OND 1-PN PROG 200/20\" TUBO pa", 1978, 2000),
    t(O05, "o05-2-cic", 2, "ciclismo", "Ciclismo\n90'Z1", 5400, null),
    t(O05, "o05-3-car", 3, "carrera", "Carrera\n16'Z1 4x40\" PROG 10x1'Z5/1'Z1 10'Z1", 3240, null),
    t(O05, "o05-3-nat", 3, "natacion", "Natación\n3x100/10\" 75Z1-25DESC 6x100/10\" AL N1BZO 6x50/10\" PROG 1-3 (Z1-Z2) 6x100/10\" br pa tubo (25 REM-25Z1) 6x50/10\" PROG 1-3 (Z1-Z2)", 1881, 2100),
    t(O05, "o05-4-cic", 4, "ciclismo", "Ciclismo\n4x17' faciles.", 4800, null),
    t(O05, "o05-4-nat", 4, "natacion", "Natación\n12x50/10\" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x200/10 MAT CRUZ 12x50/10\" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 2x200/10 MAT CRUZ", 1804, 2000),
    t(O05, "o05-5-car", 5, "carrera", "Carrera\n30'Z1", 1800, 6554),
    t(O05, "o05-5-nat", 5, "natacion", "Natación\n4x150/10\" pa AL Z1 2x 4x75/10\" 25Z1-25PN ESP-25Z1 4x25/10\" PROG 1-4 -------- 2x 4x25/30\" SUB OND 200z1 respc3/c5", 1834, 2000),
    t(O05, "o05-6-cic", 6, "ciclismo", "Ciclismo\n135'Z1", 8100, null),
    t(O05, "o05-7-car", 7, "carrera", "Carrera\n20'Z1 4x4'Z4/2' 10'Z1", 3240, null),
  ];
  // 2026-10-12 IMPACTO
  const O12_H = [
    t(O12, "o12-1-car", 1, "carrera", "Carrera\n35'Z1", 2100, 7646),
    t(O12, "o12-1-nat", 1, "natacion", "Natación\n2X 8x75/15\" 1-Z1 1-M/BZ/ESP 400/20\" TUBO pa 8x25/10\" 1-PN OND 1-PN PROG 400/20\" TUBO pa", 2286, 2400),
    t(O12, "o12-2-cic", 2, "ciclismo", "Ciclismo\n90'Z1", 5400, null),
    t(O12, "o12-3-car", 3, "carrera", "Carrera\n16'Z1 4x40\" PROG 4x1'Z5/1'Z1/1'Z6/1'Z1 10'Z1", 2960, 10092),
    t(O12, "o12-3-nat", 3, "natacion", "Natación\n3x100/10\" 75Z1-25DESC 8x100/10\" AL N1BZO 8x50/10\" PROG 1-3 (Z1-Z2) 8x100/10\" br pa tubo (25 REM-25Z1) 8x50/10\" PROG 1-3 (Z1-Z2)", 2421, 2700),
    t(O12, "o12-4-cic", 4, "ciclismo", "Ciclismo\n4x20' faciles.", 5520, null),
    t(O12, "o12-4-nat", 4, "natacion", "Natación\n12x50/10\" 12,5 X- 37,5 Z1 4M-4ESP-4BZ 2x200/10 MAT CRUZ 12x50/10\" 25TCA - 25Z1 4 recobro tocando cabeza 4 recobro tocando agua 4 recobro brazo estirado 8x50/10\" PROG 1-3 2x200/10 MAT CRUZ", 2188, 2400),
    t(O12, "o12-5-car", 5, "carrera", "Carrera\n35'Z1", 2100, 7646),
    t(O12, "o12-5-nat", 5, "natacion", "Natación\n4x150/10\" pa AL Z1 2x 6x75/10\" 25Z1-25PN ESP-25Z1 6x25/10\" PROG 1-4 -------- 2x 6x25/30\" SUB OND 200z1 respc3/c5", 2338, 2500),
    t(O12, "o12-6-car", 6, "carrera", "Carrera\n60'Z1", 3600, 13108),
    t(O12, "o12-7-cic", 7, "ciclismo", "Ciclismo\n160'Z1", 9600, null),
  ];
  const historial = new Map([
    ["s28", S28_H],
    ["o05", O05_H],
  ]);
  // El mapa del grupo pide ×0,927 sobre el IMPACTO (10,43 h); el punto medio es (8,92 + 11,25) / 2 = 10,08 h.
  const MAPA_CARGA = { natacion: 3.07, ciclismo: 5.52, carrera: 3.68 };
  const volumen = {
    horasOrigen: { natacion: 3.31, ciclismo: 5.96, carrera: 3.97 },
    horasPorSemana: new Map([
      ["o19", MAPA_CARGA],
      ["r19", { natacion: 2.32, ciclismo: 4.17, carrera: 2.78 }],
      ["c26", MAPA_CARGA],
    ]),
  };
  /** Con descarga: se duplica el IMPACTO a la REC y a la primera CARGA de B2 (la que se mira). Sin ella, el caso 11 real. */
  const plan = (conHistoria = true, conDescarga = true) => {
    const semanas = conDescarga ? [...comunes, R19, C26] : [...comunes, O19];
    const destinos = conDescarga ? [R19, C26] : [O19];
    const base = { semanas, origen: O12, huecosDelOrigen: O12_H, historial: conHistoria ? historial : new Map<string, HuecoDelGrupo[]>() };
    return planDeDuplicarHuecos({
      origen: O12,
      huecosDelOrigen: O12_H,
      destinos,
      existentes: new Map(),
      hoy: HOY_ANTES,
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo(base),
      volumen,
    }).destinos[destinos.length - 1]!;
  };
  const de = (d: ReturnType<typeof plan>, id: string) => d.nuevos.find((n) => n.origenId === id);

  it("el objetivo de horas es el punto medio de su base (28-sep) y su impacto (12-oct), no la razón del mapa", () => {
    const d = plan();
    expect(d.pasosDesdeLaBase).toBe(0);
    expect(d.volumen).toMatchObject({ origenS: 40513, objetivoS: Math.round((32097 + 40513) / 2) });
  });

  it("cada sesión cuya serie llega a su base va a su punto medio, y lo dice («punto medio»)", () => {
    const d = plan();
    expect(de(d, "o12-4-cic")).toMatchObject({ titulo: "Ciclismo\n4x17' faciles.", duracionPedidaS: 5520 - 4 * 180, porQue: "punto medio", motivoDelTexto: "punto_medio" });
    expect(de(d, "o12-7-cic")).toMatchObject({ titulo: "Ciclismo\n140'Z1", duracionPedidaS: 8400, porQue: "punto medio" });
    expect(de(d, "o12-3-nat")!.titulo).toContain(`7x100/10" AL N1BZO 7x50/10"`);
    expect(de(d, "o12-5-nat")!.titulo).toContain(`2x 5x75/10"`);
    // 30’ (base) → 35’ (impacto): 32,5’ en su grano de 5’, el empate hacia la base.
    expect(de(d, "o12-1-car")).toMatchObject({ titulo: "Carrera\n30'Z1", porQue: "punto medio" });
    // Lo que no subió en el bloque (90’ las tres semanas) no se toca.
    expect(de(d, "o12-2-cic")).toMatchObject({ titulo: "Ciclismo\n90'Z1" });
  });

  it("la semana queda en su punto medio (dentro de su tolerancia) y no se quita ninguna sesión", () => {
    const d = plan();
    expect(d.fuera ?? []).toEqual([]);
    expect(d.nuevos).toHaveLength(O12_H.length);
    const objetivo = d.volumen!.objetivoS;
    expect(Math.abs(d.volumen!.escritaS - objetivo)).toBeLessThanOrEqual(0.03 * objetivo);
  });

  it("sin la base (no hay historia), como antes: la copia del impacto y no se sube ni se baja", () => {
    const d = plan(false);
    expect(d.nuevos.map((n) => n.titulo)).toEqual(O12_H.map((h) => h.titulo));
    expect(d.volumen!.propuestaS).toBe(d.volumen!.progresadaS);
  });

  it("caso 11 real (IMPACTO → CARGA del bloque siguiente, sin descarga entre medias): sin punto medio, como una carga normal desde la N", () => {
    const d = plan(true, false);
    expect(d.pasosDesdeLaBase).toBe(0);
    expect(d.nuevos.some((n) => n.porQue === "punto medio")).toBe(false);
    expect(d.volumen!.puntoMedio).toBeUndefined();
    // El objetivo vuelve a ser el del mapa (×0,927 sobre el impacto), disciplina a disciplina (lo suyo × la razón de su
    // mapa, ronda 4), y lo que ya pasa de él no se recorta.
    expect(d.volumen!.objetivoS).toBe(Math.round(10760 * (3.68 / 3.97) + 9233 * (3.07 / 3.31) + 20520 * (5.52 / 5.96)));
    expect(de(d, "o12-4-cic")!.titulo).toBe("Ciclismo\n4x20' faciles.");
    expect(de(d, "o12-7-cic")!.titulo).toBe("Ciclismo\n160'Z1");
  });
});

describe("D→C: la N es la DESCARGA y la N+1 la primera carga del bloque nuevo (7-nov-2026, banco v2)", () => {
  // Un bloque de 6 cargas (su base, el 5-ene; su IMPACTO, el 9-feb), su REC el 16-feb y B2 el 23-feb.
  const sem = (id: string, weekStart: string, microcycleType: string, mesocycleId: string): SemanaDelPlanDelGrupo => ({
    id,
    weekStart,
    microcycleType,
    mesocycleId,
    descarga: microcycleType === "REC",
    fase: "base",
  });
  const lunes = ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26", "2026-02-02", "2026-02-09"];
  const cargas = lunes.map((l, i) => sem(`w${i + 1}`, l, i === 5 ? "IMPACTO" : "CARGA", "B1"));
  const REC = sem("rec", "2026-02-16", "REC", "B1");
  const NUEVA = sem("nueva", "2026-02-23", "CARGA", "B2");
  const semanas = [...cargas, REC, NUEVA];
  const t = (s: SemanaDelPlanDelGrupo, id: string, dia: number, disciplina: string, titulo: string, duracionPedidaS: number | null = null) =>
    hueco({ id, microcycleId: s.id, weekStart: s.weekStart, dia, disciplina, zona: null, familyId: null, peldano: null, workoutId: null, nivelRef: null, fijado: true, titulo, notas: null, carreraId: null, duracionPedidaS });
  // El rodillo 15’→20’ y el largo de bici 120’→170’ a lo largo del bloque; la carrera, 30’→35’.
  const rodillo = [15, 16, 17, 18, 19, 20];
  const largo = [120, 130, 140, 150, 160, 170];
  const carrera = [30, 30, 30, 35, 35, 35];
  const historial = new Map(
    cargas.map((s, i) => [
      s.id,
      [
        t(s, `${s.id}-rod`, 4, "ciclismo", `Ciclismo\n4x${rodillo[i]}' faciles.`, 4 * rodillo[i]! * 60),
        t(s, `${s.id}-lar`, 6, "ciclismo", `Ciclismo\n${largo[i]}'Z1`, largo[i]! * 60),
        t(s, `${s.id}-car`, 2, "carrera", `Carrera\n${carrera[i]}'Z1`, carrera[i]! * 60),
      ],
    ]),
  );
  // La descarga recortó el rodillo y el largo; la carrera de la descarga es MÁS larga que la del bloque (la cambió).
  const DESCARGA = [
    t(REC, "rec-rod", 4, "ciclismo", "Ciclismo\n4x12' faciles.", 2880),
    t(REC, "rec-lar", 6, "ciclismo", "Ciclismo\n100'Z1", 6000),
    t(REC, "rec-car", 2, "carrera", "Carrera\n50'Z1", 3000),
  ];
  const plan = (conHistoria = true) => {
    const base = { semanas, origen: REC, huecosDelOrigen: DESCARGA, historial: conHistoria ? historial : new Map<string, HuecoDelGrupo[]>() };
    return planDeDuplicarHuecos({
      origen: REC,
      huecosDelOrigen: DESCARGA,
      destinos: [NUEVA],
      existentes: new Map(),
      hoy: "2026-01-01",
      sustituir: false,
      progresarTexto: progresionDeTextosDelGrupo(base),
      volumen: { horasOrigen: { ciclismo: 2, carrera: 1, natacion: 1 }, horasPorSemana: new Map([["nueva", { ciclismo: 2.6, carrera: 1.3, natacion: 1.3 }]]) },
    }).destinos[0]!;
  };
  const de = (d: ReturnType<typeof plan>, id: string) => d.nuevos.find((n) => n.origenId === id)!;

  it("su punto de partida no es la descarga sino su sesión del bloque: base y impacto, aunque la base esté a 6 semanas", () => {
    const d = plan();
    // 4x15’ (base) y 4x20’ (impacto): 17,5’ → 4x17’, no el 4x12’ recortado.
    expect(de(d, "rec-rod")).toMatchObject({ titulo: "Ciclismo\n4x17' faciles.", porQue: "punto medio", duracionPedidaS: 4080 });
    // 120’ y 170’: 145’ (no se queda en los 100’ de la descarga).
    expect(de(d, "rec-lar")).toMatchObject({ titulo: "Ciclismo\n145'Z1", porQue: "punto medio" });
  });

  it("una sesión de la descarga que ya mide más que su punto medio no se baja a él (solo el volumen la acerca a sus horas)", () => {
    const car = de(plan(), "rec-car");
    expect(car.motivoDelTexto).not.toBe("punto_medio");
    expect(["Carrera\n50'Z1", "Carrera\n45'Z1", "Carrera\n40'Z1", "Carrera\n35'Z1"]).toContain(car.titulo);
  });

  it("las horas: el objetivo es el punto medio de la base y el impacto, y la semana sube hacia él", () => {
    const d = plan();
    const baseS = (4 * 15 + 120 + 30) * 60;
    const impactoS = (4 * 20 + 170 + 35) * 60;
    expect(d.volumen).toMatchObject({ objetivoS: Math.round((baseS + impactoS) / 2), puntoMedio: { baseS, impactoS } });
    expect(d.volumen!.escritaS).toBeGreaterThan(d.volumen!.origenS);
  });

  it("sin el bloque anterior (no hay historia), como antes: la copia de la descarga", () => {
    const d = plan(false);
    expect(d.nuevos.map((n) => n.titulo).sort()).toEqual(DESCARGA.map((h) => h.titulo).sort());
  });

  it("producción lee el bloque anterior ENTERO, de su base a su impacto, no solo las 3 semanas de la serie", () => {
    expect(semanasQueLeeLaProgresion(semanas, REC, [NUEVA]).map((s) => s.id)).toEqual(["w6", "w5", "w4", "w3", "w2", "w1"]);
    expect(semanasAnteriores(semanas, REC).map((s) => s.id)).toEqual(["w6", "w5", "w4"]);
  });

  describe("ronda 4: bici y carrera vuelven a la ESTRUCTURA de su bloque (C27-C33 del AJUSTE)", () => {
    // El bloque lleva una calidad de carrera el viernes (3x4'Z4 → 3x8'Z4) y un nado el lunes; la descarga cambió la
    // calidad por un «muy suave» y el nado por otro suyo.
    const calidad = [4, 5, 6, 6, 7, 8];
    const conBloque = new Map(
      cargas.map((s, i) => [
        s.id,
        [
          ...historial.get(s.id)!,
          t(s, `${s.id}-cal`, 5, "carrera", `Carrera\n15'Z1 3x${calidad[i]}'Z4/2' 10'Z1`, (25 + 3 * calidad[i]! + 4) * 60),
          t(s, `${s.id}-nad`, 1, "natacion", `Natación\n${6 + i}x200/20" Z1`, (6 + i) * 240),
        ],
      ]),
    );
    const DESCARGA_SUAVE = [...DESCARGA, t(REC, "rec-sua", 5, "carrera", "Carrera\nmuy suave", 2400), t(REC, "rec-nad", 1, "natacion", `Natación\n4x300/20" Z1 AL`, 1500)];
    const d = () =>
      planDeDuplicarHuecos({
        origen: REC,
        huecosDelOrigen: DESCARGA_SUAVE,
        destinos: [NUEVA],
        existentes: new Map(),
        hoy: "2026-01-01",
        sustituir: false,
        progresarTexto: progresionDeTextosDelGrupo({ semanas, origen: REC, huecosDelOrigen: DESCARGA_SUAVE, historial: conBloque }),
      }).destinos[0]!;

    it("la sesión de recuperar de la descarga deja su sitio a la del bloque de su día, a su punto medio (4’ y 8’ → 6’)", () => {
      const r = d();
      const viernes = r.nuevos.filter((n) => n.dia === 5 && n.disciplina === "carrera");
      expect(viernes).toHaveLength(1);
      expect(viernes[0]).toMatchObject({ titulo: "Carrera\n15'Z1 3x6'Z4/2' 10'Z1", porQue: "punto medio" });
    });

    it("el nado sigue desde la descarga (sus nados del bloque nuevo), no vuelve al del bloque", () => {
      const nado = d().nuevos.find((n) => n.disciplina === "natacion")!;
      expect(nado.titulo).toBe(`Natación\n4x300/20" Z1 AL`);
    });
  });

  describe("ronda 4b: lo que reprodujo el validador", () => {
    const tres = ["2026-01-05", "2026-01-12", "2026-01-19"].map((l, i) => sem(`v${i + 1}`, l, i === 2 ? "IMPACTO" : "CARGA", "B1"));
    const REC3 = sem("rec3", "2026-01-26", "REC", "B1");
    const NUEVA3 = sem("nueva3", "2026-02-02", "CARGA", "B2");
    const semanas3 = [...tres, REC3, NUEVA3];
    const plan3 = (historial: Map<string, HuecoDelGrupo[]>, descarga: HuecoDelGrupo[], extra: Partial<Parameters<typeof planDeDuplicarHuecos>[0]> = {}) =>
      planDeDuplicarHuecos({
        origen: REC3,
        huecosDelOrigen: descarga,
        destinos: [NUEVA3],
        existentes: new Map(),
        hoy: "2026-01-01",
        sustituir: false,
        progresarTexto: progresionDeTextosDelGrupo({ semanas: semanas3, origen: REC3, huecosDelOrigen: descarga, historial }),
        ...extra,
      }).destinos[0]!;

    it("la de la descarga que se queda la suya va al DÍA de su sesión del bloque: ni dos el sábado ni el domingo vacío (C29)", () => {
      const cal = [2, 3, 3];
      const lar = [70, 80, 90];
      const historial = new Map(
        tres.map((s, i) => [
          s.id,
          [t(s, `${s.id}-sab`, 6, "ciclismo", `Ciclismo\n${cal[i]}x10'Z5/8'`, 7200), t(s, `${s.id}-dom`, 7, "ciclismo", `Ciclismo\n${lar[i]}'Z1`, lar[i]! * 60)],
        ]),
      );
      const d = plan3(historial, [t(REC3, "rec-sab", 6, "ciclismo", "Ciclismo\n120'Z1", 7200)]);
      expect(d.nuevos.filter((n) => n.dia === 6).map((n) => n.titulo)).toEqual(["Ciclismo\n2x10'Z5/8'"]);
      expect(d.nuevos.filter((n) => n.dia === 7).map((n) => n.titulo)).toEqual(["Ciclismo\n120'Z1"]);
    });

    it("lo que solo estuvo en el impacto (su pico) entra, pero el volumen lo deja fuera si su disciplina ya pasa lo suyo (ronda 4c)", () => {
      const historial = new Map(tres.map((s, i) => [s.id, i === 2 ? [t(s, `${s.id}-cal`, 5, "carrera", "Carrera\n15'Z1 3x8'Z4/2' 10'Z1", 3600)] : [t(s, `${s.id}-bic`, 6, "ciclismo", "Ciclismo\n100'Z1", 6000)]]));
      const descarga = [t(REC3, "rec-bic", 6, "ciclismo", "Ciclismo\n100'Z1", 6000)];
      const volumen = { horasOrigen: { ciclismo: 1, carrera: 1, natacion: 1 }, horasPorSemana: new Map([["nueva3", { ciclismo: 1, carrera: 1, natacion: 1 }]]) };
      const d = plan3(historial, descarga, { volumen });
      // La carrera del impacto (pico) pasaría lo de la carrera en su punto medio: queda fuera, con «Poner».
      expect(d.nuevos.some((n) => n.origenId === "bloque:v3-cal")).toBe(false);
      expect((d.fuera ?? []).find((n) => n.origenId === "bloque:v3-cal")).toMatchObject({ fueraPorVolumen: true });
    });

    it("no se cambia al día que ocupa un hueco de su deporte que se queda por sus cambios individuales", () => {
      const calidad = [4, 6, 8];
      const historial = new Map(tres.map((s, i) => [s.id, [t(s, `${s.id}-cal`, 5, "carrera", `Carrera\n15'Z1 3x${calidad[i]}'Z4/2' 10'Z1`, 2400)]]));
      const yaVie = t(NUEVA3, "ya-vie", 5, "carrera", "Carrera\n40'Z1", 2400);
      const d = plan3(historial, [t(REC3, "rec-sua", 3, "carrera", "Carrera\nmuy suave", 2400)], { existentes: new Map([["nueva3", [yaVie]]]), cambios: new Map([["ya-vie", 2]]), sustituir: true });
      const carreras = d.nuevos.filter((n) => n.disciplina === "carrera");
      expect(carreras.every((n) => n.dia !== 5)).toBe(true);
      expect(carreras).toHaveLength(1);
    });

    it("la sesión del bloque que ocupa el sitio de la de recuperar lleva SU envoltorio (zona, tipo, notas, hora, cabecera)", () => {
      const calidad = [4, 6, 8];
      const historial = new Map(
        tres.map((s, i) => [
          s.id,
          [{ ...t(s, `${s.id}-cal`, 5, "carrera", `Carrera · Z4\n15'Z1 3x${calidad[i]}'Z4/2' 10'Z1`, 2400), zona: "Z4", notas: "en pista", hora: "18:00:00", orden: 1 }],
        ]),
      );
      const d = plan3(historial, [{ ...t(REC3, "rec-sua", 5, "carrera", "Carrera · Z1\nmuy suave", 2400), zona: "Z1", notas: "suave", hora: "07:00:00" }]);
      expect(d.nuevos.find((n) => n.origenId === "rec-sua")).toMatchObject({
        titulo: "Carrera · Z4\n15'Z1 3x6'Z4/2' 10'Z1",
        zona: "Z4",
        notas: "en pista",
        hora: "18:00:00",
        orden: 1,
      });
    });
  });
});
