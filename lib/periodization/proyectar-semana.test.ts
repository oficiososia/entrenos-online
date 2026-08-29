import { describe, expect, it } from "vitest";

import type { CatalogBlockRow } from "./resolve-catalog-workout";
import {
  aplicarProyeccion,
  pasoDeFuerzaDeLaSemana,
  proyectarFila,
  proyectarSemana,
  redosificarFuerza,
  resumirProyeccion,
  type ItemDeFuerza,
  type SemanaDestino,
} from "./proyectar-semana";

/**
 * proyectar-semana.test.ts — "Duplicar y PROGRESAR".
 *
 * Lo que se prueba aquí es la ARITMÉTICA DEL 3+1 que el diseño exige
 * (docs/specs/semana-base-progresiones/propuesta.md §3.2): semana 1 = su
 * peldaño EXACTO, semanas 2 y 3 suben con paso `ventana / 3`, y la semana 4
 * BAJA DE VERDAD por la garantía dura de descarga. Y las dos honestidades que
 * tienen que verse en pantalla: `plana_por_diseno` (Z1/Z2, doctrina) nunca se
 * conflacta con `plana_por_carencia` (Z3+, hueco real).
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
    hardness,
    hardnessSpan: 0.4,
    ...overrides,
  };
}

/** Escalera de 6 peldaños, dureza repartida — la forma normal de una celda medida. */
const ESCALERA_Z4: CatalogBlockRow[] = [
  peldano(1, 0.30),
  peldano(2, 0.38),
  peldano(3, 0.46),
  peldano(4, 0.54),
  peldano(5, 0.62),
  peldano(6, 0.70),
];

const CARGA: SemanaDestino = {
  deload: false,
  phase: "build",
  loadWeeksInBlock: 3,
  weekInBlock: 2,
};

describe("proyectarFila — el ciclo 3+1 arranca del peldaño que puso ÉL", () => {
  it("semana 2 de carga: SUBE desde el peldaño de la semana base (no desde el suelo)", () => {
    const p = proyectarFila({
      sourceId: "a1",
      workoutId: 1002, // peldaño 2 — el que él puso
      index: ESCALERA_Z4,
      semana: CARGA,
    });
    expect(p.peldanoOrigen).toBe(2);
    expect(p.motivo).toBe("sube");
    expect(p.cambia).toBe(true);
    // Sube: nunca retrocede ni vuelve al peldaño 1 (eso era el `pickRotating`
    // que D4.3 arregló).
    expect(p.peldanoDestino!).toBeGreaterThan(2);
    expect(p.totalPeldanos).toBe(6);
  });

  it("semana 3: sigue subiendo desde el peldaño de la semana 2 (el objetivo es acumulativo)", () => {
    const s2 = proyectarFila({
      sourceId: "a1",
      workoutId: 1002,
      index: ESCALERA_Z4,
      semana: CARGA,
    });
    const s3 = proyectarFila({
      sourceId: "a1",
      workoutId: s2.workoutIdDestino,
      index: ESCALERA_Z4,
      semana: { ...CARGA, weekInBlock: 3 },
    });
    expect(s3.peldanoDestino!).toBeGreaterThanOrEqual(s2.peldanoDestino!);
    expect(s3.motivo).not.toBe("descarga");
  });

  /**
   * LA PRUEBA QUE FALLA SIN EL ARREGLO, y la que el encargo pide por nombre:
   * en la semana 4 de un 3+1 el peldaño BAJA. Hoy `duplicateMicrocycleAssignments`
   * copia el `workout_id` tal cual y la semana de descarga recibe el mismo
   * entreno duro que la 3.
   */
  it("semana 4 (DESCARGA): baja de verdad — dureza estrictamente MENOR que la de la semana anterior", () => {
    const descarga: SemanaDestino = {
      deload: true,
      phase: "build",
      loadWeeksInBlock: 3,
      weekInBlock: 4,
    };
    const p = proyectarFila({
      sourceId: "a1",
      workoutId: 1005, // peldaño 5 (dureza 0,62), el de la semana 3
      index: ESCALERA_Z4,
      semana: descarga,
    });
    expect(p.motivo).toBe("descarga");
    expect(p.cambia).toBe(true);
    expect(p.peldanoDestino!).toBeLessThan(5);
    const durezaDestino = ESCALERA_Z4.find((r) => r.workoutId === p.workoutIdDestino)!.hardness!;
    expect(durezaDestino).toBeLessThan(0.62);
  });

  it("una descarga NO sube nunca, ni siquiera arrancando del suelo", () => {
    const p = proyectarFila({
      sourceId: "a1",
      workoutId: 1001, // ya está en el peldaño más bajo
      index: ESCALERA_Z4,
      semana: { deload: true, phase: "build", loadWeeksInBlock: 3, weekInBlock: 4 },
    });
    expect(p.peldanoDestino!).toBeLessThanOrEqual(1);
    expect(p.cambia).toBe(false);
    expect(p.motivo).toBe("se_mantiene");
  });
});

