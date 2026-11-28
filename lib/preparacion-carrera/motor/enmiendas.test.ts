import { describe, expect, it } from "vitest";

import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { lugarDeFila, type LugarDelEntorno } from "../entorno-del-informe";
import { entradaDelCatalogoDeFila, type ClimaDelInforme, type EntradaDelCatalogo } from "../modelo";
import {
  aplicarEnmiendas,
  arrastrar,
  entradasConEnmiendas,
  leerRutaDeEnmienda,
  motivoDeVersionNueva,
  rangoEditable,
  serializacionCanonica,
  validacionFinal,
  validarEnmienda,
  validarTextoEditado,
  valorEnRango,
  type EnmiendaDelMotor,
} from "./enmiendas";
import { prepararPorReglas, type EntradasDelMotor, type EstructuraDelInforme } from "./preparar";

/** Las enmiendas del entrenador encima de la estructura del motor (MOTOR-UNICO §3.3), sin base. */

function carrera(): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return entradaDelCatalogoDeFila({ id: "cat-sevilla", ...fila, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica });
}
const LUGARES = (ENTORNO["maraton-sevilla"].entorno as Array<Record<string, unknown>>).map(lugarDeFila).filter((x): x is LugarDelEntorno => x !== null);
const PREVISION: ClimaDelInforme = { origen: "prevision", aire_max_c: 27, aire_min_c: 14, agua_c: null, humedad_pct: 50, viento_kmh: 10, wbgt_c: 24, consultado_at: null, fuente: "Open-Meteo" };

const entradas = (o: Partial<EntradasDelMotor> = {}): EntradasDelMotor => ({
  carrera: carrera(),
  alcance: "personal",
  respuestas: { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300, hidratos_entreno_g_h: "30_a_60" },
  adulto: true,
  prevision: null,
  entorno: LUGARES,
  hoy: "2027-01-10",
  ...o,
});

const E: EstructuraDelInforme = prepararPorReglas(entradas());
let n = 0;
const enmienda = (ruta: string, despues: unknown, o: Partial<EnmiendaDelMotor> = {}): EnmiendaDelMotor => ({
  id: `e${++n}`,
  ruta,
  despues,
  version_n: 1,
  creada_at: `2027-01-10T10:00:${String(n).padStart(2, "0")}Z`,
  retirada_at: null,
  conflicto_en: null,
  ...o,
});
const claves = (r: Array<{ clave: string }>) => r.map((x) => x.clave);

describe("leerRutaDeEnmienda (la forma del CHECK de la base)", () => {
  it("lee las cinco y rechaza lo demás", () => {
    expect(leerRutaDeEnmienda("texto.resumen")).toEqual({ tipo: "texto", clave: "resumen" });
    expect(leerRutaDeEnmienda("nota.cabecera")).toEqual({ tipo: "nota" });
    expect(leerRutaDeEnmienda("ocultar.entorno")).toEqual({ tipo: "ocultar", clave: "entorno" });
    expect(leerRutaDeEnmienda("respuesta.tiempo_objetivo_min")).toEqual({ tipo: "respuesta", clave: "tiempo_objetivo_min" });
    expect(leerRutaDeEnmienda("parametro.r1.techo_absoluto_gh")).toEqual({ tipo: "parametro", regla: "R1", clave: "techo_absoluto_gh" });
    for (const mala of ["texto.inventada", "nota.pie", "texto.nota", "respuesta.peso", "cifra.hidratos", "texto.Resumen", "parametro.r1"]) expect(leerRutaDeEnmienda(mala), mala).toBeNull();
  });

  it("la respuesta y el parámetro generan otra versión; el texto, no", () => {
    expect(motivoDeVersionNueva("respuesta.marca_s")).toBe("respuestas");
    expect(motivoDeVersionNueva("parametro.r1.techo_absoluto_gh")).toBe("parametros");
    expect(motivoDeVersionNueva("texto.resumen")).toBeNull();
  });
});

