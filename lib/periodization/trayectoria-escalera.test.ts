import { describe, expect, it } from "vitest";

import {
  agruparPorDisciplina,
  celdasDeSemanas,
  celdasDelPlan,
  construirTrayectoriaDelPlan,
  contarSesionesPorEstado,
  durezaEnEscalaDelCoach,
  esZonaSinEscaleraPorDiseno,
  estadoDeLaCelda,
  formatearDureza,
  leerCoordenadaPedida,
  semanasDelPlan,
  situarEnLaEscalera,
  type EscaleraDeCelda,
} from "./trayectoria-escalera";
import type {
  AssignmentRow,
  MesocycleRow,
  MicrocycleRow,
  TrainingPhaseRow,
  WorkoutSummary,
} from "@/lib/periodization/queries";

/**
 * Los cuatro casos que esta vista existe para separar, y que NO se pueden
 * conflactar (ver el docblock de `trayectoria-escalera.ts`):
 *
 *   1. celda con escalera completa   → hay recorrido y se ve
 *   2. celda de UN peldaño en Z3+    → el hueco de biblioteca
 *   3. celda de UN peldaño en Z1/Z2  → por DISEÑO, no es un hueco
 *   4. coordenada inexistente        → no hay celda que arreglar: hay que crearla
 */

/* -------------------------------------------------------------------------- */
/* Factorías mínimas                                                          */
/* -------------------------------------------------------------------------- */

const FASE: TrainingPhaseRow = {
  id: 1,
  code: "build",
  name: "Build",
  order_index: 2,
  color_hex: "#000000",
};

function workout(opts: {
  id: number;
  blockId: number;
  variationIndex: number;
  disc?: string;
  zona?: string;
  nivel?: number;
  objetivo?: string;
}): WorkoutSummary {
  return {
    id: opts.id,
    description: `entreno ${opts.id}`,
    variation_index: opts.variationIndex,
    structure: null,
    block: {
      id: opts.blockId,
      target_duration_seconds: null,
      target_volume_meters: null,
      progression_rules: null,
      default_warmup_session_id: null,
      default_cooldown_session_id: null,
      disc_code: opts.disc ?? "carrera",
      zone_code: opts.zona ?? "Z4",
      obj_code: "progresion",
      obj_name: opts.objetivo ?? "Progresión",
      level_n: opts.nivel ?? 5,
    },
  };
}

function assignment(opts: {
  id: string;
  microcycleId: string;
  fecha: string;
  workout?: WorkoutSummary | null;
  customDescription?: string | null;
}): AssignmentRow {
  return {
    id: opts.id,
    microcycle_id: opts.microcycleId,
    scheduled_date: opts.fecha,
    scheduled_time: null,
    workout_id: opts.workout?.id ?? null,
    session_id: null,
    custom_description: opts.customDescription ?? null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    workout: opts.workout ?? null,
    session: null,
  };
}

function microciclo(
  id: string,
  weekStart: string,
  assignments: AssignmentRow[],
): MicrocycleRow {
  return {
    id,
    week_start: weekStart,
    notes: null,
    target_tss: null,
    microcycle_type: "CARGA",
    assignments,
  };
}

function mesociclo(microcycles: MicrocycleRow[]): MesocycleRow {
  return {
    id: "meso-1",
    phase_id: FASE.id,
    start_date: "2026-01-05",
    end_date: "2026-02-01",
    order_index: 1,
    weekly_hours_target: null,
    coach_block_mode: null,
    phase: FASE,
    microcycles,
  };
}

function escalera(
  blockId: number,
  peldanos: Array<{ id: number; vi: number; hardness: number | null }>,
  copias: Array<{ id: number; parent: number | null }> = [],
): EscaleraDeCelda {
  return {
    blockId,
    peldanos: peldanos.map((p) => ({
      workoutId: p.id,
      variationIndex: p.vi,
      hardness: p.hardness,
      description: `entreno ${p.id}`,
    })),
    copias: copias.map((c) => ({
      workoutId: c.id,
      parentWorkoutId: c.parent,
    })),
  };
}

/* -------------------------------------------------------------------------- */
/* Clasificación                                                              */
/* -------------------------------------------------------------------------- */

