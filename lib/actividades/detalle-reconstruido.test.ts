// ESPEJO de entrenos-atleta/lib/actividades/detalle-reconstruido.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import { desnivel, perfilDeAltitud, suavizar } from "./altitud";
import { detalleConAlgo, leerDetalleReconstruido, reconstruirDetalle } from "./detalle-reconstruido";
import { largosDeFit, largosDeVueltas, swolfMedio } from "./largos";
import { parcialesPorDistancia, vueltasDeFit, vueltasDeIntervals } from "./parciales";
import { serieDeRegistrosFit, serieDeStreams, type SerieActividad } from "./serie";
import { codificarPolilinea, decodificarPolilinea, distanciaM, simplificar, simplificarHasta, trazaDeLaSerie } from "./traza";

/** Un bucle INVENTADO: `s` segundos a `v` m/s sobre un círculo de radio `r` m, con una colina. */
function bucle(s: number, v = 4, r = 800): SerieActividad {
  const t: number[] = [];
  const lat: number[] = [];
  const lng: number[] = [];
  const dist: number[] = [];
  const alt: number[] = [];
  const fc: number[] = [];
  for (let i = 0; i <= s; i++) {
    const d = v * i;
    const ang = d / r;
    t.push(i);
    dist.push(d);
    lat.push(40.4 + ((r * Math.sin(ang)) / 6_371_000) * (180 / Math.PI));
    lng.push(-3.7 + ((r * (1 - Math.cos(ang))) / (6_371_000 * Math.cos((40.4 * Math.PI) / 180))) * (180 / Math.PI));
    alt.push(650 + 20 * Math.sin(ang) + (i % 2 === 0 ? 0.6 : -0.6)); // la colina y el temblor del barómetro
    fc.push(140 + (i % 10));
  }
  return { t, distancia: dist, lat, lng, altitud: alt, fc, vatios: null, cadencia: null };
}

describe("serie", () => {
  it("de los streams: limpia los null y, sin distancia, integra la velocidad", () => {
    const s = serieDeStreams({ bucket_s: 1, sampled_at_s: [0, 1, 2, 3], velocity_smooth: [3, 3, 3, 3], heartrate: [null, 120, 121, 122] as unknown as number[] });
    expect(s?.distancia).toEqual([0, 3, 6, 9]);
    expect(s?.fc).toEqual([null, 120, 121, 122]);
    expect(s?.lat).toBeNull();
  });

  it("una pausa (hueco > 10 s) no suma distancia integrada", () => {
    const s = serieDeStreams({ bucket_s: 1, sampled_at_s: [0, 1, 100, 101], velocity_smooth: [2, 2, 2, 2] });
    expect(s?.distancia).toEqual([0, 2, 2, 4]);
  });

  it("del .FIT: distancia que no arranca en 0 y posición en grados", () => {
    const t0 = Date.UTC(2026, 9, 1, 8);
    const regs = [0, 1, 2].map((i) => ({
      timestamp: new Date(t0 + i * 1000),
      distance: 1000 + i * 4,
      position_lat: 40.4 + i * 1e-5,
      position_long: -3.7,
      enhanced_altitude: 650,
      heart_rate: 130,
    }));
    const s = serieDeRegistrosFit(regs);
    expect(s?.distancia).toEqual([0, 4, 8]);
    expect(s?.lat?.[1]).toBeCloseTo(40.40001, 6);
    expect(s?.altitud).toEqual([650, 650, 650]);
  });
});

describe("traza", () => {
  it("la polilínea va y vuelve (precisión 5)", () => {
    const pts: Array<[number, number]> = [
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ];
    const cod = codificarPolilinea(pts);
    expect(cod).toBe("_p~iF~ps|U_ulLnnqC_mqNvxq`@"); // el ejemplo de la documentación de Google
    expect(decodificarPolilinea(cod)).toEqual(pts);
  });

  it("Douglas-Peucker quita los puntos alineados y respeta el tope", () => {
    const recta = Array.from({ length: 50 }, (_, i) => [40 + i * 1e-4, -3] as [number, number]);
    expect(simplificar(recta, 1)).toHaveLength(2);
    const pts = bucle(3600).lat!.map((la, i) => [la as number, bucle(3600).lng![i] as number] as [number, number]).slice(0, 1200);
    expect(simplificarHasta(pts, 100).length).toBeLessThanOrEqual(100);
  });

  it("sin GPS, o con el GPS quieto (rodillo), no hay traza", () => {
    const s = bucle(600);
    expect(trazaDeLaSerie({ ...s, lat: null, lng: null })).toBeNull();
    expect(trazaDeLaSerie({ ...s, lat: s.lat!.map(() => 40.4), lng: s.lng!.map(() => -3.7) })).toBeNull();
    const t = trazaDeLaSerie(s)!;
    const p = decodificarPolilinea(t);
    expect(p.length).toBeGreaterThan(10);
    expect(distanciaM(p[0], [40.4, -3.7])).toBeLessThan(2);
  });
});

describe("altitud", () => {
  it("la histéresis no cuenta el temblor y sí la colina", () => {
    expect(desnivel([0, 1, 0, 1, 0, 1, 0])).toEqual({ subida: 0, bajada: 0 });
    expect(desnivel([0, 5, 10, 4])).toEqual({ subida: 10, bajada: 6 });
    expect(suavizar([0, 3, 0], 3)[1]).toBe(1);
  });

  it("perfil: una vuelta a una colina de ±20 m sube ~40 m y baja ~40 m", () => {
    const p = perfilDeAltitud(bucle(Math.round((2 * Math.PI * 800) / 4)))!;
    expect(p.subida_m).toBeGreaterThan(30);
    expect(p.subida_m).toBeLessThan(45);
    expect(p.bajada_m).toBeGreaterThan(30);
    expect(p.puntos.length).toBeLessThanOrEqual(201);
    expect(p.max_m - p.min_m).toBeGreaterThan(30);
  });

  it("sin distancia (rodillo) no hay perfil", () => {
    expect(perfilDeAltitud({ ...bucle(100), distancia: null })).toBeNull();
  });
});