describe("validarTextoEditado (D3: solo números que ya están en el informe)", () => {
  it("acepta los números del informe y los marcadores", () => {
    expect(validarTextoEditado("Sal a las 08:30 y toma {{hidratos}} desde el principio.", E)).toEqual([]);
    expect(validarTextoEditado("Entre 30 y 60 gramos por hora, como entrenamos.", E)).toEqual([]);
  });

  it("rechaza la cifra inventada, el número en letras y el marcador que no existe", () => {
    expect(claves(validarTextoEditado("Toma 137 g cada hora.", E))).toContain("cifra_sin_fuente");
    expect(claves(validarTextoEditado("Toma noventa gramos por hora.", E))).toContain("numero_en_letras");
    expect(claves(validarTextoEditado("Mira {{desnivel}}.", E))).toContain("marcador_desconocido");
  });

  it("rechaza las frases prohibidas, el correo, el teléfono y los enlaces fuera de las fuentes", () => {
    expect(claves(validarTextoEditado("Bebe todo lo que puedas.", E))).toContain("beber_de_mas");
    expect(claves(validarTextoEditado("Escríbeme a pepe@club.es.", E))).toContain("correo");
    expect(claves(validarTextoEditado("Llámame al +34 600 123 456.", E))).toContain("telefono");
    expect(claves(validarTextoEditado("Mira https://ejemplo.com/plan.", E))).toContain("enlace_fuera_de_fuentes");
    const fuente = Object.values(E.entradas.carrera!.fuentes)[0]!;
    expect(claves(validarTextoEditado(`La organización lo explica en ${fuente}`, E))).not.toContain("enlace_fuera_de_fuentes");
  });

  it("sin previsión no dice que hará calor; con ella, sí", () => {
    expect(claves(validarTextoEditado("Hará calor: sal tranquilo.", E))).toContain("calor_sin_prevision");
    expect(validarTextoEditado("Hará calor: sal tranquilo.", prepararPorReglas(entradas({ hoy: "2027-02-16", prevision: PREVISION })))).toEqual([]);
  });

  it("por debajo de una hora, nada de plan de bebida", () => {
    const corta = prepararPorReglas(entradas({ carrera: { ...carrera(), distancia: "10k" }, respuestas: { tiempo_objetivo_min: 45 } }));
    expect(claves(validarTextoEditado("Sigue tu plan de bebida en cada puesto.", corta))).toContain("bebida_en_prueba_corta");
    expect(claves(validarTextoEditado("No hace falta un plan de bebida: bebe si tienes sed.", corta))).not.toContain("bebida_en_prueba_corta");
  });

  it("el tope: 1.200 el texto, 600 la nota", () => {
    expect(claves(validarTextoEditado("Sal tranquilo. ".repeat(100), E))).toContain("demasiado_largo");
    expect(claves(validarTextoEditado("Sal tranquilo. ".repeat(50), E, 600))).toContain("demasiado_largo");
  });
});

describe("validarEnmienda (antes de guardarla)", () => {
  it("texto, nota y ocultar", () => {
    expect(validarEnmienda("texto.resumen", "Sal a {{ritmo}}.", E)).toMatchObject({ ok: true });
    expect(validarEnmienda("texto.resumen", "Toma 137 g.", E)).toMatchObject({ ok: false, motivo: "no_pasa_el_validador" });
    expect(validarEnmienda("texto.material", "Lleva gorra.", E)).toMatchObject({ ok: false, motivo: "seccion_sin_texto" });
    expect(validarEnmienda("nota.cabecera", "Lo hablamos el jueves.", E)).toMatchObject({ ok: true });
    expect(validarEnmienda("ocultar.entorno", true, E)).toMatchObject({ ok: true });
    expect(validarEnmienda("ocultar.nutricion", true, E)).toMatchObject({ ok: false, motivo: "no_ocultable" });
  });

  it("la respuesta, con la misma regla que la base", () => {
    expect(validarEnmienda("respuesta.tiempo_objetivo_min", 210, E)).toMatchObject({ ok: true });
    expect(validarEnmienda("respuesta.tiempo_objetivo_min", 5, E)).toMatchObject({ ok: false, motivo: "respuesta_no_valida" });
    expect(validarEnmienda("respuesta.objetivo", "ganar", E)).toMatchObject({ ok: false });
    expect(validarEnmienda("respuesta.objetivo", "competir", prepararPorReglas(entradas({ alcance: "generico" })))).toMatchObject({ ok: false, motivo: "no_en_el_generico" });
  });

  it("el parámetro, dentro de su `rango_editable` (D2: las cifras cambian así)", () => {
    expect(rangoEditable("R1", "techo_absoluto_gh")).toEqual({ rango: { min: 60, max: 90 }, porDefecto: 90 });
    expect(validarEnmienda("parametro.r1.techo_absoluto_gh", 80, E)).toMatchObject({ ok: true });
    expect(validarEnmienda("parametro.r1.techo_absoluto_gh", 95, E)).toMatchObject({ ok: false, motivo: "fuera_de_rango" });
    expect(validarEnmienda("parametro.r3.umbral_min", 80, E)).toMatchObject({ ok: false, motivo: "parametro_no_editable" });
    expect(validarEnmienda("parametro.r9.pct_ftp", { ironman: { min: 65, max: 70 } }, E)).toMatchObject({ ok: true });
    expect(validarEnmienda("parametro.r11.mg_max_toma", 300, E)).toMatchObject({ ok: false });
  });

  it("valorEnRango: misma forma, cada número dentro y min ≤ max", () => {
    expect(valorEnRango({ min: 30, max: 50 }, { min: 30, max: 60 }, { min: 20, max: 60 })).toBe(true);
    expect(valorEnRango({ min: 50, max: 30 }, { min: 30, max: 60 }, { min: 20, max: 60 })).toBe(false);
    expect(valorEnRango(40, { min: 30, max: 60 }, { min: 20, max: 60 })).toBe(false);
  });
});

