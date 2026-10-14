import { describe, expect, it } from "vitest";

import { diasPorDefecto, efectoDeCarrerasEnLaSemana, ventanaDeCarrera } from "./ventana-de-carrera";

describe("ventanaDeCarrera — participación → carrera → defecto por prioridad", () => {
  it("sin fijar: el defecto del motor (A sprint 7+7, B 3+3, C 0+0)", () => {
    expect(ventanaDeCarrera({ priority: "A", distance: "sprint" })).toMatchObject({
      afinamiento: { dias: 7, origen: "prioridad" },
      transicion: { dias: 7, origen: "prioridad" },
      reduccion: 0.5,
    });
    expect(diasPorDefecto("B", "sprint")).toMatchObject({ afinamiento: 3, transicion: 3 });
    expect(diasPorDefecto("C", "sprint")).toMatchObject({ afinamiento: 0, transicion: 0 });
  });

  it("lo fijado en la carrera manda sobre el defecto", () => {
    const v = ventanaDeCarrera({ priority: "A", distance: "sprint", carreras: { dias_afinamiento: 4, dias_transicion: 0 } });
    expect(v.afinamiento).toEqual({ dias: 4, origen: "carrera" });
    expect(v.transicion).toEqual({ dias: 0, origen: "carrera" });
  });

  it("lo de la participación (otra intención) manda sobre la carrera", () => {
    const v = ventanaDeCarrera({
      priority: "A",
      distance: "olympic",
      dias_afinamiento: 10,
      carreras: { dias_afinamiento: 4, dias_transicion: null },
    });
    expect(v.afinamiento).toEqual({ dias: 10, origen: "participacion" });
    expect(v.transicion).toEqual({ dias: 14, origen: "prioridad" });
  });

  it("un valor fuera de rango se ignora (cae al siguiente)", () => {
    expect(ventanaDeCarrera({ priority: "A", distance: "sprint", dias_afinamiento: 99 }).afinamiento.origen).toBe("prioridad");
  });
});

describe("efectoDeCarrerasEnLaSemana — lo que una carrera intermedia le quita a cada semana", () => {
  // Liga A el sábado 30-ene-2027; la semana siguiente empieza el lunes 1-feb.
  const semanaDeLaCarrera = "2027-01-25";
  const semanaSiguiente = "2027-02-01";
  const ligaPorDefecto = { id: "liga", event_date: "2027-01-30", ventana: ventanaDeCarrera({ priority: "A", distance: "sprint" }) };
  const ligaDecidida = {
    id: "liga",
    event_date: "2027-01-30",
    ventana: ventanaDeCarrera({ priority: "A", distance: "sprint", carreras: { dias_afinamiento: 4, dias_transicion: 0 } }),
  };

  it("una liga A con 4 días de afinado y 0 de transición NO se come la semana de carga siguiente", () => {
    expect(efectoDeCarrerasEnLaSemana(semanaSiguiente, [ligaDecidida], null).factor).toBe(1);
    const suya = efectoDeCarrerasEnLaSemana(semanaDeLaCarrera, [ligaDecidida], null);
    expect(suya.diasAfinamiento).toBe(4);
    expect(suya.factor).toBeCloseTo(1 - (0.5 * 4) / 7, 3);
  });

  it("con los 7+7 por defecto, la semana siguiente sí se recorta (y se dice cuántos días)", () => {
    const e = efectoDeCarrerasEnLaSemana(semanaSiguiente, [ligaPorDefecto], null);
    expect(e.diasTransicion).toBe(6); // 31-ene es domingo de la suya; 1-6 feb en la siguiente
    expect(e.factor).toBeLessThan(1);
    expect(e.carreras).toEqual(["liga"]);
  });

  it("la carrera OBJETIVO no recorta semanas (su afinamiento es el bloque del macro)", () => {
    expect(efectoDeCarrerasEnLaSemana(semanaDeLaCarrera, [ligaPorDefecto], "liga").factor).toBe(1);
  });

  it("nunca baja del suelo aunque se junten dos carreras", () => {
    const otra = { ...ligaPorDefecto, id: "otra", event_date: "2027-01-27" };
    expect(efectoDeCarrerasEnLaSemana(semanaDeLaCarrera, [ligaPorDefecto, otra], null).factor).toBeGreaterThanOrEqual(0.4);
  });
});
