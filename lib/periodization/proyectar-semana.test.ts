import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "./resolve-catalog-workout";
import {
  aplicarProyeccion,
  opcionesDePasoDeFuerzaDeLaSemana,
  pasoDeFuerzaDeLaSemana,
  tituloDeDosisDeFuerza,
  pasosDesdeElAncla,
  semanaQueRepite,
  proyectarFila,
  proyectarSemana,
  redosificarFuerza,
  type ItemDeFuerza,
  type SemanaDestino,
} from "./proyectar-semana";

/**
 * proyectar-semana.test.ts — "Duplicar y PROGRESAR".
 *
 * Desde el 15-oct-2026 el peldaño lo decide SU orden de la biblioteca
 * (`peldanoDeLaSemana`, progresion-por-orden.ts, con sus propias pruebas): lo
 * que se prueba aquí es que `proyectarFila`/`proyectarSemana` le pasan lo que
 * toca (la escalera de SU nivel, los pasos de la semana, su elección y la
 * cadena) y que la dureza calculada ya no elige nada. Y la fuerza, que no se
 * proyecta: se re-dosifica.
 */

/** Un peldaño del catálogo con lo mínimo que la escalera necesita. */
function peldano(
  variationIndex: number,
  hardness: number,
  overrides: Partial<CatalogBlockRow> = {},
): CatalogBlockRow {
  return {
    workoutId: 1000 + variationIndex,
    disciplineId: 2,
    zoneId: 4,
    zoneCode: "Z4",
    objectiveId: 1,
    levelId: 7,
    estimatedTss: 60,
    variationIndex,
    familyId: "fam-a",
    blockId: 70,
    hardness,
    hardnessSpan: 0.4,
    // Suyo: la progresión automática solo recorre sus peldaños.
    source: "coach_authored",
    ...overrides,
  };
}

/**
 * Escalera de 6 peldaños con la dureza DESORDENADA respecto de su orden — como
 * su bici Z6 N8 del plan deea0d1f, donde el p5 mide 1,0. Si la dureza eligiera,
 * el orden de entrega saldría salteado.
 */
const ESCALERA_Z4: CatalogBlockRow[] = [
  peldano(1, 0.3),
  peldano(2, 0.38),
  peldano(3, 0.9),
  peldano(4, 0.35),
  peldano(5, 1.0),
  peldano(6, 0.5),
];

/** Semana de carga a `pasos` de la base. */
const carga = (pasos: number): SemanaDestino => ({
  deload: false,
  phase: "build",
  loadWeeksInBlock: 3,
  weekInBlock: pasos + 1,
  pasosDesdeLaBase: pasos,
});

const DESCARGA: SemanaDestino = {
  deload: true,
  phase: "build",
  loadWeeksInBlock: 3,
  weekInBlock: 4,
  pasosDesdeLaBase: 2,
};

