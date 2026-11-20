import { describe, expect, it } from "vitest";

import { decodificarPolilinea } from "@/lib/actividades/traza";
import { trazaResumidaDeLaSerie, type TrazaResumida } from "@/lib/actividades/traza-resumida";

import { cajaContiene, deporteDeLaActividad, detectarPasos, explicarPasos, PARAMETROS_DE_DETECCION, type ParametrosDeDeteccion } from "./detectar";
import { aGrados, alReves, camino, circulo, curva, largoDe, salidaPor, type Metro, type OpcionesDeSalida } from "./salida-inventada";
import type { Caja, SegmentoParaDetectar } from "./segmento";

/** Un segmento por un camino del plano (un punto cada ~20 m, como uno guardado). */
function segmentoPor(c: readonly Metro[], extra: Partial<SegmentoParaDetectar> = {}): SegmentoParaDetectar {
  const puntos = c.filter((_, i) => i % 4 === 0 || i === c.length - 1).map(aGrados);
  const lats = puntos.map((p) => p[0]);
  const lons = puntos.map((p) => p[1]);
  return {
    deporte: "bici",
    tipo: "subida",
    puntos,
    subidaM: 120,
    toleranciaM: 25,
    caja: [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)],
    ...extra,
  };
}

const traza = (c: readonly Metro[], o?: OpcionesDeSalida): TrazaResumida => trazaResumidaDeLaSerie(salidaPor(c, o))!;

/** Un segmento cortado de la PROPIA traza, entre dos distancias: sus vértices, tal cual. */
function segmentoDeLaTraza(t: TrazaResumida, desdeM: number, hastaM: number): SegmentoParaDetectar {
  const puntos = decodificarPolilinea(t.polilinea).filter((_, i) => t.d_m[i] >= desdeM && t.d_m[i] <= hastaM);
  const lats = puntos.map((p) => p[0]);
  const lons = puntos.map((p) => p[1]);
  return { deporte: "carrera", tipo: "otro", puntos, subidaM: 0, toleranciaM: 25, caja: [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)] };
}

// Una cuesta revirada de ~2 km: una onda de 150 m de ancho que vuelve a y = 0.
const FIN_X = 300 * 2 * Math.PI;
const CUESTA = curva(0, FIN_X, (x) => 150 * Math.sin(x / 300));
const LARGO = largoDe(CUESTA);
const LLEGAR = camino([[-1000, -500], [0, 0]]);
const SEGUIR = camino([[FIN_X, 0], [FIN_X + 800, 400]]);
const SALIDA = [...LLEGAR, ...CUESTA, ...SEGUIR];
const ANTES = largoDe(LLEGAR);

