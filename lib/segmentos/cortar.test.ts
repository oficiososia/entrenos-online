import { describe, expect, it } from "vitest";

import { decodificarPolilinea, distanciaM } from "@/lib/actividades/traza";
import { trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { cortarLinea, formaDelSegmento, lineaDeLaRuta, lineaDeLaTraza } from "./cortar";
import { detectarPasos, PARAMETROS_DE_DETECCION } from "./detectar";
import { instanteALaDistancia, medidasDelTrozo } from "./medidas";
import { aGrados, alReves, camino, circulo, curva, salidaPor, type Metro } from "./salida-inventada";
import type { SegmentoParaDetectar } from "./segmento";

// Una salida de ~7 km que sube: revirada, con la velocidad cambiando y la altitud subiendo un 5 %.
const CAMINO = [...camino([[-1500, -400], [0, 0]]), ...curva(0, 4000, (x) => 220 * Math.sin(x / 350)), ...camino([[4000, 220 * Math.sin(4000 / 350)], [5200, 600]])];
const SERIE = salidaPor(CAMINO, { velocidad: (t) => 6 + 3 * Math.sin(t / 40), altitud: (m) => 900 + m * 0.05 });
const TRAZA = trazaResumidaDeLaSerie(SERIE)!;
const TOTAL = SERIE.distancia![SERIE.distancia!.length - 1];

/** Los segundos, en la serie a 1 s, entre dos distancias. */
function tiempoEnLaSerie(desde: number, hasta: number): number {
  const d = SERIE.distancia!;
  const en = (x: number) => {
    const i = d.findIndex((v) => v >= x);
    if (i <= 0) return SERIE.t[0];
    return SERIE.t[i - 1] + ((x - d[i - 1]) / (d[i] - d[i - 1])) * (SERIE.t[i] - SERIE.t[i - 1]);
  };
  return en(hasta) - en(desde);
}

function segmentoDe(desde: number, hasta: number): SegmentoParaDetectar {
  const forma = formaDelSegmento(cortarLinea(lineaDeLaTraza(TRAZA), desde, hasta));
  if (!forma.ok) throw new Error(forma.motivo);
  return { deporte: "bici", tipo: forma.forma.tipo, puntos: decodificarPolilinea(forma.forma.puntos), subidaM: forma.forma.subidaM, toleranciaM: 25, caja: forma.forma.caja };
}

describe("cortarLinea", () => {
  const linea = lineaDeLaTraza(TRAZA);

  it("corta entre las dos distancias, con los extremos interpolados", () => {
    const trozo = cortarLinea(linea, 1234, 2876);
    let largo = 0;
    for (let i = 1; i < trozo.length; i++) largo += distanciaM([trozo[i - 1].lat, trozo[i - 1].lon], [trozo[i].lat, trozo[i].lon]);
    // El GPS tiembla 2 m a cada lado: su línea mide algo más que lo recorrido.
    expect(largo).toBeGreaterThan(1642 * 0.98);
    expect(largo).toBeLessThan(1642 * 1.08);
    // La altitud de los extremos, la de esas distancias (5 %).
    expect(trozo[0].ele).toBeCloseTo(900 + 1234 * 0.05, 0);
    expect(trozo[trozo.length - 1].ele).toBeCloseTo(900 + 2876 * 0.05, 0);
  });

  it("fuera de la actividad se recorta; al revés o sin largo, nada", () => {
    expect(cortarLinea(linea, -50, 300).length).toBeGreaterThan(2);
    expect(cortarLinea(linea, TOTAL - 300, TOTAL + 900).length).toBeGreaterThan(2);
    expect(cortarLinea(linea, 2000, 1000)).toEqual([]);
    expect(cortarLinea(linea, 1500, 1500)).toEqual([]);
  });
});

describe("lineaDeLaRuta", () => {
  // Una ruta guardada: una recta de 2 km hacia el este con un punto cada 100 m, que sube un 4 %.
  const puntos = Array.from({ length: 21 }, (_, i) => {
    const [lat, lon] = aGrados([i * 100, 0]);
    return { lat, lon, ele: 800 + i * 4 };
  });

  it("la distancia de cada punto es la de su línea, y se corta como una actividad", () => {
    const linea = lineaDeLaRuta(puntos);
    expect(linea.d_m[0]).toBe(0);
    expect(linea.d_m[20]).toBeGreaterThan(1990);
    expect(linea.d_m[20]).toBeLessThan(2010);
    const trozo = cortarLinea(linea, 450, 1250);
    expect(trozo[0].ele).toBeCloseTo(818, 0);
    expect(trozo[trozo.length - 1].ele).toBeCloseTo(850, 0);
    const r = formaDelSegmento(trozo);
    expect(r.ok && r.forma.largoM).toBeGreaterThan(790);
    expect(r.ok && r.forma.largoM).toBeLessThan(810);
    expect(r.ok && r.forma.tipo).toBe("subida");
  });

  it("sin altitud, la línea no la lleva", () => {
    expect(lineaDeLaRuta(puntos.map((p) => ({ ...p, ele: null }))).ele).toBeNull();
    expect(lineaDeLaRuta([])).toEqual({ lat: [], lon: [], d_m: [], ele: null });
  });
});

describe("formaDelSegmento", () => {
  it("el tipo sale de sus medidas, salvo que llegue dicho (una subida detectada)", () => {
    // Llano: por sus medidas, «otro».
    const llano = cortarLinea(lineaDeLaRuta(Array.from({ length: 11 }, (_, i) => ({ lat: aGrados([i * 100, 0])[0], lon: aGrados([i * 100, 0])[1], ele: 800 }))), 0, 1000);
    const medido = formaDelSegmento(llano);
    const dicho = formaDelSegmento(llano, "subida");
    expect(medido.ok && medido.forma.tipo).toBe("otro");
    expect(dicho.ok && dicho.forma.tipo).toBe("subida");
  });

  it("mide el trozo, lo codifica en como mucho 1.000 puntos y dice si es una subida", () => {
    const r = formaDelSegmento(cortarLinea(lineaDeLaTraza(TRAZA), 1234, 2876));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const puntos = decodificarPolilinea(r.forma.puntos);
    expect(puntos.length).toBeLessThanOrEqual(1000);
    expect(r.forma.alturas).toHaveLength(puntos.length);
    expect(r.forma.largoM).toBeGreaterThan(1600);
    expect(r.forma.largoM).toBeLessThan(1900);
    // Sube ~82 m en ~1,7 km.
    expect(r.forma.subidaM).toBeGreaterThan(70);
    expect(r.forma.subidaM).toBeLessThan(95);
    expect(r.forma.pendientePct).toBeGreaterThan(4);
    expect(r.forma.pendientePct).toBeLessThan(5.5);
    expect(r.forma.tipo).toBe("subida");
    const [minLat, minLon, maxLat, maxLon] = r.forma.caja;
    for (const [la, lo] of puntos) {
      expect(la).toBeGreaterThanOrEqual(minLat);
      expect(la).toBeLessThanOrEqual(maxLat);
      expect(lo).toBeGreaterThanOrEqual(minLon);
      expect(lo).toBeLessThanOrEqual(maxLon);
    }
  });

  it("en llano no es una subida", () => {
    const llana = salidaPor(CAMINO);
    const r = formaDelSegmento(cortarLinea(lineaDeLaTraza(trazaResumidaDeLaSerie(llana)!), 1000, 3000));
    expect(r.ok && r.forma.tipo).toBe("otro");
    expect(r.ok && r.forma.pendientePct).toBe(0);
  });

  it("menos de 200 m es corto", () => {
    expect(formaDelSegmento(cortarLinea(lineaDeLaTraza(TRAZA), 1000, 1120))).toEqual({ ok: false, motivo: "corto" });
    expect(formaDelSegmento([])).toEqual({ ok: false, motivo: "corto" });
  });
});

describe("la actividad de la que se crea un segmento da SIEMPRE un paso", () => {
  const casos: Array<[string, number, number]> = [
    ["un trozo de en medio", 1234, 2876],
    ["una cuesta corta", 3010, 3320],
    ["desde el primer metro", 0, 1800],
    ["hasta el último metro", TOTAL - 900, TOTAL],
    ["la actividad entera", 0, TOTAL],
  ];
  for (const [nombre, desde, hasta] of casos) {
    it(`${nombre}: un paso, con el tiempo que enseñaba la pantalla ± 1 s`, () => {
      const pasos = detectarPasos(segmentoDe(desde, hasta), TRAZA);
      expect(pasos).toHaveLength(1);
      expect(pasos[0].calidad).toBe("ok");
      // Lo que enseña la pantalla de crear: de la traza, por distancia.
      const pantalla = medidasDelTrozo(instanteALaDistancia(TRAZA, desde, "sale"), instanteALaDistancia(TRAZA, hasta, "llega"))!;
      expect(Math.abs(pasos[0].duracion_s - pantalla.duracion_s)).toBeLessThanOrEqual(1);
      // Y contra la serie a 1 s.
      expect(Math.abs(pasos[0].duracion_s - tiempoEnLaSerie(desde, hasta))).toBeLessThanOrEqual(1.5);
    });
  }
});

describe("la actividad de origen, cuando repite el terreno (medido con salidas reales el 19-nov-2026)", () => {
  /** El segmento que se guardaría de ese trozo de esa salida, y los pasos de ESA salida por él (con el ancla en el corte, como en la app). */
  function pasosDeSuPropiaSalida(c: readonly Metro[], desde: number, hasta: number) {
    const traza = trazaResumidaDeLaSerie(salidaPor(c, { velocidad: () => 3.5, ruidoM: 1.5 }))!;
    const r = formaDelSegmento(cortarLinea(lineaDeLaTraza(traza), desde, hasta));
    if (!r.ok) throw new Error(r.motivo);
    const segmento: SegmentoParaDetectar = { deporte: "carrera", tipo: r.forma.tipo, puntos: decodificarPolilinea(r.forma.puntos), subidaM: r.forma.subidaM, toleranciaM: 25, caja: r.forma.caja };
    return detectarPasos(segmento, traza, PARAMETROS_DE_DETECCION, desde);
  }
  const empiezaA = (pasos: ReturnType<typeof detectarPasos>, metros: number) => pasos.some((p) => Math.abs(p.t_inicio_s - metros / 3.5) < 20);

  it("una pista de 400 m y un segmento de 950: la traza vuelve a la puerta de inicio DENTRO del segmento, y aun así da su paso", () => {
    const pista = circulo(0, 0, 63.66, 10);
    for (const [desde, hasta] of [[1000, 1950], [300, 1250], [2600, 3550]] as const) {
      const pasos = pasosDeSuPropiaSalida(pista, desde, hasta);
      expect(pasos.length).toBeGreaterThanOrEqual(1);
      expect(empiezaA(pasos, desde)).toBe(true);
    }
  });

  it("un circuito de 700 m", () => {
    const pasos = pasosDeSuPropiaSalida(circulo(0, 0, 111.4, 8), 2500, 3450);
    expect(pasos.length).toBeGreaterThanOrEqual(1);
    expect(empiezaA(pasos, 2500)).toBe(true);
  });

  it("una ida y vuelta por la misma recta: el trozo que incluye la media vuelta", () => {
    const recta = camino([[0, 0], [600, 0]]);
    const idaYVuelta = Array.from({ length: 5 }, () => [...recta, ...alReves(recta)]).flat();
    const pasos = pasosDeSuPropiaSalida(idaYVuelta, 1000, 1950);
    expect(pasos.length).toBeGreaterThanOrEqual(1);
    expect(empiezaA(pasos, 1000)).toBe(true);
  });

  it("dos vueltas a un circuito de 3 km: dos pasos, y son de verdad dos (uno por vuelta)", () => {
    const pasos = pasosDeSuPropiaSalida(circulo(0, 0, 477, 2.3), 900, 1850);
    expect(pasos).toHaveLength(2);
    expect(pasos[1].t_inicio_s - pasos[0].t_inicio_s).toBeGreaterThan(2900 / 3.5);
  });
});
