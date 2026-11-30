import { describe, expect, it } from "vitest";

import MUESTRAS from "./planos-de-muestra.json";
import { mapaBaseDe } from "./base";
import { lineasDelMapaDe, planosDeLaCarrera, solapesDelPlano, type EntradaDeLosMapas, type PlanoParaPintar } from "./plano";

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
