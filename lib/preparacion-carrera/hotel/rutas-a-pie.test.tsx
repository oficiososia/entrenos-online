// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { LogisticaDelInforme, hayLogisticaQuePintar } from "@/components/preparacion-carrera/logistica-del-informe";

import { troteDelCalentamiento } from "../calentamiento";
import type { Logistica } from "../logistica";
import { PARAMETROS_POR_DEFECTO, parametrosCon, type RitmoDeCarrera } from "../reglas";
import { calculadorDelHotel, datosDelHotelReaprovechados } from "./calcular";
import { filasDeLasTiendas, filasDeLosTrayectos, fraseDelTrote, hotelDelInforme, minutosAndando, TOPE_A_PIE_M, type HotelDelInforme } from "./hotel-del-informe";
import { cajaDelHotel, consultaDelHotel, destinosDeLaCarrera, mismosDestinos, rutasDesdeElHotel } from "./rutas-a-pie";

/*
 * Una ciudad de mentira: una cuadrícula de calles cada 0,001° (≈111 m de norte a
 * sur, ≈86 m de este a oeste a 39°), de 39,450 a 39,470 y de -0,370 a -0,340, sin
 * diagonales: por calles se anda en «L», más que en línea recta.
 */
const LAT0 = 39.45;
const LON0 = -0.37;
const N = 21;
const M = 31;
function ciudad(extra: Array<Record<string, unknown>> = []) {
  const elementos: Array<Record<string, unknown>> = [];
  const id = (i: number, j: number) => 1 + i * 100 + j;
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) elementos.push({ type: "node", id: id(i, j), lat: LAT0 + i * 0.001, lon: LON0 + j * 0.001 });
  let w = 100_000;
  for (let i = 0; i < N; i++) elementos.push({ type: "way", id: w++, nodes: Array.from({ length: M }, (_, j) => id(i, j)), tags: { highway: "residential", name: `Calle ${i}` } });
  for (let j = 0; j < M; j++) elementos.push({ type: "way", id: w++, nodes: Array.from({ length: N }, (_, i) => id(i, j)), tags: { highway: "residential", name: `Avenida ${j}` } });
  return { osm3s: { timestamp_osm_base: "2026-12-01T10:00:00Z" }, elements: [...elementos, ...extra] };
}
const tienda = (id: number, lat: number, lon: number, tags: Record<string, string>) => ({ type: "node", id, lat, lon, tags });

const HOTEL = { lat: 39.452, lon: -0.368 };
const LOGISTICA = {
  salida: { lugar: "Salida", lat: 39.466, lon: -0.345 },
  meta: { lugar: "Meta", lat: 39.4662, lon: -0.3452 }, // a ~25 m: el mismo sitio
  consigna: { lugar: "Carpas", lat: 39.464, lon: -0.35, url: "https://x.es", abre: null, hasta: null, cierre: null },
} as unknown as Logistica;
const TIENDAS = [
  tienda(9001, 39.4525, -0.3675, { shop: "supermarket", name: "Mercadona", opening_hours: "Mo-Sa 09:00-21:30" }),
  tienda(9002, 39.455, -0.364, { shop: "supermarket", name: "Consum" }),
  tienda(9003, 39.4521, -0.3685, { amenity: "pharmacy" }),
  tienda(9004, 39.47, -0.34, { shop: "supermarket", name: "Lejos" }), // fuera del radio
];

describe("los destinos y la caja", () => {
  it("salida, consigna y meta con coordenadas; la caja se agranda a la rejilla", () => {
    const d = destinosDeLaCarrera(LOGISTICA);
    expect(d.map((x) => x.destino)).toEqual(["salida", "consigna", "meta"]);
    expect(destinosDeLaCarrera({ salida: { lugar: "x", lat: null, lon: null } } as unknown as Logistica)).toEqual([]);
    const c = cajaDelHotel(HOTEL, d);
    expect(c.conLaCarrera).toBe(true);
    for (const x of [c.sur, c.oeste, c.norte, c.este]) expect(Math.round(x * 100)).toBeCloseTo(x * 100, 6);
    expect(c.sur).toBeLessThanOrEqual(HOTEL.lat - 0.01);
    expect(c.norte).toBeGreaterThanOrEqual(39.466);
    const q = consultaDelHotel(c);
    expect(q).toContain("shop=supermarket");
    expect(q).toContain("amenity=pharmacy");
    expect(q).toContain('["foot"!~"^(no|private)$"]');
    // A Overpass no le llega el punto del hotel.
    expect(q).not.toContain("39.452");
    expect(q).not.toContain("-0.368");
  });

  it("si la salida queda lejos, solo la zona del hotel", () => {
    const lejos = cajaDelHotel({ lat: 39.6, lon: -0.368 }, destinosDeLaCarrera(LOGISTICA));
    expect(lejos.conLaCarrera).toBe(false);
    expect(lejos.sur).toBeGreaterThan(39.5);
  });
});

