/**
 * La mini semana del bloque, lo puro: los pines DERIVADOS (larga y calidad),
 * la herencia (bloque anterior → temporada), los gestos del panel con sus
 * reglas (gimnasio ⇔ gym, tope de largas, (día, orden) sin huecos), la
 * validación y el resumen del pie.
 */

import { describe, expect, it } from "vitest";

import type { DayPreferenceItem } from "./day-preferences";
import {
  alternarZonaDeLaSesion,
  anadirSesion,
  bloqueAnterior,
  cambiarSesion,
  disciplinaParaAnadir,
  esSesionDeCalidad,
  moverSesion,
  pinesDeLaMiniSemana,
  puntoDePartida,
  quitarSesion,
  resumenDeLaMiniSemana,
  sesionesDelDia,
  sesionesDesdeLosPines,
  textoDeLaSesion,
  validarMiniSemana,
  zonasEfectivas,
  type SesionTipo,
} from "./mini-semana";

let n = 0;
const nuevoId = () => `n${++n}`;

function s(over: Partial<SesionTipo> & Pick<SesionTipo, "id" | "dia">): SesionTipo {
  return { orden: 0, disciplina: "natacion", tipo: "suave", zonas: [], caracter: null, duracionS: null, nota: null, ...over };
}

/** Su ejemplo del 19-oct: lunes nado suave largo, gym y carrera fácil; martes series bici Z4 con nadar Z6. */
const SU_EJEMPLO: SesionTipo[] = [
  s({ id: "a", dia: 1, orden: 0, tipo: "larga", zonas: ["Z2"] }),
  s({ id: "b", dia: 1, orden: 1, disciplina: "gimnasio", tipo: "gym" }),
  s({ id: "c", dia: 1, orden: 2, disciplina: "carrera", zonas: ["Z1"] }),
  s({ id: "d", dia: 2, orden: 0, disciplina: "ciclismo", tipo: "series", zonas: ["Z4"], caracter: "especifico" }),
  s({ id: "e", dia: 2, orden: 1, tipo: "series", zonas: ["Z6"], caracter: "base" }),
];

describe("pinesDeLaMiniSemana", () => {
  it("su ejemplo: larga de nado el lunes; calidad de bici y de nado el martes (las dos el mismo día)", () => {
    expect(pinesDeLaMiniSemana(SU_EJEMPLO)).toEqual([
      { disciplineCode: "ciclismo", slotKind: "calidad", dayOfWeek: 2 },
      { disciplineCode: "natacion", slotKind: "calidad", dayOfWeek: 2 },
      { disciplineCode: "natacion", slotKind: "larga", dayOfWeek: 1 },
    ]);
  });
  it("series en Z2 no es calidad; series sin zona sí (la heredada); gimnasio nunca", () => {
    expect(esSesionDeCalidad({ tipo: "series", zonas: ["Z2"] })).toBe(false);
    expect(esSesionDeCalidad({ tipo: "series", zonas: ["Z2", "Z3"] })).toBe(true);
    expect(esSesionDeCalidad({ tipo: "series", zonas: [] })).toBe(true);
    expect(esSesionDeCalidad({ tipo: "suave", zonas: ["Z5"] })).toBe(false);
    expect(pinesDeLaMiniSemana([s({ id: "g", dia: 3, disciplina: "gimnasio", tipo: "gym" })])).toEqual([]);
  });
  it("dos sesiones del mismo papel el mismo día dan un solo pin", () => {
    const dos = [s({ id: "x", dia: 4, tipo: "series", zonas: ["Z4"] }), s({ id: "y", dia: 4, orden: 1, tipo: "series", zonas: ["Z5"] })];
    expect(pinesDeLaMiniSemana(dos)).toEqual([{ disciplineCode: "natacion", slotKind: "calidad", dayOfWeek: 4 }]);
  });
  it("vacía: sin pines (una propia vacía no hereda nada)", () => {
    expect(pinesDeLaMiniSemana([])).toEqual([]);
  });
});