describe("estadoDeLaCelda — plano por diseño vs. plano por carencia", () => {
  it("dos peldaños o más = escalera, en cualquier zona", () => {
    expect(estadoDeLaCelda({ zona: "Z1", numeroDePeldanos: 2 })).toBe("escalera");
    expect(estadoDeLaCelda({ zona: "Z6", numeroDePeldanos: 9 })).toBe("escalera");
  });

  it("UN peldaño en Z1/Z2 es POR DISEÑO, no una carencia", () => {
    expect(estadoDeLaCelda({ zona: "Z1", numeroDePeldanos: 1 })).toBe(
      "plana_por_diseno",
    );
    expect(estadoDeLaCelda({ zona: "Z2", numeroDePeldanos: 1 })).toBe(
      "plana_por_diseno",
    );
    expect(esZonaSinEscaleraPorDiseno("Z2")).toBe(true);
  });

  it("UN peldaño de Z3 para arriba SÍ es carencia", () => {
    for (const z of ["Z3", "Z4", "Z5", "Z6", "Z7", "Z8"]) {
      expect(estadoDeLaCelda({ zona: z, numeroDePeldanos: 1 })).toBe(
        "plana_por_carencia",
      );
      expect(esZonaSinEscaleraPorDiseno(z)).toBe(false);
    }
  });

  it("sin zona conocida NO se afirma 'por diseño' (silenciaría un hueco real)", () => {
    expect(estadoDeLaCelda({ zona: null, numeroDePeldanos: 1 })).toBe(
      "plana_por_carencia",
    );
  });
});

describe("dureza en la escala del coach", () => {
  it("traduce [0,1] a 1-10 y la escribe con coma", () => {
    expect(durezaEnEscalaDelCoach(0)).toBe(1);
    expect(durezaEnEscalaDelCoach(1)).toBe(10);
    expect(formatearDureza(0.36)).toBe("4,2");
  });

  it("sin dureza medida no inventa un cero", () => {
    expect(durezaEnEscalaDelCoach(null)).toBeNull();
    expect(formatearDureza(null)).toBe("—");
  });
});

/* -------------------------------------------------------------------------- */
/* A) Situar un entreno en su escalera                                        */
/* -------------------------------------------------------------------------- */