describe("proyectarFila — su orden, no la dureza", () => {
  it("+1, +2, +3 desde el p2 que puso él: p3, p4, p5 — aunque la dureza vaya 0,9 → 0,35 → 1,0", () => {
    const destinos = [1, 2, 3].map(
      (k) => proyectarFila({ sourceId: "a1", workoutId: 1002, index: ESCALERA_Z4, semana: carga(k) }).peldanoDestino,
    );
    expect(destinos).toEqual([3, 4, 5]);
  });

  it("la proyección dice de dónde sale, a dónde va y la escalera entera, en su orden", () => {
    const p = proyectarFila({ sourceId: "a1", workoutId: 1002, index: ESCALERA_Z4, semana: carga(1) });
    expect(p).toMatchObject({
      workoutIdOrigen: 1002,
      workoutIdDestino: 1003,
      peldanoOrigen: 2,
      peldanoDestino: 3,
      totalPeldanos: 6,
      zona: "Z4",
      motivo: "sube",
      cambia: true,
    });
    expect(p.escalera).toEqual([1001, 1002, 1003, 1004, 1005, 1006]);
  });

  it("semana de descarga: un peldaño por debajo del suyo", () => {
    const p = proyectarFila({ sourceId: "a1", workoutId: 1004, index: ESCALERA_Z4, semana: DESCARGA });
    expect(p).toMatchObject({ workoutIdDestino: 1003, motivo: "descarga", cambia: true });
  });

  it("descarga desde el p1: se queda en el p1 y no cambia", () => {
    const p = proyectarFila({ sourceId: "a1", workoutId: 1001, index: ESCALERA_Z4, semana: DESCARGA });
    expect(p).toMatchObject({ workoutIdDestino: 1001, motivo: "descarga", cambia: false });
  });

  it("su elección manda; la siguiente semana sigue desde ella (`desde`)", () => {
    const elegida = proyectarFila({
      sourceId: "a1",
      workoutId: 1002,
      index: ESCALERA_Z4,
      semana: carga(1),
      elegido: 1005,
    });
    expect(elegida).toMatchObject({ workoutIdDestino: 1005, motivo: "elegido" });
    const siguiente = proyectarFila({
      sourceId: "a1",
      workoutId: 1002,
      index: ESCALERA_Z4,
      semana: carga(2),
      desde: { workoutId: 1005, pasos: 1 },
    });
    expect(siguiente).toMatchObject({ workoutIdDestino: 1006, motivo: "sube" });
  });

  it("pasado el último se repite el último", () => {
    const p = proyectarFila({ sourceId: "a1", workoutId: 1005, index: ESCALERA_Z4, semana: carga(3) });
    expect(p).toMatchObject({ workoutIdDestino: 1006, motivo: "repite_fin_de_escalera" });
  });

  it("Z1/Z2 con un solo peldaño se repite POR DISEÑO", () => {
    const z2 = [peldano(1, 0.2, { workoutId: 500, zoneId: 2, zoneCode: "Z2", familyId: "fam-z2", blockId: 20 })];
    const p = proyectarFila({ sourceId: "a1", workoutId: 500, index: z2, semana: carga(1) });
    expect(p).toMatchObject({ workoutIdDestino: 500, motivo: "repite_por_diseno", cambia: false });
  });

  it("la escalera es la de SU nivel: un peldaño de otro nivel nunca entra", () => {
    const conOtroNivel = [...ESCALERA_Z4, peldano(7, 0.95, { workoutId: 9001, levelId: 8, blockId: 80 })];
    const p = proyectarFila({ sourceId: "a1", workoutId: 1006, index: conOtroNivel, semana: carga(2) });
    expect(p.totalPeldanos).toBe(6);
    expect(p.workoutIdDestino).toBe(1006);
  });

  it("un bloque sin familia también tiene escalera: la de su `block_id`", () => {
    const sinFamilia = [1, 2, 3].map((v) => peldano(v, 0.5, { workoutId: 3000 + v, familyId: null, blockId: 33 }));
    const p = proyectarFila({ sourceId: "a1", workoutId: 3001, index: sinFamilia, semana: carga(1) });
    expect(p).toMatchObject({ workoutIdDestino: 3002, motivo: "sube" });
  });

  it("fuerza / texto libre (sin workout_id) queda fuera del catálogo y viaja intacta", () => {
    const p = proyectarFila({ sourceId: "a1", workoutId: null, index: ESCALERA_Z4, semana: carga(1) });
    expect(p).toMatchObject({ motivo: "no_es_de_catalogo", cambia: false, workoutIdDestino: null });
  });

  it("un workout que no está en el índice se declara `sin_celda` y NO se toca", () => {
    const p = proyectarFila({ sourceId: "a1", workoutId: 424242, index: ESCALERA_Z4, semana: carga(1) });
    expect(p).toMatchObject({ motivo: "sin_celda", workoutIdDestino: 424242, cambia: false });
  });

  it("`pasosDesdeElAncla`: los pasos declarados, o weekInBlock−1 acotado a las semanas de CARGA", () => {
    const s = (weekInBlock: number, loadWeeksInBlock = 3): SemanaDestino => ({
      deload: false,
      phase: "build",
      loadWeeksInBlock,
      weekInBlock,
    });
    expect(pasosDesdeElAncla(s(1))).toBe(0);
    expect(pasosDesdeElAncla(s(3))).toBe(2);
    expect(pasosDesdeElAncla(s(7))).toBe(2);
    expect(pasosDesdeElAncla({ ...s(1), pasosDesdeLaBase: 5 })).toBe(5);
    expect(pasosDesdeElAncla({ ...s(1), pasosDesdeLaBase: -3 })).toBe(0);
  });

  it("`semanaQueRepite`: un paso menos (el de la semana anterior), nunca por debajo de la base", () => {
    const s = (weekInBlock: number): SemanaDestino => ({ deload: false, phase: "build", loadWeeksInBlock: 3, weekInBlock });
    expect(pasosDesdeElAncla(semanaQueRepite(s(3)))).toBe(1);
    expect(pasosDesdeElAncla(semanaQueRepite(s(1)))).toBe(0);
    expect(pasosDesdeElAncla(semanaQueRepite({ ...s(1), pasosDesdeLaBase: 4 }))).toBe(3);
    expect(semanaQueRepite({ ...s(2), deload: true }).deload).toBe(true);
  });
});

