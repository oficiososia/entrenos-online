import { describe, expect, it } from "vitest";

import {
  sesionesDeLosEventos,
  assignmentToIcuEvent,
  bulkEventsPath,
  externalIdOf,
  lineaDePiscina,
  segundosDeLosPasos,
  toIcuType,
  weekToIcuEvents,
} from "@/lib/publish/icu-payload";
import { SEPARADOR } from "@/lib/publish/fichero-entreno";
import { medirNotacion } from "@/lib/publish/medir-notacion";
import type { AssignmentRow } from "@/lib/periodization/queries";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                   */
/* -------------------------------------------------------------------------- */

function makeAssignment(input: {
  id: string;
  date: string;
  disc?: string;
  zone?: string;
  obj?: string;
  description?: string;
  structure?: unknown;
  custom?: string | null;
  durationS?: number | null;
  /** `workout_blocks.default_warmup_session_id` — lo declaran 2.150 de sus 2.716. */
  warmupSessionId?: string | null;
  cooldownSessionId?: string | null;
}): AssignmentRow {
  const base = {
    id: input.id,
    microcycle_id: "mc-1",
    scheduled_date: input.date,
    scheduled_time: null,
    workout_id: input.disc ? 1 : null,
    session_id: null,
    custom_description: input.custom ?? null,
    status: "planned",
    athlete_feedback: null,
    athlete_rpe: null,
    athlete_feeling: null,
    override_warmup_session_id: null,
    override_cooldown_session_id: null,
    planned_tss: 50,
    session: null,
    workout: input.disc
      ? {
          id: 1,
          description: input.description ?? "",
          variation_index: 1,
          structure: input.structure ?? null,
          block: {
            id: 1,
            target_duration_seconds: input.durationS ?? null,
            target_volume_meters: null,
            progression_rules: null,
            default_warmup_session_id: input.warmupSessionId ?? null,
            default_cooldown_session_id: input.cooldownSessionId ?? null,
            disc_code: input.disc,
            zone_code: input.zone ?? "Z2",
            obj_code: "",
            obj_name: input.obj ?? "Desarrollo",
            level_n: 8,
          },
        }
      : null,
  };
  return base as unknown as AssignmentRow;
}

const continuo = (zone: string, s: number) => ({
  version: 1,
  steps: [{ type: "interval", target: { zone }, duration_s: s }],
});

/* -------------------------------------------------------------------------- */

describe("toIcuType", () => {
  it("traduce nuestras disciplinas al vocabulario de intervals.icu", () => {
    expect(toIcuType("natacion")).toBe("Swim");
    expect(toIcuType("ciclismo")).toBe("Ride");
    expect(toIcuType("carrera")).toBe("Run");
  });

  it("un entreno sin disciplina va como Other, no como fuerza", () => {
    // No podemos AFIRMAR que un libre sea fuerza: en nuestro modelo no tiene
    // disciplina. Etiquetarlo de WeightTraining sería inventarse el dato.
    expect(toIcuType(null)).toBe("Other");
    expect(toIcuType("")).toBe("Other");
  });
});

