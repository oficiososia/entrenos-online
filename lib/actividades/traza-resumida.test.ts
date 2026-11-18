// ESPEJO de entrenos-atleta/lib/actividades/traza-resumida.test.ts — idéntico. Un arreglo aquí debe llevarse allí (y al revés).
import { describe, expect, it } from "vitest";

import type { SerieActividad } from "./serie";
import { decodificarPolilinea, distanciaM } from "./traza";
import {
  codificarCanal,
  decodificarCanal,
  esAlAireLibre,
  filaDeLaTraza,
  TRAZA_RESUMIDA,
  trazaDeLaFila,
  trazaParaGuardar,
  trazaResumidaDeLaSerie,
} from "./traza-resumida";

/**
 * Una salida inventada a 1 Hz: una carretera con curvas (una onda sobre un
 * rumbo NE), potencia, pulso y cadencia que cambian, altitud, y una PAUSA de
 * `pausaS` a mitad (el reloj no graba y el tiempo salta).
 */
function salida(segundos: number, opciones: { pausaS?: number; sinPotencia?: boolean } = {}): SerieActividad {
  const t: number[] = [];
  const lat: number[] = [];
  const lng: number[] = [];
  const distancia: number[] = [];
  const altitud: number[] = [];
  const fc: number[] = [];
  const vatios: number[] = [];
  const cadencia: number[] = [];
  let la = 40.6;
  let lo = -3.7;
  let d = 0;
  for (let i = 0; i < segundos; i++) {
    const reloj = i + (opciones.pausaS && i >= segundos / 2 ? opciones.pausaS : 0);
    const v = 7 + 2 * Math.sin(i / 300); // m/s
    const rumbo = 0.8 + 0.9 * Math.sin(i / 45);
    if (i > 0) {
      la += (v * Math.cos(rumbo)) / 111_320;
      lo += (v * Math.sin(rumbo)) / (111_320 * Math.cos((la * Math.PI) / 180));
      d += v;
    }
    t.push(reloj);
    lat.push(la);
    lng.push(lo);
    distancia.push(d);
    altitud.push(650 + 120 * Math.sin(i / 900));
    fc.push(Math.round(135 + 20 * Math.sin(i / 400)));
    vatios.push(Math.round(190 + 90 * Math.sin(i / 70)));
    cadencia.push(Math.round(85 + 8 * Math.sin(i / 120)));
  }
  return { t, lat, lng, distancia, altitud, fc, vatios: opciones.sinPotencia ? null : vatios, cadencia };
}

describe("codificarCanal / decodificarCanal", () => {
  it("va y vuelve: acumulados grandes, negativos y decimales", () => {
    const enteros = [0, 3, 3, 250, 249, 1_000_000, 9_000_000_000_000, 9_000_000_000_015];
    expect(decodificarCanal(codificarCanal(enteros, 1), 1)).toEqual(enteros);
    const alturas = [650.4, 649.9, -3.2, 0, 1820.7];
    expect(decodificarCanal(codificarCanal(alturas, 10), 10)).toEqual(alturas);
  });

  it("un acumulado que sube poco cuesta un carácter por vértice", () => {
    const t = Array.from({ length: 500 }, (_, i) => i * 10);
    expect(codificarCanal(t, 1).length).toBe(500);
  });

  it("un texto roto devuelve lo que se pudo leer", () => {
    expect(decodificarCanal(codificarCanal([1, 2, 3], 1) + "\u0001zz", 1)).toEqual([1, 2, 3]);
  });
});

