import { describe, it, expect } from "vitest";
import type { SesionTipo } from "./mini-semana";
import {
  casarConLaMiniSemana,
  deportesDeLaMiniSemana,
  duracionesDeLaMiniSemana,
  fotoDeLaMiniSemana,
  fotoDelPlanConLasMiniSemanas,
  zonaDelMotor,
  zonasEnOrdenDelMotor,
} from "./motor-de-la-mini-semana";
import type { PrescribedSession } from "./session-scheduler";

let n = 0;
function st(p: Partial<SesionTipo> & Pick<SesionTipo, "dia" | "disciplina" | "tipo">): SesionTipo {
  n += 1;
  return { id: `s${n}`, orden: 0, zonas: [], caracter: null, duracionS: null, nota: null, ...p };
}

/** Su ejemplo del 19-oct: «lunes suave largo nadando, gym y carrera fácil; martes series bici Z4 con nadar Z6». */
function suEjemplo(): SesionTipo[] {
  return [
    st({ id: "lun-nado", dia: 1, orden: 0, disciplina: "natacion", tipo: "larga", zonas: ["Z2"] }),
    st({ id: "lun-gym", dia: 1, orden: 1, disciplina: "gimnasio", tipo: "gym" }),
    st({ id: "lun-carrera", dia: 1, orden: 2, disciplina: "carrera", tipo: "suave", zonas: ["Z1"] }),
    st({ id: "mar-bici", dia: 2, orden: 0, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"], caracter: "especifico" }),
    st({ id: "mar-nado", dia: 2, orden: 1, disciplina: "natacion", tipo: "series", zonas: ["Z6"], caracter: "base" }),
  ];
}

describe("zonaDelMotor", () => {
  it("la primera de sus zonas; la de su tipo si no puso; nada para gimnasio ni series sin zona", () => {
    expect(zonaDelMotor(st({ dia: 1, disciplina: "ciclismo", tipo: "series", zonas: ["Z4", "Z6"] }))).toBe("Z4"); // la principal; el reparto lo hace la Foto
    expect(zonaDelMotor(st({ dia: 1, disciplina: "carrera", tipo: "suave" }))).toBe("Z1"); // suave → Z1 desde el 21-oct-2026
    expect(zonaDelMotor(st({ dia: 1, disciplina: "ciclismo", tipo: "series" }))).toBeNull();
    expect(zonaDelMotor(st({ dia: 1, disciplina: "gimnasio", tipo: "gym" }))).toBeNull();
  });
});

describe("fotoDeLaMiniSemana — la Foto DERIVADA (§5.1.1)", () => {
  it("una sesión tipo = una sesión en su disciplina × zona; sin gimnasio", () => {
    const foto = fotoDeLaMiniSemana(suEjemplo());
    expect(foto).toEqual(
      expect.arrayContaining([
        { discipline: "natacion", zone: "Z2", count: 1 },
        { discipline: "natacion", zone: "Z6", count: 1 },
        { discipline: "carrera", zone: "Z1", count: 1 },
        { discipline: "ciclismo", zone: "Z4", count: 1 },
      ]),
    );
    expect(foto).toHaveLength(4);
  });

  it("dos sesiones de la misma celda cuentan dos", () => {
    const foto = fotoDeLaMiniSemana([
      st({ dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4"] }),
      st({ dia: 4, disciplina: "carrera", tipo: "series", zonas: ["Z4"] }),
    ]);
    expect(foto).toEqual([{ discipline: "carrera", zone: "Z4", count: 2 }]);
  });
});

describe("fotoDelPlanConLasMiniSemanas", () => {
  const semanas = [
    { microcycle_id: "w1", mesocycle_id: "m-con" },
    { microcycle_id: "w2", mesocycle_id: "m-sin" },
  ];
  const doctrina = [
    { microcycle_id: "w1", discipline_code: "ciclismo", zone_code: "Z2", sessions: 3 },
    { microcycle_id: "w1", discipline_code: "natacion", zone_code: "Z3", sessions: 2 },
    { microcycle_id: "w2", discipline_code: "ciclismo", zone_code: "Z2", sessions: 3 },
  ];

  it("en la semana del bloque con mini semana manda ella; un deporte del que no habla queda como estaba", () => {
    const mini = new Map([["m-con", [st({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"] })]]]);
    const out = fotoDelPlanConLasMiniSemanas(doctrina, semanas, mini);
    const w1 = out.filter((c) => c.microcycle_id === "w1");
    expect(w1).toEqual(
      expect.arrayContaining([
        { microcycle_id: "w1", discipline_code: "natacion", zone_code: "Z3", sessions: 2 },
        { microcycle_id: "w1", discipline_code: "ciclismo", zone_code: "Z4", sessions: 1 },
      ]),
    );
    expect(w1.some((c) => c.discipline_code === "ciclismo" && c.zone_code === "Z2")).toBe(false);
    // La semana del bloque SIN mini semana, intacta (decisión 17).
    expect(out.filter((c) => c.microcycle_id === "w2")).toEqual([doctrina[2]]);
  });

  it("sin ninguna mini semana devuelve lo mismo", () => {
    expect(fotoDelPlanConLasMiniSemanas(doctrina, semanas, new Map())).toEqual(doctrina);
  });

  it("una semana de bloque con mini semana sale con sus celdas aunque la doctrina no le diera ninguna", () => {
    const mini = new Map([["m-con", [st({ dia: 1, disciplina: "carrera", tipo: "suave", zonas: ["Z2"] })]]]);
    const out = fotoDelPlanConLasMiniSemanas([], semanas, mini);
    expect(out).toEqual([{ microcycle_id: "w1", discipline_code: "carrera", zone_code: "Z2", sessions: 1 }]);
  });
});

describe("varias zonas («Z4 + Z6») — se REPARTEN (decisión del 19-oct-2026)", () => {
  it("una sesión Z4+Z6 sola: media y media, redondeada por restos a UNA sesión entera (no dos, no cero)", () => {
    const foto = fotoDeLaMiniSemana([st({ dia: 2, disciplina: "ciclismo", tipo: "series", zonas: ["Z4", "Z6"] })]);
    expect(foto.reduce((n, f) => n + f.count, 0)).toBe(1);
    expect(foto).toHaveLength(1);
  });

  it("con otra Z4 sola, la multi-zona cubre la Z6: la Foto es Z4×1 + Z6×1 (la disciplina suma sus 2 sesiones)", () => {
    const foto = fotoDeLaMiniSemana([
      st({ dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] }),
      st({ dia: 4, disciplina: "carrera", tipo: "series", zonas: ["Z4"] }),
    ]);
    expect(foto.sort((a, b) => a.zone.localeCompare(b.zone))).toEqual([
      { discipline: "carrera", zone: "Z4", count: 1 },
      { discipline: "carrera", zone: "Z6", count: 1 },
    ]);
  });

  it("dos Z4+Z6 son una Z4 y una Z6 enteras; el total nunca se infla", () => {
    const foto = fotoDeLaMiniSemana([
      st({ dia: 2, disciplina: "natacion", tipo: "series", zonas: ["Z4", "Z6"] }),
      st({ dia: 5, disciplina: "natacion", tipo: "series", zonas: ["Z4", "Z6"] }),
    ]);
    expect(foto.sort((a, b) => a.zone.localeCompare(b.zone))).toEqual([
      { discipline: "natacion", zone: "Z4", count: 1 },
      { discipline: "natacion", zone: "Z6", count: 1 },
    ]);
  });

  it("casar: la sesión multi-zona toma la celda libre de las suyas y su pin lleva ESA zona; sigue siendo un solo pin", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "carrera", zone: "Z4" },
      { discipline: "carrera", zone: "Z6" },
    ];
    const pins = casarConLaMiniSemana(sessions, [
      st({ id: "multi", dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] }),
      st({ id: "sola", dia: 4, disciplina: "carrera", tipo: "series", zonas: ["Z4"] }),
    ]);
    expect(pins.map((p) => [p.sesionTipoId, p.dayOfWeek, p.zone])).toEqual([
      ["multi", 2, "Z6"],
      ["sola", 4, "Z4"],
    ]);
    expect(sessions.map((x) => x.sesionTipoId).sort()).toEqual(["multi", "sola"]);
  });

  it("casar: si la Foto (editada a mano) no trae ninguna de sus zonas, no hay pin (I5: no se inventa nada)", () => {
    const sessions: PrescribedSession[] = [{ discipline: "carrera", zone: "Z2" }];
    expect(casarConLaMiniSemana(sessions, [st({ dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] })])).toEqual([]);
  });
});

describe("casarConLaMiniSemana", () => {
  it("cada sesión tipo casa con una de la Foto, le pone su id/tipo/carácter y da su pin exacto", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "natacion", zone: "Z2" },
      { discipline: "natacion", zone: "Z6" },
      { discipline: "carrera", zone: "Z1" },
      { discipline: "ciclismo", zone: "Z4" },
    ];
    const pins = casarConLaMiniSemana(sessions, suEjemplo());
    expect(pins.map((p) => [p.sesionTipoId, p.dayOfWeek, p.orden])).toEqual([
      ["lun-nado", 1, 0],
      ["lun-carrera", 1, 2],
      ["mar-bici", 2, 0],
      ["mar-nado", 2, 1],
    ]);
    // La larga de NATACIÓN existe porque él la puso (H1, H2).
    expect(sessions[0]).toMatchObject({ sesionTipoId: "lun-nado", tipo: "larga", isLong: true });
    expect(sessions[3]).toMatchObject({ sesionTipoId: "mar-bici", tipo: "series", caracter: "especifico", isLong: false });
  });

  it("dos largas del mismo deporte: dos sesiones, cada una con su pin (decisión 14)", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "ciclismo", zone: "Z2" },
      { discipline: "ciclismo", zone: "Z2" },
    ];
    const pins = casarConLaMiniSemana(sessions, [
      st({ id: "sab", dia: 6, disciplina: "ciclismo", tipo: "larga", zonas: ["Z2"] }),
      st({ id: "dom", dia: 7, disciplina: "ciclismo", tipo: "larga", zonas: ["Z2"] }),
    ]);
    expect(pins.map((p) => p.dayOfWeek)).toEqual([6, 7]);
    expect(sessions.every((s) => s.isLong === true)).toBe(true);
  });

  it("lo que la Foto no trae no da pin; lo que trae de más queda sin casar", () => {
    const sessions: PrescribedSession[] = [
      { discipline: "carrera", zone: "Z2" },
      { discipline: "carrera", zone: "Z2" },
    ];
    const pins = casarConLaMiniSemana(sessions, [
      st({ id: "a", dia: 1, disciplina: "carrera", tipo: "suave", zonas: ["Z2"] }),
      st({ id: "b", dia: 3, disciplina: "carrera", tipo: "series", zonas: ["Z5"] }),
    ]);
    expect(pins.map((p) => p.sesionTipoId)).toEqual(["a"]);
    expect(sessions[1]!.sesionTipoId).toBeUndefined();
  });
});

