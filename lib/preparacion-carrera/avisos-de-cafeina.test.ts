import { describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import { AVISOS_DE_CAFEINA, avisosDeCafeina, clavesDeLosAvisosDeCafeina, diaD, textoDeAvisoDeCafeina } from "./dia-d";
import ENTORNO from "./entorno-de-muestra.json";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { cifrasDelInforme, type DatosDelInforme } from "./informe";
import { entradaDelCatalogoDeFila, type ClimaDelInforme, type EntradaDelCatalogo } from "./modelo";
import { prepararPorReglas } from "./motor/preparar";
import { avisosDeLaCafeina } from "./pintar-tomas";

/**
 * LOS AVISOS DE LA CAFEÍNA (VALIDACION-SALUD-CONSUMO.md §2.3, 29-nov): el café
 * del desayuno cuenta en los 200 mg; con calor, que lo confirme el entrenador;
 * con salida por la tarde, el sueño. En la fila del día D (`dia-d.ts`) y en el
 * texto por reglas de «Hidratos, bebida y sodio» (`motor/redaccion.ts`).
 */

function carrera(extra: Record<string, unknown> = {}): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "muestra", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica, ...extra });
}

const CALOR: ClimaDelInforme = { origen: "prevision", aire_max_c: 33, aire_min_c: 24, agua_c: null, humedad_pct: 60, viento_kmh: 5, wbgt_c: 29, consultado_at: "2027-02-15T05:00:00Z", fuente: "Open-Meteo" };

const datos = (c: EntradaDelCatalogo, o: { cafeina?: boolean; prevision?: ClimaDelInforme | null; hoy?: string } = {}): DatosDelInforme => ({
  carrera: c,
  respuestas: { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300, ...(o.cafeina === false ? {} : { cafeina_quiere: "si", cafeina_probada: "si" }) },
  prevision: o.prevision ?? null,
  adulto: true,
  hoy: o.hoy ?? "2027-01-10",
});

const filaDeCafeina = (c: EntradaDelCatalogo, o: Parameters<typeof datos>[1] = {}) => cifrasDelInforme(datos(c, o)).cifras.dia_d?.filas.find((f) => f.clave === "cafeina");

describe("avisos de la cafeína", () => {
  it("con cafeína, siempre: el café del desayuno cuenta en el tope del día (con su cifra); la víspera, no (juicio 29-nov)", () => {
    const f = filaDeCafeina(carrera())!;
    expect(f.avisos).toEqual(["cuenta_el_desayuno"]);
    const { plan } = cifrasDelInforme(datos(carrera()));
    const texto = textoDeAvisoDeCafeina("cuenta_el_desayuno", plan.cafeina.mg_max_toma);
    expect(texto).toBe(`Los ${plan.cafeina.mg_max_toma} mg son de todo el día de la carrera: el café o la bebida con cafeína del desayuno cuentan dentro.`);
    expect(texto).not.toMatch(/víspera/);
  });

  it("si las tomas ya llegan al tope, el aviso dice «el café del desayuno, descafeinado» (y no «cuenta dentro»)", () => {
    expect(clavesDeLosAvisosDeCafeina({ aplica: true, calor: false, hora_salida: "09:25", tomas_mg: 200, tope_mg: 200 })).toEqual(["geles_al_tope"]);
    expect(clavesDeLosAvisosDeCafeina({ aplica: true, calor: false, hora_salida: "09:25", tomas_mg: 100, tope_mg: 200 })).toEqual(["cuenta_el_desayuno"]);
    expect(textoDeAvisoDeCafeina("geles_al_tope", 200)).toBe("Tus geles ya suman 200 mg de cafeína: ese día, el café del desayuno, descafeinado.");
    expect(avisosDeLaCafeina({ aplica: true, tope_mg: 200, calor: false, hora_salida: "09:25", tomas_mg: 200 })).toEqual([textoDeAvisoDeCafeina("geles_al_tope", 200)]);
    // La fila del plan los lleva desde sus tomas.
    expect(avisosDeCafeina({ cafeina: { aplica: true, mg_max_toma: 200 }, bebida: { banda: null }, tomas: { cafeina: { total_mg: 200 } } } as never, "09:25")).toEqual(["geles_al_tope"]);
  });

  it("con la banda alta de bebida (calor), que la confirme el entrenador; con salida desde las 17:00, el sueño", () => {
    const f = filaDeCafeina(carrera({ fecha: "2027-02-21" }), { prevision: CALOR, hoy: "2027-02-15" })!;
    expect(cifrasDelInforme(datos(carrera({ fecha: "2027-02-21" }), { prevision: CALOR, hoy: "2027-02-15" })).plan.bebida.banda).toBe("alta");
    expect(f.avisos).toContain("con_calor");
    const { plan } = cifrasDelInforme(datos(carrera()));
    expect(avisosDeCafeina(plan, "17:00")).toContain("por_la_tarde");
    expect(avisosDeCafeina(plan, "16:59")).not.toContain("por_la_tarde");
    expect(avisosDeCafeina(plan, null)).toEqual(["cuenta_el_desayuno"]);
    expect(diaD(plan, { hora_salida: "18:00", logistica: null, fuentes: {} })!.filas.find((x) => x.clave === "cafeina")!.avisos).toEqual(["cuenta_el_desayuno", "por_la_tarde"]);
  });

  it("las frases de los pintores son las de `textoDeAvisoDeCafeina` (un sitio) y las mismas claves que la fila", () => {
    const o = { aplica: true, tope_mg: 200, calor: true, hora_salida: "18:30" };
    expect(avisosDeLaCafeina(o)).toEqual(clavesDeLosAvisosDeCafeina(o).map((a) => textoDeAvisoDeCafeina(a, 200)));
    expect(clavesDeLosAvisosDeCafeina(o)).toEqual(["cuenta_el_desayuno", "con_calor", "por_la_tarde"]);
  });

  it("sin cafeína, ni fila ni avisos", () => {
    const { plan } = cifrasDelInforme(datos(carrera(), { cafeina: false }));
    expect(avisosDeCafeina(plan, "18:00")).toEqual([]);
    expect(filaDeCafeina(carrera(), { cafeina: false })).toBeUndefined();
  });

  it("UN sitio: ni en el texto por reglas de «Hidratos, bebida y sodio» (los pone el pintor), y sin frases prohibidas", () => {
    const e = prepararPorReglas({ carrera: carrera({ hora_salida: "18:00" }), alcance: "personal", respuestas: datos(carrera()).respuestas, adulto: true, prevision: null, entorno: null, hoy: "2027-01-10" });
    const nutricion = e.secciones.find((s) => s.clave === "nutricion")!.texto;
    expect(nutricion).toContain("Cafeína, opcional");
    expect(nutricion).not.toContain("del desayuno y de la víspera");
    expect(nutricion).not.toContain("puede quitarte el sueño");
    for (const a of AVISOS_DE_CAFEINA) expect(buscarFrasesProhibidas(textoDeAvisoDeCafeina(a, 200), { hayCarga: false, hayPrevision: false })).toEqual([]);
  });
});