describe("proyectarSemana / aplicarProyeccion", () => {
  const index = [
    ...ESCALERA_Z4,
    peldano(1, 0.2, { workoutId: 500, zoneId: 2, zoneCode: "Z2", familyId: "fam-z2", blockId: 20 }),
  ];

  it("cada fila avanza desde SU peldaño; sus elecciones van por fila", () => {
    const filas = [
      { id: "a1", workout_id: 1002 },
      { id: "a2", workout_id: 1004 },
      { id: "a3", workout_id: 500 },
      { id: "a4", workout_id: null },
    ];
    const proyeccion = proyectarSemana({
      filas,
      index,
      semana: carga(1),
      elecciones: new Map([["a2", 1001]]),
    });
    expect(proyeccion.map((p) => [p.sourceId, p.workoutIdDestino, p.motivo])).toEqual([
      ["a1", 1003, "sube"],
      ["a2", 1001, "elegido"],
      ["a3", 500, "repite_por_diseno"],
      ["a4", null, "no_es_de_catalogo"],
    ]);
  });

  it("dos sesiones con el mismo peldaño esa semana reciben el mismo: es SU semana, un paso más allá", () => {
    const proyeccion = proyectarSemana({
      filas: [
        { id: "a1", workout_id: 1002 },
        { id: "a2", workout_id: 1002 },
      ],
      index,
      semana: carga(1),
    });
    expect(proyeccion.map((p) => p.workoutIdDestino)).toEqual([1003, 1003]);
  });

  it("aplicarProyeccion sustituye SOLO el workout_id y deja intacto todo lo demás", () => {
    const filas = [
      { id: "a1", workout_id: 1002, scheduled_time: "07:00", custom_description: null },
      { id: "a2", workout_id: 500, scheduled_time: null, custom_description: "suave" },
    ];
    const proyeccion = proyectarSemana({ filas, index, semana: carga(1) });
    const aplicadas = aplicarProyeccion(filas, proyeccion);
    expect(aplicadas[0]!.workout_id).toBe(1003);
    expect(aplicadas[0]!.scheduled_time).toBe("07:00");
    // Z2 no progresa: la fila viaja tal cual, por identidad incluso.
    expect(aplicadas[1]).toBe(filas[1]);
  });
});

/* -------------------------------------------------------------------------- */
/* La FUERZA                                                                   */
/* -------------------------------------------------------------------------- */

