import { describe, expect, it } from "vitest";

import { esContenidoDeInstantanea, esIntocable, instantaneaDe, ordenDeLasSemanas, planDeRestauracion, restauracionVacia, type TemporadaLeida } from "./instantanea";

const PLAN = "30000000-0000-0000-0000-000000000001";
const B1 = "b1";
const S1 = "s1";
const S2 = "s2";

const bloque = (id: string, extra: Record<string, unknown> = {}) => ({ id, periodization_id: PLAN, phase_id: 1, order_index: 0, start_date: "2027-01-04", end_date: "2027-01-17", ...extra });
const semana = (id: string, mesocycle_id = B1, extra: Record<string, unknown> = {}) => ({ id, mesocycle_id, week_start: "2027-01-04", ...extra });
const sesion = (id: string, microcycle_id = S1, extra: Record<string, unknown> = {}) => ({
  id,
  microcycle_id,
  scheduled_date: "2027-01-05",
  workout_id: 10,
  session_id: null,
  status: "planned",
  athlete_rpe: null,
  ...extra,
});

function temporada(t: Partial<TemporadaLeida>): TemporadaLeida {
  return { bloques: [], semanas: [], sesiones: [], items: new Map(), vinculadas: new Set(), ...t };
}

describe("instantaneaDe", () => {
  it("guarda bloques, semanas y SOLO las sesiones planificadas, con columnas cerradas y sus ejercicios", () => {
    const c = instantaneaDe(
      temporada({
        bloques: [bloque(B1, { columna_rara: 1 })],
        semanas: [semana(S1)],
        sesiones: [sesion("a1"), sesion("a2", S1, { status: "completed" }), sesion("a3"), sesion("gym", S1, { workout_id: null })],
        items: new Map([["gym", [{ assignment_id: "gym", exercise_id: 7, ord: 1, sets: 3, id: "x" }]]]),
        vinculadas: new Set(["a3"]),
      }),
    );
    expect(c.version).toBe(1);
    expect(c.bloques[0]).not.toHaveProperty("columna_rara");
    expect(c.sesiones.map((s) => s.fila.id)).toEqual(["a1", "gym"]);
    expect(c.sesiones[0]!.fila).not.toHaveProperty("athlete_rpe");
    expect(c.sesiones[1]!.items).toEqual([{ assignment_id: "gym", exercise_id: 7, ord: 1, sets: 3 }]);
    expect(c.intocables).toEqual(["a2", "a3"]);
    expect(esContenidoDeInstantanea(c)).toBe(true);
  });

  it("valida lo que viene de la base", () => {
    expect(esContenidoDeInstantanea(null)).toBe(false);
    expect(esContenidoDeInstantanea({ version: 2, bloques: [], semanas: [], sesiones: [] })).toBe(false);
    expect(esContenidoDeInstantanea({ version: 1, bloques: [{}], semanas: [], sesiones: [] })).toBe(false);
    expect(esContenidoDeInstantanea({ version: 1, bloques: [], semanas: [], sesiones: [{ fila: { id: "a" } }], intocables: [] })).toBe(false);
    expect(esContenidoDeInstantanea({ version: 1, bloques: [], semanas: [], sesiones: [] })).toBe(false);
    expect(esContenidoDeInstantanea({ version: 1, bloques: [], semanas: [], sesiones: [], intocables: [] })).toBe(true);
  });

  it("intocable: hecha, saltada o vinculada", () => {
    expect(esIntocable({ id: "a", status: "planned" }, new Set())).toBe(false);
    expect(esIntocable({ id: "a", status: "skipped" }, new Set())).toBe(true);
    expect(esIntocable({ id: "a", status: "planned" }, new Set(["a"]))).toBe(true);
  });
});

