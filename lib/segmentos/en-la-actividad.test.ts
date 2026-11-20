import { describe, expect, it } from "vitest";

import { trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { cortarLinea, formaDelSegmento, lineaDeLaTraza } from "./cortar";
import { nombreDeLaSubida, pasosEnLaActividad, SUBIDA_YA_GUARDADA, SUBIDAS_A_LA_VISTA, subidasALaVista, subidasPropuestas, type SegmentoDelPaso } from "./en-la-actividad";
import { instanteALaDistancia } from "./medidas";
import type { PasoBreve } from "./resumen";
import { camino, curva, salidaPor } from "./salida-inventada";
import type { CalidadDelPaso, PasoPorSegmento } from "./segmento";

function paso(p: Partial<PasoPorSegmento> & Pick<PasoPorSegmento, "segmentoId" | "duracionS">): PasoPorSegmento {
  return {
    id: `${p.segmentoId}-${p.actividadId ?? "i1"}-${p.indice ?? 1}`,
    athleteId: null,
    actividadId: "i1",
    indice: 1,
    inicioAt: "2026-10-12T08:00:00Z",
    pausaS: 0,
    distanciaM: 1800,
    potenciaW: 250,
    npW: null,
    fcMedia: 150,
    cadencia: 85,
    velocidadMs: 5,
    vamMh: null,
    calidad: "ok",
    ...p,
  };
}

const breve = (duracionS: number, calidad: CalidadDelPaso = "ok", actividadId = "i0"): PasoBreve => ({ actividadId, inicioAt: "2026-06-03T08:00:00Z", duracionS, pausaS: 0, calidad });

const LEON: SegmentoDelPaso = { id: "leon", nombre: "Alto del León", deporte: "bici", tipo: "subida", delEntrenador: false };
const CEMENTERIO: SegmentoDelPaso = { id: "cementerio", nombre: "Cuesta del cementerio", deporte: "bici", tipo: "subida", delEntrenador: false };
const SEGMENTOS = new Map([LEON, CEMENTERIO].map((s) => [s.id, s]));

describe("pasosEnLaActividad", () => {
  it("el puesto es entre los pasos `ok` del segmento, y la diferencia, contra el mejor", () => {
    const deEsta = [paso({ segmentoId: "leon", duracionS: 1330 })];
    const todos = new Map([["leon", [breve(1264), breve(1290), breve(1300), breve(1330, "ok", "i1"), breve(1200, "gps_dudoso"), breve(1400)]]]);
    const [fila] = pasosEnLaActividad(deEsta, SEGMENTOS, todos);
    expect(fila.segmento.nombre).toBe("Alto del León");
    expect(fila.puesto).toBe(4);
    expect(fila.de).toBe(5);
    expect(fila.deltaS).toBe(66);
    expect(fila.esElMejor).toBe(false);
  });

  it("el mejor es el 1 y no le saca nada a nadie", () => {
    const deEsta = [paso({ segmentoId: "cementerio", duracionS: 221 })];
    const todos = new Map([["cementerio", [breve(221, "ok", "i1"), breve(240), breve(260)]]]);
    const [fila] = pasosEnLaActividad(deEsta, SEGMENTOS, todos);
    expect(fila).toMatchObject({ puesto: 1, de: 3, deltaS: 0, esElMejor: true });
  });

  it("un paso con el GPS dudoso o con una parada sale, sin puesto y sin ser el mejor aunque sea el más rápido", () => {
    const deEsta = [paso({ segmentoId: "leon", duracionS: 1200, calidad: "gps_dudoso" })];
    const todos = new Map([["leon", [breve(1264), breve(1200, "gps_dudoso", "i1")]]]);
    const [fila] = pasosEnLaActividad(deEsta, SEGMENTOS, todos);
    expect(fila.puesto).toBeNull();
    expect(fila.esElMejor).toBe(false);
    expect(fila.de).toBe(1);
    expect(fila.deltaS).toBe(-64);
  });

  it("un segmento sin ningún paso `ok` no tiene mejor ni diferencia", () => {
    const deEsta = [paso({ segmentoId: "leon", duracionS: 1300, calidad: "con_pausa", pausaS: 40 })];
    const [fila] = pasosEnLaActividad(deEsta, SEGMENTOS, new Map([["leon", [breve(1300, "con_pausa", "i1")]]]));
    expect(fila).toMatchObject({ puesto: null, de: 0, deltaS: null, esElMejor: false });
  });

  it("varias pasadas por el mismo segmento en la salida: en su orden, y cada una sabe que no es la única", () => {
    const deEsta = [
      paso({ segmentoId: "cementerio", duracionS: 230, indice: 2, inicioAt: "2026-10-12T08:20:00Z" }),
      paso({ segmentoId: "leon", duracionS: 1300, inicioAt: "2026-10-12T08:40:00Z" }),
      paso({ segmentoId: "cementerio", duracionS: 221, indice: 1, inicioAt: "2026-10-12T08:10:00Z" }),
    ];
    const todos = new Map([
      ["cementerio", [breve(221, "ok", "i1"), breve(230, "ok", "i1")]],
      ["leon", [breve(1300, "ok", "i1")]],
    ]);
    const filas = pasosEnLaActividad(deEsta, SEGMENTOS, todos);
    expect(filas.map((f) => [f.segmento.id, f.paso.indice, f.enEstaSalida, f.puesto])).toEqual([
      ["cementerio", 1, 2, 1],
      ["cementerio", 2, 2, 2],
      ["leon", 1, 1, 1],
    ]);
  });

  it("un paso por un segmento que no es suyo (no está entre los que ve) no sale", () => {
    const deEsta = [paso({ segmentoId: "del-entrenador", duracionS: 300 }), paso({ segmentoId: "leon", duracionS: 1300 })];
    const filas = pasosEnLaActividad(deEsta, SEGMENTOS, new Map([["leon", [breve(1300, "ok", "i1")]]]));
    expect(filas.map((f) => f.segmento.id)).toEqual(["leon"]);
  });
});

// Una salida de ~9 km: 2 km llanos, una cuesta de 1,8 km al 6,5 %, 2 km de bajada suave, otra de 1,2 km al 8 % y llano.
const CAMINO = [...camino([[-2000, 0], [0, 0]]), ...curva(0, 5000, (x) => 180 * Math.sin(x / 400)), ...camino([[5000, 180 * Math.sin(5000 / 400)], [6500, 300]])];
function altitud(m: number): number {
  if (m < 2000) return 900;
  if (m < 3800) return 900 + (m - 2000) * 0.065;
  if (m < 5800) return 1017 - (m - 3800) * 0.03;
  if (m < 7000) return 957 + (m - 5800) * 0.08;
  return 1053;
}
const SERIE = salidaPor(CAMINO, { velocidad: () => 5, altitud, vatios: () => 260 });
const TRAZA = trazaResumidaDeLaSerie(SERIE)!;

describe("subidasPropuestas", () => {
  it("propone las dos cuestas de la salida, con el tiempo y la potencia de ese día", () => {
    const subidas = subidasPropuestas(TRAZA, "bici", []);
    expect(subidas).toHaveLength(2);
    const [una, otra] = subidas;
    expect(Math.abs(una.desdeM - 2000)).toBeLessThan(150);
    expect(Math.abs(una.hastaM - 3800)).toBeLessThan(150);
    expect(Math.abs(otra.desdeM - 5800)).toBeLessThan(150);
    expect(Math.abs(otra.hastaM - 7000)).toBeLessThan(150);
    // A 5 m/s: lo que mide entre lo que tarda.
    expect(Math.abs(una.duracionS! - (una.hastaM - una.desdeM) / 5)).toBeLessThan(3);
    expect(una.potenciaW).toBeCloseTo(260, 0);
    expect(una.pendientePct).toBeGreaterThan(5.5);
    expect(una.subidaM).toBeGreaterThan(100);
  });

  it("lo que enseña de cada una es lo que se guardaría al cortarla", () => {
    const [una] = subidasPropuestas(TRAZA, "bici", []);
    const r = formaDelSegmento(cortarLinea(lineaDeLaTraza(TRAZA), una.desdeM, una.hastaM), "subida");
    expect(r.ok && r.forma).toMatchObject({ largoM: una.largoM, pendientePct: una.pendientePct, subidaM: una.subidaM, tipo: "subida" });
  });

  it("la que ya es un segmento (un paso de esta salida coincide con ella) no se propone; la otra, sí", () => {
    const [una, otra] = subidasPropuestas(TRAZA, "bici", []);
    // El paso medido empieza 80 m antes y acaba 60 m después que la subida detectada: es la misma cuesta.
    const t0 = instanteALaDistancia(TRAZA, una.desdeM - 80, "sale").t_s;
    const t1 = instanteALaDistancia(TRAZA, una.hastaM + 60, "llega").t_s;
    const quedan = subidasPropuestas(TRAZA, "bici", [{ tInicioS: t0, duracionS: t1 - t0 }]);
    expect(quedan.map((s) => s.desdeM)).toEqual([otra.desdeM]);
  });

  it("un trozo de una subida ya guardada (un paso más largo la contiene) no se propone", () => {
    const [una, otra] = subidasPropuestas(TRAZA, "bici", []);
    const t0 = instanteALaDistancia(TRAZA, una.desdeM, "sale").t_s;
    const t1 = instanteALaDistancia(TRAZA, una.hastaM, "llega").t_s;
    const dura = t1 - t0;
    // Lo guardado es un puerto cinco veces más largo que pasa por encima de esta cuesta: ella es un trozo suyo.
    const quedan = subidasPropuestas(TRAZA, "bici", [{ tInicioS: t0 - dura * 2, duracionS: dura * 5 }]);
    expect(quedan.map((s) => s.desdeM)).not.toContain(una.desdeM);
    // La otra cuesta de la salida, que ese paso no toca, se sigue proponiendo.
    expect(subidasPropuestas(TRAZA, "bici", [{ tInicioS: t0 - dura * 0.2, duracionS: dura * 1.4 }]).map((s) => s.desdeM)).toEqual([otra.desdeM]);
  });

  it("una subida larga que contiene una RAMPA guardada se sigue proponiendo: es otro segmento", () => {
    const [una] = subidasPropuestas(TRAZA, "bici", []);
    const t0 = instanteALaDistancia(TRAZA, una.desdeM, "sale").t_s;
    const t1 = instanteALaDistancia(TRAZA, una.hastaM, "llega").t_s;
    const dura = t1 - t0;
    expect(SUBIDA_YA_GUARDADA.solapeMin).toBeGreaterThan(0.5);
    // Lo guardado es la rampa del principio (el primer 30 %) o un trozo de en medio: no llega a cubrir la subida.
    expect(subidasPropuestas(TRAZA, "bici", [{ tInicioS: t0, duracionS: dura * 0.3 }])).toHaveLength(2);
    expect(subidasPropuestas(TRAZA, "bici", [{ tInicioS: t0 + dura * 0.3, duracionS: dura * 0.3 }])).toHaveLength(2);
    // Con la rampa cubriendo casi toda la subida (el 70 %), ya es la misma: no se propone.
    expect(subidasPropuestas(TRAZA, "bici", [{ tInicioS: t0, duracionS: dura * 0.7 }])).toHaveLength(1);
  });

  it("sin altitud no propone nada", () => {
    const sinAltitud = { ...TRAZA, alt_m: undefined };
    expect(subidasPropuestas(sinAltitud, "bici", [])).toEqual([]);
  });

  it("corriendo valen cuestas más cortas que en bici", () => {
    const corta = salidaPor(camino([[0, 0], [1500, 0]]), { velocidad: () => 3, altitud: (m) => (m < 600 ? 900 : m < 900 ? 900 + (m - 600) * 0.08 : 924) });
    const traza = trazaResumidaDeLaSerie(corta)!;
    expect(subidasPropuestas(traza, "bici", [])).toEqual([]);
    expect(subidasPropuestas(traza, "carrera", [])).toHaveLength(1);
  });
});

describe("nombreDeLaSubida", () => {
  it("dice lo que mide y lo que sube, sin categoría", () => {
    expect(nombreDeLaSubida({ largoM: 1820, pendientePct: 6.4 })).toBe("Subida de 1,82 km al 6,4 %");
    expect(nombreDeLaSubida({ largoM: 640, pendientePct: 8 })).toBe("Subida de 640 m al 8 %");
  });
});

describe("subidasALaVista", () => {
  const con = (...desniveles: number[]) => desniveles.map((subidaM) => ({ subidaM }));

  it("con muchas, se ven las cinco que más suben, en el orden en que se subieron; las demás, plegadas", () => {
    expect(SUBIDAS_A_LA_VISTA).toBe(5);
    // Doce subidas: las de 300, 250, 120, 90 y 80 m son las que se ven.
    expect(subidasALaVista(con(25, 300, 40, 120, 22, 80, 30, 250, 21, 90, 35, 60))).toEqual([false, true, false, true, false, true, false, true, false, true, false, false]);
  });

  it("a igual desnivel, la que se subió antes", () => {
    expect(subidasALaVista(con(50, 50, 50, 50), 2)).toEqual([true, true, false, false]);
  });

  it("si caben, o solo quedaría una plegada, se ven todas", () => {
    expect(subidasALaVista([])).toEqual([]);
    expect(subidasALaVista(con(20, 30, 40, 50, 60))).toEqual([true, true, true, true, true]);
    expect(subidasALaVista(con(20, 30, 40, 50, 60, 70))).toEqual([true, true, true, true, true, true]);
    expect(subidasALaVista(con(20, 30, 40, 50, 60, 70, 80)).filter(Boolean)).toHaveLength(5);
  });
});
