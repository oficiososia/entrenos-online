import { deflateRawSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { kmlDelKmz } from "./kmz";
import { encadenar, formatoDelFichero, largoDeLaLinea, leerTrack, lineaDelTramo, lineaPorKilometros, sinCotasFalsas, tramoDelNombre } from "./track";

/** `n` puntos hacia el norte desde `lat0`, cada ~111 m, con la altitud `ele`. */
const coords = (lat0: number, n: number, ele: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => `-3.700000,${(lat0 + i * 0.001).toFixed(6)},${ele(i)}`).join(" ");

const placemark = (nombre: string, c: string) => `<Placemark><name>${nombre}</name><LineString><coordinates>${c}</coordinates></LineString></Placemark>`;
const kml = (...p: string[]) => `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${p.join("")}</Document></kml>`;

describe("leer el track", () => {
  it("el formato por la extensión", () => {
    expect(["a.GPX", "b.kml", "c.kmz", "d.tcx", "e.fit"].map(formatoDelFichero)).toEqual(["gpx", "kml", "kmz", "tcx", null]);
  });

  it("GPX con el lector de Mis rutas", () => {
    const gpx = `<gpx><trk><name>Run</name><trkseg>${Array.from({ length: 5 }, (_, i) => `<trkpt lat="${40 + i * 0.001}" lon="-3.7"><ele>${600 + i}</ele></trkpt>`).join("")}</trkseg></trk></gpx>`;
    const r = leerTrack(gpx, "gpx");
    expect(r.ok && r.lineas[0]!.puntos.map((p) => p.ele)).toEqual([600, 601, 602, 603, 604]);
  });

  it("KML: una línea por Placemark, con su nombre (un My Maps con bici, carrera y boyas)", () => {
    const r = leerTrack(kml(placemark("BIKE - FULL &amp; HALF", coords(40, 50, (i) => i)), placemark("RUN 4 LAPS", coords(41, 20, (i) => i)), "<Placemark><name>Boya</name><Point><coordinates>-3.7,40,0</coordinates></Point></Placemark>"), "kml");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lineas.map((l) => l.nombre)).toEqual(["BIKE - FULL & HALF", "RUN 4 LAPS"]);
    expect(lineaDelTramo(r.lineas, "bici")!.nombre).toBe("BIKE - FULL & HALF");
    expect(lineaDelTramo(r.lineas, "carrera")!.nombre).toBe("RUN 4 LAPS");
  });

  it("las cotas a 0 de My Maps no son altitud: `ele` null (irá al DEM)", () => {
    const r = leerTrack(kml(placemark("Recorrido", coords(40, 10, () => 0))), "kml");
    expect(r.ok && r.lineas[0]!.puntos.every((p) => p.ele === null)).toBe(true);
    expect(sinCotasFalsas([{ lat: 1, lon: 1, ele: 5 }, { lat: 1, lon: 2, ele: 9 }]).map((p) => p.ele)).toEqual([5, 9]);
  });

  it("gx:Track y TCX", () => {
    const gx = kml(`<Placemark><name>Lauf</name><gx:Track><gx:coord>-3.7 40 10</gx:coord><gx:coord>-3.7 40.001 12</gx:coord></gx:Track></Placemark>`);
    expect(leerTrack(gx, "kml").ok).toBe(true);
    const tcx = `<TrainingCenterDatabase><Trackpoint><Position><LatitudeDegrees>40</LatitudeDegrees><LongitudeDegrees>-3.7</LongitudeDegrees></Position><AltitudeMeters>10</AltitudeMeters></Trackpoint><Trackpoint><Position><LatitudeDegrees>40.001</LatitudeDegrees><LongitudeDegrees>-3.7</LongitudeDegrees></Position><AltitudeMeters>14</AltitudeMeters></Trackpoint></TrainingCenterDatabase>`;
    const t = leerTrack(tcx, "tcx");
    expect(t.ok && t.lineas[0]!.puntos.map((p) => p.ele)).toEqual([10, 14]);
    expect(leerTrack("<html/>", "kml").ok).toBe(false);
  });

  it("el tramo por el nombre de la línea, en varios idiomas; sin decirlo, ninguno", () => {
    expect(["Radstrecke", "Bike course", "Ciclismo", "Laufstrecke", "Run", "Cursa 21K", "Swim", "Rundkurs", "Recorrido"].map(tramoDelNombre)).toEqual([
      "bici",
      "bici",
      "bici",
      "carrera",
      "carrera",
      "carrera",
      "natacion",
      null,
      null,
    ]);
  });

  it("entre varias, la que mide lo que tiene que medir; si ninguna, la más larga", () => {
    const larga = { nombre: "Recorrido 21K", puntos: leerKmlUna(coords(40, 190, () => 1)) };
    const corta = { nombre: "Recorrido 8K", puntos: leerKmlUna(coords(41, 73, () => 1)) };
    expect(lineaDelTramo([corta, larga], "carrera", (m) => Math.abs(m / 8000 - 1) < 0.1)!.nombre).toBe("Recorrido 8K");
    expect(lineaDelTramo([corta, larga], "carrera")!.nombre).toBe("Recorrido 21K");
  });

  it("un KML cortado por kilómetros (Zaragoza) se une por su número, sin repetidos y en orden", () => {
    // 12 trozos de ~1 km seguidos, en desorden, algunos dados la vuelta y uno repetido.
    const trozo = (k: number) => ({ nombre: `Km ${k + 1}`, puntos: leerKmlUna(coords(40 + k * 0.009, 10, () => 0)) });
    const trozos = Array.from({ length: 12 }, (_, k) => trozo(k));
    trozos[3] = { ...trozos[3]!, puntos: [...trozos[3]!.puntos].reverse() };
    const desordenados = [...trozos.slice(6), ...trozos.slice(0, 6), trozo(2)];
    const l = lineaPorKilometros(desordenados)!;
    expect(l.nombre).toMatch(/12 trozos/);
    expect(largoDeLaLinea(l.puntos) / 1000).toBeCloseTo(11.9, 0);
    expect(lineaDelTramo(desordenados, "carrera", (m) => Math.abs(m / 12_000 - 1) < 0.1)!.nombre).toMatch(/por kilómetros/);
    expect(lineaPorKilometros(trozos.slice(0, 5))).toBeNull();
  });

  it("encadenar da la vuelta a lo que empalma al revés y cuenta los huecos", () => {
    const a = [
      { lat: 0, lon: 0, ele: null },
      { lat: 0, lon: 0.01, ele: null },
    ];
    const b = [
      { lat: 0, lon: 0.02, ele: null },
      { lat: 0, lon: 0.01, ele: null },
    ];
    const lejos = [
      { lat: 1, lon: 0, ele: null },
      { lat: 1, lon: 0.01, ele: null },
    ];
    const e = encadenar([a, b, lejos])!;
    expect(e.puntos.slice(0, 3).map((p) => p.lon)).toEqual([0, 0.01, 0.02]);
    expect(e.huecos).toBe(1);
  });
});