describe("situarEnLaEscalera", () => {
  const esc = escalera(10, [
    { id: 101, vi: 1, hardness: 0.1 },
    { id: 102, vi: 2, hardness: 0.2 },
    { id: 103, vi: 5, hardness: 0.36 },
  ]);

  it("da posición, total y dureza del peldaño servido", () => {
    const pos = situarEnLaEscalera({ escalera: esc, zona: "Z4", workoutId: 103 });
    expect(pos).toMatchObject({ peldano: 3, total: 3, estado: "escalera" });
    expect(formatearDureza(pos!.hardness)).toBe("4,2");
  });

  it("ordena por variation_index, no por id ni por orden de llegada", () => {
    const desordenada = escalera(10, [
      { id: 103, vi: 5, hardness: 0.36 },
      { id: 101, vi: 1, hardness: 0.1 },
      { id: 102, vi: 2, hardness: 0.2 },
    ]);
    const pos = situarEnLaEscalera({
      escalera: desordenada,
      zona: "Z4",
      workoutId: 101,
    });
    expect(pos!.peldano).toBe(1);
    expect(pos!.peldanos.map((p) => p.workoutId)).toEqual([101, 102, 103]);
  });

  it("una COPIA PROPIA no inventa un peldaño: se sitúa en el que deriva", () => {
    const conCopia = escalera(
      20,
      [{ id: 201, vi: 1, hardness: 0.2 }],
      [{ id: 299, parent: 201 }],
    );
    const pos = situarEnLaEscalera({
      escalera: conCopia,
      zona: "Z4",
      workoutId: 299,
    });
    // Si la copia contara como peldaño, esto diría "escalera" y taparía el hueco.
    expect(pos).toMatchObject({
      peldano: 1,
      total: 1,
      estado: "plana_por_carencia",
      esCopiaPropia: true,
    });
  });

  it("sin escalera cargada devuelve null (no finge que no hay peldaños)", () => {
    expect(
      situarEnLaEscalera({ escalera: null, zona: "Z4", workoutId: 1 }),
    ).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Coordenada inexistente                                                     */
/* -------------------------------------------------------------------------- */

describe("leerCoordenadaPedida — la coordenada que no existe en el catálogo", () => {
  it("lee la zona PEDIDA de una sesión adaptada de la vecina", () => {
    expect(
      leerCoordenadaPedida(
        "⚙ GENERADO: adaptado de Z3 para Z4 — carga estimada según Z3, pendiente de validación del coach",
        "ciclismo",
      ),
    ).toEqual({ disciplina: "ciclismo", zona: "Z4", motivo: "adaptada" });
  });

  it("lee disciplina y zona de una sesión generada nueva", () => {
    expect(
      leerCoordenadaPedida(
        "⚙ GENERADO: sesión nueva de natación en Z4 — tu biblioteca no tiene ningún entreno de natación en Z4",
        null,
      ),
    ).toEqual({ disciplina: "natacion", zona: "Z4", motivo: "generada" });
  });

  it("una asignación normal no es una coordenada sin celda", () => {
    expect(leerCoordenadaPedida(null, "carrera")).toBeNull();
    expect(leerCoordenadaPedida("Nota del coach", "carrera")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* B) La trayectoria del plan                                                 */
/* -------------------------------------------------------------------------- */

describe("construirTrayectoriaDelPlan", () => {
  // Carrera Z4: escalera de 3 peldaños que el plan recorre S1 → S2 → S3.
  const carreraS1 = workout({ id: 101, blockId: 10, variationIndex: 1 });
  const carreraS2 = workout({ id: 102, blockId: 10, variationIndex: 2 });
  const carreraS3 = workout({ id: 103, blockId: 10, variationIndex: 5 });
  // Nado Z4: UN peldaño servido tres veces (el hueco).
  const nadoPlano = () =>
    workout({ id: 201, blockId: 20, variationIndex: 1, disc: "natacion" });
  // Bici Z2: UN peldaño, por diseño.
  const biciRodaje = workout({
    id: 301,
    blockId: 30,
    variationIndex: 1,
    disc: "ciclismo",
    zona: "Z2",
  });

  const escaleras = new Map([
    [
      10,
      escalera(10, [
        { id: 101, vi: 1, hardness: 0.1 },
        { id: 102, vi: 2, hardness: 0.25 },
        { id: 103, vi: 5, hardness: 0.36 },
      ]),
    ],
    [20, escalera(20, [{ id: 201, vi: 1, hardness: 0.3 }])],
    [30, escalera(30, [{ id: 301, vi: 1, hardness: 0.05 }])],
  ]);

  const plan = [
    mesociclo([
      microciclo("mc-1", "2026-01-05", [
        assignment({ id: "a1", microcycleId: "mc-1", fecha: "2026-01-06", workout: carreraS1 }),
        assignment({ id: "b1", microcycleId: "mc-1", fecha: "2026-01-07", workout: nadoPlano() }),
        assignment({ id: "c1", microcycleId: "mc-1", fecha: "2026-01-08", workout: biciRodaje }),
        assignment({
          id: "d1",
          microcycleId: "mc-1",
          fecha: "2026-01-09",
          workout: null,
          customDescription:
            "⚙ GENERADO: sesión nueva de ciclismo en Z5 — tu biblioteca no tiene ningún entreno de ciclismo en Z5",
        }),
      ]),
      microciclo("mc-2", "2026-01-12", [
        assignment({ id: "a2", microcycleId: "mc-2", fecha: "2026-01-13", workout: carreraS2 }),
        assignment({ id: "b2", microcycleId: "mc-2", fecha: "2026-01-14", workout: nadoPlano() }),
      ]),
      microciclo("mc-3", "2026-01-19", [
        assignment({ id: "a3", microcycleId: "mc-3", fecha: "2026-01-20", workout: carreraS3 }),
        assignment({ id: "b3", microcycleId: "mc-3", fecha: "2026-01-21", workout: nadoPlano() }),
      ]),
    ]),
  ];

  const t = construirTrayectoriaDelPlan({ mesocycles: plan, escaleras });

  it("numera las semanas del plan en orden cronológico", () => {
    expect([...semanasDelPlan(plan).entries()]).toEqual([
      ["mc-1", 1],
      ["mc-2", 2],
      ["mc-3", 3],
    ]);
    expect(t.semanas).toBe(3);
  });

  it("CASO 1 · la celda con escalera enseña su recorrido semana a semana", () => {
    const celda = t.celdas.find((c) => c.blockId === 10)!;
    expect(celda.estado).toBe("escalera");
    expect(celda.paradas.map((p) => [p.semana, p.peldano])).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
    expect(celda.progresa).toBe(true);
    expect(celda.peldanosUsados).toBe(3);
  });

  it("CASO 2 · la celda de UN peldaño en Z4 sale con sus paradas y marcada como carencia", () => {
    const celda = t.celdas.find((c) => c.blockId === 20)!;
    expect(celda.estado).toBe("plana_por_carencia");
    // Las tres paradas se conservan: ver tres veces `p1` ES la prueba de que no sube.
    expect(celda.paradas.map((p) => [p.semana, p.peldano])).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
    ]);
    expect(celda.progresa).toBe(false);
    expect(celda.peldanosUsados).toBe(1);
  });

  it("CASO 3 · la celda de Z2 con un peldaño NO se marca como carencia", () => {
    const celda = t.celdas.find((c) => c.blockId === 30)!;
    expect(celda.estado).toBe("plana_por_diseno");
    expect(celda.progresa).toBe(false);
  });

  it("CASO 4 · la coordenada inexistente va aparte, no como celda plana", () => {
    expect(t.sinCelda).toEqual([
      {
        disciplina: "ciclismo",
        zona: "Z5",
        sesiones: 1,
        semanas: [1],
        motivo: "generada",
      },
    ]);
    // Y no se cuela entre las celdas: no hay celda de ciclismo Z5.
    expect(
      t.celdas.some((c) => c.disciplina === "ciclismo" && c.zona === "Z5"),
    ).toBe(false);
  });

  it("agrupa por disciplina y cuenta cada estado por separado", () => {
    const grupos = agruparPorDisciplina(t);
    expect(grupos.map((g) => g.disciplina)).toEqual([
      "natacion",
      "ciclismo",
      "carrera",
    ]);
    const nado = grupos[0]!;
    expect(nado).toMatchObject({
      conEscalera: 0,
      planasPorCarencia: 1,
      planasPorDiseno: 0,
    });
    const bici = grupos[1]!;
    expect(bici).toMatchObject({
      conEscalera: 0,
      planasPorCarencia: 0,
      planasPorDiseno: 1,
    });
    expect(bici.sinCelda).toHaveLength(1);
    const carrera = grupos[2]!;
    expect(carrera).toMatchObject({ conEscalera: 1, planasPorCarencia: 0 });
  });

  it("una escalera con peldaños que el plan NUNCA sube no se lee como progresión", () => {
    const planPlano = [
      mesociclo([
        microciclo("m1", "2026-01-05", [
          assignment({ id: "x1", microcycleId: "m1", fecha: "2026-01-06", workout: carreraS1 }),
        ]),
        microciclo("m2", "2026-01-12", [
          assignment({ id: "x2", microcycleId: "m2", fecha: "2026-01-13", workout: carreraS1 }),
        ]),
      ]),
    ];
    const tp = construirTrayectoriaDelPlan({ mesocycles: planPlano, escaleras });
    const celda = tp.celdas.find((c) => c.blockId === 10)!;
    // La celda SÍ tiene escalera (3 peldaños) pero el plan no la recorre.
    expect(celda.estado).toBe("escalera");
    expect(celda.progresa).toBe(false);
    expect(celda.peldanosUsados).toBe(1);
  });

  it("celdasDelPlan da los block_id sin repetir — una consulta por plan", () => {
    expect(celdasDelPlan(plan)).toEqual([10, 20, 30]);
  });

  it("celdasDeSemanas da lo mismo que celdasDelPlan sobre las semanas aplanadas", () => {
    expect(celdasDeSemanas(plan.flatMap((m) => m.microcycles))).toEqual(celdasDelPlan(plan));
  });

  it("celdasDeSemanas de una sola semana solo da las celdas de esa semana", () => {
    const [primera] = plan.flatMap((m) => m.microcycles);
    const celdas = celdasDeSemanas([primera!]);
    expect(celdas.length).toBeGreaterThan(0);
    expect(celdas.length).toBeLessThanOrEqual(celdasDelPlan(plan).length);
    for (const c of celdas) expect(celdasDelPlan(plan)).toContain(c);
  });

  // LA CUENTA QUE ALIMENTA EL AVISO DE CABECERA. Se mide en SESIONES (no en
  // celdas) porque eso es lo que el aviso dice, y sale de la MISMA trayectoria
  // que pinta «Progresiones»: así las dos superficies no pueden discrepar.
  it("contarSesionesPorEstado separa el hueco real de los rodajes", () => {
    const c = contarSesionesPorEstado(t);
    // carrera Z4 (3 paradas) tiene escalera de 3 peldaños.
    expect(c.escalera).toBe(3);
    // bici Z2 plana (1 parada): rodaje, NO es carencia.
    expect(c.planasPorDiseno).toBe(1);
    // nado Z4 plano (3 paradas): ESTE es el hueco.
    expect(c.planasPorCarencia).toBe(3);
  });
});