describe("herencia (decisión 8)", () => {
  const TEMPORADA: DayPreferenceItem[] = [
    { disciplineCode: "ciclismo", slotKind: "larga", dayOfWeek: 6 },
    { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 6 },
    { disciplineCode: "carrera", slotKind: "calidad", dayOfWeek: 2 },
  ];
  it("la temporada traducida: larga → larga Z2; calidad → series sin zona; en el día, la larga primero", () => {
    expect(sesionesDesdeLosPines(TEMPORADA, () => "id").map((x) => [x.dia, x.orden, x.disciplina, x.tipo, x.zonas])).toEqual([
      [2, 0, "carrera", "series", []],
      [6, 0, "ciclismo", "larga", ["Z2"]],
      [6, 1, "carrera", "series", []],
    ]);
  });
  it("y vuelve a dar los mismos pines", () => {
    expect(pinesDeLaMiniSemana(sesionesDesdeLosPines(TEMPORADA, nuevoId))).toEqual(
      [...TEMPORADA].sort((a, b) => a.disciplineCode.localeCompare(b.disciplineCode) || a.slotKind.localeCompare(b.slotKind) || a.dayOfWeek - b.dayOfWeek),
    );
  });
  it("punto de partida: la suya; si no, la del bloque anterior (copiada, ids nuevos); si no, la temporada", () => {
    const suya = { propia: true, sesiones: [SU_EJEMPLO[0]!] };
    expect(puntoDePartida({ bloque: suya, anterior: null, pinesDeLaTemporada: TEMPORADA, nuevoId })).toMatchObject({ origen: "propia", sesiones: [{ id: "a" }] });
    const r = puntoDePartida({ bloque: { propia: false, sesiones: [] }, anterior: { propia: true, sesiones: SU_EJEMPLO }, pinesDeLaTemporada: TEMPORADA, nuevoId });
    expect(r.origen).toBe("bloque_anterior");
    expect(r.sesiones).toHaveLength(5);
    expect(r.sesiones.some((x) => SU_EJEMPLO.some((y) => y.id === x.id))).toBe(false);
    const t = puntoDePartida({ bloque: { propia: false, sesiones: [] }, anterior: { propia: false, sesiones: [] }, pinesDeLaTemporada: TEMPORADA, nuevoId });
    expect(t.origen).toBe("temporada");
    // Un anterior con la suya VACÍA también se copia: vacía.
    expect(puntoDePartida({ bloque: { propia: false, sesiones: [] }, anterior: { propia: true, sesiones: [] }, pinesDeLaTemporada: TEMPORADA, nuevoId })).toEqual({ origen: "bloque_anterior", sesiones: [] });
  });
  it("bloque anterior por fecha", () => {
    const bloques = [
      { mesocicloId: "m2", inicio: "2026-11-02" },
      { mesocicloId: "m1", inicio: "2026-10-05" },
    ];
    expect(bloqueAnterior(bloques, "m2")?.mesocicloId).toBe("m1");
    expect(bloqueAnterior(bloques, "m1")).toBeNull();
    expect(bloqueAnterior(bloques, "mX")).toBeNull();
  });
});