describe("las rutas por calles", () => {
  const datos = rutasDesdeElHotel(ciudad(TIENDAS), HOTEL, destinosDeLaCarrera(LOGISTICA), { hoy: "2026-12-01", datosOsm: "2026-12-01T10:00:00Z", conLaCarrera: true });

  it("junta la salida y la meta (mismo sitio) y mide por calles: más que en línea recta, como una L", () => {
    expect(datos.trayectos.map((t) => t.destinos)).toEqual([["salida", "meta"], ["consigna"]]);
    const s = datos.trayectos[0]!;
    expect(s.calles_m).not.toBeNull();
    expect(s.calles_m!).toBeGreaterThan(s.linea_m);
    // La L de la cuadrícula: 14 calles al norte (≈1.557 m) y 23 al este (≈1.972 m).
    expect(s.calles_m!).toBeGreaterThan(3_400);
    expect(s.calles_m!).toBeLessThan(3_650);
  });

  it("las tiendas del radio, andando; la farmacia sin nombre lleva el genérico; la lejana no", () => {
    expect(datos.tiendas.map((t) => t.nombre).sort()).toEqual(["Consum", "Farmacia", "Mercadona"]);
    const merca = datos.tiendas.find((t) => t.nombre === "Mercadona")!;
    expect(merca.horario).toBe("Mo-Sa 09:00-21:30");
    expect(merca.osm).toBe("node/9001");
    expect(merca.calles_m).not.toBeNull();
    expect(datos.calculado).toBe("2026-12-01");
  });

  it("si lo más cercano al destino es una isla (un pantalán sin unir), entra por la calle siguiente", () => {
    // La salida en mitad de una manzana (a ~45 m de las esquinas) y, encima, un pantalán suelto.
    const salida = [{ destino: "salida" as const, lat: 39.4655, lon: -0.3455 }];
    const isla = [
      { type: "node", id: 8001, lat: 39.46551, lon: -0.34551 },
      { type: "node", id: 8002, lat: 39.46552, lon: -0.34552 },
      { type: "way", id: 8100, nodes: [8001, 8002], tags: { highway: "footway" } },
    ];
    const o = { hoy: "2026-12-01", datosOsm: null, conLaCarrera: true };
    const sinIsla = rutasDesdeElHotel(ciudad(), HOTEL, salida, o).trayectos[0]!.calles_m;
    expect(sinIsla).not.toBeNull();
    expect(rutasDesdeElHotel(ciudad(isla), HOTEL, salida, o).trayectos[0]!.calles_m).toBe(sinIsla);
  });

  it("sin calles cerca del hotel, nada por calles (y no se inventa)", () => {
    const sinCalles = rutasDesdeElHotel({ elements: TIENDAS }, HOTEL, destinosDeLaCarrera(LOGISTICA), { hoy: "2026-12-01", datosOsm: null, conLaCarrera: true });
    expect(sinCalles.trayectos.every((t) => t.calles_m === null)).toBe(true);
    expect(sinCalles.tiendas.every((t) => t.calles_m === null)).toBe(true);
  });

  it("se reaprovecha con el mismo punto y la misma logística; si algo se mueve, no", () => {
    expect(mismosDestinos(datos, destinosDeLaCarrera(LOGISTICA))).toBe(true);
    expect(datosDelHotelReaprovechados(datos, HOTEL, { logistica: LOGISTICA })).toEqual(datos);
    expect(datosDelHotelReaprovechados(datos, { lat: 39.453, lon: -0.368 }, { logistica: LOGISTICA })).toBeNull();
    const movida = { ...LOGISTICA, salida: { lugar: "Salida", lat: 39.46, lon: -0.345 } } as unknown as Logistica;
    expect(datosDelHotelReaprovechados(datos, HOTEL, { logistica: movida })).toBeNull();
  });

  it("el calculador hace UNA consulta, con la zona y no el punto", async () => {
    const consultas: string[] = [];
    const calcular = calculadorDelHotel({ pregunta: async (q) => (consultas.push(q), ciudad(TIENDAS)) });
    const d = await calcular(HOTEL, { logistica: LOGISTICA }, "2026-12-01");
    expect(consultas).toHaveLength(1);
    expect(d?.datos_osm).toBe("2026-12-01T10:00:00Z");
    expect(d?.trayectos[0]?.calles_m).toBe(datos.trayectos[0]?.calles_m);
  });
});