describe("detectarPasos", () => {
  it("una salida que sube la cuesta da UN paso, con su tiempo y sus medias", () => {
    const pasos = detectarPasos(segmentoPor(CUESTA), traza(SALIDA));
    expect(pasos).toHaveLength(1);
    const [p] = pasos;
    expect(p.indice).toBe(1);
    expect(p.calidad).toBe("ok");
    // A 8 m/s: la puerta de inicio, a los ~1.118 m; la cuesta, ~2 km.
    expect(p.t_inicio_s).toBeGreaterThan(ANTES / 8 - 2);
    expect(p.t_inicio_s).toBeLessThan(ANTES / 8 + 2);
    expect(Math.abs(p.duracion_s - LARGO / 8)).toBeLessThan(1.5);
    expect(Math.abs(p.distancia_m - LARGO)).toBeLessThan(12);
    expect(p.pausa_s).toBe(0);
    expect(p.potencia_w).toBeCloseTo(220, 0);
    expect(p.np_w).toBeCloseTo(220, 0);
    expect(p.fc_media).toBeCloseTo(150, 0);
    expect(p.cadencia).toBeCloseTo(85, 0);
    expect(p.velocidad_ms).toBeCloseTo(8, 1);
    // La VAM, con el desnivel DEL SEGMENTO.
    expect(p.vam_mh).toBe(Math.round((120 / p.duracion_s) * 3600));
  });

  it("la VAM solo sale en una subida", () => {
    const [p] = detectarPasos(segmentoPor(CUESTA, { tipo: "otro" }), traza(SALIDA));
    expect(p.vam_mh).toBeNull();
  });

  it("bajarla (el sentido contrario) no cuenta", () => {
    expect(detectarPasos(segmentoPor(CUESTA), traza(alReves(SALIDA)))).toEqual([]);
  });

  it("la calle paralela, a 40 m, no cuenta", () => {
    const paralela = SALIDA.map(([x, y]) => [x, y + 40] as const);
    expect(detectarPasos(segmentoPor(CUESTA), traza(paralela))).toEqual([]);
  });

  it("el atajo que toca las dos puertas no cuenta", () => {
    // Recto de puerta a puerta: recorre el 94 % del largo, pero no por la cuesta.
    const atajo = camino([[-1000, 0], [0, 0], [FIN_X, 0], [FIN_X + 800, 0]]);
    expect(largoDe(camino([[0, 0], [FIN_X, 0]])) / LARGO).toBeGreaterThan(PARAMETROS_DE_DETECCION.largoMin);
    expect(detectarPasos(segmentoPor(CUESTA), traza(atajo))).toEqual([]);
  });

  it("quien se da la vuelta a media cuesta y no llega arriba no cuenta", () => {
    const media = CUESTA.slice(0, Math.floor(CUESTA.length / 2));
    expect(detectarPasos(segmentoPor(CUESTA), traza([...LLEGAR, ...media, ...alReves(media), ...alReves(LLEGAR)]))).toEqual([]);
  });

  it("quien arranca, se vuelve y empieza otra vez cuenta UNA vez, desde la segunda", () => {
    const trozo = CUESTA.slice(0, 60); // ~300 m
    const salida = [...LLEGAR, ...trozo, ...alReves(trozo), ...alReves(LLEGAR.slice(-40)), ...LLEGAR.slice(-40), ...CUESTA, ...SEGUIR];
    const pasos = detectarPasos(segmentoPor(CUESTA), traza(salida));
    expect(pasos).toHaveLength(1);
    expect(Math.abs(pasos[0].duracion_s - LARGO / 8)).toBeLessThan(1.5);
  });

  it("un circuito cerrado cuenta: tres vueltas, tres pasos", () => {
    // Las dos puertas están en el mismo sitio: el fin no puede casar a los 0 m.
    const vuelta = circulo(0, 0, 200, 1);
    const tres = [...camino([[200, -400], [200, 0]]), ...circulo(0, 0, 200, 3.2)];
    const pasos = detectarPasos(segmentoPor(vuelta, { tipo: "otro" }), traza(tres));
    expect(pasos.map((p) => p.indice)).toEqual([1, 2, 3]);
    for (const p of pasos) {
      expect(Math.abs(p.duracion_s - largoDe(vuelta) / 8)).toBeLessThan(2);
      expect(p.calidad).toBe("ok");
    }
  });

  it("seis series en cuesta dan seis pasos; las bajadas, ninguno", () => {
    const rampa = curva(0, 600, (x) => 60 * Math.sin(x / 200));
    const serie = [...rampa, ...alReves(rampa)];
    const salida = [...camino([[-300, 0], [0, 0]]), ...Array.from({ length: 6 }, () => serie).flat(), ...camino([[0, 0], [-300, 0]])];
    // Sube a 5 m/s y baja a 10.
    const pasos = detectarPasos(segmentoPor(rampa), traza(salida, { vatios: (t) => 300 - (t % 7) }));
    expect(pasos.map((p) => p.indice)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const p of pasos) expect(Math.abs(p.duracion_s - largoDe(rampa) / 8)).toBeLessThan(1.5);
    // Cada paso empieza después del anterior.
    for (let i = 1; i < pasos.length; i++) expect(pasos[i].t_inicio_s).toBeGreaterThan(pasos[i - 1].t_inicio_s + pasos[i - 1].duracion_s);
  });

  it("una parada dentro da `con_pausa`: el tiempo la cuenta y las medias no", () => {
    const [p] = detectarPasos(segmentoPor(CUESTA), traza(SALIDA, { paradas: [{ enM: ANTES + 900, segundos: 90 }] }));
    expect(p.calidad).toBe("con_pausa");
    expect(Math.abs(p.duracion_s - (LARGO / 8 + 90))).toBeLessThan(2);
    expect(Math.abs(p.pausa_s - 90)).toBeLessThan(2);
    expect(p.potencia_w).toBeCloseTo(220, 0);
    expect(p.fc_media).toBeCloseTo(150, 0);
  });

  it("un salto corto del GPS se guarda como `gps_dudoso`; uno lejano, no cuenta", () => {
    // 60 m de recorrido con la posición 50 m al norte (más que la tolerancia, menos que tres).
    const corto = detectarPasos(segmentoPor(CUESTA), traza(SALIDA, { saltos: [{ desdeM: ANTES + 1000, hastaM: ANTES + 1060, ladoM: 50 }] }));
    expect(corto).toHaveLength(1);
    expect(corto[0].calidad).toBe("gps_dudoso");
    // El mismo salto, a 120 m: ningún vértice puede irse tan lejos.
    expect(detectarPasos(segmentoPor(CUESTA), traza(SALIDA, { saltos: [{ desdeM: ANTES + 1000, hastaM: ANTES + 1060, ladoM: 120 }] }))).toEqual([]);
    // Y medio kilómetro fuera del corredor pasa del 5 %.
    expect(detectarPasos(segmentoPor(CUESTA), traza(SALIDA, { saltos: [{ desdeM: ANTES + 800, hastaM: ANTES + 1300, ladoM: 50 }] }))).toEqual([]);
  });

  describe("cuándo un paso que vale es `gps_dudoso` (una recta de 2 km, sin ruido)", () => {
    const RECTA = camino([[0, 0], [2000, 0]]);
    const POR_LA_RECTA = [...camino([[-500, 0], [0, 0]]), ...RECTA, ...camino([[2000, 0], [2500, 0]])];
    /** La salida con la posición `ladoM` metros al lado durante `largoM` metros de la recta, y lo que el detector mira. */
    const conSalto = (ladoM: number, largoM: number, p: ParametrosDeDeteccion = PARAMETROS_DE_DETECCION) =>
      explicarPasos(segmentoPor(RECTA), traza(POR_LA_RECTA, { ruidoM: 0, saltos: [{ desdeM: 500 + 1000, hastaM: 500 + 1000 + largoM, ladoM }] }), p);

    it("un vértice suelto que roza el borde (27,7 m con 25 de tolerancia, ~1 % del recorrido): ok", () => {
      // Lo medido con una salida real el 19-nov-2026: 1 vértice de 59 a 27,7 m, el 1,1 % fuera, cobertura del 100 %.
      const e = conSalto(27.7, 16);
      expect(e.pasos.map((x) => x.calidad)).toEqual(["ok"]);
      const [i] = e.intentos;
      expect(i.vertices_fuera).toBeGreaterThan(0);
      expect(i.desvio_max_m).toBeCloseTo(27.7, 0);
      expect(i.fuera).toBeGreaterThan(0);
      expect(i.fuera).toBeLessThan(0.02);
      expect(i.cobertura).toBeGreaterThanOrEqual(0.98);
    });

    it("más del 3 % del recorrido fuera (sin llegar al 5 % que lo descarta): gps_dudoso", () => {
      const e = conSalto(30, 80);
      const [i] = e.intentos;
      expect(i.fuera).toBeGreaterThan(0.03);
      expect(i.fuera).toBeLessThan(0.05);
      expect(i.desvio_max_m).toBeLessThan(37.5);
      expect(e.pasos.map((x) => x.calidad)).toEqual(["gps_dudoso"]);
    });

    it("el 6 % fuera ya no es un paso: lo descarta el corredor, como antes", () => {
      const e = conSalto(30, 125);
      expect(e.pasos).toEqual([]);
      expect(e.intentos[0].fuera).toBeGreaterThan(0.05);
      expect(e.intentos[0].veredicto).toBe("corredor_fuera");
    });

    it("un solo vértice a 60 m (más de vez y media la tolerancia, menos de tres): gps_dudoso", () => {
      const e = conSalto(60, 4);
      const [i] = e.intentos;
      expect(i.desvio_max_m).toBeCloseTo(60, 0);
      expect(i.fuera).toBeLessThan(0.03);
      expect(e.pasos.map((x) => x.calidad)).toEqual(["gps_dudoso"]);
    });

    it("los tres umbrales son parámetros: con otros, el mismo paso cambia de calidad", () => {
      expect(conSalto(27.7, 16, { ...PARAMETROS_DE_DETECCION, dudosoDesvio: 1.05 }).pasos[0].calidad).toBe("gps_dudoso");
      expect(conSalto(27.7, 16, { ...PARAMETROS_DE_DETECCION, dudosoFuera: 0 }).pasos[0].calidad).toBe("gps_dudoso");
      // 80 m al lado dejan también sin cubrir tres o cuatro puntos del segmento: hay que aflojar las dos.
      expect(conSalto(30, 80, { ...PARAMETROS_DE_DETECCION, dudosoFuera: 0.049 }).pasos[0].calidad).toBe("gps_dudoso");
      expect(conSalto(30, 80, { ...PARAMETROS_DE_DETECCION, dudosoFuera: 0.049, dudosoCobertura: 0.95 }).pasos[0].calidad).toBe("ok");
      expect(conSalto(60, 4, { ...PARAMETROS_DE_DETECCION, dudosoDesvio: 2.5 }).pasos[0].calidad).toBe("ok");
      // La cobertura: un paso limpio la tiene entera; pidiendo más que entera, sale dudoso.
      expect(conSalto(0, 0).pasos[0].calidad).toBe("ok");
      expect(conSalto(0, 0, { ...PARAMETROS_DE_DETECCION, dudosoCobertura: 1.01 }).pasos[0].calidad).toBe("gps_dudoso");
    });
  });

  it("una salida que EMPIEZA y ACABA en las puertas cuenta", () => {
    const pasos = detectarPasos(segmentoPor(CUESTA), traza(CUESTA, { ruidoM: 0 }));
    expect(pasos).toHaveLength(1);
    expect(pasos[0].t_inicio_s).toBe(0);
    expect(Math.abs(pasos[0].duracion_s - LARGO / 8)).toBeLessThan(1.5);
  });

  it("con otra tolerancia, la paralela a 40 m sí entra", () => {
    const paralela = SALIDA.map(([x, y]) => [x, y + 40] as const);
    expect(detectarPasos(segmentoPor(CUESTA, { toleranciaM: 60 }), traza(paralela))).toHaveLength(1);
  });

  it("sin potencia ni pulso, esas medias quedan vacías", () => {
    const serie = salidaPor(SALIDA);
    const sinCanales = trazaResumidaDeLaSerie({ ...serie, vatios: null, fc: null, cadencia: null })!;
    const [p] = detectarPasos(segmentoPor(CUESTA), sinCanales);
    expect(p.potencia_w).toBeNull();
    expect(p.np_w).toBeNull();
    expect(p.fc_media).toBeNull();
    expect(p.cadencia).toBeNull();
    expect(p.duracion_s).toBeGreaterThan(0);
  });

  it("un segmento MÁS LARGO que el circuito que se repite: la propia salida da pasos, y uno es el trozo del que se cortó", () => {
    // Una pista de 400 m, diez vueltas, y un segmento de 950 m (dos vueltas y pico) cortado de esa salida: la traza
    // vuelve a pasar por la puerta de inicio a los 400 m, DENTRO del segmento. Con salidas reales (19-nov-2026) esto
    // dejaba sin ningún paso a la salida de la que se cortó.
    const pista = traza(circulo(0, 0, 63.66, 10), { velocidad: () => 3.5, ruidoM: 1.5 });
    const segmento = segmentoDeLaTraza(pista, 1000, 1950);
    // Con el ancla en el corte (lo que hace la app con la salida de origen): uno es el trozo del que se cortó.
    const pasos = detectarPasos(segmento, pista, PARAMETROS_DE_DETECCION, 1000);
    expect(pasos.length).toBeGreaterThanOrEqual(2);
    for (const p of pasos) {
      expect(p.calidad).toBe("ok");
      expect(Math.abs(p.duracion_s - 950 / 3.5)).toBeLessThan(8);
    }
    expect(pasos.some((p) => Math.abs(p.t_inicio_s - 1000 / 3.5) < 20)).toBe(true);
    // Uno por vuelta: ninguno empieza antes de que acabe el anterior.
    for (const pasada of [pasos, detectarPasos(segmento, pista)]) {
      for (let i = 1; i < pasada.length; i++) expect(pasada[i].t_inicio_s).toBeGreaterThanOrEqual(pasada[i - 1].t_inicio_s + pasada[i - 1].duracion_s - 25 / 3.5);
    }

    // Lo mismo con un circuito de 700 m.
    const circuito = traza(circulo(0, 0, 111.4, 8), { velocidad: () => 3.5, ruidoM: 1.5 });
    expect(detectarPasos(segmentoDeLaTraza(circuito, 2500, 3450), circuito, PARAMETROS_DE_DETECCION, 2500).length).toBeGreaterThanOrEqual(2);
  });

  describe("un segmento de VARIAS VUELTAS al mismo circuito (tres a una pista de 400 m): uno por vuelta, sin pisarse", () => {
    // Diez vueltas y un segmento de 1.200 m: las dos puertas están en el mismo sitio y la traza las cruza en cada
    // vuelta. Antes salían ocho pasos que SE PISABAN (vueltas 1-3, 2-4… 8-10). Decisión del dueño (20-nov-2026):
    // uno por vuelta. La traza llega a la pista a los 200 m: las vueltas empiezan a los 200, 600, 1.000… m.
    const pista = traza([...camino([[63.66, -200], [63.66, 0]]), ...circulo(0, 0, 63.66, 10)], { velocidad: () => 3.5, ruidoM: 1.5 });
    const segmento = segmentoDeLaTraza(pista, 1000, 2200);
    const empiezaA = (p: { t_inicio_s: number }, m: number) => Math.abs(p.t_inicio_s - m / 3.5) < 6;
    const sinPisarse = (pasos: ReadonlyArray<{ t_inicio_s: number; duracion_s: number }>) => {
      for (let i = 1; i < pasos.length; i++) expect(pasos[i].t_inicio_s).toBeGreaterThanOrEqual(pasos[i - 1].t_inicio_s + pasos[i - 1].duracion_s - 25 / 3.5);
    };

    it("diez vueltas y un segmento de tres: 3 pasos (vueltas 1-3, 4-6 y 7-9), no 8", () => {
      const pasos = detectarPasos(segmento, pista);
      expect(pasos.map((p) => p.indice)).toEqual([1, 2, 3]);
      for (const p of pasos) {
        expect(p.calidad).toBe("ok");
        expect(Math.abs(p.distancia_m - 1200)).toBeLessThan(30);
        expect(Math.abs(p.duracion_s - 1200 / 3.5)).toBeLessThan(9);
      }
      sinPisarse(pasos);
      expect([200, 1400, 2600].every((m, i) => empiezaA(pasos[i], m))).toBe(true);
    });

    it("en la salida de la que se cortó (ancla en el metro del corte), el trozo del que se cortó se queda; los demás, alrededor y sin pisarlo", () => {
      // Cortado de las vueltas 3-5 (los 1.000 m): sin ancla no saldría (empieza dentro del paso 200-1.400).
      const pasos = detectarPasos(segmento, pista, PARAMETROS_DE_DETECCION, 1000);
      expect(pasos.some((p) => empiezaA(p, 1000))).toBe(true);
      expect(pasos.map((p) => p.indice)).toEqual([1, 2]);
      expect(empiezaA(pasos[1], 2200)).toBe(true);
      sinPisarse(pasos);
      // Cortado de la primera posible, el ancla no cambia nada.
      expect(detectarPasos(segmento, pista, PARAMETROS_DE_DETECCION, 200).map((p) => p.t_inicio_s)).toEqual(detectarPasos(segmento, pista).map((p) => p.t_inicio_s));
      // Un ancla que no casa con ningún paso (otro metro), tampoco.
      expect(detectarPasos(segmento, pista, PARAMETROS_DE_DETECCION, 1200).map((p) => p.t_inicio_s)).toEqual(detectarPasos(segmento, pista).map((p) => p.t_inicio_s));
    });

    it("`explicarPasos` dice cuáles se quedaron fuera por pisarse", () => {
      const e = explicarPasos(segmento, pista);
      expect(e.pasos).toHaveLength(3);
      expect(e.intentos.filter((i) => i.veredicto === "se_pisa")).toHaveLength(5);
      expect(e.intentos.filter((i) => i.veredicto === "ok")).toHaveLength(3);
    });
  });

  it("una ida y vuelta por la misma recta, cinco veces: el trozo de ida da cinco pasos y la vuelta, ninguno", () => {
    const recta = camino([[0, 0], [600, 0]]);
    const salida = traza(Array.from({ length: 5 }, () => [...recta, ...alReves(recta)]).flat(), { velocidad: () => 3.5 });
    const pasos = detectarPasos(segmentoDeLaTraza(salida, 100, 500), salida);
    expect(pasos.map((p) => p.indice)).toEqual([1, 2, 3, 4, 5]);
  });

  it("un segmento de 60 km en una salida de 6 h se mira en milisegundos", () => {
    const larga = curva(0, 50_000, (x) => 2_000 * Math.sin(x / 3_000), 20);
    const t = traza([...camino([[-500, -300], [0, 0]], 20), ...larga, ...camino([[50_000, larga[larga.length - 1][1]], [50_500, 0]], 20)], { velocidad: () => 3 });
    expect(t.t_s.length).toBeGreaterThan(1_000);
    const segmento = segmentoPor(larga, { tipo: "otro" });
    const t0 = performance.now();
    const pasos = detectarPasos(segmento, t);
    expect(performance.now() - t0).toBeLessThan(250);
    expect(pasos).toHaveLength(1);
    expect(Math.abs(pasos[0].distancia_m - largoDe(larga))).toBeLessThan(60);
  });
});

