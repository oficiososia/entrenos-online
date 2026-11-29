import { describe, expect, it } from "vitest";

import type { PuntoDeRuta } from "@/lib/rutas/forma-de-la-ruta";

import {
  altimetriaDe,
  casarDistancia,
  CLAVE_EN_EXTRA,
  combinarAltimetria,
  conCotasDelDem,
  contrastarCotas,
  METODO_DEL_DESNIVEL,
  muestraParaContrastar,
  perfilCalculado,
  puntosParaElDem,
  PUNTOS_DEL_PERFIL,
  type CifrasOficiales,
} from "./altimetria";

/** Una recta hacia el norte de `km` con un punto cada `paso` m y la altitud que diga `ele(m)`. */
function recta(km: number, ele: (m: number) => number | null, paso = 25): PuntoDeRuta[] {
  const n = Math.round((km * 1000) / paso);
  return Array.from({ length: n + 1 }, (_, i) => ({ lat: 40 + (i * paso) / 111_195, lon: -3.7, ele: ele(i * paso) }));
}

/** Ruido repetible (sin Math.random): ±amplitud. */
function ruido(semilla: number, amplitud: number): (m: number) => number {
  let s = semilla;
  const cache = new Map<number, number>();
  return (m) => {
    if (!cache.has(m)) {
      s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
      cache.set(m, (s / 2_147_483_648 - 0.5) * 2 * amplitud);
    }
    return cache.get(m)!;
  };
}

const procedencia = { track_fuente: "organizador_gpx" as const, track_url: null, dem: null, recogido_at: "2026-11-29", nota: null };

describe("el desnivel (método de Mis rutas)", () => {
  it("caso LLANO: un DEM con ±2 m de ruido cada 100 m en 21 km apenas suma (no inventa cuestas)", () => {
    const r = ruido(7, 2);
    const p = perfilCalculado(
      recta(21.1, (m) => 10 + r(m), 100),
      METODO_DEL_DESNIVEL.dem,
    )!;
    expect(p.subida_m).toBeLessThan(15);
    expect(p.max_m - p.min_m).toBeLessThan(5);
  });

  it("caso LLANO con el ruido crudo sumado punto a punto pasa de 100 m: el suavizado y la histéresis los quitan", () => {
    const r = ruido(7, 2);
    const crudos = recta(21.1, (m) => 10 + r(m), 100).map((p) => p.ele!);
    let sumaCruda = 0;
    for (let i = 1; i < crudos.length; i++) sumaCruda += Math.max(0, crudos[i]! - crudos[i - 1]!);
    expect(sumaCruda).toBeGreaterThan(100);
  });

  it("caso CON CUESTAS: tres subidas de 60 m en 12 km dan ~180 m de D+ y lo mismo de D−", () => {
    const p = perfilCalculado(
      recta(12, (m) => 500 + 30 * (1 - Math.cos((2 * Math.PI * m) / 4000))),
      METODO_DEL_DESNIVEL.track,
    )!;
    expect(p.subida_m).toBeGreaterThan(160);
    expect(p.subida_m).toBeLessThan(185);
    expect(Math.abs(p.bajada_m - p.subida_m)).toBeLessThan(10);
    expect(p.min_m).toBe(500);
    expect(p.max_m).toBe(560);
  });

  it("el perfil compacto: ~PUNTOS_DEL_PERFIL puntos [km, m] en orden, del 0 a la meta", () => {
    const p = perfilCalculado(
      recta(42.2, (m) => 100 + m / 1000),
      METODO_DEL_DESNIVEL.track,
    )!;
    expect(p.puntos.length).toBeGreaterThan(120);
    expect(p.puntos.length).toBeLessThanOrEqual(PUNTOS_DEL_PERFIL + 1);
    expect(p.puntos[0]![0]).toBe(0);
    expect(p.puntos.at(-1)![0]).toBeCloseTo(42.2, 1);
    expect(p.puntos.every((q, i) => i === 0 || q[0] > p.puntos[i - 1]![0])).toBe(true);
  });

  it("las vueltas repiten el perfil (distancia y desnivel por N)", () => {
    const una = recta(5, (m) => 20 + 20 * Math.sin((2 * Math.PI * m) / 5000));
    const p1 = perfilCalculado(una, METODO_DEL_DESNIVEL.track)!;
    const p4 = perfilCalculado(una, METODO_DEL_DESNIVEL.track, 4)!;
    expect(p4.distancia_m).toBeCloseTo(p1.distancia_m * 4, -1);
    expect(p4.subida_m).toBeGreaterThan(p1.subida_m * 3.5);
  });

  it("sin altitud no hay perfil", () => {
    expect(perfilCalculado(recta(5, () => null), METODO_DEL_DESNIVEL.track)).toBeNull();
  });
});

