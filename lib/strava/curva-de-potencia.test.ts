import { describe, expect, it } from "vitest";

import type { Actividad } from "@/lib/actividades/fusion";
import { curvaDelRango, toMmpInputs } from "./curva-de-potencia";
import type { MmpGuardada } from "./mmp-guardada";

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

describe("curvaDelRango — con la MMP guardada de TrainingPeaks", () => {
  /** Una salida solo de TrainingPeaks (sin streams), con su id `tp-…`. */
  const deTp = (tpId: string, dia: string, sport = "Ride") =>
    ({
      id: tpId,
      trainingpeaks_id: tpId,
      start_date_local: `${dia}T00:00:00+00:00`,
      sport_type: sport,
      detalle: { streams: null },
    }) as unknown as Actividad;

  const conStreams = act("r1", "2026-09-01", "Ride", constante(200, 3600));
  const mmpTp = new Map<string, MmpGuardada>([
    ["tp-a", { "5": 900, "300": 320, "1200": 270 }],
    ["tp-b", { "5": 600 }],
  ]);

  it("las salidas de TrainingPeaks sin streams entran con su MMP: el mejor valor por duración y de dónde salió", () => {
    const c = curvaDelRango([conStreams, deTp("tp-a", "2026-09-10"), deTp("tp-b", "2026-08-20")], "2026-08-01", "2026-09-30", mmpTp);
    expect(c.salidas).toBe(3);
    expect(c.conPotencia).toBe(3);
    expect(c.primera).toBe("2026-08-20");
    const p = (s: number) => c.puntos.find((x) => x.duration_s === s)!;
    expect(p(5)).toMatchObject({ max_watts: 900, achieved_in_activity_id: "tp-a", achieved_at: "2026-09-10T00:00:00+00:00" });
    expect(p(1200)).toMatchObject({ max_watts: 270, achieved_in_activity_id: "tp-a" });
    // A 1 h solo llega la de los streams.
    expect(p(3600)).toMatchObject({ max_watts: 200, achieved_in_activity_id: "r1" });
  });

  it("una salida con streams de vatios (fundida con Strava) usa los streams y NO cuenta dos veces", () => {
    const fundida = { ...act("123", "2026-09-10", "Ride", constante(150, 1200)), trainingpeaks_id: "tp-a" } as Actividad;
    const c = curvaDelRango([fundida], null, "2026-10-15", mmpTp);
    expect(c.conPotencia).toBe(1);
    expect(c.puntos.find((x) => x.duration_s === 5)?.max_watts).toBe(150);
  });

  it("una salida de TrainingPeaks sin MMP guardada sigue contando como salida sin potencia", () => {
    const c = curvaDelRango([deTp("tp-sin", "2026-09-10")], null, "2026-10-15", mmpTp);
    expect(c).toMatchObject({ salidas: 1, conPotencia: 0, primera: null });
  });

  it("la MMP de una carrera (potencia de carrera) no entra en la curva de ciclismo", () => {
    const c = curvaDelRango([deTp("tp-a", "2026-09-10", "Run")], null, "2026-10-15", mmpTp);
    expect(c).toMatchObject({ salidas: 0, conPotencia: 0 });
  });

  it("NO REGRESIÓN: sin MMP de TrainingPeaks la curva es la de siempre, punto por punto", () => {
    const actividades = [conStreams, act("r2", "2026-09-20", "VirtualRide", constante(250, 1200)), deTp("tp-a", "2026-09-10")];
    expect(curvaDelRango(actividades, "2026-08-01", "2026-09-30", new Map())).toEqual(curvaDelRango(actividades, "2026-08-01", "2026-09-30"));
    const c = curvaDelRango(actividades, "2026-08-01", "2026-09-30");
    expect(c).toMatchObject({ salidas: 3, conPotencia: 2, primera: "2026-09-01" });
    expect(c.puntos.find((x) => x.duration_s === 1200)).toMatchObject({ max_watts: 250, achieved_in_activity_id: "r2" });
  });
});