describe("trazaResumidaDeLaSerie", () => {
  const serie = salida(7_200, { pausaS: 300 });
  const traza = trazaResumidaDeLaSerie(serie)!;

  it("guarda un vértice al menos cada 10 s y los dos lados de la pausa", () => {
    expect(traza).not.toBeNull();
    const huecos = traza.t_s.slice(1).map((x, i) => x - traza.t_s[i]);
    const largos = huecos.filter((h) => h > TRAZA_RESUMIDA.verticeCadaS);
    // Solo la pausa pasa de 10 s.
    expect(largos).toEqual([301]);
    const k = huecos.indexOf(301);
    expect(traza.t_s[k]).toBe(3_599);
    expect(traza.t_s[k + 1]).toBe(3_900);
    // El tiempo grabando no cuenta la pausa.
    expect(traza.mov_s[k + 1] - traza.mov_s[k]).toBe(0);
    expect(traza.mov_s.at(-1)).toBe(7_198);
  });

  it("empieza y acaba donde la serie, y su caja contiene todos los vértices", () => {
    const v = decodificarPolilinea(traza.polilinea);
    expect(v).toHaveLength(traza.t_s.length);
    expect(distanciaM(v[0], [serie.lat![0]!, serie.lng![0]!])).toBeLessThan(2);
    expect(distanciaM(v.at(-1)!, [serie.lat!.at(-1)!, serie.lng!.at(-1)!])).toBeLessThan(2);
    expect(traza.t_s[0]).toBe(0);
    expect(traza.d_m[0]).toBe(0);
    expect(traza.d_m.at(-1)).toBeCloseTo(serie.distancia!.at(-1)!, 0);
    const [minLat, minLon, maxLat, maxLon] = traza.caja;
    for (const [la, lo] of v) {
      expect(la).toBeGreaterThanOrEqual(minLat);
      expect(la).toBeLessThanOrEqual(maxLat);
      expect(lo).toBeGreaterThanOrEqual(minLon);
      expect(lo).toBeLessThanOrEqual(maxLon);
    }
  });

  it("la media de CUALQUIER trozo sale de dos restas", () => {
    // Un trozo entre dos vértices, lejos de la pausa.
    const a = 40;
    const b = 160;
    const [ta, tb] = [traza.t_s[a], traza.t_s[b]];
    const ia = serie.t.indexOf(ta);
    const ib = serie.t.indexOf(tb);
    const media = (v: Array<number | null>) => v.slice(ia + 1, ib + 1).reduce((s: number, x) => s + (x ?? 0), 0) / (ib - ia);
    const dMov = traza.mov_s[b] - traza.mov_s[a];
    expect(dMov).toBe(tb - ta);
    expect((traza.trabajo_j![b] - traza.trabajo_j![a]) / dMov).toBeCloseTo(media(serie.vatios!), 1);
    expect((60 * (traza.latidos![b] - traza.latidos![a])) / dMov).toBeCloseTo(media(serie.fc!), 0);
    expect((60 * (traza.ciclos![b] - traza.ciclos![a])) / dMov).toBeCloseTo(media(serie.cadencia!), 0);
    expect(traza.alt_m![a]).toBeCloseTo(serie.altitud![ia]!, 1);
  });

  it("la potencia normalizada de la salida entera es la de la serie", () => {
    // La cuenta de siempre: media móvil de 30 s, a la cuarta, media, raíz cuarta.
    const w = serie.vatios as number[];
    let suma4 = 0;
    let n = 0;
    for (let i = 30; i < w.length; i++) {
      let s = 0;
      for (let k = i - 29; k <= i; k++) s += w[k];
      suma4 += (s / 30) ** 4;
      n++;
    }
    const np = (suma4 / n) ** 0.25;
    const deLaTraza = 10 * (traza.np4!.at(-1)! / traza.mov_s.at(-1)!) ** 0.25;
    expect(Math.abs(deLaTraza - np)).toBeLessThan(1);
  });

  it("sin potencia no hay canales de potencia; sin GPS o sin moverse no hay traza", () => {
    const sin = trazaResumidaDeLaSerie(salida(600, { sinPotencia: true }))!;
    expect(sin.trabajo_j).toBeUndefined();
    expect(sin.np4).toBeUndefined();
    expect(sin.latidos).toBeDefined();
    expect(trazaResumidaDeLaSerie(null)).toBeNull();
    expect(trazaResumidaDeLaSerie({ ...salida(600), lat: null, lng: null })).toBeNull();
    const quieta = salida(600);
    expect(trazaResumidaDeLaSerie({ ...quieta, lat: quieta.lat!.map(() => 40.6), lng: quieta.lng!.map(() => -3.7) })).toBeNull();
  });

  it("sin distancia en la serie, la mide con el GPS", () => {
    const con = salida(1_200);
    const t = trazaResumidaDeLaSerie({ ...con, distancia: null })!;
    expect(t.d_m.at(-1)! / con.distancia!.at(-1)!).toBeGreaterThan(0.97);
    expect(t.d_m.at(-1)! / con.distancia!.at(-1)!).toBeLessThan(1.03);
  });

  it("una salida muy larga no pasa del tope de vértices", () => {
    const larga = trazaResumidaDeLaSerie(salida(45_000))!;
    expect(larga.t_s.length).toBeLessThanOrEqual(TRAZA_RESUMIDA.verticesMaximos);
    expect(larga.t_s.length).toBeGreaterThan(TRAZA_RESUMIDA.verticesMaximos / 2);
  });
});

