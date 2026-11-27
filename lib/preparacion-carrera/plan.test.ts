import { describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import { daHidratos, kmDelTexto } from "./estrategia-avituallamientos";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { cifrasDelInforme, marcadoresDelPlan, textosPorReglas, type DatosDelInforme } from "./informe";
import { entradaDelCatalogoDeFila, type EntradaDelCatalogo } from "./modelo";
import { IDS_DE_REGLA } from "./reglas";

/**
 * Las dos carreras de muestra: filas del fichero REAL del calendario
 * (docs/specs/preparar-carrera/datos/, datos públicos con su fuente), pasadas
 * por `catalogoDesdeJson` y guardadas en `carreras-de-muestra.json` para que
 * las pruebas corran igual en las dos apps.
 */
function carreraDeMuestra(clave: "maraton-sevilla" | "im-barcelona"): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === clave)!;
  return entradaDelCatalogoDeFila({ id: `muestra-${clave}`, lat: null, lon: null, ...fila });
}

const MARATON: DatosDelInforme = {
  carrera: carreraDeMuestra("maraton-sevilla"),
  respuestas: { objetivo: "mejorar", experiencia: "repite", marca_distancia: "media", marca_s: 6300, hidratos_entreno_g_h: "30_a_60" },
  prevision: null,
  adulto: true,
  hoy: "2027-01-10",
};

const IRONMAN: DatosDelInforme = {
  carrera: carreraDeMuestra("im-barcelona"),
  respuestas: { objetivo: "terminar", experiencia: "primera_vez", tiempo_objetivo_min: 750, hidratos_entreno_g_h: "mas_de_60" },
  prevision: null,
  adulto: true,
  hoy: "2027-08-20",
};

describe("kmDelTexto — los km tal como los publica la organización", () => {
  it("listas, decimales con coma, «cada N km» y la meta fuera", () => {
    expect(kmDelTexto("5, 10, 15 y puestos intermedios 7,5/12,5/17,5", 42.2)).toEqual([5, 7.5, 10, 12.5, 15, 17.5]);
    expect(kmDelTexto("20, 25, 30, 35, 40 y meta", 42.2)).toEqual([20, 25, 30, 35, 40]);
    expect(kmDelTexto("aprox. cada 5 km", 21.1)).toEqual([5, 10, 15, 20]);
    expect(kmDelTexto("cada 2,5 km", 10)).toEqual([2.5, 5, 7.5]);
  });

  it("no confunde horas, porcentajes ni distancias de fuera", () => {
    expect(kmDelTexto("a las 10:00 en meta", 42.2)).toBeNull();
    expect(kmDelTexto("km 50 y 90", 42.2)).toBeNull();
    expect(kmDelTexto("sin datos", 42.2)).toBeNull();
  });

  it("qué cuenta como hidratos", () => {
    expect(daHidratos(["agua", "isotónica"])).toBe(true);
    expect(daHidratos(["Geles"])).toBe(true);
    expect(daHidratos(["agua"])).toBe(false);
  });
});

describe("el plan de un maratón (Sevilla 2027, marca de media 1:45:00)", () => {
  const { plan, cifras } = cifrasDelInforme(MARATON);

  it("cifras: duración por la marca, hidratos 30–60, sin bandas de bebida (no hay clima típico)", () => {
    expect(plan.duracion.origen).toBe("marca");
    expect(cifras.hidratos_g_h).toEqual({ min: 30, max: 60 });
    expect(cifras.hidratacion).toEqual({ banda: null, motivo: "sin_datos" });
    expect(cifras.avisos).toEqual(expect.arrayContaining(["sin_clima", "sin_coordenadas"]));
  });

  it("los puestos del reglamento, cada 2,5 km, con lo que dan", () => {
    const t = plan.avituallamientos.tramos[0]!;
    expect(t.tramo).toBe("carrera");
    expect(t.puestos.map((x) => x.km)).toEqual([5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40]);
    expect(t.puestos.find((x) => x.km === 20)!.da).toContain("geles");
    expect(t.hueco_mas_largo).toMatchObject({ desde_km: 0, hasta_km: 5 });
    expect(plan.avituallamientos.llevar_propio).toBe(false);
  });

  it("el calendario de D-28 a D-0, con la regla de cada día", () => {
    const dias = plan.calendario.map((d) => d.dia);
    expect(dias[0]).toBe(-28);
    expect(dias.at(-1)).toBe(0);
    const claves = plan.calendario.flatMap((d) => d.eventos.map((e) => e.clave));
    expect(claves).toEqual(expect.arrayContaining(["intestino_empieza", "afinamiento_empieza", "prevision", "carga_empieza", "nada_nuevo", "comida_previa", "cafeina", "carrera"]));
    expect(plan.calendario.find((d) => d.dia === -7)!.fecha).toBe("2027-02-14");
  });

  it("cada salida lleva su regla y su grado", () => {
    const conTraza = Object.values(plan).filter((v): v is { regla: string; grado: string } => !!v && typeof v === "object" && "regla" in v);
    expect(conTraza.length).toBe(15);
    for (const s of conTraza) {
      expect(IDS_DE_REGLA).toContain(s.regla);
      expect(["alta", "moderada", "baja", "muy_baja", "ausente"]).toContain(s.grado);
    }
    for (const d of plan.calendario) for (const e of d.eventos) expect(IDS_DE_REGLA).toContain(e.regla);
  });

  it("cabe en la columna `cifras` de la base (16 KB)", () => {
    expect(new TextEncoder().encode(JSON.stringify(cifras)).length).toBeLessThan(16384);
  });
});