describe("assignmentToIcuEvent", () => {
  it("lleva los pasos como texto de su workout builder debajo de su notación (sin .zwo)", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "a1",
        date: "2026-09-08",
        disc: "ciclismo",
        zone: "Z1",
        obj: "Activar y recuperar",
        description: "76' continuo Z1",
        structure: continuo("Z1", 4560),
        durationS: 4560,
      }),
    )!;

    expect(event.category).toBe("WORKOUT");
    expect(event.type).toBe("Ride");
    expect(event.start_date_local).toBe("2026-09-08T00:00:00");
    expect(event.name).toBe("Ciclismo · Activar y recuperar · 76' continuo Z1");
    expect(event.moving_time).toBe(4560);
    // Su notación arriba, para el atleta; los pasos debajo, para el reloj.
    expect(event.description).toBe(["76' continuo Z1", SEPARADOR, "- 76m 60-73%"].join("\n\n"));
    expect(event).not.toHaveProperty("file_contents_base64");
  });

  it("sin estructura va solo el texto (natación, fuerza, libres)", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "a2",
        date: "2026-09-10",
        custom: "3 x 8 (20) ~65% 1RM. R:1m30",
      }),
    )!;

    expect(event.type).toBe("Other");
    expect(event).not.toHaveProperty("file_contents_base64");
    expect(event.description).toContain("1RM");
    expect(event.name).toBe("3 x 8 (20) ~65% 1RM. R:1m30");
  });

  it("la natación cruza estructurada en su sintaxis, no como texto muerto", () => {
    // El .zwo no puede con natación. Su mini-lenguaje sí, y es lo único que
    // esta vía hace y TrainingPeaks no.
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "nado",
        date: "2026-09-08",
        disc: "natacion",
        zone: "Z4",
        obj: "Umbral",
        description: "4x100 c/1'30\"",
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 4,
              children: [
                { type: "interval", target: { zone: "Z4" }, distance_m: 100 },
                { type: "rest", duration_s: 20 },
              ],
            },
          ],
        },
      }),
    )!;

    expect(event.type).toBe("Swim");
    expect(event).not.toHaveProperty("file_contents_base64");
    expect(event.description).toContain("4x");
    expect(event.description).toContain("- 100 mtr 98-102% Pace");
    expect(event.description).toContain("- 20s");
  });

  it("la carrera por distancia también cruza (iba como texto en el .zwo)", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "series",
        date: "2026-09-12",
        disc: "carrera",
        zone: "Z3",
        obj: "Activar y recuperar",
        description: '24x800Z3 r=25"Z1',
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 24,
              children: [
                { type: "interval", target: { zone: "Z3" }, distance_m: 800 },
                { type: "rest", target: { zone: "Z1" }, duration_s: 25 },
              ],
            },
          ],
        },
      }),
    )!;

    expect(event.type).toBe("Run");
    expect(event.description).toContain("24x");
    expect(event.description).toContain("- 800 mtr 90-98% Pace");
  });

  it("el external_id es estable: republicar actualiza, no duplica", () => {
    const a = makeAssignment({ id: "abc-123", date: "2026-09-08", custom: "x" });
    expect(assignmentToIcuEvent(a)!.external_id).toBe("eo-abc-123");
    // Mismo assignment reeditado (otra fecha) → mismo id → upsert, no un
    // segundo evento en el calendario del atleta.
    const movido = makeAssignment({ id: "abc-123", date: "2026-09-11", custom: "x" });
    expect(assignmentToIcuEvent(movido)!.external_id).toBe("eo-abc-123");
    expect(externalIdOf("abc-123")).toBe("eo-abc-123");
  });

  it("no publica un evento vacío cuando no hay nada que decir", () => {
    const vacio = makeAssignment({ id: "a3", date: "2026-09-08" });
    expect(assignmentToIcuEvent(vacio)).toBeNull();
  });
});

describe("weekToIcuEvents", () => {
  it("ordena por fecha y descarta los huecos", () => {
    const events = weekToIcuEvents([
      makeAssignment({ id: "a3", date: "2026-09-12", custom: "tercero" }),
      makeAssignment({ id: "a1", date: "2026-09-08", custom: "primero" }),
      makeAssignment({ id: "vacio", date: "2026-09-09" }),
      makeAssignment({ id: "a2", date: "2026-09-10", custom: "segundo" }),
    ]);

    expect(events.map((e) => e.external_id)).toEqual(["eo-a1", "eo-a2", "eo-a3"]);
  });
});

describe("bulkEventsPath", () => {
  it("lleva los tres parámetros que exige su API", () => {
    const path = bulkEventsPath(0);
    expect(path).toBe(
      "/api/v1/athlete/0/events/bulk?upsert=true&upsertOnUid=false&updatePlanApplied=false",
    );
  });

  it("acepta el id de un atleta concreto (el coach publica para los suyos)", () => {
    expect(bulkEventsPath(2049151)).toContain("/athlete/2049151/events/bulk");
  });
});

/* -------------------------------------------------------------------------- */
/* El contexto de ejecución llega al reloj (2026-08-17)                        */
/* -------------------------------------------------------------------------- */

