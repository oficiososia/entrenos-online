// @vitest-environment node
import { describe, expect, it } from "vitest";

import { trazaResumidaDeLaSerie } from "@/lib/actividades/traza-resumida";

import { detectarPasos } from "./detectar";
import { SUBIDA_YA_GUARDADA, subidasPropuestas } from "./en-la-actividad";
import { segmentoDeUnTrozo } from "./precision";
import { camino, salidaPor } from "./salida-inventada";
import { UMBRALES_DE_SUBIDA } from "./subidas";
import {
  cercaDelUmbral,
  distribucion,
  formaDelDesajuste,
  laMismaSubidaOtroDia,
  lasQueSePropondrian,
  REGLA_DE_LA_APP,
  REGLAS_DE_YA_GUARDADA,
  resumenDeLaCoherencia,
  resumenPorRegla,
  subidasDeUnaSalida,
  type PasoPorLaSubida,
} from "./subidas-medida";

const BICI = UMBRALES_DE_SUBIDA.bici;

/** Una cuesta de 1,8 km al 6,5 % que empieza a los `pie` metros de la salida. */
const cuesta = (pie: number) => (m: number) => 900 + Math.max(0, Math.min(1800, m - pie)) * 0.065;

// El mismo camino tres días: el de referencia; otro que sale 500 m antes y más despacio; y otro con el altímetro plano.
const REFERENCIA = trazaResumidaDeLaSerie(salidaPor(camino([[0, 0], [6000, 0]]), { velocidad: () => 5, altitud: cuesta(2000) }))!;
const OTRO_DIA = trazaResumidaDeLaSerie(salidaPor(camino([[-500, 0], [6000, 0]]), { velocidad: () => 4, altitud: cuesta(2500), semilla: 99 }))!;
const SIN_PERFIL = trazaResumidaDeLaSerie(salidaPor(camino([[-500, 0], [6000, 0]]), { velocidad: () => 6, semilla: 7 }))!;
const POR_OTRO_SITIO = trazaResumidaDeLaSerie(salidaPor(camino([[0, 9000], [6000, 9000]]), { velocidad: () => 5, altitud: cuesta(2000) }))!;

describe("subidasDeUnaSalida", () => {
  it("las que pasan los umbrales, cuántas habría sin el tope y las que la pantalla propone", () => {
    const r = subidasDeUnaSalida(REFERENCIA, "bici");
    expect(r.conAltitud).toBe(true);
    expect(r.detectadas).toHaveLength(1);
    expect(r.sinTope).toBe(1);
    expect(r.propuestas).toHaveLength(1);
    expect(Math.abs(r.detectadas[0].desdeM - 2000)).toBeLessThan(150);
    expect(Math.abs(r.detectadas[0].pendientePct - 6.5)).toBeLessThan(0.7);
    // Las de la pantalla son las mismas dos distancias, con las medidas de la forma que se guardaría.
    expect([r.propuestas[0].desdeM, r.propuestas[0].hastaM]).toEqual([r.detectadas[0].desdeM, r.detectadas[0].hastaM]);
  });

  it("con otros umbrales, lo que salga con ellos; sin altitud, nada", () => {
    expect(subidasDeUnaSalida(REFERENCIA, "bici", { ...BICI, largoMinM: 2500 }).detectadas).toEqual([]);
    expect(subidasDeUnaSalida(REFERENCIA, "bici", { ...BICI, maximasPorActividad: 0 })).toMatchObject({ detectadas: [], sinTope: 1 });
    expect(subidasDeUnaSalida({ ...REFERENCIA, alt_m: undefined }, "bici")).toEqual({ conAltitud: false, detectadas: [], sinTope: 0, propuestas: [] });
  });
});

describe("cercaDelUmbral", () => {
  it("corta, de poco desnivel o tendida: pegada a su mínimo", () => {
    expect(cercaDelUmbral({ largoM: 1800, subidaM: 117, pendientePct: 6.5 }, BICI)).toEqual({ corta: false, pocoDesnivel: false, tendida: false });
    // Bici: mínimos de 500 m, 20 m y 3 %.
    expect(cercaDelUmbral({ largoM: 740, subidaM: 29, pendientePct: 3.9 }, BICI)).toEqual({ corta: true, pocoDesnivel: true, tendida: true });
    expect(cercaDelUmbral({ largoM: 750, subidaM: 30, pendientePct: 4 }, BICI)).toEqual({ corta: false, pocoDesnivel: false, tendida: false });
  });
});