describe("el plan de un IRONMAN (Calella-Barcelona 2027, objetivo 12 h 30)", () => {
  const { plan, cifras } = cifrasDelInforme(IRONMAN);

  it("hidratos por tramo, dos fuentes, bandas con el clima típico, bici sin % de FTP", () => {
    expect(plan.hidratos.por_tramo).toEqual({ bici: { min: 60, max: 90 }, carrera: { min: 30, max: 60 } });
    expect(plan.hidratos.dos_fuentes).toBe(true);
    expect(cifras.hidratacion.banda).toBe("moderada");
    expect(cifras.sodio.banda).toBe("moderada");
    expect(plan.bici).toMatchObject({ aplica: true, pct_ftp: null });
    expect(cifras.avisos).toEqual(expect.arrayContaining(["pct_ftp_sin_fijar", "sin_puestos_publicados", "llevar_hidratos_propios", "calor_tipico"]));
    expect(plan.ritmo).toMatchObject({ aplica: false, motivo: "triatlon" });
  });

  it("la organización no publicó los puestos: solo sus productos", () => {
    expect(plan.avituallamientos.publicados).toBe(false);
    expect(plan.avituallamientos.productos).not.toBeNull();
  });

  it("aclimatación de D-21 a D-8 por el calor típico del mes", () => {
    expect(plan.calendario.find((d) => d.dia === -21)!.eventos.map((e) => e.clave)).toEqual(expect.arrayContaining(["calor_empieza", "afinamiento_empieza"]));
    expect(plan.calendario.find((d) => d.dia === -8)!.eventos.map((e) => e.clave)).toContain("calor_termina");
  });
});

describe("los textos por reglas", () => {
  it("pasan el validador de frases prohibidas en las dos muestras y con previsión", () => {
    for (const d of [MARATON, IRONMAN, { ...MARATON, respuestas: {} }, { ...IRONMAN, hoy: "2027-09-26" }]) {
      const { plan } = cifrasDelInforme(d);
      for (const s of textosPorReglas(plan, d.carrera)) {
        expect(buscarFrasesProhibidas(s.texto, { hayCarga: plan.carga.aplica, hayPrevision: plan.clima.origen === "prevision" })).toEqual([]);
      }
    }
  });

  it("no hablan de carga en una prueba corta, ni dan bebida por debajo de 60 min", () => {
    const corta: DatosDelInforme = { ...MARATON, carrera: { ...MARATON.carrera, distancia: "10k" }, respuestas: { tiempo_objetivo_min: 55 } };
    const { plan } = cifrasDelInforme(corta);
    const todo = textosPorReglas(plan, corta.carrera).map((s) => s.texto).join(" ");
    expect(plan.carga.aplica).toBe(false);
    expect(todo).toContain("Sin carga de hidratos");
    expect(todo).toContain("no hace falta un plan de bebida");
    expect(todo).not.toMatch(/l\/h|mg\/h/);
  });

  it("los marcadores llevan el texto del código", () => {
    const { plan } = cifrasDelInforme(MARATON);
    const m = marcadoresDelPlan(plan, MARATON.carrera);
    expect(m.hidratos).toBe("30–60 g/h");
    expect(m.ritmo).toMatch(/^\d:\d{2}–\d:\d{2} \/km$/);
    expect(m.cafeina).toBe("hasta 200 mg");
    expect(m.incertidumbre).toBe("±15 min");
  });
});