describe("el DEM", () => {
  it("se le pregunta cada 100 m", () => {
    const l = puntosParaElDem(recta(10, () => null));
    expect(l.length).toBeGreaterThanOrEqual(100);
    expect(l.length).toBeLessThanOrEqual(102);
  });

  it("sin dato en más del 10 % de los puntos (el mar), no hay perfil", () => {
    const l = puntosParaElDem(recta(2, () => null));
    expect(conCotasDelDem(l, l.map((_, i) => (i % 5 === 0 ? null : 10)))).toBeNull();
    expect(conCotasDelDem(l, l.map(() => 10))!.every((p) => p.ele === 10)).toBe(true);
  });

  it("la altitud del track se queda si el DEM la confirma (con un desfase pequeño)", () => {
    const track = recta(10, (m) => 400 + 50 * Math.sin(m / 1500));
    const muestra = muestraParaContrastar(track);
    expect(muestra.length).toBe(100);
    const c = contrastarCotas(
      muestra,
      muestra.map((p) => p.ele! - 3),
    );
    expect(c.fiable).toBe(true);
    expect(c.desfase_m).toBe(3);
  });

  it("la altitud del track es basura si la forma no casa con el terreno (un perfil aplastado, como el GPX de Toledo)", () => {
    const track = recta(10, (m) => 480 + 20 * Math.sin(m / 1500));
    const muestra = muestraParaContrastar(track);
    const c = contrastarCotas(
      muestra,
      muestra.map((p, i) => 480 + 90 * Math.sin((i * 101) / 1500)),
    );
    expect(c.fiable).toBe(false);
    expect(c.motivo).toMatch(/forma no casa/);
  });

  it("un desfase grande (altura elipsoidal) también la descarta", () => {
    const muestra = muestraParaContrastar(recta(10, () => 100));
    expect(contrastarCotas(muestra, muestra.map(() => 50)).motivo).toMatch(/desfase/);
  });
});

describe("la distancia", () => {
  it("casa tal cual (±10 %), por las vueltas declaradas, o no casa", () => {
    expect(casarDistancia(42_400, 42_195, null)).toEqual({ casa: true, vueltas: 1, nota: null });
    const v = casarDistancia(5_800, 21_097, 4);
    expect(v.casa && v.vueltas).toBe(4);
    const no = casarDistancia(395_000, 180_000, null);
    expect(no.casa).toBe(false);
    if (!no.casa) expect(no.motivo).toMatch(/395,0 km/);
    // Las vueltas no se adivinan: sin declarar, una vuelta de 6,8 km no es una media.
    expect(casarDistancia(6_800, 21_097, null).casa).toBe(false);
  });
});