describe("redosificarFuerza — el gimnasio ya sabe progresar solo", () => {
  const items: ItemDeFuerza[] = [
    {
      exercise_id: 1,
      ord: 1,
      sets: 3,
      reps: 8,
      duration_s: null,
      pct_1rm: 65,
      rest_s: 90,
      principal: true,
      note: "técnica",
    },
    {
      exercise_id: 2,
      ord: 2,
      sets: 3,
      reps: 12,
      duration_s: null,
      pct_1rm: 60,
      rest_s: 60,
      principal: false,
      note: null,
    },
  ];

  it("el paso de fuerza es la semana del mesociclo (1-based → 0-based)", () => {
    expect(pasoDeFuerzaDeLaSemana(1)).toBe(0);
    expect(pasoDeFuerzaDeLaSemana(3)).toBe(2);
    expect(pasoDeFuerzaDeLaSemana(0)).toBe(0);
  });

  it("la semana de DESCARGA vuelve al peldaño 0 — el mismo criterio que el motor (19-oct-2026)", () => {
    expect(pasoDeFuerzaDeLaSemana(4)).toBe(3);
    expect(pasoDeFuerzaDeLaSemana(4, { deload: true })).toBe(0);
    expect(tituloDeDosisDeFuerza(4, { deload: true })).toBe(tituloDeDosisDeFuerza(1));
    // En mantenimiento (taper) la carga no baja.
    expect(pasoDeFuerzaDeLaSemana(4, { deload: true, mantenimiento: true })).toBe(3);
  });

  it("de una SemanaDestino, mantenimiento = fase taper", () => {
    expect(opcionesDePasoDeFuerzaDeLaSemana({ deload: true, phase: "build" })).toEqual({ deload: true, mantenimiento: false });
    expect(opcionesDePasoDeFuerzaDeLaSemana({ deload: true, phase: "taper" })).toEqual({ deload: true, mantenimiento: true });
  });

  it("redosificarFuerza en una semana de descarga re-deriva el peldaño 0", () => {
    const principal: ItemDeFuerza = {
      exercise_id: 1, ord: 1, sets: 4, reps: 5, duration_s: null, pct_1rm: 80, rest_s: 150, principal: true, note: null,
    };
    const re = redosificarFuerza([principal], 4, undefined, { deload: true });
    expect(re.paso).toBe(0);
    expect(re.items[0]).toMatchObject({ sets: 3, reps: 8, pct_1rm: 65 });
    const carga = redosificarFuerza([principal], 4);
    expect(carga.paso).toBe(3);
  });

  /**
   * LA PRUEBA QUE FALLA SIN EL ARREGLO: duplicar la semana 1 sobre la semana 3
   * entregaba `3×8 @65 %` donde la escalera pedía `4×5 @80 %`, y ahí se quedaba
   * (assignStrengthSessions nunca reescribe un día que ya tiene título de dosis).
   */
  it("semana 4 del bloque: el PRINCIPAL sube a 4x5 @80% y el título lo dice", () => {
    // Desde 2026-10-18 la escalera tiene 4 peldaños (3x8 → 4x8 → 4x6 → 4x5):
    // el 4x5 llega en la semana 4, y su título va en circuito, como lo manda él.
    const r = redosificarFuerza(items, 4);
    expect(r.paso).toBe(3);
    expect(r.titulo).toBe('4 x 5 (10) ~80% 1RM. R:25"/3m00');
    const principal = r.items.find((i) => i.principal)!;
    expect(principal.sets).toBe(4);
    expect(principal.reps).toBe(5);
    expect(principal.pct_1rm).toBe(80);
    expect(principal.rest_s).toBe(150);
  });

  it("los ACCESORIOS no se tocan: su dosis no sale de la escalera", () => {
    const r = redosificarFuerza(items, 3);
    const accesorio = r.items.find((i) => !i.principal)!;
    expect(accesorio).toEqual(items[1]);
  });

  it("los EJERCICIOS y su orden son suyos: mismos movimientos, misma nota", () => {
    const r = redosificarFuerza(items, 2);
    expect(r.items.map((i) => i.exercise_id)).toEqual([1, 2]);
    expect(r.items.map((i) => i.ord)).toEqual([1, 2]);
    expect(r.items.find((i) => i.principal)!.note).toBe("técnica");
  });

  it("más allá del último peldaño se ACOTA arriba: nunca vuelve a 3x8 a mitad de bloque", () => {
    expect(redosificarFuerza(items, 9).paso).toBe(3);
    expect(redosificarFuerza(items, 9).titulo).toBe('4 x 5 (10) ~80% 1RM. R:25"/3m00');
  });

  it("semana 1: el peldaño es el suyo, exacto — la semana base no se toca", () => {
    const r = redosificarFuerza(items, 1);
    expect(r.titulo).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
    expect(r.items.find((i) => i.principal)).toEqual(items[0]);
  });
});