/** Un ritmo de maratón de 3:30 (≈ 4:59 /km) con su ±. */
const RITMO: Pick<RitmoDeCarrera, "aplica" | "tiempo_s" | "tramos"> = {
  aplica: true,
  tiempo_s: { rapido: 12_390, lento: 12_810 },
  tramos: [
    { tramo: "primera_mitad", desde_km: 0, hasta_km: 21.1, s_km: { rapido: 294, lento: 304 } },
    { tramo: "segunda_mitad", desde_km: 21.1, hasta_km: 42.195, s_km: { rapido: 294, lento: 304 } },
  ],
};

describe("el trote del calentamiento (CA.trote_pct)", () => {
  it("maratón: su ritmo, 12–25 % más lento, redondeado a 5 s", () => {
    const t = troteDelCalentamiento(RITMO, PARAMETROS_POR_DEFECTO)!;
    expect(t.s_km.rapido).toBe(330); // 293,6 × 1,12
    expect(t.s_km.lento).toBe(380); // 303,6 × 1,25
    expect(t.regla).toBe("CA");
    expect(t.propuesta).toBe(true);
  });

  it("un 5K se lleva a su maratón equivalente (Riegel): el trote no sale a ritmo de 5K", () => {
    const cincoK = { aplica: true, tiempo_s: { rapido: 1200, lento: 1200 }, tramos: [{ tramo: "primera_mitad" as const, desde_km: 0, hasta_km: 5, s_km: { rapido: 240, lento: 240 } }] };
    const t = troteDelCalentamiento(cincoK, PARAMETROS_POR_DEFECTO)!;
    expect(t.s_km.rapido).toBeGreaterThan(240 * 1.12 + 20);
  });

  it("sin ritmo (sin marca ni objetivo, o triatlón), nada; el entrenador lo cambia", () => {
    expect(troteDelCalentamiento({ aplica: false, tiempo_s: null, tramos: [] }, PARAMETROS_POR_DEFECTO)).toBeNull();
    const P = parametrosCon({ CA: { trote_pct: { min: 0, max: 0 } } });
    expect(troteDelCalentamiento(RITMO, P)!.s_km).toEqual({ rapido: 295, lento: 305 });
  });
});