describe("lo oficial y lo calculado", () => {
  const calculado = perfilCalculado(
    recta(42.2, (m) => 450 + 40 * Math.sin(m / 2000)),
    METODO_DEL_DESNIVEL.track,
  )!;
  const oficial = (o: Partial<CifrasOficiales>): CifrasOficiales => ({ subida_m: null, bajada_m: null, min_m: null, max_m: null, calidad: "oficial", url: "https://org.es", cita: "x", ...o });

  it("lo oficial manda en las cifras; lo calculado queda de contraste, con aviso si se separa más del 25 %", () => {
    const c = combinarAltimetria({ oficiales: oficial({ subida_m: 100 }), calculado, origenDelCalculo: "track", vueltas: 1, procedencia });
    const a = c.altimetria!;
    expect(a.subida_m).toBe(100);
    expect(a.bajada_m).toBeNull();
    expect(a.calculado!.subida_m).toBe(calculado.subida_m);
    expect(a.procedencia.fuente).toBe("oficial");
    expect(a.procedencia.cifras_url).toBe("https://org.es");
    expect(a.contraste!.aviso).toMatch(/oficial \+100 m/);
    expect(c.avisos.some((x) => x.startsWith("contraste"))).toBe(true);
  });

  it("D+ y D− de la misma fuente: la organización da solo el D+ → el D− queda vacío, no calculado", () => {
    const a = combinarAltimetria({ oficiales: oficial({ subida_m: 600 }), calculado, origenDelCalculo: "track", vueltas: 1, procedencia }).altimetria!;
    expect([a.subida_m, a.bajada_m]).toEqual([600, null]);
    expect(a.calculado!.bajada_m).toBe(calculado.bajada_m);
    const sinDesnivel = combinarAltimetria({ oficiales: oficial({ min_m: 450, max_m: 495 }), calculado, origenDelCalculo: "track", vueltas: 1, procedencia }).altimetria!;
    expect([sinDesnivel.subida_m, sinDesnivel.bajada_m]).toEqual([calculado.subida_m, calculado.bajada_m]);
    expect(sinDesnivel.procedencia.fuente).toBe("calculado_track");
  });

  it("las altitudes salen siempre de la línea; las oficiales que se separan más de 30 m se guardan aparte", () => {
    const toledo = combinarAltimetria({ oficiales: oficial({ subida_m: 243, min_m: 467, max_m: 648 }), calculado, origenDelCalculo: "track", vueltas: 1, procedencia });
    const a = toledo.altimetria!;
    expect([a.min_m, a.max_m]).toEqual([calculado.min_m, calculado.max_m]);
    expect(a.altitudes_oficiales_discrepantes).toEqual({ min_m: 467, max_m: 648 });
    expect(toledo.avisos.some((x) => x.startsWith("altitudes oficiales 467-648 m apartadas"))).toBe(true);
    const cerca = combinarAltimetria({ oficiales: oficial({ subida_m: 243, min_m: calculado.min_m + 5, max_m: calculado.max_m - 5 }), calculado, origenDelCalculo: "track", vueltas: 1, procedencia }).altimetria!;
    expect([cerca.min_m, cerca.max_m]).toEqual([calculado.min_m, calculado.max_m]);
    expect(cerca.altitudes_oficiales_discrepantes).toBeNull();
  });

  it("sin cifras oficiales, lo calculado (y de dónde salió la altitud)", () => {
    const a = combinarAltimetria({ oficiales: null, calculado, origenDelCalculo: "dem", vueltas: 1, procedencia: { ...procedencia, dem: "OpenTopoData" } }).altimetria!;
    expect(a.procedencia.fuente).toBe("calculado_dem");
    expect(a.contraste).toBeNull();
  });

  it("una cifra dudosa se publica solo si lo calculado la confirma (±30 %); si no, se descarta y se cuenta", () => {
    const si = combinarAltimetria({ oficiales: oficial({ subida_m: calculado.subida_m + 10, calidad: "oficial_dudosa" }), calculado, origenDelCalculo: "track", vueltas: 1, procedencia });
    expect(si.altimetria!.procedencia.fuente).toBe("oficial");
    expect(si.descartada).toBeNull();
    const no = combinarAltimetria({ oficiales: oficial({ subida_m: 5000, calidad: "oficial_dudosa" }), calculado, origenDelCalculo: "track", vueltas: 1, procedencia });
    expect(no.descartada!.subida_m).toBe(5000);
    expect(no.altimetria!.subida_m).toBe(calculado.subida_m);
    expect(no.altimetria!.procedencia.fuente).toBe("calculado_track");
    const sinLinea = combinarAltimetria({ oficiales: oficial({ subida_m: 68, calidad: "oficial_dudosa" }), calculado: null, origenDelCalculo: null, vueltas: 1, procedencia });
    expect(sinLinea.altimetria).toBeNull();
    expect(sinLinea.descartada).not.toBeNull();
  });

  it("solo cifras oficiales, sin línea: se guardan sin puntos", () => {
    const a = combinarAltimetria({ oficiales: oficial({ min_m: 2, max_m: 18 }), calculado: null, origenDelCalculo: null, vueltas: 1, procedencia }).altimetria!;
    expect(a.puntos).toEqual([]);
    expect(a.distancia_km).toBeNull();
    expect([a.min_m, a.max_m]).toEqual([2, 18]);
    expect(a.procedencia.fuente).toBe("oficial");
  });

  it("lo guardado se vuelve a leer igual (y lo que no se entiende, no)", () => {
    const a = combinarAltimetria({ oficiales: oficial({ subida_m: 243 }), calculado, origenDelCalculo: "track", vueltas: 1, procedencia }).altimetria!;
    const leida = altimetriaDe(JSON.parse(JSON.stringify({ otra: 1, [CLAVE_EN_EXTRA]: { carrera: a, natacion: a } })));
    expect(leida).toEqual({ carrera: a });
    expect(altimetriaDe({ [CLAVE_EN_EXTRA]: { carrera: { puntos: [[0, 1]] } } })).toBeNull();
    expect(altimetriaDe(null)).toBeNull();
  });

  it("el trazado del mapa se lee si es una polilínea codificada; si trae otra cosa, no", () => {
    const a = combinarAltimetria({ oficiales: null, calculado, origenDelCalculo: "track", vueltas: 1, procedencia }).altimetria!;
    expect(altimetriaDe({ [CLAVE_EN_EXTRA]: { carrera: { ...a, trazado: "_p~iF~ps|U_ulLnnqC" } } })!.carrera!.trazado).toBe("_p~iF~ps|U_ulLnnqC");
    expect(altimetriaDe({ [CLAVE_EN_EXTRA]: { carrera: { ...a, trazado: "<script>" } } })!.carrera!.trazado).toBeUndefined();
  });
});
