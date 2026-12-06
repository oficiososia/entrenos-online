/**
 * EL PLAN DE UNA MEDIA CON CORTE (lo vio el dueño en el móvil, 4-dic: la Media Maratón de
 * Sevilla, corte de 3 h y su objetivo justo en 3 h). Lo que salía en «Resumen»:
 *   · TIEMPO FINAL «2:59:00–3:01:00» con «±1 min» debajo: el ± repetía el rango;
 *   · los «:00» de los segundos, precisión que no hay;
 *   · «sobre 21,098 km»: la media son 21,0975 km, y se lee «21,1 km»;
 *   · «BEBIDA Baja» y «SODIO Al gusto», que no se entienden.
 * El tiempo final se escribe en UN sitio (`fmtTiempoFinal`, rango.ts) y de ahí salen la web,
 * el A4, el marcador de la redacción y la pulsera.
 */
import { describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import { bebidaYSodio, cifrasDelResumen, datosClaveDelInforme } from "./datos-clave-del-informe";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { cifrasDelInforme, marcadoresDelPlan, type DatosDelInforme } from "./informe";
import { entradaDelCatalogoDeFila, type ClimaDelInforme, type InformeDeCarrera } from "./modelo";
import { validarTextoEditado } from "./motor/enmiendas";
import { distanciaDeLaCarrera } from "./disciplina-y-distancia";
import { contextoDelValidador, marcadoresDeLaCarrera, margenSinFuente } from "./motor/redaccion";
import { fmtDistanciaOficial, fmtTiempoFinal } from "./rango";

const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
const base = entradaDelCatalogoDeFila({ id: "muestra-media-sevilla", lat: null, lon: null, ...fila });
const MEDIA = {
  ...base,
  nombre: "Media Maratón de Sevilla",
  distancia: "half_marathon",
  recorrido: { carrera: { distancia_m: 21097.5 } },
  cortes: { resumen: "3 h", textos_oficiales: [], url: null, nota: null },
};

const FRESCO: ClimaDelInforme = { origen: "tipico", aire_max_c: 16, aire_min_c: 7, agua_c: null, humedad_pct: 70, viento_kmh: 10, wbgt_c: null, consultado_at: null, fuente: null };

const DATOS: DatosDelInforme = {
  carrera: MEDIA,
  respuestas: { objetivo: "terminar", experiencia: "primera_vez", tiempo_objetivo_min: 180 },
  prevision: FRESCO,
  adulto: true,
  hoy: "2027-01-10",
};

const { plan, cifras } = cifrasDelInforme(DATOS);
const informe = {
  entradas: { carrera: MEDIA },
  cifras,
  secciones: [{ clave: "gestion", visible: true }],
} as unknown as InformeDeCarrera;

describe("la media de Sevilla, objetivo 3 h: los números del resumen", () => {
  it("la meta es su objetivo ± 1 min (lo que tiene el plan; el corte no se toca)", () => {
    expect(plan.ritmo.tiempo_s).toEqual({ rapido: 10740, lento: 10860 });
  });

  it("el tiempo final, sin «:00» y sin el ± debajo: el rango ya lo dice", () => {
    const r = cifrasDelResumen(informe)!;
    // Arriba, «Tu tiempo» con su ritmo debajo (mejora 8); el ± no sale en ninguna.
    const t = r.grandes.find((d) => d.k === "Tu tiempo")!;
    expect(t.v).toBe("2:59–3:01");
    expect(JSON.stringify(r)).not.toContain("±");
    // La columna fija de la web dice lo mismo (un concepto, un sitio).
    expect(datosClaveDelInforme(informe)!.datos.find((d) => d.k === "Tiempo final")!.v).toBe(t.v);
  });

  it("el marcador de la redacción es el mismo rango, y no hay otro marcador de margen que lo repita", () => {
    const m = marcadoresDelPlan(plan, MEDIA);
    expect(m.tiempo_previsto).toBe("2:59–3:01");
    expect(m.margen).toBeUndefined();
  });

  it("la distancia: «21,1 km», no «21,098 km» (el maratón sigue siendo 42,195 km)", () => {
    expect(distanciaDeLaCarrera(MEDIA).texto).toBe("21,1 km");
    expect(marcadoresDeLaCarrera(MEDIA, { clima: null, luz: null, avituallamientos: [] }).distancia).toBe("21,1 km");
    expect(distanciaDeLaCarrera(base).texto).toBe("42,195 km");
  });

  it("la bebida y el sodio dicen qué hacer, no el nombre de la banda; y sin cifras por hora", () => {
    // La bebida y el sodio bajaron del resumen a «Comer y beber» (mejora 8): `bebidaYSodio`.
    const pequenas = bebidaYSodio(informe.cifras!);
    const bebida = pequenas.find((d) => d.k === "Bebida")!;
    const sodio = pequenas.find((d) => d.k === "Sodio")!;
    expect(bebida.v).not.toBe("Baja");
    expect(bebida.v).toMatch(/sed/i);
    expect(sodio.v).not.toBe("Al gusto");
    expect(sodio.v).toMatch(/aparte/i);
    const ctx = contextoDelValidador(cifras);
    for (const d of pequenas) expect(buscarFrasesProhibidas(`${d.k}: ${d.v}.`, ctx)).toEqual([]);
  });

  it("los validadores siguen cuadrando: una enmienda con «2:59–3:01» y «21,1 km» pasa; un ± que no es el del plan, no", () => {
    const estructura = { entradas: { carrera: MEDIA, clima: FRESCO, respuestas: DATOS.respuestas }, cifras, secciones: [] } as unknown as Parameters<typeof validarTextoEditado>[1];
    expect(validarTextoEditado("Tu meta: 2:59–3:01, sobre 21,1 km.", estructura)).toEqual([]);
    expect(validarTextoEditado("Tu meta: 2:58–3:02.", estructura).map((x) => x.clave)).toContain("cifra_sin_fuente");
    expect(margenSinFuente("Tu meta es 2:59–3:01, con un margen de 5 min.", cifras)).toContain("5 min");
  });
});

describe("fmtTiempoFinal: el tiempo final en un sitio", () => {
  it("minutos redondos: sin segundos; con más de una hora, «h:mm»", () => {
    expect(fmtTiempoFinal({ rapido: 10740, lento: 10860 })).toBe("2:59–3:01");
    expect(fmtTiempoFinal({ rapido: 6540, lento: 6540 })).toBe("1:49");
  });

  it("una banda de al menos un minuto con segundos (la marca por Riegel): redondeada al minuto", () => {
    expect(fmtTiempoFinal({ rapido: 13135, lento: 13255 })).toBe("3:39–3:41");
  });

  it("menos de una hora: en minutos, con su unidad («45–47 min», no «45:00–47:00»)", () => {
    expect(fmtTiempoFinal({ rapido: 2700, lento: 2820 })).toBe("45–47 min");
  });

  it("una banda de menos de un minuto conserva los segundos (si no, no se vería)", () => {
    expect(fmtTiempoFinal({ rapido: 10770, lento: 10830 })).toBe("2:59:30–3:00:30");
  });
});

describe("fmtDistanciaOficial: la distancia oficial, sin precisión falsa", () => {
  it("metros exactos, tal cual; medio metro (la media), a un decimal", () => {
    expect(fmtDistanciaOficial(42195)).toBe("42,195 km");
    expect(fmtDistanciaOficial(10000)).toBe("10 km");
    expect(fmtDistanciaOficial(21097.5)).toBe("21,1 km");
  });
});