describe("explicarPasos (lo mismo, contado)", () => {
  const segmento = segmentoPor(CUESTA);

  it("da los mismos pasos que `detectarPasos` y dice de cada intento por qué", () => {
    const t = traza(SALIDA);
    const e = explicarPasos(segmento, t);
    expect(e.pasos).toEqual(detectarPasos(segmento, t));
    expect(e.segmento).toMatchObject({ tolerancia_m: 25, puntos: segmento.puntos.length });
    expect(Math.abs(e.segmento!.largo_m - LARGO)).toBeLessThan(15);
    expect(e.segmento!.recorrido_min_m).toBe(Math.round(e.segmento!.largo_m * 0.9));
    expect(e.traza!.vertices).toBe(t.t_s.length);
    expect(e.salidas.filter((c) => !c.descartado)).toHaveLength(1);
    expect(e.llegadas.filter((c) => !c.descartado)).toHaveLength(1);
    expect(e.salidas[0]).toMatchObject({ tipo: "cruce", descartado: null });
    expect(Math.abs(e.salidas[0].lado_m)).toBeLessThan(5);
    expect(e.salidas[0].angulo).toBeLessThan(20);
    expect(e.intentos).toHaveLength(1);
    expect(e.intentos[0]).toMatchObject({ veredicto: "ok", vertices_fuera: 0, fuera: 0, cobertura: 1, sin_cubrir_m: [], otro_inicio_a_m: null });
    expect(Math.abs(e.intentos[0].veces_el_largo! - 1)).toBeLessThan(0.03);
    expect(e.intentos[0].desvio_max_m).toBeLessThan(10);
    expect(e.intentos[0].duracion_s).toBe(e.pasos[0].duracion_s);
  });

  it("al revés: la puerta se corta con el rumbo contrario y no hay intento", () => {
    const e = explicarPasos(segmento, traza(alReves(SALIDA)));
    expect(e.pasos).toEqual([]);
    expect(e.intentos).toEqual([]);
    expect(e.salidas.length).toBeGreaterThan(0);
    for (const c of e.salidas) {
      expect(c.descartado).toBe("rumbo");
      expect(c.angulo).toBeGreaterThan(120);
    }
  });

  it("la paralela a 40 m: la puerta se corta fuera de su ancho", () => {
    const e = explicarPasos(segmento, traza(SALIDA.map(([x, y]) => [x, y + 40] as const)));
    expect(e.pasos).toEqual([]);
    expect(e.salidas.some((c) => c.descartado === "lado" && Math.abs(c.lado_m) > 25)).toBe(true);
    expect(e.salidas.filter((c) => !c.descartado)).toEqual([]);
  });

  it("el atajo: cruza las dos puertas y lo tumba el corredor o la cobertura, con los trozos sin cubrir", () => {
    const e = explicarPasos(segmento, traza(camino([[-1000, 0], [0, 0], [FIN_X, 0], [FIN_X + 800, 0]])));
    expect(e.pasos).toEqual([]);
    expect(e.intentos).toHaveLength(1);
    expect(["corredor_lejos", "corredor_fuera", "cobertura"]).toContain(e.intentos[0].veredicto);
    expect(e.intentos[0].cobertura).toBeLessThan(0.6);
    expect(e.intentos[0].sin_cubrir_m.length).toBeGreaterThan(0);
    expect(e.intentos[0].desvio_max_m).toBeGreaterThan(75);
  });

  it("un salto del GPS: dice cuántos vértices se fueron, cuánto y dónde", () => {
    const e = explicarPasos(segmento, traza(SALIDA, { saltos: [{ desdeM: ANTES + 1000, hastaM: ANTES + 1060, ladoM: 50 }] }));
    expect(e.intentos).toHaveLength(1);
    const [i] = e.intentos;
    expect(i.veredicto).toBe("gps_dudoso");
    expect(i.vertices_fuera).toBeGreaterThan(0);
    expect(i.desvio_max_m).toBeGreaterThan(25);
    expect(i.desvio_max_m).toBeLessThan(75);
    expect(i.desvio_max_en_m).toBeGreaterThan(900);
    expect(i.desvio_max_en_m).toBeLessThan(1300);
    expect(i.fuera).toBeGreaterThan(0);
    expect(i.fuera).toBeLessThan(0.05);
  });

  it("sin llegar arriba: el intento se queda sin fin", () => {
    const media = CUESTA.slice(0, Math.floor(CUESTA.length / 2));
    const e = explicarPasos(segmento, traza([...LLEGAR, ...media, ...alReves(media), ...alReves(LLEGAR)]));
    expect(e.intentos.map((i) => i.veredicto)).toEqual(["sin_fin"]);
    expect(e.intentos[0].fin_m).toBeNull();
  });

  it("quien arranca, se vuelve y empieza otra vez: el primer cruce se queda sin fin y vale el segundo", () => {
    const trozo = CUESTA.slice(0, 60);
    const salida = [...LLEGAR, ...trozo, ...alReves(trozo), ...alReves(LLEGAR.slice(-40)), ...LLEGAR.slice(-40), ...CUESTA, ...SEGUIR];
    const e = explicarPasos(segmento, traza(salida));
    expect(e.pasos).toHaveLength(1);
    expect(e.intentos.map((i) => i.veredicto)).toEqual(["sin_fin", "ok"]);
  });

  it("el circuito más corto que el segmento: cada intento dice a cuántos metros vuelve a pasar por la puerta de inicio", () => {
    const pista = traza(circulo(0, 0, 63.66, 10), { velocidad: () => 3.5, ruidoM: 1.5 });
    const e = explicarPasos(segmentoDeLaTraza(pista, 1000, 1950), pista);
    const validos = e.intentos.filter((i) => i.veredicto === "ok");
    expect(validos.length).toBe(e.pasos.length);
    expect(validos.length).toBeGreaterThanOrEqual(3);
    for (const i of validos.slice(0, -1)) {
      expect(i.otro_inicio_a_m).toBeGreaterThan(350);
      expect(i.otro_inicio_a_m).toBeLessThan(450);
    }
  });
});

