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

/*
 * EL MAPA DE «MI HOTEL», CON LOS SITIOS DE LA LOGÍSTICA (QA 4-dic: «las etiquetas se pisan entre
 * sí»): la consigna, los cajones y dos puntos de encuentro alrededor de la salida y la meta de
 * Valencia, en 20 sitios distintos. Ninguna etiqueta pisa otra etiqueta ni el punto de otro sitio
 * (antes, 1 de cada 3: la META encima de un ENCUENTRO o de los CAJONES).
 */
describe("el mapa del hotel con los sitios de la logística: ninguna etiqueta pisa otra", () => {
  it("Valencia, 20 repartos de los sitios alrededor de la salida y la meta", { timeout: 60_000 }, async () => {
    const { planosParaElHotel } = await import("../hotel/mapa-del-hotel");
    const m = MUESTRAS["maraton-valencia"] as unknown as Muestra & { extra: unknown };
    const [s, me] = [m.salida!, m.meta!];
    const malos: string[] = [];
    for (let i = 0; i < 20; i++) {
      const r = (k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1) * 0.004;
      const logistica = {
        salida: s,
        meta: me,
        consigna: { lat: s.lat + r(1), lon: s.lon + r(2), lugar: "Consigna" },
        cajones: { lat: s.lat + r(3), lon: s.lon + r(4), lugar: "Cajones" },
        encuentro: { puntos: [{ nombre: "A", lat: me.lat + r(5), lon: me.lon + r(6), lugar: "A" }, { nombre: "B", lat: me.lat + r(7), lon: me.lon + r(8), lugar: "B" }] },
      };
      for (const pl of planosParaElHotel({ extra: m.extra, mapaBase: mapaBaseDe(m.mapaBase), triatlon: false, logistica })) {
        const linea = pl.linea ? [...pl.linea.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((x) => [Number(x[1]), Number(x[2])] as [number, number]) : null;
        malos.push(...solapesDelPlano(pl, linea).filter((x) => / pisa (etiqueta|punto de) /.test(x)).map((x) => `${i}: ${x}`));
      }
    }
    expect(malos).toEqual([]);
  });
});

/*
 * LOS TRAMOS DEL PLAN DE RITMO EN EL MAPA (encargo del dueño, 4-dic): la línea partida en los
 * mismos km que la gráfica, una raya en cada corte y una etiqueta por tramo que no pisa otra
 * etiqueta, ni un punto, ni un hito (el mismo `cajaDe` que la salida y la meta).
 */
describe("capaDelRitmo: los tramos del ritmo encima de la línea", () => {
  it("Valencia con doce tramos: un trozo y una etiqueta por tramo, un corte entre cada dos; nada se pisa", async () => {
    const { capaDelRitmo } = await import("./plano");
    const [{ plano }] = planos("maraton-valencia");
    const cortes = [0, 3.5, 8.2, 11.4, 14.6, 21.7, 25.3, 27.9, 30.3, 33.8, 36, 37.8, 42.195];
    const tramos = cortes.slice(1).map((h, i) => ({ desde_km: cortes[i]!, hasta_km: h, tipo: (["llano", "subida", "bajada"] as const)[i % 3]!, etiqueta: `${i % 2 ? "+" : "−"}${i} % ↓1${i}` }));
    const capa = capaDelRitmo(plano!, tramos)!;
    expect(capa.trozos).toHaveLength(tramos.length);
    expect(capa.etiquetas).toHaveLength(tramos.length);
    expect(capa.cortes.map((c) => c.km)).toEqual(cortes.slice(1, -1));
    // Ninguna etiqueta de tramo pisa otra, ni una etiqueta del plano, ni el punto de la salida o la meta, ni un hito.
    const cajas = capa.etiquetas.map((e) => e.caja);
    const toca = (a: CajaDeEtiqueta, b: CajaDeEtiqueta) => a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;
    for (let i = 0; i < cajas.length; i++) for (let j = i + 1; j < cajas.length; j++) expect(toca(cajas[i]!, cajas[j]!), `${i} y ${j}`).toBe(false);
    const ya = [...plano!.extremos.map((e) => e.caja), ...plano!.extremos.map((e) => ({ x: e.x - 12, y: e.y - 12, ancho: 24, alto: 24 })), ...plano!.hitos.map((h) => h.caja)];
    for (const c of cajas) for (const o of ya) expect(toca(c, o)).toBe(false);
    // Con varias vueltas, no (los tramos se superpondrían): el mapa sale como siempre.
    expect(capaDelRitmo({ ...plano!, vueltas: 2 }, tramos)).toBeNull();
  }, 30_000); // colocar 12 etiquetas en 4 tamaños tarda; con la suite entera en paralelo pasaba de 5 s

  it("una etiqueta de tramo nunca queda bajo un nombre de barrio: el barrio cede (se oculta), la etiqueta no se aparta", async () => {
    const { capaDelRitmo, cajaDelNombre } = await import("./plano");
    const [{ plano }] = planos("maraton-valencia");
    const cortes = [0, 5, 11, 17, 23, 29, 35, 42.195];
    const tramos = cortes.slice(1).map((h, i) => ({ desde_km: cortes[i]!, hasta_km: h, tipo: "llano" as const, etiqueta: `${i % 2 ? "+" : "−"}${i} % ↓1${i}` }));
    const antes = capaDelRitmo(plano!, tramos)!;
    // Un barrio justo donde va una etiqueta (como NERVIÓN y TRIANA en Sevilla).
    const e = antes.etiquetas[0]!.caja;
    const barrio = { x: e.x + e.ancho / 2, y: e.y + e.alto / 2 + 6, texto: "BARRIO", rango: 3 as const };
    const capa = capaDelRitmo({ ...plano!, base: { ...plano!.base, nombres: [...plano!.base.nombres, barrio] } }, tramos)!;
    const toca = (a: CajaDeEtiqueta, b: CajaDeEtiqueta) => a.x < b.x + b.ancho && b.x < a.x + a.ancho && a.y < b.y + b.alto && b.y < a.y + a.alto;
    for (const n of capa.nombres) for (const et of capa.etiquetas) expect(toca(cajaDelNombre(n), et.caja), `${n.texto} bajo una etiqueta`).toBe(false);
    // La etiqueta sigue junto a su tramo: el barrio no la ha apartado; el que cede es él.
    expect(capa.etiquetas[0]!.caja).toEqual(e);
    expect(capa.nombres).not.toContainEqual(barrio);
    expect(capa.letra).toBeGreaterThanOrEqual(22);
  }, 30_000); // como el de arriba: dos capas de doce etiquetas; con la suite entera en paralelo pasa de 5 s
});
