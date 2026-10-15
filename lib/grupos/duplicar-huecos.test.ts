import { describe, expect, it } from "vitest";

import { filaDeHuecoNuevo, planDeDuplicarHuecos, semanasSiguientes, type SemanaDelPlanDelGrupo } from "./duplicar-huecos";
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
    const origen = [hueco(), hueco({ id: "h2", dia: 2, orden: 1, disciplina: "gimnasio", workoutId: null, familyId: null, peldano: null, nivelRef: null, titulo: "Fuerza A", fijado: true, carreraId: null })];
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
    expect(plan.destinos[0]).toMatchObject({ estado: "ocupada", yaTiene: 1, nuevos: [], aQuitar: [] });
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
});