/** Los puntos de un KML de una línea. */
function leerKmlUna(c: string) {
  const r = leerTrack(kml(placemark("x", c)), "kml");
  if (!r.ok) throw new Error(r.error);
  return r.lineas[0]!.puntos;
}

describe("KMZ", () => {
  /** Un ZIP mínimo con un fichero (deflate), como el de Google Earth. */
  function zip(nombre: string, texto: string): Uint8Array {
    const datos = deflateRawSync(Buffer.from(texto, "utf8"));
    const n = Buffer.from(nombre, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(datos.length, 18);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(datos.length, 20);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(0, 42);
    const inicioCentral = local.length + n.length + datos.length;
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(0x06054b50, 0);
    fin.writeUInt16LE(1, 10);
    fin.writeUInt32LE(central.length + n.length, 12);
    fin.writeUInt32LE(inicioCentral, 16);
    return Buffer.concat([local, n, datos, central, n, fin]);
  }

  it("saca el .kml de dentro", () => {
    const k = kml(placemark("Bike", coords(29, 5, () => 0)));
    expect(kmlDelKmz(zip("doc.kml", k))).toBe(k);
    expect(() => kmlDelKmz(zip("leeme.txt", "hola"))).toThrow(/ningún .kml/);
    expect(() => kmlDelKmz(new Uint8Array(40))).toThrow(/No es un KMZ/);
  });
});
