import { describe, expect, it } from "vitest";

import type { Actividad } from "@/lib/actividades/fusion";
import { curvaDelRango, toMmpInputs } from "./curva-de-potencia";

/** Una actividad con lo que la curva mira (el resto no importa aquí). */
function act(
  id: string,
  dia: string,
  sport: string,
  watts?: number[] | null,
  bucket_s = 1,
): Actividad {
  return {
    id,
    start_date_local: `${dia}T08:00:00+00:00`,
    sport_type: sport,
    detalle:
      watts === undefined
        ? null
        : { streams: watts === null ? null : { bucket_s, sampled_at_s: watts.map((_, i) => i), watts } },
  } as unknown as Actividad;
}

const constante = (w: number, s: number) => Array.from({ length: s }, () => w);

describe("curvaDelRango", () => {
  const actividades = [
    act("r1", "2026-09-01", "Ride", constante(200, 3600)),
    act("r2", "2026-09-20", "VirtualRide", constante(250, 1200)),
    act("r3", "2026-09-25", "Ride", null), // salida sin streams (TrainingPeaks, p. ej.)
    act("c1", "2026-09-21", "Run", constante(300, 1200)), // carrera: no cuenta
    act("r4", "2026-06-10", "Ride", constante(400, 600)), // fuera del rango
  ];

  it("solo las salidas de ciclismo del rango, y cuántas traen potencia", () => {
    const c = curvaDelRango(actividades, "2026-08-01", "2026-09-30");
    expect(c.salidas).toBe(3);
    expect(c.conPotencia).toBe(2);
    expect(c.primera).toBe("2026-09-01");
    const p = (s: number) => c.puntos.find((x) => x.duration_s === s);
    expect(p(1200)?.max_watts).toBe(250);
    expect(p(1200)?.achieved_in_activity_id).toBe("r2");
    expect(p(3600)?.max_watts).toBe(200);
    expect(p(300)?.max_watts).toBe(250); // la carrera de 300 W no entra
  });

  it("los extremos del rango entran (días enteros)", () => {
    const c = curvaDelRango(actividades, "2026-09-20", "2026-09-20");
    expect(c.salidas).toBe(1);
    expect(c.conPotencia).toBe(1);
  });

  it("sin primer día («todo») entra todo hasta `hasta`", () => {
    const c = curvaDelRango(actividades, null, "2026-10-15");
    expect(c.salidas).toBe(4);
    expect(c.primera).toBe("2026-06-10");
    expect(c.puntos.find((x) => x.duration_s === 600)?.max_watts).toBe(400);
  });

  it("salidas sin potencia: la curva sale a cero y lo dicen las cifras, no un error", () => {
    const c = curvaDelRango([act("r3", "2026-09-25", "Ride", null), act("r5", "2026-09-26", "Ride")], null, "2026-10-15");
    expect(c.salidas).toBe(2);
    expect(c.conPotencia).toBe(0);
    expect(c.primera).toBeNull();
    expect(c.puntos.every((x) => x.max_watts === 0)).toBe(true);
  });
});

describe("toMmpInputs", () => {
  it("descarta streams sin vatios, todo ceros o con cubo inválido", () => {
    const entradas = toMmpInputs([
      act("a", "2026-09-01", "Ride", constante(0, 100)),
      act("b", "2026-09-01", "Ride", []),
      act("c", "2026-09-01", "Ride", constante(150, 100), 0),
      act("d", "2026-09-01", "Ride", constante(150, 100), 30),
    ]);
    expect(entradas.map((e) => e.activity_id)).toEqual(["d"]);
    expect(entradas[0].bucket_s).toBe(30);
  });
});