describe("gestos", () => {
  it("＋: nace con el deporte más frecuente del día (empate o vacío: nado), suave, al final", () => {
    expect(disciplinaParaAnadir(SU_EJEMPLO, 7)).toBe("natacion");
    expect(disciplinaParaAnadir([...SU_EJEMPLO, s({ id: "z", dia: 2, orden: 2, disciplina: "ciclismo" })], 2)).toBe("ciclismo");
    const r = anadirSesion(SU_EJEMPLO, { dia: 2, id: "nueva" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.sesiones.find((x) => x.id === "nueva")).toMatchObject({ dia: 2, orden: 2, disciplina: "natacion", tipo: "suave" });
    const gym = anadirSesion([], { dia: 3, id: "g", disciplina: "gimnasio" });
    expect(gym.ok && gym.sesiones[0]).toMatchObject({ tipo: "gym" });
  });
  it("cambiar a gimnasio la vuelve gym sin zona ni carácter; salir de gimnasio, suave", () => {
    const r = cambiarSesion(SU_EJEMPLO, "d", { disciplina: "gimnasio" });
    expect(r.ok && r.sesiones.find((x) => x.id === "d")).toMatchObject({ tipo: "gym", zonas: [], caracter: null });
    const v = cambiarSesion(SU_EJEMPLO, "b", { disciplina: "carrera" });
    expect(v.ok && v.sesiones.find((x) => x.id === "b")).toMatchObject({ tipo: "suave", disciplina: "carrera" });
  });
  it("gym en un deporte que no es gimnasio: no", () => {
    expect(cambiarSesion(SU_EJEMPLO, "a", { tipo: "gym" })).toEqual({ ok: false, error: "Ese tipo no es de ese deporte." });
  });
  it("tope de largas por deporte (el de la semana tipo, 2)", () => {
    const dos = [s({ id: "l1", dia: 1, tipo: "larga" }), s({ id: "l2", dia: 3, tipo: "larga" }), s({ id: "x", dia: 5 })];
    expect(cambiarSesion(dos, "x", { tipo: "larga" })).toEqual({ ok: false, error: "Como mucho 2 largas de nado." });
    expect(cambiarSesion(dos, "x", { tipo: "larga", disciplina: "carrera" }).ok).toBe(true);
  });
  it("zonas: tocar añade o quita, en orden", () => {
    const r1 = alternarZonaDeLaSesion(SU_EJEMPLO, "d", "Z2");
    expect(r1.ok && r1.sesiones.find((x) => x.id === "d")!.zonas).toEqual(["Z2", "Z4"]);
    const r2 = alternarZonaDeLaSesion(SU_EJEMPLO, "d", "Z4");
    expect(r2.ok && r2.sesiones.find((x) => x.id === "d")!.zonas).toEqual([]);
  });
  it("quitar recoloca el día sin huecos", () => {
    const r = quitarSesion(SU_EJEMPLO, "a");
    expect(r.ok && sesionesDelDia(r.sesiones, 1).map((x) => [x.id, x.orden])).toEqual([
      ["b", 0],
      ["c", 1],
    ]);
  });
  it("mover a otro día y posición; y dentro del mismo día (intercambio)", () => {
    const r = moverSesion(SU_EJEMPLO, "c", 2, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(sesionesDelDia(r.sesiones, 2).map((x) => [x.id, x.orden])).toEqual([
      ["c", 0],
      ["d", 1],
      ["e", 2],
    ]);
    expect(sesionesDelDia(r.sesiones, 1).map((x) => [x.id, x.orden])).toEqual([
      ["a", 0],
      ["b", 1],
    ]);
    const dentro = moverSesion(SU_EJEMPLO, "e", 2, 0);
    expect(dentro.ok && sesionesDelDia(dentro.sesiones, 2).map((x) => x.id)).toEqual(["e", "d"]);
  });
  it("una sesión que ya no está: error, no inventa", () => {
    expect(cambiarSesion(SU_EJEMPLO, "zz", { tipo: "larga" }).ok).toBe(false);
    expect(quitarSesion(SU_EJEMPLO, "zz").ok).toBe(false);
  });
  it("la nota se recorta y vacía es null", () => {
    const r = cambiarSesion(SU_EJEMPLO, "a", { nota: "   " });
    expect(r.ok && r.sesiones[0]!.nota).toBeNull();
  });
});

describe("validarMiniSemana", () => {
  it("su ejemplo pasa, ordenado", () => {
    const r = validarMiniSemana([...SU_EJEMPLO].reverse());
    expect(r.ok && r.sesiones.map((x) => x.id)).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("lo que no se guarda", () => {
    expect(validarMiniSemana([s({ id: "a", dia: 8 })]).ok).toBe(false);
    expect(validarMiniSemana([s({ id: "a", dia: 1 }), s({ id: "b", dia: 1 })]).ok).toBe(false);
    expect(validarMiniSemana([s({ id: "a", dia: 1 }), s({ id: "a", dia: 2 })]).ok).toBe(false);
    expect(validarMiniSemana([s({ id: "a", dia: 1, disciplina: "gimnasio", tipo: "gym", zonas: ["Z2"] })]).ok).toBe(false);
    expect(validarMiniSemana([s({ id: "a", dia: 1, duracionS: 0 })]).ok).toBe(false);
    expect(validarMiniSemana([s({ id: "a", dia: 1, nota: "x".repeat(201) })]).ok).toBe(false);
    expect(validarMiniSemana([s({ id: "a", dia: 1, zonas: ["Z9" as never] })]).ok).toBe(false);
  });
});

describe("textos y resumen", () => {
  it("texto de una sesión", () => {
    expect(textoDeLaSesion(s({ id: "a", dia: 1, tipo: "larga", zonas: ["Z2"], duracionS: 5400 }))).toBe("Nado · larga · Z2 · 1h30");
    expect(textoDeLaSesion(SU_EJEMPLO[3]!)).toBe("Bici · series · Z4 · específico");
    expect(textoDeLaSesion(SU_EJEMPLO[1]!)).toBe("Gym");
  });
  it("zonas efectivas: las suyas o las del tipo por defecto", () => {
    expect(zonasEfectivas({ tipo: "series", zonas: ["Z4"] })).toEqual(["Z4"]);
    expect(zonasEfectivas({ tipo: "suave", zonas: [] })).toEqual(["Z2"]);
    expect(zonasEfectivas({ tipo: "series", zonas: [] })).toEqual([]);
  });
  it("resumen: por deporte, duración puesta, días de entreno y los de más", () => {
    const r = resumenDeLaMiniSemana([
      ...SU_EJEMPLO.map((x) => (x.id === "a" ? { ...x, duracionS: 5400 } : x)),
      ...[3, 4, 5, 6, 7].map((d) => s({ id: `r${d}`, dia: d, disciplina: "carrera", duracionS: 1800 })),
    ]);
    expect(r.porDisciplina.find((x) => x.disciplina === "natacion")).toEqual({ disciplina: "natacion", sesiones: 2, duracionS: 5400, sinDuracion: 1 });
    expect(r.duracionS).toBe(5400 + 5 * 1800);
    expect(r.diasDeEntreno).toBe(7);
    expect(r.diasDeMas).toBe(2);
  });
});
