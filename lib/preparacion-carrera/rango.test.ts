import { describe, expect, it } from "vitest";

import { fmtDuracion, fmtRango, fmtRangoDeRitmo, marcadoresDelPlan } from "./informe";
import { fmtHoraDelDiaD } from "./dia-d";
import { horarioDelDia } from "./logistica";
import type { PlanDelInforme } from "./plan";
import { fmtEntre } from "./rango";

/** Un rango con los dos extremos iguales se escribe una vez (QA 29-nov: «llegada 12:45–12:45»). */
describe("fmtEntre — un rango, en un sitio", () => {
  it("dos extremos distintos: con su raya; iguales, uno solo", () => {
    expect(fmtEntre("12:30", "12:45")).toBe("12:30–12:45");
    expect(fmtEntre("12:45", "12:45")).toBe("12:45");
    expect(fmtEntre("12:45", " 12:45 ")).toBe("12:45");
  });

  it("sin el segundo extremo, el primero; la unidad, detrás", () => {
    expect(fmtEntre("12:45", null)).toBe("12:45");
    expect(fmtEntre("12:45", undefined)).toBe("12:45");
    expect(fmtEntre("30", "60", "g/h")).toBe("30–60 g/h");
    expect(fmtEntre("60", "60", "g/h")).toBe("60 g/h");
  });

  it("los formatos del informe lo usan: lo que se redondea igual sale una vez", () => {
    expect(fmtRango({ min: 4, max: 4.2 }, "g/kg")).toBe("4 g/kg");
    expect(fmtRango({ min: 4, max: 4.2 }, "g/kg", 1)).toBe("4–4,2 g/kg");
    expect(fmtRangoDeRitmo({ rapido: 311, lento: 326 })).toBe("5:11–5:26 /km");
    expect(fmtRangoDeRitmo({ rapido: 311.2, lento: 310.8 })).toBe("5:11 /km");
    expect(fmtDuracion(3600)).toBe("1 h");
  });

  it("el tiempo final de los marcadores, con los dos extremos iguales, una vez", () => {
    const plan = {
      duracion: { min: null },
      hidratos: { g_h: null, por_tramo: null },
      bebida: { banda: null },
      sodio: { banda: null },
      intestino: { aplica: false, desde_dia: null },
      afinamiento: { dias: null, recorte_volumen_pct: 50 },
      carga: { aplica: false },
      ritmo: { tiempo_s: { rapido: 12600, lento: 12600 }, tramos: [], incertidumbre_min: null },
      calor: { aplica: false, desde_dia: null },
      cafeina: { aplica: false },
      clima: { origen: "prevision" },
      dias_hasta_la_carrera: null,
    } as unknown as PlanDelInforme;
    expect(marcadoresDelPlan(plan, { nombre: "X", fecha: null, ciudad: null, hora_salida: null }).tiempo_previsto).toBe("3:30:00");
  });

  it("las horas del día D y el horario de la logística, también", () => {
    const origen = { tipo: "oficial" as const, url: null };
    expect(fmtHoraDelDiaD({ clave: "desayuno", modo: "entre", hora: "05:15", hasta: "06:15", origen })).toBe("05:15–06:15");
    expect(fmtHoraDelDiaD({ clave: "desayuno", modo: "entre", hora: "06:15", hasta: "06:15", origen })).toBe("06:15");
    expect(horarioDelDia({ desde: "10:00", hasta: "20:00" })).toBe("10:00–20:00");
    expect(horarioDelDia({ desde: "10:00", hasta: "10:00" })).toBe("10:00");
  });
});