describe("assignmentToIcuEvent — el contexto del entrenador no se queda en BD", () => {
  it("natación por distancia: el contexto viaja dentro del texto del entreno", () => {
    // Natación va por el mini-lenguaje (el `.zwo` no puede con la piscina), y
    // ahí la `description` del evento ES el entreno: la prosa cede el sitio a
    // la estructura. Antes, con ella se iba el contexto — que es CÓMO se hace.
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "a-ctx",
        date: "2026-08-20",
        disc: "natacion",
        zone: "Z3",
        description: "8x100 Z3 c/1'40\" remadas/técnica/nado",
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 8,
              children: [
                { type: "interval", distance_m: 100, target: { zone: "Z3" }, send_off_s: 100 },
              ],
            },
          ],
        },
      }),
    );

    expect(event).not.toBeNull();
    expect(event!.description).toContain("remadas/técnica/nado");
    // Y la estructura sigue intacta: el contexto no ha desplazado ningún paso.
    expect(event!.description).toContain("8x");
    expect(event!.description).toContain("100 mtr");
  });

  it("un entreno sin contexto lleva su notación, el separador y los bloques — y nada más", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "a-sin",
        date: "2026-08-21",
        disc: "natacion",
        zone: "Z3",
        description: "8x100 Z3",
        structure: {
          version: 1,
          steps: [
            {
              type: "repeat",
              reps: 8,
              children: [{ type: "interval", distance_m: 100, target: { zone: "Z3" } }],
            },
          ],
        },
      }),
    );
    expect(event!.description).toBe(
      ["8x100 Z3", "", SEPARADOR, "", "Piscina 25 m", "", "8x", "- 100 mtr 85-98% Pace"].join("\n"),
    );
  });
});

describe("la piscina en los nados (Garmin la exige; revisión del 20-dic-2026)", () => {
  const nado = () =>
    makeAssignment({
      id: "a-nado",
      date: "2026-12-22",
      disc: "natacion",
      zone: "Z3",
      description: "8x100 Z3",
      structure: {
        version: 1,
        steps: [{ type: "repeat", reps: 8, children: [{ type: "interval", distance_m: 100, target: { zone: "Z3" } }] }],
      },
    });

  it("la del atleta, debajo del separador y sin tocar lo que se copia", () => {
    const d = assignmentToIcuEvent(nado(), null, { piscinaM: 50 })!.description!;
    const [arriba, abajo] = d.split(`\n\n${SEPARADOR}\n\n`);
    expect(arriba).toBe("8x100 Z3");
    expect(abajo!.startsWith("Piscina 50 m\n\n8x")).toBe(true);
  });

  it("sin piscina guardada, 25 m", () => {
    expect(lineaDePiscina(null)).toBe("Piscina 25 m");
  });

  it("solo en los nados", () => {
    const bici = assignmentToIcuEvent(
      makeAssignment({ id: "a-bici", date: "2026-12-22", disc: "ciclismo", zone: "Z2", description: "60' Z2" }),
      null,
      { piscinaM: 50 },
    );
    expect(bici?.description ?? "").not.toContain("Piscina");
  });
});

/* -------------------------------------------------------------------------- */
/* El envío lleva LO MISMO que el fichero (2026-08-29)                         */
/* -------------------------------------------------------------------------- */

/**
 * Hasta el 2026-08-28 esta vía mandaba el texto GENERADO en vez de su notación,
 * y el principal a secas. Lo declaran 2.150 de sus 2.716 asignaciones (medido
 * en su base, solo lectura), así que el 79% de lo publicado salía amputado.
 *
 * El material es SUYO, tal cual está en la base: la celda de nado #2696 con su
 * calentamiento real (`session_segments` de `f51e191c`), y una de bici.
 */
