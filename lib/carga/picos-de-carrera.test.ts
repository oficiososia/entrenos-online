import { describe, expect, it } from "vitest";

import type { Actividad } from "@/lib/actividades/fusion";
import type { RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import { curvaDeRitmoDelRango, ritmoDeRegistrosFit } from "./picos-de-carrera";

const constante = (v: number, s: number) => Array.from({ length: s }, () => v);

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

  it("con «grabación inteligente» (una muestra cada 4 s) cuenta la carrera entera", () => {
    // 13 km a 4:45/km. Antes cada muestra contaba 1 s: el algoritmo veía ~3 km
    // y no salían ni el 5 km ni el 10 km.
    const v = 1000 / 285;
    const r = ritmoDeRegistrosFit(Array.from({ length: 927 }, (_, k) => reg(k * 4, { speed: v })));
    expect(r?.["5000"]).toBe(1425);
    expect(Math.abs((r?.["10000"] ?? 0) - 2850)).toBeLessThanOrEqual(1);
  });

  it("una sesión de pista de 19 km con huecos IRREGULARES de 1-8 s y paradas llega al 10 km (Simón, 31-mar-26)", () => {
    // El reparto de huecos de su .FIT real: 1, 2, 3, 4, 5, 6, 7 y 8 s, más
    // dos paradas largas. Guardado el 23-oct con la cuenta vieja, ese día
    // tenía «5000: 1009» y nada más: la gráfica se paraba en 5 km.
    const huecos = [1, 2, 2, 6, 1, 3, 4, 2, 5, 7, 1, 6, 2, 8];
    const v = 1000 / 241; // 4:01/km
    const registros: Array<Record<string, unknown>> = [];
    let t = 0;
    for (let k = 0; t < 4900; k++) {
      registros.push(reg(t, { enhanced_speed: v }));
      t += k === 300 || k === 900 ? 228 : huecos[k % huecos.length];
    }
    const r = ritmoDeRegistrosFit(registros);
    expect(Object.keys(r ?? {})).toEqual(["400", "800", "1000", "3000", "5000", "10000"]);
    // A ritmo constante, el 10 km es 10 × el km (±2 s del último cubo interpolado).
    expect(Math.abs((r?.["10000"] ?? 0) - 2410)).toBeLessThanOrEqual(2);
  });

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
