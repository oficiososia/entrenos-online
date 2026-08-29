import { describe, expect, it } from "vitest";

import {
  entrenoDeAsignacion,
  notacionPrincipalDe,
  sesionesPiezaDe,
  type NotacionesPorSesion,
} from "@/lib/publish/piezas-de-asignacion";
import type { AssignmentRow } from "@/lib/periodization/queries";

/* -------------------------------------------------------------------------- */
/* Fixtures con la forma REAL de sus asignaciones                             */
/* -------------------------------------------------------------------------- */

/** Su celda de bici del bloque 21. */
const CELDA = "6x8’ PZ4, subiendo puerto";
/** Su calentamiento real de bici (`session_segments.custom_description`). */
const CALENTAMIENTO = "10' Z1 · 3' Z2 · 2' Z3";
const VUELTA = "10' Z1";

const CAL_ID = "sesion-calentamiento";
const VUELTA_ID = "sesion-vuelta";
const OTRO_CAL_ID = "sesion-calentamiento-override";

const NOTACIONES: NotacionesPorSesion = new Map([
  [CAL_ID, [CALENTAMIENTO]],
  [VUELTA_ID, [VUELTA]],
  [OTRO_CAL_ID, ["15' Z1 · 5' Z2"]],
]);

/**
 * Una asignación de «celda suelta»: la forma que tienen SUS 2.716, todas.
 * `session` a null y `workout` con su bloque.
 */
function celdaSuelta(overrides: Partial<AssignmentRow> = {}): AssignmentRow {
  return {
    id: "asig-1",
    microcycle_id: "mc-1",
    scheduled_date: "2026-08-31",
    scheduled_time: null,
    workout_id: 21,
    session_id: null,
    custom_description: null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: null,
    session: null,
    workout: {
      id: 21,
      description: CELDA,
      variation_index: 0,
      structure: null,
      block: {
        id: 21,
        target_duration_seconds: 2880,
        target_volume_meters: null,
        progression_rules: null,
        default_warmup_session_id: CAL_ID,
        default_cooldown_session_id: VUELTA_ID,
        disc_code: "ciclismo",
        zone_code: "Z4",
        obj_code: "desarrollo",
        obj_name: "Desarrollo",
        level_n: 5,
      },
    },
    ...overrides,
  } as AssignmentRow;
}

/* -------------------------------------------------------------------------- */

describe("sesionesPiezaDe — qué hay que leer antes de componer", () => {
  it("pide el calentamiento y la vuelta que declara el BLOQUE", () => {
    // 432 de sus 502 bloques declaran calentamiento. Sin este paso, el fichero
    // salía con el principal a secas.
    expect(sesionesPiezaDe(celdaSuelta())).toEqual([CAL_ID, VUELTA_ID]);
  });

  it("el override de la asignación GANA al defecto del bloque", () => {
    expect(
      sesionesPiezaDe(celdaSuelta({ override_warmup_session_id: OTRO_CAL_ID })),
    ).toEqual([OTRO_CAL_ID, VUELTA_ID]);
  });

  it("un bloque sin piezas asociadas no pide nada", () => {
    const sinPiezas = celdaSuelta();
    sinPiezas.workout!.block!.default_warmup_session_id = null;
    sinPiezas.workout!.block!.default_cooldown_session_id = null;
    expect(sesionesPiezaDe(sinPiezas)).toEqual([]);
  });
});

describe("entrenoDeAsignacion — la celda suelta, que son las 2.716 de hoy", () => {
  it("devuelve las TRES partes en orden, con la notación de cada una", () => {
    const e = entrenoDeAsignacion({
      assignment: celdaSuelta(),
      notacionesPorSesion: NOTACIONES,
    })!;
    expect(e.discipline).toBe("ciclismo");
    expect(e.piezas.map((p) => p.parte)).toEqual(["warmup", "main", "cooldown"]);
    expect(e.piezas.map((p) => p.notacion)).toEqual([CALENTAMIENTO, CELDA, VUELTA]);
  });

  it("SIN las notaciones leídas sale solo el principal — el fallo que había", () => {
    // Es exactamente lo que producía el export hasta el 2026-08-28: el
    // calentamiento estaba asociado y no llegaba al fichero.
    const e = entrenoDeAsignacion({ assignment: celdaSuelta() })!;
    expect(e.piezas.map((p) => p.parte)).toEqual(["main"]);
  });

  it("aplica el override de calentamiento, no el defecto del bloque", () => {
    const e = entrenoDeAsignacion({
      assignment: celdaSuelta({ override_warmup_session_id: OTRO_CAL_ID }),
      notacionesPorSesion: NOTACIONES,
    })!;
    expect(e.piezas[0]!.notacion).toBe("15' Z1 · 5' Z2");
    // SUSTITUYE, no añade: sigue habiendo UN solo calentamiento.
    expect(e.piezas.filter((p) => p.parte === "warmup")).toHaveLength(1);
  });

  it("el principal conserva su estructura guardada", () => {
    const conArbol = celdaSuelta();
    conArbol.workout!.structure = { version: 1, steps: [{ type: "interval", duration_s: 480 }] };
    const e = entrenoDeAsignacion({ assignment: conArbol, notacionesPorSesion: NOTACIONES })!;
    expect(e.piezas.find((p) => p.parte === "main")!.structure).toEqual(conArbol.workout!.structure);
  });

  it("sin disciplina (entreno libre, fuerza) devuelve null: solo cabe el texto", () => {
    const libre = celdaSuelta();
    libre.workout = null;
    expect(entrenoDeAsignacion({ assignment: libre })).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* La notación del principal, para derivar el contexto                        */
/* -------------------------------------------------------------------------- */

/**
 * `contextoDeEjecucion` deriva el «subiendo puerto» RE-PARSEANDO el texto. Hay
 * que darle el principal a secas: si se le da la descripción ya unificada, se
 * le está dando a parsear los rótulos («Calentamiento:») y el texto de las
 * piezas — algo que él nunca escribió de una pieza.
 */
describe("notacionPrincipalDe", () => {
  it("devuelve SOLO el principal, aunque haya calentamiento y vuelta a la calma", () => {
    const e = entrenoDeAsignacion({
      assignment: celdaSuelta(),
      notacionesPorSesion: NOTACIONES,
    })!;
    // El entreno tiene las tres partes…
    expect(e.piezas.length).toBeGreaterThan(1);
    // …y de aquí sale una sola cadena, la suya, sin rótulo ni pieza alrededor.
    expect(notacionPrincipalDe(e)).toBe(CELDA);
    expect(notacionPrincipalDe(e)).not.toContain(CALENTAMIENTO);
    expect(notacionPrincipalDe(e)).not.toContain("Calentamiento");
  });

  it("es exactamente lo que recibía antes: `workouts.description`", () => {
    // La garantía de no-regresión del contexto de ejecución.
    const asignacion = celdaSuelta();
    const e = entrenoDeAsignacion({ assignment: asignacion, notacionesPorSesion: NOTACIONES })!;
    expect(notacionPrincipalDe(e)).toBe(asignacion.workout!.description);
  });
});