describe("muestras sin posición (el reloj aún no tiene señal, o la pierde)", () => {
  /** La salida de siempre, con `lat`/`lng` vacíos en las muestras que diga `sin`. */
  const conHuecos = (sin: (i: number) => boolean): SerieActividad => {
    const s = salida(1_800);
    return { ...s, lat: s.lat!.map((v, i) => (sin(i) ? null : v)), lng: s.lng!.map((v, i) => (sin(i) ? null : v)) };
  };

  it("las primeras muestras vacías no dejan a la salida sin traza: empieza donde llega la señal", () => {
    const completa = trazaResumidaDeLaSerie(salida(1_800))!;
    const traza = trazaResumidaDeLaSerie(conHuecos((i) => i < 90))!;
    expect(traza).not.toBeNull();
    expect(traza.t_s[0]).toBe(90);
    expect(traza.t_s.at(-1)).toBe(1_799);
    // Los acumulados cuentan desde el principio de la salida, no desde la señal.
    expect(traza.mov_s[0]).toBe(90);
    expect(traza.d_m[0]).toBeGreaterThan(500);
    expect(traza.trabajo_j!.at(-1)).toBe(completa.trabajo_j!.at(-1));
    expect(traza.d_m.at(-1)).toBe(completa.d_m.at(-1));
    // Y lo decide la misma función que usan las tres escrituras.
    expect(trazaParaGuardar({ actividadId: "i9", athleteId: "a", tipo: "Ride", rodillo: false, serie: conHuecos((i) => i < 90) })).not.toBeNull();
  });

  it("un hueco en medio se salta: ni un vértice dentro, uno a cada lado, y el tiempo sigue contando", () => {
    const traza = trazaResumidaDeLaSerie(conHuecos((i) => i >= 600 && i < 660))!;
    expect(traza.t_s.some((t) => t >= 600 && t < 660)).toBe(false);
    expect(traza.t_s).toContain(599);
    expect(traza.t_s).toContain(660);
    const k = traza.t_s.indexOf(599);
    expect(traza.t_s[k + 1]).toBe(660);
    // No fue una pausa: el reloj grabó esos 61 s.
    expect(traza.mov_s[k + 1] - traza.mov_s[k]).toBe(61);
    expect(traza.mov_s.at(-1)).toBe(1_799);
  });

  it("vacías sueltas por toda la serie (y el 0,0 de «sin señal») no cambian nada más que sus vértices", () => {
    const s = conHuecos((i) => i % 7 === 0);
    s.lat![10] = 0;
    s.lng![10] = 0;
    const traza = trazaResumidaDeLaSerie(s)!;
    expect(traza.t_s.every((t) => t % 7 !== 0 && t !== 10)).toBe(true);
    const huecos = traza.t_s.slice(1).map((x, i) => x - traza.t_s[i]);
    expect(Math.max(...huecos)).toBeLessThanOrEqual(TRAZA_RESUMIDA.verticeCadaS + 1);
    const [minLat, minLon] = traza.caja;
    expect(minLat).toBeGreaterThan(40);
    expect(minLon).toBeLessThan(-3);
  });

  it("con una sola muestra con posición, o ninguna, no hay traza", () => {
    expect(trazaResumidaDeLaSerie(conHuecos((i) => i !== 500))).toBeNull();
    expect(trazaResumidaDeLaSerie(conHuecos(() => true))).toBeNull();
  });
});

describe("la fila de `actividad_trazas`", () => {
  const traza = trazaResumidaDeLaSerie(salida(7_200, { pausaS: 300 }))!;
  const fila = filaDeLaTraza(traza, "i123", "atleta");

  it("va y vuelve sin perder nada", () => {
    expect(trazaDeLaFila(fila)).toEqual(traza);
    expect(trazaDeLaFila(JSON.parse(JSON.stringify(fila)))).toEqual(traza);
  });

  it("una fila de otra versión o con una lista que no casa no se lee", () => {
    expect(trazaDeLaFila({ ...fila, version: 2 })).toBeNull();
    expect(trazaDeLaFila({ ...fila, canales: { ...fila.canales, t_s: codificarCanal([1, 2, 3], 1) } })).toBeNull();
    // Un canal opcional roto se cae solo; la traza sigue valiendo.
    const sinPulso = trazaDeLaFila({ ...fila, canales: { ...fila.canales, latidos: "?" } })!;
    expect(sinPulso.latidos).toBeUndefined();
    expect(sinPulso.t_s).toEqual(traza.t_s);
  });

  it("dos horas a 1 Hz caben en unos 20 KB con todos los canales", () => {
    const bytes = JSON.stringify(fila).length;
    const enListas = JSON.stringify(traza).length;
    // Lo que dice la cabecera de `traza-resumida.ts`: si esto cambia, se corrige allí.
    expect(traza.t_s.length).toBeGreaterThan(700);
    expect(traza.t_s.length).toBeLessThan(900);
    expect(bytes).toBeLessThan(20_000);
    expect(enListas / bytes).toBeGreaterThan(2.5);
  });
});

describe("trazaParaGuardar", () => {
  const base = { actividadId: "i9", athleteId: "a", serie: salida(900) };

  it("una salida al aire libre se guarda; el rodillo y los mundos virtuales, no", () => {
    expect(trazaParaGuardar({ ...base, tipo: "Ride", rodillo: false })?.actividad_id).toBe("i9");
    expect(trazaParaGuardar({ ...base, tipo: "Run", rodillo: null })).not.toBeNull();
    expect(trazaParaGuardar({ ...base, tipo: "VirtualRide", rodillo: false })).toBeNull();
    expect(trazaParaGuardar({ ...base, tipo: "Ride", rodillo: true })).toBeNull();
    expect(esAlAireLibre({ tipo: null, rodillo: null })).toBe(true);
  });
});