describe("proyectarFila — las dos honestidades que van a la pantalla", () => {
  it("Z1/Z2 con un solo peldaño es `plana_por_diseno`: DOCTRINA, no carencia", () => {
    const z2: CatalogBlockRow[] = [
      peldano(1, 0.2, { workoutId: 500, zoneId: 2, zoneCode: "Z2", familyId: "fam-z2" }),
    ];
    const p = proyectarFila({ sourceId: "a1", workoutId: 500, index: z2, semana: CARGA });
    expect(p.estado).toBe("plana_por_diseno");
    expect(p.motivo).toBe("sin_escalera_por_diseno");
    expect(p.cambia).toBe(false);
    expect(p.workoutIdDestino).toBe(500);
  });

  it("Z4 con un solo peldaño es `plana_por_carencia`: hueco real del catálogo", () => {
    const solo: CatalogBlockRow[] = [peldano(1, 0.5, { workoutId: 700, familyId: "fam-sola" })];
    const p = proyectarFila({ sourceId: "a1", workoutId: 700, index: solo, semana: CARGA });
    expect(p.estado).toBe("plana_por_carencia");
    expect(p.motivo).toBe("sin_escalera_por_carencia");
    expect(p.cambia).toBe(false);
  });

  it("un entreno sin familia no puede progresar y se dice — nunca se inventa un peldaño", () => {
    const huerfano: CatalogBlockRow[] = [
      peldano(1, 0.5, { workoutId: 800, familyId: null }),
      ...ESCALERA_Z4,
    ];
    const p = proyectarFila({ sourceId: "a1", workoutId: 800, index: huerfano, semana: CARGA });
    expect(p.cambia).toBe(false);
    expect(p.workoutIdDestino).toBe(800);
    expect(p.motivo).toBe("sin_escalera_por_carencia");
  });

  it("la escalera NO cruza niveles: un hermano de otro nivel no entra en el recorrido", () => {
    const conOtroNivel: CatalogBlockRow[] = [
      ...ESCALERA_Z4,
      // Misma familia, nivel 8: NO es peldaño de esta escalera (collectFamilyRungs
      // filtra por levelId). Es la limitación que el aviso de pantalla declara.
      peldano(1, 0.95, { workoutId: 9001, levelId: 8 }),
    ];
    const p = proyectarFila({
      sourceId: "a1",
      workoutId: 1006, // el peldaño más alto de SU nivel
      index: conOtroNivel,
      semana: { ...CARGA, phase: "peak" },
    });
    expect(p.totalPeldanos).toBe(6);
    expect(p.workoutIdDestino).not.toBe(9001);
  });

  it("fuerza / texto libre (sin workout_id) queda fuera del catálogo y viaja intacta", () => {
    const p = proyectarFila({ sourceId: "a1", workoutId: null, index: ESCALERA_Z4, semana: CARGA });
    expect(p.motivo).toBe("no_es_de_catalogo");
    expect(p.cambia).toBe(false);
    expect(p.workoutIdDestino).toBeNull();
  });

  it("un workout que no está en el índice se declara `sin_celda` y NO se toca", () => {
    const p = proyectarFila({ sourceId: "a1", workoutId: 424242, index: ESCALERA_Z4, semana: CARGA });
    expect(p.motivo).toBe("sin_celda");
    expect(p.workoutIdDestino).toBe(424242);
    expect(p.cambia).toBe(false);
  });
});

describe("proyectarSemana / resumirProyeccion / aplicarProyeccion", () => {
  const index = [
    ...ESCALERA_Z4,
    peldano(1, 0.2, { workoutId: 500, zoneId: 2, zoneCode: "Z2", familyId: "fam-z2" }),
  ];

  it("resume la semana entera con los motivos separados", () => {
    const filas = [
      { id: "a1", workout_id: 1002 }, // Z4 con escalera → sube
      { id: "a2", workout_id: 500 }, // Z2 → plana por diseño
      { id: "a3", workout_id: null }, // fuerza → fuera de catálogo
    ];
    const proyeccion = proyectarSemana({ filas, index, semana: CARGA });
    const r = resumirProyeccion(proyeccion);
    expect(r.total).toBe(3);
    expect(r.suben).toBe(1);
    expect(r.sinEscaleraPorDiseno).toBe(1);
    expect(r.fueraDeCatalogo).toBe(1);
    expect(r.sinEscaleraPorCarencia).toBe(0);
  });

  it("dos sesiones de la MISMA familia esa semana no reciben el mismo peldaño", () => {
    const filas = [
      { id: "a1", workout_id: 1002 },
      { id: "a2", workout_id: 1002 },
    ];
    const proyeccion = proyectarSemana({ filas, index, semana: CARGA });
    expect(proyeccion[0]!.workoutIdDestino).not.toBe(proyeccion[1]!.workoutIdDestino);
  });

  it("aplicarProyeccion sustituye SOLO el workout_id y deja intacto todo lo demás", () => {
    const filas = [
      { id: "a1", workout_id: 1002, scheduled_time: "07:00", custom_description: null },
      { id: "a2", workout_id: 500, scheduled_time: null, custom_description: "suave" },
    ];
    const proyeccion = proyectarSemana({ filas, index, semana: CARGA });
    const aplicadas = aplicarProyeccion(filas, proyeccion);
    expect(aplicadas[0]!.workout_id).toBe(proyeccion[0]!.workoutIdDestino);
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

  /**
   * LA PRUEBA QUE FALLA SIN EL ARREGLO: duplicar la semana 1 sobre la semana 3
   * entregaba `3×8 @65 %` donde la escalera pedía `4×5 @80 %`, y ahí se quedaba
   * (assignStrengthSessions nunca reescribe un día que ya tiene título de dosis).
   */
  it("semana 3 del bloque: el PRINCIPAL sube a 4x5 @80% y el título lo dice", () => {
    const r = redosificarFuerza(items, 3);
    expect(r.paso).toBe(2);
    expect(r.titulo).toBe("4 x 5 (10) ~80% 1RM. R:2m30");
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
    expect(redosificarFuerza(items, 9).paso).toBe(2);
    expect(redosificarFuerza(items, 9).titulo).toBe("4 x 5 (10) ~80% 1RM. R:2m30");
  });

  it("semana 1: el peldaño es el suyo, exacto — la semana base no se toca", () => {
    const r = redosificarFuerza(items, 1);
    expect(r.titulo).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
    expect(r.items.find((i) => i.principal)).toEqual(items[0]);
  });
});