describe("distribucion", () => {
  it("percentiles por rango (cada cifra es un valor que salió) y la media", () => {
    expect(distribucion([5, 1, 3, 2, 4, 10, 9, 8, 7, 6])).toEqual({ n: 10, min: 1, p10: 1, p25: 3, p50: 5, p75: 8, p90: 9, max: 10, media: 5.5 });
    expect(distribucion([])).toEqual({ n: 0, min: null, p10: null, p25: null, p50: null, p75: null, p90: null, max: null, media: null });
    expect(distribucion([2, NaN, 4]).n).toBe(2);
  });
});

describe("laMismaSubidaOtroDia", () => {
  const [subida] = subidasDeUnaSalida(REFERENCIA, "bici").detectadas;
  const segmento = segmentoDeUnTrozo(REFERENCIA, "bici", subida.desdeM, subida.hastaM)!;
  const deEseDia = (traza: typeof REFERENCIA) => subidasDeUnaSalida(traza, "bici").detectadas;

  it("otro día por el mismo sitio: la subida de ese día coincide con la guardada, aunque en esa salida empiece 500 m más tarde", () => {
    const pasos = laMismaSubidaOtroDia(segmento, OTRO_DIA, deEseDia(OTRO_DIA));
    expect(pasos).toHaveLength(1);
    expect(pasos[0].solape).toBeGreaterThan(0.9);
    expect(pasos[0].subidasQueLoTocan).toBe(1);
    // El pie y la cima de ese día caen donde el paso (el detector los mueve unas decenas de metros, no 500).
    expect(Math.abs(pasos[0].pieM!)).toBeLessThan(120);
    expect(Math.abs(pasos[0].cimaM!)).toBeLessThan(120);
  });

  it("el solape es LA cuenta de la pantalla: por encima de `solapeMin`, `subidasPropuestas` ya no la propone", () => {
    const [paso] = detectarPasos(segmento, OTRO_DIA);
    const [medido] = laMismaSubidaOtroDia(segmento, OTRO_DIA, deEseDia(OTRO_DIA));
    expect(medido.solape).toBeGreaterThanOrEqual(SUBIDA_YA_GUARDADA.solapeMin);
    expect(subidasPropuestas(OTRO_DIA, "bici", [])).toHaveLength(1);
    expect(subidasPropuestas(OTRO_DIA, "bici", [{ tInicioS: paso.t_inicio_s, duracionS: paso.duracion_s }])).toHaveLength(0);
    // Un paso que solo cubre la mitad de arriba de la subida no la tapa (0,5 < 0,6): se propone.
    const mitad = { tInicioS: paso.t_inicio_s + paso.duracion_s / 2, duracionS: paso.duracion_s / 2 };
    expect(subidasPropuestas(OTRO_DIA, "bici", [mitad])).toHaveLength(1);
  });

  it("la regla de la app es `laPropuesta`: lo que `resumenPorRegla` dice con ella es lo que hace `subidasPropuestas`", () => {
    expect(REGLA_DE_LA_APP).toBe("laPropuesta");
    const [esteDia] = deEseDia(OTRO_DIA);
    // Guardado el puerto entero, guardada solo su rampa de 600 m y guardado algo que no llega al 60 % de la subida.
    for (const [desdeM, hastaM] of [[subida.desdeM, subida.hastaM], [subida.desdeM, subida.desdeM + 600], [subida.desdeM, subida.desdeM + 900], [subida.desdeM + 300, subida.hastaM]]) {
      const guardado = segmentoDeUnTrozo(REFERENCIA, "bici", desdeM, hastaM)!;
      const [paso] = detectarPasos(guardado, OTRO_DIA);
      const [medido] = laMismaSubidaOtroDia(guardado, OTRO_DIA, [esteDia]);
      const laPropone = subidasPropuestas(OTRO_DIA, "bici", [{ tInicioS: paso.t_inicio_s, duracionS: paso.duracion_s }]).length === 1;
      expect(resumenPorRegla([medido], REGLA_DE_LA_APP).repetida === 1).toBe(laPropone);
      expect(medido.solape < SUBIDA_YA_GUARDADA.solapeMin).toBe(laPropone);
    }
  });

  it("un día con el altímetro plano pasa por ahí pero no ve subida; por otro sitio, no pasa", () => {
    expect(deEseDia(SIN_PERFIL)).toEqual([]);
    expect(laMismaSubidaOtroDia(segmento, SIN_PERFIL, deEseDia(SIN_PERFIL))).toMatchObject([{ calidad: "ok", solape: 0, subidasQueLoTocan: 0, tocan: [], pieM: null, cimaM: null }]);
    expect(laMismaSubidaOtroDia(segmento, POR_OTRO_SITIO, deEseDia(POR_OTRO_SITIO))).toEqual([]);
  });

  it("en su propia salida, un paso tapado por ella misma", () => {
    const propia = laMismaSubidaOtroDia(segmento, REFERENCIA, deEseDia(REFERENCIA));
    expect(propia).toHaveLength(1);
    expect(propia[0].solape).toBeGreaterThan(0.95);
  });
});

