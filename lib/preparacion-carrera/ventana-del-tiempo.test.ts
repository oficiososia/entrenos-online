import { describe, expect, it } from "vitest";

import { ventanaDelTiempo } from "./ventana-del-tiempo";

describe("ventanaDelTiempo", () => {
  it("sin oleadas: la salida y la duración, tal cual", () => {
    expect(ventanaDelTiempo({ hora_salida: "08:30", logistica: null }, 240)).toEqual({ hora: "08:30", duracionMin: 240 });
    expect(ventanaDelTiempo({ hora_salida: null }, null)).toEqual({ hora: null, duracionMin: null });
  });

  it("por oleadas (Valencia: nueve, de 08:15 a 09:35): de la primera a la llegada típica de la última", () => {
    const oleadas = ["08:15", "08:25", "08:35", "08:45", "08:55", "09:05", "09:15", "09:25", "09:35"].map((hora) => ({ hora }));
    expect(ventanaDelTiempo({ hora_salida: "08:15", logistica: { cajones: { oleadas } } }, 270)).toEqual({ hora: "08:15", duracionMin: 350 });
    // Sin duración, la de siempre (240) más lo que va de la primera a la última.
    expect(ventanaDelTiempo({ hora_salida: "08:15", logistica: { cajones: { oleadas } } }, null)).toEqual({ hora: "08:15", duracionMin: 320 });
  });
});
