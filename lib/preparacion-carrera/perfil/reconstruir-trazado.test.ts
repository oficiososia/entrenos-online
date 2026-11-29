import { describe, expect, it } from "vitest";

import { metrosEntre, type LatLon } from "../mapa/trazado";

import { casaLaCalle, consultaDeLasCalles, descripcionDesdeJson, grafoDeOverpass, palabrasDeLaCalle, reconstruirTrazado, type DescripcionDelRecorrido } from "./reconstruir-trazado";

/** Una «L»: el Carrer Gran hacia el este (20 tramos) y la Avinguda del Nord hacia el norte (20 tramos), más una calle de al lado. */
function respuesta() {
  const nodos: Array<{ type: "node"; id: number; lat: number; lon: number }> = [];
  const gran: number[] = [];
  const nord: number[] = [];
  const paralela: number[] = [];
  for (let i = 0; i <= 20; i++) {
    nodos.push({ type: "node", id: 100 + i, lat: 39, lon: 3 + i * 0.001 });
    gran.push(100 + i);
  }
  for (let i = 0; i <= 20; i++) {
    const id = i === 0 ? 120 : 200 + i;
    if (i > 0) nodos.push({ type: "node", id, lat: 39 + i * 0.001, lon: 3.02 });
    nord.push(id);
  }
  for (let i = 0; i <= 10; i++) {
    nodos.push({ type: "node", id: 300 + i, lat: 39.002, lon: 3 + i * 0.001 });
    paralela.push(300 + i);
  }
  return {
    elements: [
      ...nodos,
      { type: "way", id: 1, nodes: gran, tags: { highway: "primary", name: "Carrer Gran", "name:es": "Calle Grande" } },
      { type: "way", id: 2, nodes: nord, tags: { highway: "secondary", name: "Avinguda del Nord" } },
      { type: "way", id: 3, nodes: paralela, tags: { highway: "residential", name: "Carrer de la Reina Violant" } },
    ],
  };
}

const largoDeLaL = () => {
  let m = 0;
  for (let i = 1; i <= 20; i++) m += metrosEntre([39, 3 + (i - 1) * 0.001], [39, 3 + i * 0.001]);
  for (let i = 1; i <= 20; i++) m += metrosEntre([39 + (i - 1) * 0.001, 3.02], [39 + i * 0.001, 3.02]);
  return m;
};

const descripcion = (o: Partial<DescripcionDelRecorrido> = {}): DescripcionDelRecorrido => {
  const total = largoDeLaL() / 1000;
  return {
    fuente_url: "https://ejemplo.org/tiempos-de-paso.pdf",
    cita: "tabla oficial",
    distancia_km: total,
    puntos: [
      { km: 0, calle: "Calle Grande", en: "salida" },
      { km: 1, calle: "Calle Grande" },
      { km: 2.5, calle: "Avenida Norte", osm: ["Avinguda del Nord"] },
      { km: total, calle: null, en: "meta" },
    ],
    ...o,
  };
};

const SALIDA: LatLon = [39, 3];
const META: LatLon = [39.02, 3.02];

describe("el nombre de la calle", () => {
  it("las palabras que la distinguen, sin tipo de vía, artículos ni tildes", () => {
    expect(palabrasDeLaCalle("Avinguda dels Tarongers")).toEqual(["tarongers"]);
    expect(palabrasDeLaCalle("Carrer d'Eugènia Viñes")).toEqual(["eugenia", "vines"]);
  });

  it("casa en castellano o en valenciano; con dos palabras admite una de más; con una, exacta", () => {
    expect(casaLaCalle("Avenida Tarongers", [], ["Avinguda dels Tarongers"])).toBe(true);
    expect(casaLaCalle("Avenida Blasco Ibáñez", [], ["Avinguda de Vicent Blasco Ibáñez"])).toBe(true);
    expect(casaLaCalle("Calle de la Reina", [], ["Carrer de la Reina Violant"])).toBe(false);
    expect(casaLaCalle("Avenida Tarongers", [], ["Carrer d'Albalat dels Tarongers"])).toBe(false);
    expect(casaLaCalle("Avenida del Puerto", ["Avinguda del Port"], ["Avinguda del Port"])).toBe(true);
  });
});

describe("la descripción oficial", () => {
  it("valida la fuente (https, nunca Strava, Wikiloc, Garmin ni Google Maps) y el orden de los km", () => {
    expect(descripcionDesdeJson(descripcion()).error).toBeNull();
    expect(descripcionDesdeJson({ ...descripcion(), fuente_url: "https://www.strava.com/routes/1" }).error).toBe("fuente prohibida");
    expect(descripcionDesdeJson({ ...descripcion(), fuente_url: "https://maps.app.goo.gl/abc" }).error).toBe("fuente prohibida");
    expect(descripcionDesdeJson({ ...descripcion(), puntos: [{ km: 2, calle: "A" }, { km: 1, calle: "B" }] }).error).toMatch(/orden/);
    expect(descripcionDesdeJson({ ...descripcion(), puntos: [{ km: 0, calle: null }, { km: 1, calle: "B" }] }).error).toMatch(/sin calle/);
  });

  it("la consulta pide las vías de la caja (sin autopistas ni obras) y sus nodos", () => {
    const q = consultaDeLasCalles(39.47, -0.37, 5000);
    expect(q).toContain('way["highway"]["highway"!~"^(');
    expect(q).toContain("motorway");
    expect(q).toContain("node(w.v);");
    expect(() => consultaDeLasCalles(99, 0)).toThrow();
  });
});

describe("reconstruirTrazado", () => {
  const g = grafoDeOverpass(respuesta());

  it("rehace la línea por las calles de la tabla, de la salida a la meta, midiendo lo oficial", () => {
    const r = reconstruirTrazado({ grafo: g, descripcion: descripcion(), salida: SALIDA, meta: META });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.distancia_m).toBeCloseTo(largoDeLaL(), 0);
    expect(r.salida_m).toBe(0);
    expect(r.meta_m).toBe(0);
    expect(r.puntos[0]).toEqual(SALIDA);
    expect(r.puntos.at(-1)).toEqual(META);
    // Nunca pisa la calle de al lado.
    expect(r.puntos.some(([la, lo]) => la === 39.002 && lo < 3.02)).toBe(false);
    expect(r.residuos).toHaveLength(3);
  });

  it("NO se publica si un km no encuentra su calle", () => {
    const d = descripcion();
    d.puntos[1] = { km: 1, calle: "Calle Inexistente" };
    const r = reconstruirTrazado({ grafo: g, descripcion: d, salida: SALIDA, meta: META });
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.motivo).toContain("Calle Inexistente");
  });

  it("NO se publica si no mide la distancia oficial ±2 %", () => {
    const d = descripcion();
    const r = reconstruirTrazado({ grafo: g, descripcion: { ...d, distancia_km: d.distancia_km * 1.1, puntos: d.puntos.map((p, i) => (i === 3 ? { ...p, km: d.distancia_km * 1.1 } : p)) }, salida: SALIDA, meta: META });
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.motivo).toMatch(/±2 %/);
  });

  it("NO se publica si la salida o la meta de la logística no están en la línea (o no hay logística)", () => {
    expect(reconstruirTrazado({ grafo: g, descripcion: descripcion(), salida: [39.1, 3.1], meta: META })).toMatchObject({ ok: false });
    expect(reconstruirTrazado({ grafo: g, descripcion: descripcion(), salida: null, meta: META })).toMatchObject({ ok: false });
  });
});