describe("las reglas de «ya es un segmento»: la de la app (`laPropuesta`), la de antes (`elMasLargo`) y la descartada (`elMasCorto`)", () => {
  const [subida] = subidasDeUnaSalida(REFERENCIA, "bici").detectadas;
  const [esteDia] = subidasDeUnaSalida(OTRO_DIA, "bici").detectadas;
  const con = (regla: keyof typeof REGLAS_DE_YA_GUARDADA, p: PasoPorLaSubida) => REGLAS_DE_YA_GUARDADA[regla](p.tocan[0].comparteS, p.tocan[0].subidaS, p.pasoS);

  it("guardada una RAMPA corta y ese día sale el puerto entero, que arranca en ella: `laPropuesta` lo sigue proponiendo (es otro segmento); `elMasCorto` lo taparía", () => {
    // Lo guardado: los primeros 600 m de la cuesta de 1,8 km.
    const rampa = segmentoDeUnTrozo(REFERENCIA, "bici", subida.desdeM, subida.desdeM + 600)!;
    const [paso] = laMismaSubidaOtroDia(rampa, OTRO_DIA, [esteDia]);
    expect(paso.tocan).toHaveLength(1);
    expect(formaDelDesajuste(paso.tocan[0].comparteS, paso.tocan[0].subidaS, paso.pasoS)).toBe("contiene");
    expect(con("elMasLargo", paso)).toBeLessThan(0.45);
    expect(con("laPropuesta", paso)).toBeLessThan(0.45);
    expect(con("elMasCorto", paso)).toBeGreaterThan(0.9);
    expect(resumenPorRegla([paso], "elMasLargo")).toMatchObject({ tapada: 0, repetida: 1 });
    expect(resumenPorRegla([paso], "laPropuesta")).toMatchObject({ tapada: 0, repetida: 1 });
    expect(resumenPorRegla([paso], "elMasCorto")).toMatchObject({ tapada: 1, repetida: 0 });
    const [queda] = lasQueSePropondrian([paso], "laPropuesta");
    expect(queda.desajuste).toBe("contiene");
    expect(queda.vecesElPaso).toBeGreaterThan(2.5);
  });

  it("guardado el puerto entero y ese día el detector solo saca su mitad de arriba: la regla de antes la volvía a proponer; `laPropuesta` la tapa", () => {
    const puerto = segmentoDeUnTrozo(REFERENCIA, "bici", subida.desdeM, subida.hastaM)!;
    const mitadDeArriba = { desdeM: (esteDia.desdeM + esteDia.hastaM) / 2, hastaM: esteDia.hastaM };
    const [paso] = laMismaSubidaOtroDia(puerto, OTRO_DIA, [mitadDeArriba]);
    expect(formaDelDesajuste(paso.tocan[0].comparteS, paso.tocan[0].subidaS, paso.pasoS)).toBe("trozo");
    expect(con("elMasLargo", paso)).toBeLessThan(0.6);
    expect(con("laPropuesta", paso)).toBeGreaterThan(0.9);
    expect(resumenPorRegla([paso], "elMasLargo")).toMatchObject({ tapada: 0, repetida: 1 });
    expect(resumenPorRegla([paso], "laPropuesta")).toMatchObject({ tapada: 1, repetida: 0 });
  });

  it("la misma subida los dos días queda tapada con las tres; `laPropuesta` nunca tapa menos que la de antes", () => {
    const puerto = segmentoDeUnTrozo(REFERENCIA, "bici", subida.desdeM, subida.hastaM)!;
    const [paso] = laMismaSubidaOtroDia(puerto, OTRO_DIA, [esteDia]);
    expect(formaDelDesajuste(paso.tocan[0].comparteS, paso.tocan[0].subidaS, paso.pasoS)).toBe("igual");
    for (const regla of ["elMasLargo", "laPropuesta", "elMasCorto"] as const) expect(resumenPorRegla([paso], regla)).toMatchObject({ tapada: 1, repetida: 0, sinSubida: 0 });
    for (const [c, s, p] of [[10, 100, 20], [50, 60, 200], [90, 100, 95], [5, 300, 300]]) {
      expect(REGLAS_DE_YA_GUARDADA.laPropuesta(c, s, p)).toBeGreaterThanOrEqual(REGLAS_DE_YA_GUARDADA.elMasLargo(c, s, p));
      expect(REGLAS_DE_YA_GUARDADA.elMasCorto(c, s, p)).toBeGreaterThanOrEqual(REGLAS_DE_YA_GUARDADA.laPropuesta(c, s, p));
    }
  });

  it("la forma del desajuste: dos vecinas que solo se rozan, o una desplazada", () => {
    expect(formaDelDesajuste(10, 200, 180)).toBe("roce");
    expect(formaDelDesajuste(100, 200, 180)).toBe("desplazada");
    expect(formaDelDesajuste(170, 200, 180)).toBe("igual");
  });

  it("un paso sin subida ese día no cuenta como tapado ni como repetido; con dos subidas, basta que una no quede tapada", () => {
    const paso = (tocan: PasoPorLaSubida["tocan"]): PasoPorLaSubida => ({ calidad: "ok", solape: 0, subidasQueLoTocan: tocan.length, pasoS: 100, tocan, pieM: null, cimaM: null });
    expect(resumenPorRegla([paso([]), paso([{ comparteS: 95, subidaS: 100 }]), paso([{ comparteS: 50, subidaS: 50 }, { comparteS: 20, subidaS: 400 }])], "laPropuesta")).toEqual({
      pasos: 3,
      tapada: 1 / 3,
      repetida: 1 / 3,
      sinSubida: 1 / 3,
    });
  });
});