describe("parciales y vueltas", () => {
  it("cada km a 4 m/s son 250 s; el último corto sale con su distancia", () => {
    const p = parcialesPorDistancia(bucle(1100), 1000); // 4,4 km
    expect(p.map((x) => x.distancia_m)).toEqual([1000, 1000, 1000, 1000, 400]);
    expect(p[0].tiempo_s).toBe(250);
    expect(p[4].tiempo_s).toBe(100);
    expect(p[0].velocidad_ms).toBe(4);
    expect(p[0].fc).toBeGreaterThan(140);
    // el tiempo de los parciales suma el de la serie
    expect(p.reduce((a, x) => a + x.tiempo_s, 0)).toBe(1100);
  });

  it("una pausa no cuenta en el tiempo del parcial", () => {
    const s = bucle(300);
    const t = s.t.map((x) => (x >= 150 ? x + 600 : x));
    const p = parcialesPorDistancia({ ...s, t }, 1000);
    expect(p[0].tiempo_s).toBe(249);
  });

  it("vueltas del .FIT y de intervals.icu; una sola no es una tabla", () => {
    const v = vueltasDeFit([
      { total_timer_time: 300, total_distance: 1000, avg_heart_rate: 150, total_ascent: 5 },
      { total_timer_time: 60, total_distance: 200, enhanced_avg_speed: 3.4 },
    ]);
    expect(v).toHaveLength(2);
    expect(v[0].velocidad_ms).toBeCloseTo(3.333, 3);
    expect(v[1].velocidad_ms).toBe(3.4);
    expect(vueltasDeFit([{ total_timer_time: 300 }])).toEqual([]);
    expect(vueltasDeIntervals([{ moving_time: 100, distance: 400, average_watts: 250 }, { moving_time: 50, distance: 100 }])[0].vatios).toBe(250);
  });
});

describe("largos", () => {
  it("del .FIT: los descansos sin número y juntos", () => {
    const l = largosDeFit(
      [
        { length_type: "active", total_timer_time: 25, total_strokes: 16, swim_stroke: "freestyle" },
        { length_type: "idle", total_timer_time: 10 },
        { length_type: "idle", total_timer_time: 5 },
        { length_type: "active", total_timer_time: 30, total_strokes: 14, swim_stroke: "breaststroke" },
      ],
      25,
    );
    expect(l.map((x) => x.n)).toEqual([1, null, 2]);
    expect(l[1].tiempo_s).toBe(15);
    expect(l[0]).toMatchObject({ ritmo_100m_s: 100, swolf: 41, estilo: "Libre" });
    expect(swolfMedio(l)).toBe(43);
  });

  it("de las vueltas: 100 m en piscina de 25 son 4 largos", () => {
    const l = largosDeVueltas([{ distance: 100, moving_time: 100, total_strokes: 60 }], 25);
    expect(l).toHaveLength(4);
    expect(l[3]).toMatchObject({ n: 4, tiempo_s: 25, brazadas: 15 });
  });
});

describe("reconstruirDetalle", () => {
  it("una carrera con GPS: salida, traza, perfil y parciales; y vuelve igual de la base", () => {
    const d = reconstruirDetalle({ serie: bucle(1500), disciplina: "carrera", inicioIso: "2026-10-01T08:00:00.000Z" });
    expect(d.salida).toEqual({ instante: "2026-10-01T08:00:00.000Z", lat: 40.4, lng: -3.7 });
    expect(d.traza).toBeTruthy();
    expect(d.altitud).toBeTruthy();
    expect(d.parciales?.cada_m).toBe(1000);
    expect(d.parciales?.tramos).toHaveLength(6);
    expect(detalleConAlgo(d)).toBe(true);
    expect(leerDetalleReconstruido(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it("en interior (rodillo, Zwift): ni traza, ni perfil, ni posición de salida", () => {
    const d = reconstruirDetalle({ serie: bucle(1500), disciplina: "ciclismo", inicioIso: null, enInterior: true });
    expect(d.traza).toBeNull();
    expect(d.altitud).toBeNull();
    expect(d.salida.lat).toBeNull();
    expect(d.parciales?.cada_m).toBe(5000);
  });

  it("en piscina: los largos, sin mapa", () => {
    const largos = largosDeVueltas([{ distance: 50, moving_time: 50 }], 25);
    const d = reconstruirDetalle({ serie: bucle(100), disciplina: "natacion", inicioIso: null, largos, piscina_m: 25 });
    expect(d.traza).toBeNull();
    expect(d.parciales).toBeNull();
    expect(d.largos).toHaveLength(2);
    expect(d.piscina_m).toBe(25);
  });

  it("lo que no tiene la forma no entra", () => {
    expect(leerDetalleReconstruido(null)).toBeNull();
    expect(leerDetalleReconstruido({ v: 99, salida: {} })).toBeNull();
    const d = leerDetalleReconstruido({ v: 1, salida: { lat: 0, lng: 0, instante: "x" }, traza: 7, parciales: { cada_m: 1000, tramos: [{}] } });
    expect(d).toMatchObject({ salida: { lat: null, lng: null, instante: null }, traza: null, parciales: null });
  });
});