describe("planDeRestauracion", () => {
  const antes = instantaneaDe(
    temporada({
      bloques: [bloque(B1)],
      semanas: [semana(S1)],
      sesiones: [sesion("a1"), sesion("a2", S1, { scheduled_date: "2027-01-06" }), sesion("gym", S1, { workout_id: null })],
      items: new Map([["gym", [{ assignment_id: "gym", exercise_id: 7, ord: 1 }]]]),
    }),
  );
  const conLaHecha = { ...antes, intocables: ["vieja-hecha"] };

  it("sin cambios no escribe nada", () => {
    const ahora = temporada({ bloques: [bloque(B1)], semanas: [semana(S1)], sesiones: antes.sesiones.map((s) => s.fila) });
    expect(restauracionVacia(planDeRestauracion(antes, ahora, PLAN))).toBe(true);
  });

  it("borra lo planificado que no estaba, recrea lo que faltaba con sus ejercicios y devuelve lo movido", () => {
    const ahora = temporada({
      bloques: [bloque(B1)],
      semanas: [semana(S1)],
      sesiones: [sesion("a1", S1, { scheduled_date: "2027-01-09" }), sesion("nueva")],
    });
    const p = planDeRestauracion(antes, ahora, PLAN);
    expect(p.sesionesABorrar).toEqual(["nueva"]);
    expect(p.sesionesAPoner.map((s) => s.id).sort()).toEqual(["a1", "a2", "gym"]);
    expect(p.sesionesAPoner.find((s) => s.id === "a1")?.scheduled_date).toBe("2027-01-05");
    expect(p.ejerciciosAPoner).toEqual([{ assignment_id: "gym", exercise_id: 7, ord: 1 }]);
    expect(p.conservadas).toBe(0);
  });

  it("lo hecho o vinculado DESPUÉS se queda, con su semana y su bloque aunque no estuvieran", () => {
    const ahora = temporada({
      bloques: [bloque(B1, { end_date: "2027-01-31" }), bloque("b2", { order_index: 1 })],
      semanas: [semana(S1), semana(S2, "b2"), semana("s3", B1)],
      sesiones: [
        sesion("a1", S1, { status: "completed" }),
        sesion("a2", S1, { scheduled_date: "2027-01-06" }),
        sesion("gym", S1, { workout_id: null }),
        sesion("hecha-nueva", S2, { status: "completed" }),
        sesion("vinculada", "s3"),
        sesion("vacia", "s3", { status: "planned" }),
        sesion("vieja-hecha", S1, { status: "completed" }),
      ],
      vinculadas: new Set(["vinculada"]),
    });
    const p = planDeRestauracion(conLaHecha, ahora, PLAN);
    // a1 se hizo después: no se toca; las intocables nuevas tampoco; la que ya estaba hecha no cuenta.
    expect(p.sesionesAPoner).toEqual([]);
    expect(p.sesionesABorrar).toEqual(["vacia"]);
    expect(p.conservadas).toBe(3);
    // s2 y s3 guardan algo hecho: se quedan; b2 sujeta a s2.
    expect(p.semanasABorrar).toEqual([]);
    expect(p.bloquesABorrar).toEqual([]);
    // El bloque estirado vuelve a su fecha.
    expect(p.bloquesAPoner).toEqual([antes.bloques[0]]);
  });

  it("bloques y semanas nuevos sin nada hecho se borran; los que faltaban vuelven", () => {
    const ahora = temporada({
      bloques: [bloque("b2")],
      semanas: [semana(S2, "b2")],
      sesiones: [sesion("x", S2)],
    });
    const p = planDeRestauracion(antes, ahora, PLAN);
    expect(p.bloquesAPoner.map((b) => b.id)).toEqual([B1]);
    expect(p.semanasAPoner.map((s) => s.id)).toEqual([S1]);
    expect(p.sesionesABorrar).toEqual(["x"]);
    expect(p.semanasABorrar).toEqual([S2]);
    expect(p.bloquesABorrar).toEqual(["b2"]);
  });

  it("no devuelve bloques de otra temporada", () => {
    const ajena = { ...antes, bloques: [bloque("otro", { periodization_id: "otra" })], semanas: [semana("so", "otro")] };
    const p = planDeRestauracion(ajena, temporada({}), PLAN);
    expect(p.bloquesAPoner).toEqual([]);
    expect(p.semanasAPoner).toEqual([]);
    expect(p.sesionesAPoner).toEqual([]);
  });
});

describe("ordenDeLasSemanas (B1: sin pisar el unique (mesocycle_id, week_start))", () => {
  const sem = (id: string, week_start: string) => ({ id, mesocycle_id: "B", week_start });

  it("una cadena se escribe empezando por la que va a un lunes libre", () => {
    // Ahora: w1 en el 8, w2 en el 15. Vuelven: w1 al 1, w2 al 8 → primero w1.
    const r = ordenDeLasSemanas([sem("w2", "2027-03-08"), sem("w1", "2027-03-01")], [sem("w1", "2027-03-08"), sem("w2", "2027-03-15")]);
    expect(r).toEqual({ semanas: [sem("w1", "2027-03-01"), sem("w2", "2027-03-08")], pisa: false });
  });

  it("a un lunes de una semana que se queda, o dos que se cruzan: pisa", () => {
    expect(ordenDeLasSemanas([sem("w1", "2027-03-08")], [sem("w1", "2027-03-01"), sem("otra", "2027-03-08")]).pisa).toBe(true);
    expect(ordenDeLasSemanas([sem("a", "2027-03-08"), sem("b", "2027-03-01")], [sem("a", "2027-03-01"), sem("b", "2027-03-08")]).pisa).toBe(true);
  });
});