describe("resumenDeLaCoherencia", () => {
  const paso = (solape: number, pieM: number | null, cimaM: number | null, tocan = solape > 0 ? 1 : 0): PasoPorLaSubida => ({ calidad: "ok", solape, subidasQueLoTocan: tocan, pasoS: 100, tocan: [], pieM, cimaM });

  it("tapada, repetida o sin subida ese día; y cuánto se mueven el pie y la cima", () => {
    const r = resumenDeLaCoherencia([paso(0.95, 20, -10), paso(0.7, -80, 30), paso(0.45, 300, -40, 2), paso(0, null, null)]);
    expect(r).toMatchObject({ pasos: 4, tapada: 0.5, repetida: 0.25, sinSubida: 0.25, partida: 0.25 });
    expect(r.solape).toMatchObject({ n: 3, p50: 0.7, max: 0.95 });
    expect(r.pieM).toMatchObject({ n: 3, p50: 80, max: 300 });
    expect(r.cimaM).toMatchObject({ n: 3, p50: 30, max: 40 });
    // Con las dos puertas a menos de 50 m (la regla que el diseño proponía) solo valdría una de las tres.
    expect(r.puertasCerca).toBeCloseTo(1 / 3);
    expect(r.tapadaCon.find((x) => x.solapeMin === 0.4)?.parte).toBe(0.75);
    expect(r.tapadaCon.find((x) => x.solapeMin === 0.8)?.parte).toBe(0.25);
  });

  it("sin pasos, todo a cero", () => {
    expect(resumenDeLaCoherencia([])).toMatchObject({ pasos: 0, tapada: 0, repetida: 0, sinSubida: 0, puertasCerca: 0 });
  });
});
