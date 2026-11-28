import { describe, expect, it } from "vitest";

import { leerGpx } from "./gpx";

const track = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Metadatos</name></metadata>
  <trk><name><![CDATA[Vuelta a la Casa de Campo]]></name>
    <trkseg>
      <trkpt lat="40.4168" lon="-3.7038"><ele>650.5</ele><time>2026-11-01T08:00:00Z</time></trkpt>
      <trkpt lon='-3.7000' lat='40.4200'><ele>655</ele></trkpt>
      <trkpt lat="40.4250" lon="-3.6950"/>
      <trkpt lat="0" lon="0"><ele>1</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

describe("leerGpx", () => {
  it("lee los puntos del track con su altitud, en cualquier orden de atributos", () => {
    const r = leerGpx(track);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ruta.nombre).toBe("Vuelta a la Casa de Campo");
    expect(r.ruta.puntos).toEqual([
      { lat: 40.4168, lon: -3.7038, ele: 650.5 },
      { lat: 40.42, lon: -3.7, ele: 655 },
      { lat: 40.425, lon: -3.695, ele: null },
    ]);
  });

  it("sin track, lee los puntos de la ruta (rtept) y el nombre con entidades", () => {
    const r = leerGpx(`<gpx><rte><name>Ida &amp; vuelta</name>
      <rtept lat="41.0" lon="2.0"></rtept><rtept lat="41.1" lon="2.1"></rtept></rte></gpx>`);
    expect(r).toEqual({
      ok: true,
      ruta: { nombre: "Ida & vuelta", puntos: [{ lat: 41, lon: 2, ele: null }, { lat: 41.1, lon: 2.1, ele: null }] },
      sinUsar: 0,
    });
  });

  it("dice por qué no vale: no es un GPX o no trae ruta", () => {
    expect(leerGpx("hola")).toEqual({ ok: false, error: "No es un GPX" });
    expect(leerGpx(`<gpx><wpt lat="1" lon="1"/></gpx>`)).toEqual({ ok: false, error: "El GPX no trae una ruta" });
  });

  const pt = (lat: number, lon: number) => `<trkpt lat="${lat}" lon="${lon}"><ele>600</ele></trkpt>`;

  it("une los segmentos de un track (una pausa) y los tracks que siguen donde acabó el anterior", () => {
    const r = leerGpx(`<gpx>
      <trk><name>Etapa 1</name>
        <trkseg>${pt(40, -3)}${pt(40.01, -3)}</trkseg>
        <trkseg>${pt(40.02, -3)}${pt(40.03, -3)}</trkseg>
      </trk>
      <trk><name>Etapa 2</name><trkseg>${pt(40.0305, -3)}${pt(40.04, -3)}</trkseg></trk>
    </gpx>`);
    expect(r.ok && r.ruta.puntos.map((p) => p.lat)).toEqual([40, 40.01, 40.02, 40.03, 40.0305, 40.04]);
    expect(r.ok && r.ruta.nombre).toBe("Etapa 1");
    expect(r.ok && r.sinUsar).toBe(0);
  });

  it("un track que empieza lejos es otra ruta: no se usa y se cuenta", () => {
    const r = leerGpx(`<gpx>
      <trk><name>Sábado</name><trkseg>${pt(40, -3)}${pt(40.01, -3)}</trkseg></trk>
      <trk><name>Domingo</name><trkseg>${pt(41, -3)}${pt(41.01, -3)}</trkseg></trk>
      <trk><name>Lunes</name><trkseg>${pt(41.01, -3)}${pt(41.02, -3)}</trkseg></trk>
    </gpx>`);
    expect(r.ok && r.ruta.puntos.map((p) => p.lat)).toEqual([40, 40.01]);
    expect(r.ok && r.ruta.nombre).toBe("Sábado");
    expect(r.ok && r.sinUsar).toBe(2);
  });

  it("un track sin puntos no cuenta como trozo", () => {
    const r = leerGpx(`<gpx><trk><name>Vacío</name><trkseg></trkseg></trk>
      <trk><name>Buena</name><trkseg>${pt(40, -3)}${pt(40.01, -3)}</trkseg></trk></gpx>`);
    expect(r.ok && r.ruta.nombre).toBe("Buena");
    expect(r.ok && r.sinUsar).toBe(0);
  });
});
