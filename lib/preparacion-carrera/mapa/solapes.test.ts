import { describe, expect, it } from "vitest";

import MUESTRAS from "./planos-de-muestra.json";
import { COLORES_DE_POSITRON, encuadre, mapaBaseDe } from "./base";
import { lineasDelMapaDe, MEDIA_LINEA, muestrasDeLaLinea, planoParaPintar, planosDeLaCarrera, solapesDelPlano, type CajaDeEtiqueta, type EntradaDeLosMapas, type PlanoParaPintar } from "./plano";
import type { LatLon } from "./trazado";

/*
 * NINGÚN SOLAPE EN EL MAPA DEL RECORRIDO (QA 30-nov, el dueño: «revisa que no se
 * sobreescriba nada en el mapa»). Con los datos reales del catálogo (Valencia 2026 y
 * Mallorca 2027, volcados con solo SELECT a `planos-de-muestra.json`): ni etiquetas, ni
 * sitios numerados, ni hitos, ni nombres de la base se pisan entre sí, ni a los puestos,
 * ni a la línea. El lienzo es el mismo en el móvil y en A4 (el SVG solo se escala), así
 * que un plano sin solapes lo es en los dos formatos.
 */

type Muestra = { mapaBase: unknown; extra: unknown; salida: EntradaDeLosMapas["salida"]; meta: EntradaDeLosMapas["meta"]; puestos: EntradaDeLosMapas["puestos"]; lugares: EntradaDeLosMapas["lugares"]; triatlon: boolean };

function planos(clave: keyof typeof MUESTRAS): Array<{ plano: PlanoParaPintar; linea: Array<[number, number]> | null }> {
  const m = MUESTRAS[clave] as unknown as Muestra;
  const lineas = lineasDelMapaDe(m.extra);
  const base = mapaBaseDe(m.mapaBase);
  // Las distancias OFICIALES, como en la guía (los hitos y los puestos se sitúan con ellas).
  const distancias = m.triatlon ? { bici: 90, carrera: 21.1 } : { carrera: 42.195 };
  const fuera = planosDeLaCarrera({ mapaBase: base, lineas, triatlon: m.triatlon, salida: m.salida, meta: m.meta, distancias, puestos: m.puestos, lugares: m.lugares });
  return fuera.map((plano) => {
    // La línea en el lienzo, a partir del trazo SVG que pinta el plano.
    const linea = plano.linea ? [...plano.linea.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((x) => [Number(x[1]), Number(x[2])] as [number, number]) : null;
    return { plano, linea };
  });
}

describe("el mapa del recorrido, sin solapes (datos reales)", () => {
  for (const clave of ["maraton-valencia", "im703-mallorca"] as const) {
    it(`${clave}: nada se pisa (móvil y A4: el mismo lienzo)`, () => {
      const ps = planos(clave);
      expect(ps.length).toBeGreaterThan(0);
      for (const { plano, linea } of ps) expect(solapesDelPlano(plano, linea), `${clave} · ${plano.clave}`).toEqual([]);
    });
  }

  it("Valencia: la salida y la meta llevan su etiqueta entera; los sitios cercanos solo si caben", () => {
    const [{ plano }] = planos("maraton-valencia");
    expect(plano!.extremos.map((e) => e.etiqueta)).toEqual(["SALIDA", "META"]);
    const m = MUESTRAS["maraton-valencia"] as unknown as Muestra;
    expect(plano!.lugares.length).toBeLessThanOrEqual(m.lugares.filter((l) => ["supermercado", "farmacia", "urgencias"].includes(l.tipo)).length);
  });

  it("el comprobador encuentra un solape cuando lo hay", () => {
    const [{ plano, linea }] = planos("maraton-valencia");
    const e = plano!.extremos[0]!;
    const malo: PlanoParaPintar = { ...plano!, extremos: [e, { ...plano!.extremos[1]!, caja: { ...e.caja } }] };
    expect(solapesDelPlano(malo, linea).some((x) => x.includes("pisa etiqueta"))).toBe(true);
  });
});

/*
 * LAS ETIQUETAS NUNCA TAPAN EL RECORRIDO (rediseño 2-dic, el dueño: «META y SALIDA tapan
 * medio mapa»): ninguna caja de SALIDA, META, T1/T2 ni de un sitio de la logística pisa la
 * línea con su halo; la raya que la une a su punto sí puede cruzarla.
 */
const pisaLaLinea = (c: CajaDeEtiqueta, linea: ReadonlyArray<readonly [number, number]>) =>
  muestrasDeLaLinea(linea).some(([x, y]) => x > c.x - (MEDIA_LINEA - 3) && x < c.x + c.ancho + (MEDIA_LINEA - 3) && y > c.y - (MEDIA_LINEA - 3) && y < c.y + c.alto + (MEDIA_LINEA - 3));

describe("las etiquetas no tapan la línea del recorrido", () => {
  for (const clave of ["maraton-valencia", "im703-mallorca"] as const) {
    it(`${clave}: ninguna etiqueta encima de la línea`, () => {
      for (const { plano, linea } of planos(clave)) {
        if (!linea) continue;
        for (const e of [...plano.extremos, ...plano.sitios]) expect(pisaLaLinea(e.caja, linea), `${clave} · ${plano.clave} · ${e.etiqueta}`).toBe(false);
      }
    });
  }

  it("una salida metida entre idas y vueltas de la línea: la etiqueta busca el hueco libre", () => {
    // Un zigzag apretado alrededor de la salida: arriba, abajo, a la derecha y a la izquierda pasa la línea.
    const zigzag: LatLon[] = [];
    for (let i = 0; i < 9; i++) {
      const lon = 3 + i * 0.0012;
      zigzag.push([39, lon], [39.006, lon], [39.006, lon + 0.0006], [39, lon + 0.0006]);
    }
    const base = { ...encuadre(zigzag, { ladoMinimoM: 1500 })!, zoom: 14, capas: { agua: "", verde: "", rios: "", tren: "", vias: { principal: "", secundaria: "", local: "" } }, nombres: [], colores: COLORES_DE_POSITRON };
    const plano = planoParaPintar({
      clave: "carrera",
      base,
      trazado: zigzag,
      distancia_km: 12,
      vueltas: 1,
      triatlon: false,
      salida: { lat: 39.003, lon: 3.0048, lugar: "Plaza del zigzag" },
      meta: { lat: 39.003, lon: 3.0072, lugar: "Paseo del zigzag" },
      puestos: [],
      lugares: [],
      trazado_de_osm: false,
    });
    const linea = [...plano.linea!.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((x) => [Number(x[1]), Number(x[2])] as [number, number]);
    expect(plano.extremos.length).toBeGreaterThan(0);
    for (const e of plano.extremos) expect(pisaLaLinea(e.caja, linea), e.etiqueta).toBe(false);
    // El nombre entero, para la leyenda (en el mapa solo la palabra).
    expect(plano.extremos.map((e) => e.nombre)).toContain("Paseo del zigzag");
  });
});