describe("cajaContiene", () => {
  const segmento: Caja = [40.7, -4.1, 40.72, -4.05];
  it("la actividad que lo envuelve, sí; la que solo lo toca, no", () => {
    expect(cajaContiene([40.6, -4.2, 40.8, -4.0], segmento, 25)).toBe(true);
    expect(cajaContiene([40.71, -4.2, 40.8, -4.0], segmento, 25)).toBe(false);
    expect(cajaContiene([40.6, -4.2, 40.8, -4.07], segmento, 25)).toBe(false);
  });
  it("la tolerancia ensancha la caja de la actividad", () => {
    // Se queda 20 m corta por el sur: con 25 m de tolerancia entra; con 15, no.
    const corta: Caja = [40.7 + 20 / 111_195, -4.2, 40.8, -4.0];
    expect(cajaContiene(corta, segmento, 25)).toBe(true);
    expect(cajaContiene(corta, segmento, 15)).toBe(false);
  });
});

describe("deporteDeLaActividad", () => {
  it("bici y carrera al aire libre; lo demás no se mide", () => {
    const d = (tipo: string | null, rodillo: boolean | null = false) => deporteDeLaActividad({ tipo, rodillo });
    expect(d("Ride")).toBe("bici");
    expect(d("GravelRide")).toBe("bici");
    expect(d("MountainBikeRide")).toBe("bici");
    expect(d("Run")).toBe("carrera");
    expect(d("TrailRun")).toBe("carrera");
    expect(d("Ride", true)).toBeNull();
    expect(d("VirtualRide")).toBeNull();
    expect(d("VirtualRun")).toBeNull();
    expect(d("OpenWaterSwim")).toBeNull();
    expect(d("Hike")).toBeNull();
    expect(d("Walk")).toBeNull();
    expect(d("EBikeRide")).toBeNull();
    expect(d(null)).toBeNull();
  });
});
