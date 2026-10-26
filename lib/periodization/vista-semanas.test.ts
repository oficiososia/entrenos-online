import { describe, expect, it } from "vitest";

import {
  ordenarSesionesDelDia,
  resumenDeLoHecho,
} from "./vista-semanas";

describe("ordenarSesionesDelDia", () => {
  it("ordena por hora y deja al final las que no la tienen, estables", () => {
    const dia = [
      { id: "nat", scheduled_time: "19:30:00" },
      { id: "sin1", scheduled_time: null },
      { id: "car", scheduled_time: "07:30:00" },
      { id: "fue", scheduled_time: "14:00:00" },
      { id: "sin2", scheduled_time: null },
    ];
    expect(ordenarSesionesDelDia(dia).map((s) => s.id)).toEqual(["car", "fue", "nat", "sin1", "sin2"]);
    // No muta la entrada.
    expect(dia[0]!.id).toBe("nat");
  });
});

describe("resumenDeLoHecho", () => {
  it("con actividad emparejada: duración, distancia y TSS de la actividad", () => {
    const r = resumenDeLoHecho(
      { status: "completed", actual_tss: 20 },
      { moving_time_s: 1859, distance_m: 6330, tss: 26 },
    );
    expect(r).toEqual({ tipo: "hecho", texto: "30'59\" · 6,3 km · 26 TSS" });
  });

  it("la actividad sin TSS usa el TSS apuntado por el entrenador, y sin nada no inventa", () => {
    expect(resumenDeLoHecho({ status: "completed", actual_tss: 22 }, { moving_time_s: 2178, distance_m: null, tss: null })?.texto).toBe(
      "36'18\" · 22 TSS",
    );
    expect(resumenDeLoHecho({ status: "planned" }, { moving_time_s: null, distance_m: null, tss: null })?.texto).toBe("Hecho");
  });

  it("sin actividad: el estado manda", () => {
    expect(resumenDeLoHecho({ status: "completed", actual_tss: 49.6 })).toEqual({ tipo: "marcado", texto: "50 TSS" });
    expect(resumenDeLoHecho({ status: "completed", actual_tss: null })).toEqual({ tipo: "marcado", texto: "Hecho" });
    expect(resumenDeLoHecho({ status: "skipped" })).toEqual({ tipo: "saltado", texto: "Saltado" });
    expect(resumenDeLoHecho({ status: "planned" })).toBeNull();
  });

  it("marcada sin datos (Alejandro, 26-oct): la línea es lo planificado, distinta de la hecha", () => {
    expect(resumenDeLoHecho({ status: "completed", actual_tss: null }, null, { duracionS: 3117, metros: 3200, tss: null })).toEqual({
      tipo: "marcado",
      texto: "51'57\" · 3,2 km",
    });
    // Si llega la actividad, manda la real.
    expect(resumenDeLoHecho({ status: "completed" }, { moving_time_s: 1800, distance_m: null, tss: 20 }, { duracionS: 3117, metros: 3200, tss: null })?.tipo).toBe(
      "hecho",
    );
  });
});