describe("assignmentToIcuEvent — el calentamiento asociado VIAJA, y la notación va intacta", () => {
  /** Su celda de nado #2696. Comilla doble de segundos, sin espacio antes. */
  const CELDA_NADO = "10x100Z3 c/1'55\"";
  /** Su calentamiento de nado real, dos series (dos filas de `session_segments`). */
  const CALENTAMIENTO_NADO = ["400 Z1", "8x50 Z2 c/1’"];
  /** Su vuelta a la calma. */
  const VUELTA_NADO = "200 Z1";

  const WU = "f51e191c-9f29-4039-9196-580a1f4a05dc";
  const CD = "0d0b3a2a-0000-4000-8000-000000000cd0";

  const notacionesPorSesion = new Map([
    [WU, CALENTAMIENTO_NADO],
    [CD, [VUELTA_NADO]],
  ]);

  const nadoConPiezas = () =>
    makeAssignment({
      id: "nado-piezas",
      date: "2026-07-10",
      disc: "natacion",
      zone: "Z3",
      obj: "Umbral",
      description: CELDA_NADO,
      warmupSessionId: WU,
      cooldownSessionId: CD,
      structure: {
        version: 1,
        steps: [
          {
            type: "repeat",
            reps: 10,
            children: [{ type: "interval", distance_m: 100, target: { zone: "Z3" }, send_off_s: 115 }],
          },
        ],
      },
    });

  it("sin las piezas leídas sale como antes: el principal a secas", () => {
    // Es el fallo que había: nadie le pasaba las notaciones y nada lo decía.
    const event = assignmentToIcuEvent(nadoConPiezas())!;
    expect(event.description).not.toContain("400 Z1");
    expect(event.description).toContain(CELDA_NADO);
  });

  it("con las piezas leídas bajan LAS TRES PARTES, en orden y bajo su rótulo", () => {
    const event = assignmentToIcuEvent(nadoConPiezas(), null, {
      notacionesPorSesion,
      medir: medirNotacion,
    })!;

    const texto = event.description!;
    // Byte a byte: cada notación suya aparece EXACTAMENTE como él la escribió.
    for (const suyo of [...CALENTAMIENTO_NADO, CELDA_NADO, VUELTA_NADO]) {
      expect(texto).toContain(suyo);
    }
    // Y en el orden de la doctrina: se calienta, se entrena y se suelta.
    expect(texto.indexOf("400 Z1")).toBeLessThan(texto.indexOf(CELDA_NADO));
    expect(texto.indexOf(CELDA_NADO)).toBeLessThan(texto.indexOf(VUELTA_NADO));
    expect(texto).toContain("Calentamiento:");
    expect(texto).toContain("Vuelta a la calma:");
    // Las dos series del MISMO calentamiento van bajo UN rótulo, no dos.
    expect(texto.match(/Calentamiento:/g)).toHaveLength(1);
  });

  it("el separador va entre SU texto y los bloques, y los bloques van debajo", () => {
    const texto = assignmentToIcuEvent(nadoConPiezas(), null, {
      notacionesPorSesion,
      medir: medirNotacion,
    })!.description!;

    const corte = texto.indexOf(SEPARADOR);
    expect(corte).toBeGreaterThan(0);
    // Arriba, su notación. Abajo, lo que lee su parser.
    expect(texto.slice(0, corte)).toContain(CELDA_NADO);
    expect(texto.slice(corte)).toContain("- 100 mtr");
    // La razón de ser del separador: su última línea de texto NO puede quedar
    // pegada al primer paso, o `10x100Z3 c/1'55"` se leería como cabecera de
    // repetición. Entre una cosa y la otra hay una línea que su guía ignora.
    expect(texto.slice(corte)).not.toContain(VUELTA_NADO);
  });

  it("el calentamiento MEDIDO dibuja pasos: no solo baja escrito", () => {
    const conMedida = assignmentToIcuEvent(nadoConPiezas(), null, {
      notacionesPorSesion,
      medir: medirNotacion,
    })!.description!;
    // 400 m de Z1 del calentamiento, que antes no llegaban al reloj.
    expect(conMedida).toContain("- 400 mtr");

    // Sin `medir`, la notación sigue bajando entera pero no dibuja: se queda
    // corto, nunca miente.
    const sinMedida = assignmentToIcuEvent(nadoConPiezas(), null, {
      notacionesPorSesion,
    })!.description!;
    expect(sinMedida).toContain("400 Z1");
    expect(sinMedida).not.toContain("- 400 mtr");
  });

  it("bici: los pasos llevan las tres partes y la descripción es SU notación, no el texto generado", () => {
    const event = assignmentToIcuEvent(
      makeAssignment({
        id: "bici-piezas",
        date: "2026-07-11",
        disc: "ciclismo",
        zone: "Z4",
        obj: "Umbral",
        description: "4x8’ PZ4 r’=4’ PZ2",
        durationS: 3600,
        warmupSessionId: WU,
        structure: continuo("Z4", 1920),
      }),
      null,
      { notacionesPorSesion: new Map([[WU, ["15’ Z1 · 3’ Z2"]]]), medir: medirNotacion },
    )!;

    // Antes aquí venía `sessionToPlainText`, con sus rótulos y su formato. Lo
    // que él pidió es «la notación tal cual».
    expect(event.description).toContain("4x8’ PZ4 r’=4’ PZ2");
    expect(event.description).toContain("15’ Z1 · 3’ Z2");
    // Y los pasos, con el calentamiento delante de la serie.
    const pasos = event.description!.split(SEPARADOR)[1]!;
    expect(pasos.indexOf("- 15m")).toBeGreaterThanOrEqual(0);
    expect(pasos.indexOf("- 15m")).toBeLessThan(pasos.indexOf("- 32m"));
    expect(pasos).toContain("- 32m 98-102%");
  });

  it("la duración crece con el calentamiento en vez de contradecir a lo que se lee", () => {
    const sinPiezas = assignmentToIcuEvent(
      makeAssignment({
        id: "dur",
        date: "2026-07-12",
        disc: "ciclismo",
        zone: "Z2",
        description: "60' Z2",
        durationS: 3600,
        warmupSessionId: WU,
        structure: continuo("Z2", 3600),
      }),
    )!;
    expect(sinPiezas.moving_time).toBe(3600);

    const conPiezas = assignmentToIcuEvent(
      makeAssignment({
        id: "dur",
        date: "2026-07-12",
        disc: "ciclismo",
        zone: "Z2",
        description: "60' Z2",
        durationS: 3600,
        warmupSessionId: WU,
        structure: continuo("Z2", 3600),
      }),
      null,
      { notacionesPorSesion: new Map([[WU, ["10' Z1"]]]), medir: medirNotacion },
    )!;
    expect(conPiezas.moving_time).toBe(3600 + 600);
  });

  it("natación: la duración NO se inventa — se queda con la del bloque", () => {
    // Una serie por distancia no se convierte a tiempo sin una velocidad, que
    // es el dato absoluto que por doctrina no exportamos.
    const event = assignmentToIcuEvent(nadoConPiezas(), null, {
      notacionesPorSesion,
      medir: medirNotacion,
    })!;
    expect(event.moving_time).toBeUndefined();
    expect(segundosDeLosPasos([{ type: "interval", distance_m: 100 }])).toBeNull();
  });
});