describe("deportesDeLaMiniSemana", () => {
  it("solo los de resistencia con alguna sesión", () => {
    expect([...deportesDeLaMiniSemana(suEjemplo())].sort()).toEqual(["carrera", "ciclismo", "natacion"]);
    expect(deportesDeLaMiniSemana(null).size).toBe(0);
  });
});

describe("duracionesDeLaMiniSemana (§5.8)", () => {
  it("la suya manda; la que no tiene la reparte el sistema con las horas del deporte; sin gimnasio", () => {
    const sesiones = [
      st({ id: "fija", dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4"], duracionS: 3600 }),
      st({ id: "libre", dia: 4, disciplina: "carrera", tipo: "suave", zonas: ["Z2"] }),
      st({ id: "gym", dia: 1, disciplina: "gimnasio", tipo: "gym" }),
    ];
    const r = duracionesDeLaMiniSemana({ sesiones, presupuestoPorDeporteS: { carrera: 2 * 3600 } });
    expect(r.porSesion.get("fija")).toBe(3600);
    expect(r.porSesion.get("libre")).toBe(3600);
    expect(r.porSesion.has("gym")).toBe(false);
  });

  it("en descarga baja también las suyas (decisión 6, el parámetro de hoy)", () => {
    const r = duracionesDeLaMiniSemana({
      sesiones: [st({ id: "fija", dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4"], duracionS: 3600 })],
      descarga: { factor: 0.7 },
    });
    expect(r.porSesion.get("fija")).toBe(2520);
  });
});

describe("zonasEnOrdenDelMotor", () => {
  it("dos Z4+Z6 de la misma disciplina: la primera Z4 primero, la segunda Z6 primero (como casa el motor)", () => {
    const a = st({ dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] });
    const b = st({ dia: 4, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] });
    const o = zonasEnOrdenDelMotor([a, b]);
    expect(o.get(a.id)).toEqual(["Z4", "Z6"]);
    expect(o.get(b.id)).toEqual(["Z6", "Z4"]);
  });
  it("una sesión de una sola zona le quita la celda a la multi-zona", () => {
    const a = st({ dia: 2, disciplina: "carrera", tipo: "series", zonas: ["Z4", "Z6"] });
    const b = st({ dia: 4, disciplina: "carrera", tipo: "series", zonas: ["Z4"] });
    expect(zonasEnOrdenDelMotor([a, b]).get(a.id)).toEqual(["Z6", "Z4"]);
  });
  it("gimnasio y series sin zona no salen", () => {
    const g = st({ dia: 1, disciplina: "gimnasio", tipo: "gym" });
    expect(zonasEnOrdenDelMotor([g]).size).toBe(0);
  });
});
