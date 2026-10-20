import { describe, expect, it } from "vitest";

import type { Actividad } from "@/lib/actividades/fusion";
import {
  curvaDeRitmoDelRango,
  leerRitmoGuardado,
  mejoresDeVelocidad,
  ritmoDeBestEfforts,
  ritmoDeRegistrosFit,
  type RitmoGuardado,
} from "./picos-de-carrera";

const constante = (v: number, s: number) => Array.from({ length: s }, () => v);

describe("mejoresDeVelocidad — el mejor tramo continuo por distancia", () => {
  it("a ritmo constante, la distancia entre la velocidad", () => {
    // 4 m/s durante 30 min = 7,2 km: 400 m en 100 s, 5 km en 1250 s; no llega a 10 km.
    const r = mejoresDeVelocidad(constante(4, 1800));
    expect(r?.["400"]).toBe(100);
    expect(r?.["1000"]).toBe(250);
    expect(r?.["5000"]).toBe(1250);
    expect(r?.["10000"]).toBeUndefined();
  });

  it("encuentra el tramo rápido aunque esté en medio, e interpola el último segundo", () => {
    // 10 min a 3 m/s, 3 min a 5 m/s (900 m), 10 min a 3 m/s.
    const v = [...constante(3, 600), ...constante(5, 180), ...constante(3, 600)];
    const r = mejoresDeVelocidad(v);
    expect(r?.["400"]).toBe(80);
    expect(r?.["800"]).toBe(160);
    // 1 km: los 900 m rápidos (180 s) y 100 m a 3 m/s (33,3 s).
    expect(r?.["1000"]).toBe(213);
  });

  it("los saltos del GPS no suman distancia; sin distancia cubierta, null", () => {
    expect(mejoresDeVelocidad([...constante(50, 30), ...constante(0, 60)])).toBeNull();
    expect(mejoresDeVelocidad([])).toBeNull();
    expect(mejoresDeVelocidad([null, Number.NaN, 2])).toBeNull();
  });

  it("con cubos de más de 1 s, cuenta el tiempo de cada cubo", () => {
    expect(mejoresDeVelocidad(constante(4, 100), 5)?.["400"]).toBe(100);
  });
});

describe("leerRitmoGuardado — la forma estricta", () => {
  it("metros → segundos enteros", () => {
    expect(leerRitmoGuardado({ "400": 82, "5000": 1210 })).toEqual({ "400": 82, "5000": 1210 });
  });
  it("rechaza lo que no tiene la forma", () => {
    expect(leerRitmoGuardado(null)).toBeNull();
    expect(leerRitmoGuardado({})).toBeNull();
    expect(leerRitmoGuardado({ "400": 82.5 })).toBeNull();
    expect(leerRitmoGuardado({ "4k": 82 })).toBeNull();
    expect(leerRitmoGuardado([82])).toBeNull();
  });
});

describe("ritmoDeBestEfforts — los de Strava, a las distancias de la curva", () => {
  it("casa por distancia (±2 %) y se queda el más corto", () => {
    const r = ritmoDeBestEfforts([
      { name: "400m", distance: 400, moving_time: 90 },
      { name: "1K", distance: 1000, moving_time: 240 },
      { name: "1 mile", distance: 1609, moving_time: 400 },
      { name: "Half-Marathon", distance: 21097.5, moving_time: 5400 },
    ]);
    expect(r).toEqual({ "400": 90, "1000": 240, "21097": 5400 });
    expect(ritmoDeBestEfforts(null)).toBeNull();
  });
});

function act(id: string, dia: string, sport: string, extra: Partial<Actividad> = {}): Actividad {
  return { id, start_date_local: `${dia}T08:00:00+00:00`, sport_type: sport, detalle: null, trainingpeaks_id: null, ...extra } as unknown as Actividad;
}

describe("curvaDeRitmoDelRango", () => {
  const conStreams = act("s1", "2026-09-01", "Run", {
    detalle: { streams: { bucket_s: 1, sampled_at_s: [], velocity_smooth: constante(4, 1500) } } as unknown as Actividad["detalle"],
  });
  const deTp = act("tp-a", "2026-08-10", "Run", { trainingpeaks_id: "tp-a" });
  const ritmoTp = new Map<string, RitmoGuardado>([["tp-a", { "400": 70, "5000": 1300 }]]);

  it("una fuente por sesión, el mejor por distancia con su sesión y día", () => {
    const c = curvaDeRitmoDelRango([conStreams, deTp, act("b1", "2026-09-02", "Ride")], null, "2026-10-20", ritmoTp);
    expect(c.carreras).toBe(2);
    expect(c.conRitmo).toBe(2);
    expect(c.primera).toBe("2026-08-10");
    const p400 = c.puntos.find((p) => p.distancia_m === 400)!;
    expect(p400).toMatchObject({ segundos: 70, actividad_id: "tp-a" });
    const p5k = c.puntos.find((p) => p.distancia_m === 5000)!;
    expect(p5k).toMatchObject({ segundos: 1250, actividad_id: "s1" });
    expect(c.puntos.find((p) => p.distancia_m === 10000)?.segundos).toBeNull();
  });

  it("si la sesión trae streams, lo de su fichero no se mira", () => {
    const fundida = act("s2", "2026-09-01", "Run", {
      trainingpeaks_id: "tp-a",
      detalle: { streams: { bucket_s: 1, sampled_at_s: [], velocity_smooth: constante(4, 1500) } } as unknown as Actividad["detalle"],
    });
    const c = curvaDeRitmoDelRango([fundida], null, "2026-10-20", ritmoTp);
    expect(c.puntos.find((p) => p.distancia_m === 400)?.segundos).toBe(100);
  });

  it("respeta el rango", () => {
    const c = curvaDeRitmoDelRango([conStreams, deTp], "2026-08-20", "2026-10-20", ritmoTp);
    expect(c.conRitmo).toBe(1);
    expect(c.puntos.find((p) => p.distancia_m === 400)?.segundos).toBe(100);
  });
});

describe("ritmoDeRegistrosFit — lo que se guardaría de un .FIT de carrera", () => {
  const t0 = Date.UTC(2026, 9, 1, 8);
  const reg = (i: number, o: Record<string, unknown>) => ({ timestamp: new Date(t0 + i * 1000), ...o });

  it("con la velocidad del reloj", () => {
    const r = ritmoDeRegistrosFit(Array.from({ length: 1500 }, (_, i) => reg(i, { enhanced_speed: 4 })));
    expect(r?.["5000"]).toBe(1250);
  });

  it("sin velocidad, de la distancia acumulada", () => {
    const r = ritmoDeRegistrosFit(Array.from({ length: 1500 }, (_, i) => reg(i, { distance: i * 4 })));
    expect(r?.["1000"]).toBe(250);
  });

  it("sin velocidad ni distancia: null", () => {
    expect(ritmoDeRegistrosFit(Array.from({ length: 100 }, (_, i) => reg(i, { heart_rate: 150 })))).toBeNull();
    expect(ritmoDeRegistrosFit([])).toBeNull();
  });
});