describe("cómo se dice", () => {
  const datos = rutasDesdeElHotel(ciudad(TIENDAS), HOTEL, destinosDeLaCarrera(LOGISTICA), { hoy: "2026-12-01", datosOsm: null, conLaCarrera: true });
  const trote = troteDelCalentamiento(RITMO, PARAMETROS_POR_DEFECTO)!;

  it("los trayectos: distancia, andando a 1,3 m/s y trotando", () => {
    const h = hotelDelInforme(datos, { s_km: trote.s_km, suave_min: { min: 5, max: 10 } });
    const [salida] = filasDeLosTrayectos(h);
    expect(salida!.que).toBe("Salida y meta");
    expect(salida!.andando).toBe(`${minutosAndando(datos.trayectos[0]!.calles_m!)} min`);
    expect(salida!.trotando).toMatch(/^\d+–\d+ min$/);
  });

  it("si trotando no cabe en su calentamiento suave: andar y trotar los últimos metros", () => {
    const h = hotelDelInforme(datos, { s_km: trote.s_km, suave_min: { min: 5, max: 10 } });
    expect(fraseDelTrote(h)).toMatch(/^Hasta la salida hay más que el trote de tu calentamiento \(5–10 min\): ve andando y trota suave, a 5:30–6:20 \/km, los últimos 1,6 km\.$/);
  });

  it("si cabe: el trayecto ES el calentamiento", () => {
    const cerca: HotelDelInforme = hotelDelInforme({ ...datos, trayectos: [{ ...datos.trayectos[0]!, calles_m: 900 }] }, { s_km: trote.s_km, suave_min: { min: 5, max: 10 } });
    expect(fraseDelTrote(cerca)).toBe("Trotando suave, a 5:30–6:20 /km, llegas a la salida en 5–6 min: es el trote de tu calentamiento (5–10 min).");
    const muyCerca = hotelDelInforme({ ...datos, trayectos: [{ ...datos.trayectos[0]!, calles_m: 600 }] }, { s_km: trote.s_km, suave_min: { min: 5, max: 10 } });
    expect(fraseDelTrote(muyCerca)).toBe("Trotando suave, a 5:30–6:20 /km, llegas a la salida en 3–4 min: es parte del trote de tu calentamiento (5–10 min); el resto, allí.");
  });

  it("sin ritmo, sin columna de trote ni frase; lejos, en transporte", () => {
    const sin = hotelDelInforme(datos, null);
    expect(filasDeLosTrayectos(sin).every((f) => f.trotando === null)).toBe(true);
    expect(fraseDelTrote(sin)).toBeNull();
    const lejos = hotelDelInforme({ ...datos, trayectos: [{ destinos: ["salida"], lat: 0, lon: 0, linea_m: TOPE_A_PIE_M + 1, calles_m: null }] }, { s_km: trote.s_km, suave_min: null });
    expect(filasDeLosTrayectos(lejos)[0]).toMatchObject({ andando: "en transporte", distancia: "6 km en línea recta" });
    expect(fraseDelTrote(lejos)).toBeNull();
  });

  it("las tiendas con lo que abren la víspera (sábado) y el día D (domingo), sin suponer", () => {
    const filas = filasDeLasTiendas(hotelDelInforme(datos, null), "2026-12-06");
    const merca = filas.find((f) => f.nombre === "Mercadona")!;
    expect(merca.dias).toEqual(["09:00–21:30", "cerrado"]);
    expect(filas.find((f) => f.nombre === "Consum")!.dias).toEqual(["sin horario en OSM", "sin horario en OSM"]);
    expect(filas.filter((f) => f.que === "Farmacia")).toHaveLength(1);
  });

  it("el bloque se pinta en la logística única (A4 y Nexo), aunque no haya más logística", () => {
    const hotel = hotelDelInforme(datos, { s_km: trote.s_km, suave_min: { min: 5, max: 10 } });
    const entorno = { fecha: "2026-12-06", referencia: "salida" as const, lugares: [], hotel };
    const carrera = { logistica: null, hora_salida: "08:15" };
    expect(hayLogisticaQuePintar(carrera, entorno)).toBe(true);
    expect(hayLogisticaQuePintar(carrera, { ...entorno, hotel: { roto: true } as unknown as HotelDelInforme })).toBe(false);
    const html = renderToStaticMarkup(<LogisticaDelInforme carrera={carrera} entorno={entorno} />);
    expect(html).toContain("Desde tu hotel");
    expect(html).toContain("Trotando");
    expect(html).toContain("Para comprar cerca del hotel");
    expect(html).toContain("Dom 6 · carrera");
    expect(html).toContain("© OpenStreetMap contributors");
    // El punto del hotel, NUNCA en lo pintado: los enlaces al mapa llevan el destino (la salida, la consigna) o la tienda.
    expect(html).not.toContain("39.452%2C-0.368");
    expect(html).not.toContain("39.452,-0.368");
    expect(html).not.toContain("origin");
    const mapas = [...html.matchAll(/href="(https:\/\/www\.google\.com\/maps\/[^"]+)"/g)].map((m) => m[1]!.replace(/&amp;/g, "&"));
    expect(mapas.some((u) => u.includes("/dir/?api=1&destination=39.466%2C-0.345&travelmode=walking"))).toBe(true);
    expect(mapas.some((u) => u.includes("/search/?api=1&query=39.4525%2C-0.3675"))).toBe(true); // Mercadona
    for (const u of mapas) {
      const [lat, lon] = decodeURIComponent(/(?:query|destination)=([^&]+)/.exec(u)![1]!).split(",").map(Number);
      expect(lat === HOTEL.lat && lon === HOTEL.lon).toBe(false);
    }
    expect(html.match(/data-enlace="mapa"/g)?.length).toBe(mapas.length);
    expect((html.match(/target="_blank" rel="noopener noreferrer"[^>]*data-enlace="mapa"/g) ?? []).length).toBe(mapas.length);
  });
});

describe("en el móvil", () => {
  it("la columna «Andando» de las tiendas no parte «300 m» ni «4 min»", () => {
    const d = rutasDesdeElHotel(ciudad(TIENDAS), HOTEL, destinosDeLaCarrera(LOGISTICA), { hoy: "2026-12-01", datosOsm: null, conLaCarrera: true });
    for (const f of filasDeLasTiendas(hotelDelInforme(d, null), null)) expect(f.andando).toMatch(/^\d+\u00a0min · \d+(,\d)?\u00a0k?m$/);
  });
});
