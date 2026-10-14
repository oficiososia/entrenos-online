import { describe, expect, it } from "vitest";

import {
  diasDeTransicionSuave,
  diasPorDefecto,
  diasQueCuentan,
  efectoDeCarrerasEnLaSemana,
  ventanaDeCarrera,
} from "./ventana-de-carrera";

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

  it("una intermedia SIN días fijados no recorta ninguna semana («solo si fijo los días», 14-oct)", () => {
    // El defecto A sprint (7+7) es solo para la carrera final del plan.
    for (const semana of [semanaDeLaCarrera, semanaSiguiente]) {
      const e = efectoDeCarrerasEnLaSemana(semana, [ligaPorDefecto], null);
      expect(e).toEqual({ factor: 1, diasAfinamiento: 0, diasTransicion: 0, carreras: [] });
    }
  });

  it("con la transición FIJADA a 7, la semana siguiente sí se recorta (y se dice cuántos días)", () => {
    const ligaConTransicion = {
      ...ligaPorDefecto,
      ventana: ventanaDeCarrera({ priority: "A", distance: "sprint", carreras: { dias_transicion: 7 } }),
    };
    const e = efectoDeCarrerasEnLaSemana(semanaSiguiente, [ligaConTransicion], null);
    expect(e.diasTransicion).toBe(6); // 31-ene es domingo de la suya; 1-6 feb en la siguiente
    expect(e.factor).toBeLessThan(1);
    expect(e.carreras).toEqual(["liga"]);
    // El afinamiento sin fijar no cuenta: la semana de la carrera solo pierde su domingo de transición.
    expect(efectoDeCarrerasEnLaSemana(semanaDeLaCarrera, [ligaConTransicion], null).diasAfinamiento).toBe(0);
  });

  it("los días fijados solo para un participante también cuentan", () => {
    const v = ventanaDeCarrera({ priority: "A", distance: "sprint", dias_afinamiento: 3 });
    expect(diasQueCuentan(v, false)).toEqual({ afinamiento: 3, transicion: 0 });
    expect(diasQueCuentan(v, true)).toEqual({ afinamiento: 3, transicion: 7 });
  });

  it("la carrera OBJETIVO no recorta semanas (su afinamiento es el bloque del macro)", () => {
    expect(efectoDeCarrerasEnLaSemana(semanaDeLaCarrera, [ligaPorDefecto], "liga").factor).toBe(1);
  });

  it("nunca baja del suelo aunque se junten dos carreras", () => {
    const fijada = {
      ...ligaPorDefecto,
      ventana: ventanaDeCarrera({ priority: "A", distance: "sprint", carreras: { dias_afinamiento: 7, dias_transicion: 7 } }),
    };
    const otra = { ...fijada, id: "otra", event_date: "2027-01-27" };
    expect(efectoDeCarrerasEnLaSemana(semanaDeLaCarrera, [fijada, otra], null).factor).toBeGreaterThanOrEqual(0.4);
  });
});

describe("tipo de transición — «que lo diga el entrenador» (14-oct)", () => {
  it("sin decir nada: solo volumen (lo de siempre), con el origen a la vista", () => {
    expect(ventanaDeCarrera({ priority: "A", distance: "sprint" }).tipoTransicion).toEqual({ tipo: "volumen", origen: "prioridad" });
  });

  it("participación → carrera → defecto, como los días; un valor raro se ignora", () => {
    expect(
      ventanaDeCarrera({ priority: "A", carreras: { tipo_transicion: "volumen_e_intensidad" } }).tipoTransicion,
    ).toEqual({ tipo: "volumen_e_intensidad", origen: "carrera" });
    expect(
      ventanaDeCarrera({ priority: "A", tipo_transicion: "volumen", carreras: { tipo_transicion: "volumen_e_intensidad" } })
        .tipoTransicion,
    ).toEqual({ tipo: "volumen", origen: "participacion" });
    expect(ventanaDeCarrera({ priority: "A", tipo_transicion: "suave" }).tipoTransicion.origen).toBe("prioridad");
  });

  it("«volumen e intensidad»: las fechas de transición que cuentan son las suaves", () => {
    const intermediaFijada = {
      id: "liga",
      event_date: "2027-01-30",
      ventana: ventanaDeCarrera({
        priority: "A",
        distance: "sprint",
        carreras: { dias_transicion: 2, tipo_transicion: "volumen_e_intensidad" },
      }),
    };
    expect(diasDeTransicionSuave(intermediaFijada, false)).toEqual(["2027-01-31", "2027-02-01"]);
    // Intermedia sin días fijados: no hay transición que cuente, tampoco suave.
    const sinDias = {
      ...intermediaFijada,
      ventana: ventanaDeCarrera({ priority: "A", distance: "sprint", carreras: { tipo_transicion: "volumen_e_intensidad" } }),
    };
    expect(diasDeTransicionSuave(sinDias, false)).toEqual([]);
    // La objetivo: sus días por defecto (A sprint, 7).
    expect(diasDeTransicionSuave(sinDias, true)).toHaveLength(7);
    // «Solo volumen»: ninguna fecha suave.
    const soloVolumen = { ...intermediaFijada, ventana: ventanaDeCarrera({ priority: "A", carreras: { dias_transicion: 2 } }) };
    expect(diasDeTransicionSuave(soloVolumen, false)).toEqual([]);
  });
});