describe("entradasConEnmiendas (lo que genera la versión nueva)", () => {
  it("aplica respuestas y parámetros en orden; la última manda y lo retirado no cuenta", () => {
    const r = entradasConEnmiendas({ respuestas: E.entradas.respuestas, parametros: null }, [
      enmienda("respuesta.tiempo_objetivo_min", 220),
      enmienda("respuesta.tiempo_objetivo_min", 210),
      enmienda("parametro.r1.techo_absoluto_gh", 80),
      enmienda("respuesta.objetivo", "competir", { retirada_at: "2027-01-11T00:00:00Z" }),
      enmienda("texto.resumen", "Sal tranquilo."),
    ]);
    expect(r.respuestas.tiempo_objetivo_min).toBe(210);
    expect(r.respuestas.objetivo).toBe("mejorar");
    expect(r.parametros).toEqual({ R1: { techo_absoluto_gh: 80 } });
  });
});

describe("aplicarEnmiendas", () => {
  it("el texto del entrenador con los marcadores puestos, la nota arriba y la sección oculta", () => {
    const { estructura, conflictos } = aplicarEnmiendas(E, [
      enmienda("texto.resumen", "Toma {{hidratos}} y sal a {{ritmo}}."),
      enmienda("nota.cabecera", "Lo repasamos el jueves."),
      enmienda("ocultar.entorno", true),
    ]);
    expect(conflictos).toEqual([]);
    expect(estructura.secciones[0]).toMatchObject({ clave: "nota", origen: "entrenador", texto: "Lo repasamos el jueves.", titulo: "Nota de tu entrenador" });
    const resumen = estructura.secciones.find((s) => s.clave === "resumen")!;
    expect(resumen).toMatchObject({ origen: "entrenador", marcadores: ["hidratos", "ritmo"] });
    expect(resumen.texto).toMatch(/^Toma 30–60 g\/h y sal a \d:\d{2}–\d:\d{2} \/km\.$/);
    expect(estructura.secciones.find((s) => s.clave === "entorno")!.visible).toBe(false);
    // La original no se toca.
    expect(E.secciones.find((s) => s.clave === "entorno")!.visible).toBe(true);
  });

  it("volver a mostrar: la última de la ruta manda", () => {
    const { estructura } = aplicarEnmiendas(E, [enmienda("ocultar.entorno", true), enmienda("ocultar.entorno", false)]);
    expect(estructura.secciones.find((s) => s.clave === "entorno")!.visible).toBe(true);
  });

  it("lo que no se puede aplicar sale como conflicto y no se aplica", () => {
    const g = prepararPorReglas(entradas({ alcance: "generico" }));
    const { estructura, conflictos } = aplicarEnmiendas(g, [enmienda("texto.dias_previos", "Afina la semana."), enmienda("texto.tiempo", "Hará calor.")]);
    expect(conflictos.map((c) => c.motivo)).toEqual(["seccion_fuera", "no_pasa_el_validador"]);
    expect(estructura.secciones.find((s) => s.clave === "tiempo")!.origen).toBe("reglas");
  });
});