describe("bici solo en rodillo por lesión (clavícula, 24-oct-2026)", () => {
  const bici = (id: string, date: string, description = "60' Z2") =>
    makeAssignment({ id, date, disc: "ciclismo", zone: "Z2", description, durationS: 3600, structure: continuo("Z2", 3600) });
  const biciEnRodillo = new Set(["2026-10-25"]);

  it("la bici de ese día sale indoor y con «En rodillo» arriba, mismo contenido", () => {
    const sin = assignmentToIcuEvent(bici("b1", "2026-10-25"))!;
    const con = assignmentToIcuEvent(bici("b1", "2026-10-25"), null, { biciEnRodillo })!;
    expect(sin.indoor).toBeUndefined();
    expect(con.indoor).toBe(true);
    expect(con.description!.startsWith("En rodillo\n")).toBe(true);
    expect(con.description).toContain(sin.description!);
    expect(con.moving_time).toBe(sin.moving_time);
  });

  it("otro día, u otra disciplina el mismo día, no se tocan", () => {
    expect(assignmentToIcuEvent(bici("b2", "2026-10-26"), null, { biciEnRodillo })!.indoor).toBeUndefined();
    const carrera = makeAssignment({ id: "c1", date: "2026-10-25", disc: "carrera", zone: "Z2", description: "40' Z2", durationS: 2400, structure: continuo("Z2", 2400) });
    const ev = assignmentToIcuEvent(carrera, null, { biciEnRodillo })!;
    expect(ev.indoor).toBeUndefined();
    expect(ev.description).not.toContain("En rodillo");
  });

  it("si su notación ya dice rodillo, no se repite la línea", () => {
    const ev = assignmentToIcuEvent(bici("b3", "2026-10-25", "60' Z2 en rodillo"), null, { biciEnRodillo })!;
    expect(ev.indoor).toBe(true);
    expect(ev.description!.startsWith("En rodillo")).toBe(false);
  });

  it("weekToIcuEvents la pasa a cada evento", () => {
    const evs = weekToIcuEvents([bici("w1", "2026-10-25"), bici("w2", "2026-10-26")], null, { biciEnRodillo });
    expect(evs.map((e) => e.indoor ?? false)).toEqual([true, false]);
  });
});

describe("sesionesDeLosEventos", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  it("los tramos de un brick cuentan una vez; lo ajeno, por sí mismo", () => {
    expect(sesionesDeLosEventos([`eo-${A}-t1`, `eo-${A}-t2`, `eo-${B}`, "otro", "otro"])).toBe(3);
    expect(sesionesDeLosEventos([])).toBe(0);
  });
});