/* -------------------------------------------------------------------------- */
/* LOS FALLOS DEL RECORRIDO ADVERSARIO                                         */
/* -------------------------------------------------------------------------- */

/**
 * FALLO 1 — EL GIMNASIO DE LA SEMANA ENTERA, BORRADO EN SILENCIO.
 *
 * `redosificarFuerza` escribía `sets/reps/pct_1rm/rest_s` del peldaño y NUNCA
 * limpiaba `duration_s`. Con un principal de régimen `tiempo` (Plancha frontal,
 * Plancha lateral, Pallof press — 3 de los 39 del catálogo) la fila salía con
 * `reps` Y `duration_s`, violando `strength_item_reps_xor_duration`. El INSERT
 * de los ejercicios es UN SOLO LOTE: se caía entero y la semana destino nacía
 * con el título de dosis correcto y CERO ejercicios, incluidas las sesiones
 * sanas. Y el camino es NO FATAL, así que el toast decía "5 entrenos copiados"
 * sin una palabra del gimnasio.
 */
describe("redosificarFuerza — un principal que NO puede tomar la escalera", () => {
  const plancha: ItemDeFuerza = {
    exercise_id: 30,
    ord: 1,
    sets: 3,
    reps: null,
    duration_s: 45,
    pct_1rm: null,
    rest_s: 60,
    principal: true,
    note: "sin hundir la cadera",
  };
  const sentadilla: ItemDeFuerza = {
    exercise_id: 1,
    ord: 2,
    sets: 3,
    reps: 8,
    duration_s: null,
    pct_1rm: 65,
    rest_s: 90,
    principal: false,
    note: null,
  };

  it("NUNCA emite una fila con `reps` y `duration_s` a la vez (el CHECK que tumbaba el lote)", () => {
    const r = redosificarFuerza([plancha, sentadilla], 3);
    for (const it of r.items) {
      expect(it.reps == null || it.duration_s == null).toBe(true);
      expect(it.reps != null || it.duration_s != null).toBe(true);
    }
  });

  it("la plancha viaja INTACTA — la escalera no sabe hablar en segundos", () => {
    const r = redosificarFuerza([plancha, sentadilla], 3);
    expect(r.items[0]).toEqual(plancha);
    expect(r.principalesSinEscalera).toBe(1);
  });

  it("con el régimen a la vista, un principal `reps` tampoco recibe %1RM", () => {
    const flexiones: ItemDeFuerza = {
      exercise_id: 21,
      ord: 1,
      sets: 3,
      reps: 15,
      duration_s: null,
      pct_1rm: null,
      rest_s: 60,
      principal: true,
      note: null,
    };
    const conRegimen = redosificarFuerza([flexiones], 3, new Map([[21, "reps" as const]]));
    expect(conRegimen.items[0]).toEqual(flexiones);
    expect(conRegimen.principalesSinEscalera).toBe(1);
    // Y el de carga SÍ la toma.
    const carga = redosificarFuerza(
      [{ ...flexiones, exercise_id: 1 }],
      4,
      new Map([[1, "carga" as const]]),
    );
    expect(carga.items[0]!.pct_1rm).toBe(80);
    expect(carga.principalesSinEscalera).toBe(0);
  });

  it("un principal de CARGA sigue tomando la escalera y sale sin duración", () => {
    const r = redosificarFuerza([{ ...sentadilla, principal: true }], 4);
    expect(r.items[0]).toMatchObject({ sets: 4, reps: 5, pct_1rm: 80, duration_s: null });
    expect(r.principalesSinEscalera).toBe(0);
  });
});