describe("arrastrar entre versiones (§3.3: conflictos a, b, c)", () => {
  it("(a) cambió el valor de un marcador que usa su texto", () => {
    const nueva = prepararPorReglas(entradas({ parametros: { R1: { banda_media_gh: { min: 40, max: 60 } } } }));
    const r = arrastrar([enmienda("texto.resumen", "Toma {{hidratos}} desde el principio.")], E, nueva);
    expect(r.conflictos).toMatchObject([{ motivo: "marcador_cambiado" }]);
    // Se arrastra: el texto ya va con la cifra nueva, pero bloquea hasta que se confirme.
    expect(r.estructura.secciones.find((s) => s.clave === "resumen")!.texto).toBe("Toma 40–60 g/h desde el principio.");
  });

  it("(b) su texto ya no pasa con la estructura nueva", () => {
    const conPrevision = prepararPorReglas(entradas({ hoy: "2027-02-16", prevision: PREVISION }));
    const tipica = prepararPorReglas(entradas({ hoy: "2027-02-16" }));
    const r = arrastrar([enmienda("texto.tiempo", "Hará calor: sal tranquilo.")], conPrevision, tipica);
    expect(r.conflictos).toMatchObject([{ motivo: "no_pasa_el_validador", claves: ["calor_sin_prevision"] }]);
  });

  it("(c) su sección ya no está", () => {
    const sinEntorno = { ...E, secciones: E.secciones.filter((s) => s.clave !== "entorno") };
    const r = arrastrar([enmienda("texto.entorno", "Hay un parque al lado.")], E, sinEntorno);
    expect(r.conflictos).toMatchObject([{ motivo: "seccion_fuera" }]);
  });

  it("sin cambios, sin conflictos; y una marcada por el servidor sigue en conflicto hasta que se vuelva a guardar", () => {
    expect(arrastrar([enmienda("texto.resumen", "Sal tranquilo.")], E, E).conflictos).toEqual([]);
    const marcada = enmienda("texto.resumen", "Sal tranquilo.", { version_n: 1, conflicto_en: 2 });
    expect(aplicarEnmiendas(E, [marcada]).conflictos).toMatchObject([{ motivo: "marcada" }]);
    const confirmada = enmienda("texto.resumen", "Sal tranquilo.", { version_n: 2 });
    expect(aplicarEnmiendas(E, [marcada, confirmada]).conflictos).toEqual([]);
  });
});

describe("validacionFinal (al aprobar)", () => {
  it("todo válido y sin conflictos: se puede aprobar", () => {
    const { validacion, estructura } = validacionFinal(E, [enmienda("texto.resumen", "Sal a {{ritmo}}."), enmienda("ocultar.entorno", true)]);
    expect(validacion).toMatchObject({ ok: true, rechazos: {}, conflictos: [], entradasIaLimpias: true });
    expect(validacion.validas).toBe(validacion.conTexto);
    expect(estructura.secciones.find((s) => s.clave === "resumen")!.origen).toBe("entrenador");
  });

  it("una enmienda en conflicto o un texto del motor que no pasa: no", () => {
    const g = prepararPorReglas(entradas({ alcance: "generico" }));
    expect(validacionFinal(g, [enmienda("texto.dias_previos", "Afina.")]).validacion.ok).toBe(false);
    const mala = { ...E, secciones: E.secciones.map((s) => (s.clave === "resumen" ? { ...s, texto: "Bebe todo lo que puedas." } : s)) };
    expect(validacionFinal(mala, []).validacion.rechazos.resumen).toContain("beber_de_mas");
  });

  it("la serialización canónica no depende del orden de las claves", () => {
    const otra = { secciones: E.secciones, cifras: E.cifras, entradas_ia: E.entradas_ia, entradas: { ...E.entradas } };
    expect(serializacionCanonica(otra)).toBe(serializacionCanonica(E));
  });
});
