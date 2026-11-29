import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { filasDeCifras } from "@/components/competiciones/informe-denso";
import { CONTACTO_DATOS, RESPONSABLE_NOMBRE } from "@/lib/legal/titular";
import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import MUESTRAS from "@/lib/preparacion-carrera/carreras-de-muestra.json";
import { MARCA_DE_VISTA_PREVIA } from "@/lib/preparacion-carrera/guia-html";
import { DESCARGO_CORTO, LAS_CIFRAS_SON_BANDAS, SENALES_DE_ALARMA } from "@/lib/preparacion-carrera/guia-textos";
import { htmlDelInforme } from "@/lib/preparacion-carrera/informe-html";
import { entradaDelCatalogoDeFila, type SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import type { EntornoDelInforme, LugarDelEntorno } from "@/lib/preparacion-carrera/entorno-del-informe";
import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";
import { CATALOGO_DE_MUESTRA, carreraConGeles, RESPUESTAS_CON_TOMAS } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";
import { COLORES_DE_POSITRON, encuadre } from "@/lib/preparacion-carrera/mapa/base";
import { planoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import type { LatLon as LatLonDelTest } from "@/lib/preparacion-carrera/mapa/trazado";
import { codigoCortoDelInforme, recuadroDePrivacidadDelExterno } from "@/lib/preparacion-carrera/pintar-aviso-del-externo";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";

import { anchoEnEm, cifraParaLaPersona, ID_DEL_INFORME, InformeCarrera, lineasDePrivacidadDelExterno, pieDeCifra, tiempoEnHorasYMinutos, titularDelInforme, type DatosDelInformePersonal } from "./informe-carrera";

/** El informe personal en papel: lo que ve la persona, con el sistema de la guía; nada del entrenador. */
const carrera = entradaDelCatalogoDeFila({ id: "k", ...(MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")! });
const e = prepararPorReglas({
  carrera,
  alcance: "personal",
  respuestas: { objetivo: "terminar", tiempo_objetivo_min: 240, marca_s: 6000, marca_distancia: "media" },
  adulto: true,
  prevision: null,
  entorno: [],
  hoy: "2026-11-28",
});
const NOTA: SeccionDelInforme = { clave: "nota", titulo: "Nota de tu entrenador", texto: "Sal tranquila y disfruta.", fuentes: [], origen: "entrenador", visible: true };

function datos(secciones: readonly SeccionDelInforme[] = e.secciones, cifras = e.cifras): DatosDelInformePersonal {
  return { carrera: e.entradas.carrera!, cifras, secciones, respuestas: e.entradas.respuestas, version: 3, fecha: "2026-11-28", hoy: "2026-11-28", para: "Laura", entrenador: "Club de Prueba" };
}
const pintar = (secciones?: readonly SeccionDelInforme[], marca: string | null = null, cifras = e.cifras) => renderToStaticMarkup(<InformeCarrera datos={datos(secciones, cifras)} marcaDePrueba={marca} />);

/** El trozo del HTML de una sección (de su `data-seccion` a la siguiente). */
function trozo(html: string, clave: string): string {
  const i = html.indexOf(`data-seccion="${clave}"`);
  if (i < 0) return "";
  const j = html.indexOf("data-seccion=", i + 1);
  return html.slice(i, j < 0 ? undefined : j);
}

describe("InformeCarrera", () => {
  it("la portada: la carrera, para quién y su objetivo, quién lo prepara y el recuadro de TEXTOS §4.2 ANTES de cualquier cifra", () => {
    const html = pintar();
    expect(html).toContain(`id="${ID_DEL_INFORME}"`);
    expect(html).toContain("Informe personal");
    expect(html).toContain(carrera.nombre);
    expect(html).toContain("Para Laura · Terminar en 4 h");
    expect(html).toContain("Club de Prueba");
    expect(html).toContain("Antes de usar este informe");
    expect(html).toContain("No es consejo médico, dietético ni sanitario");
    expect(html).toContain("en especial diuréticos o antiinflamatorios");
    expect(html).toContain("Manda siempre el reglamento oficial");
    expect(html.indexOf("Antes de usar este informe")).toBeLessThan(html.indexOf('class="cifras-grandes"'));
    expect(html).toContain("Versión 3");
  });

  it("las cifras en grande, con su unidad aparte; los avisos de la bebida (§4.3) junto a ellas", () => {
    const html = pintar();
    expect(html).toContain('data-cifra="hidratos"');
    expect(html).toMatch(/\d+–\d+<small> g\/h<\/small>/);
    expect(html).toContain('data-cifra="ritmo"');
    expect(html).toContain(LAS_CIFRAS_SON_BANDAS);
    expect(html).toContain(SENALES_DE_ALARMA);
    expect(html.indexOf('class="cifras-grandes"')).toBeLessThan(html.indexOf(SENALES_DE_ALARMA));
  });

  it("sin reglas, grados ni claves internas", () => {
    const html = pintar();
    expect(html).not.toMatch(/R\d{1,2} · (alta|moderada|baja)/);
    expect(html).not.toMatch(/sin_datos|menos_de_60_min|sin_marca/);
  });

  it("la nota del entrenador va arriba, antes de las cifras", () => {
    const html = pintar([NOTA, ...e.secciones]);
    expect(html).toContain("Sal tranquila y disfruta.");
    expect(html).toContain("Nota de Club de Prueba");
    expect(html.indexOf("Sal tranquila y disfruta.")).toBeLessThan(html.indexOf('class="cifras-grandes"'));
  });

  it("lo oculto no sale: ni su texto, ni sus cifras, ni el calendario (el afinamiento es de «Días previos»)", () => {
    const previos = e.secciones.find((s) => s.clave === "dias_previos")!;
    expect(pintar()).toContain('data-cifra="afinamiento"');
    expect(pintar()).toContain('class="calendario"');
    const html = pintar(e.secciones.map((s) => (s.clave === "dias_previos" ? { ...s, visible: false } : s)));
    expect(html).not.toContain(`aria-label="${previos.titulo}"`);
    expect(html).not.toContain('data-cifra="afinamiento"');
    expect(html).not.toContain('class="calendario"');
  });

  /*
   * QA 29-nov (Carla): las reglas dejan «Material y normativa» SIN texto, y el
   * pintor tiraba la sección entera con su lista (había datos: los perdía).
   * Ahora sale con su lista y «Lo que puede descalificarte», que siempre dice
   * al menos dónde está el reglamento completo.
   */
  it("«Material y normativa» sin texto: sale con su lista y la normativa, no se pierde", () => {
    const sinTexto = e.secciones.map((s) => (s.clave === "material" ? { ...s, texto: "" } : s));
    const material = trozo(pintar(sinTexto), "material");
    expect(material).not.toBe("");
    expect(material).toContain('class="material"');
    expect(material).toContain("Lo que puede descalificarte");
    expect(material).toContain("Todo lo demás: el reglamento completo");
  });

  it("«Material y normativa» oculta: sin lista, pero la normativa sigue (como en la guía y en Nexo)", () => {
    const oculta = e.secciones.map((s) => (s.clave === "material" ? { ...s, visible: false } : s));
    const material = trozo(pintar(oculta), "material");
    expect(material).not.toContain('class="material"');
    expect(material).toContain("Lo que puede descalificarte");
  });

  it("una sección sin texto ni bloque no sale (ni su cabecera vacía)", () => {
    const sinTexto = e.secciones.map((s) => (s.clave === "gestion" ? { ...s, texto: "" } : s));
    expect(trozo(pintar(sinTexto), "gestion")).toBe("");
  });

  it("la llegada con las dos horas iguales sale una vez (QA 29-nov: «Tu llegada 12:45–12:45»)", () => {
    const luz = { ...e.cifras.luz!, amanecer: "08:07", puesta: "17:38", llegada_desde: "12:45", llegada_hasta: "12:45" };
    const html = pintar(undefined, null, { ...e.cifras, luz });
    expect(html).toContain("Tu llegada <strong>12:45</strong>");
    expect(html).not.toContain("12:45–12:45");
  });

  it("la marca de vista previa, solo si se pide", () => {
    expect(pintar()).not.toContain(MARCA_DE_VISTA_PREVIA);
    expect(pintar(undefined, MARCA_DE_VISTA_PREVIA)).toContain(MARCA_DE_VISTA_PREVIA);
  });
});

describe("cifraParaLaPersona", () => {
  const filas = filasDeCifras(e.cifras.plan as PlanDelInforme, e.cifras, e.entradas.respuestas);
  it("separa la unidad y traduce las bandas; lo que no hay, fuera", () => {
    const de = (k: string) => cifraParaLaPersona(filas.find((f) => f.clave === k)!);
    expect(de("hidratos")).toMatchObject({ unidad: "g/h" });
    expect(de("duracion")).toEqual({ cifra: "4 h", unidad: null });
    const base = filas.find((f) => f.clave === "bebida")!;
    expect(cifraParaLaPersona({ ...base, valor: "moderada" })).toEqual({ cifra: "Moderada", unidad: null });
    expect(cifraParaLaPersona({ ...base, valor: "menos_de_60_min" })).toEqual({ cifra: "Según la sed", unidad: null });
    expect(cifraParaLaPersona({ ...base, valor: "sin_datos" })).toBeNull();
    expect(cifraParaLaPersona({ ...base, clave: "ritmo", valor: "—" })).toBeNull();
  });

  it("«3 h 45 min»: los minutos van de unidad", () => {
    const base = filas.find((f) => f.clave === "duracion")!;
    expect(cifraParaLaPersona({ ...base, valor: "3 h 45 min" })).toEqual({ cifra: "3 h 45", unidad: "min" });
  });
});

describe("las cifras de tiempo", () => {
  it("el tiempo final de horas, en h:mm con su unidad (redondeado hacia fuera); el de minutos, tal cual", () => {
    expect(tiempoEnHorasYMinutos("3:28:30–3:38:30")).toBe("3:28–3:39");
    expect(tiempoEnHorasYMinutos("45:10–47:20")).toBeNull();
    const base = filasDeCifras(e.cifras.plan as PlanDelInforme, e.cifras, e.entradas.respuestas).find((f) => f.clave === "tiempo")!;
    expect(cifraParaLaPersona({ ...base, valor: "3:28:30–3:38:30" })).toEqual({ cifra: "3:28–3:39", unidad: "h" });
    expect(cifraParaLaPersona({ ...base, valor: "45:10–47:20" })).toEqual({ cifra: "45:10–47:20", unidad: null });
  });

  it("en UNA línea con la unidad al lado: cada cifra lleva lo que mide (--em) para bajar de tamaño en su tarjeta, no se parte", () => {
    const html = pintar();
    expect(html).not.toMatch(/class="cifra-valor larga/);
    expect(html).toMatch(/data-cifra="ritmo"[^]*?class="cifra-valor" style="--em:\d+(\.\d+)?"[^>]*>\d:\d{2}–\d:\d{2}<small> \/km<\/small>/);
  });

  it("lo que mide una cifra: más letras o más anchas, más; la unidad pequeña cuenta menos", () => {
    expect(anchoEnEm("Moderada", null)).toBeGreaterThan(anchoEnEm("Alta", null));
    expect(anchoEnEm("Moderada", null)).toBeGreaterThan(5);
    expect(anchoEnEm("14–21", "días")).toBeLessThan(anchoEnEm("14–21 días", null));
  });

  it("un solo tiempo, o dos que quedan iguales en h:mm, una vez", () => {
    expect(tiempoEnHorasYMinutos("3:30:00")).toBe("3:30");
    expect(tiempoEnHorasYMinutos("3:30:00–3:30:00")).toBe("3:30");
  });

  /*
   * Objetivo 4 h y marca de media 1:40 (maratón 3:28–3:38): el objetivo es más
   * lento que la marca y, por la doctrina del 29-nov, el RITMO y el TIEMPO FINAL
   * van al OBJETIVO (R7) con un aviso; el pie de cada cifra dice de dónde sale.
   */
  it("con objetivo más lento que la marca, las cifras van al objetivo y lo dicen", () => {
    const plan = e.cifras.plan as PlanDelInforme;
    expect(plan.duracion.origen).toBe("objetivo");
    expect(plan.ritmo.origen).toBe("objetivo");
    expect(plan.ritmo.objetivo_mas_lento_que_la_marca).toBe(true);
    expect(plan.avisos).toContain("objetivo_mas_lento_que_la_marca");
    expect(pieDeCifra("duracion", plan)).toBe("tu objetivo");
    expect(pieDeCifra("tiempo", plan)).toBe("en meta, según tu objetivo");
    expect(pieDeCifra("ritmo", plan)).toBe("por km, según tu objetivo");
    const html = pintar();
    expect(html).toContain("en meta, según tu objetivo");
    expect(html).not.toContain("según tu marca reciente");
    const gestion = e.secciones.find((s) => s.clave === "gestion")!.texto;
    expect(gestion).toMatch(/^Por tu objetivo: /);
    expect(gestion).toContain("Tu objetivo es más lento de lo que indica tu marca reciente: el plan va a tu objetivo.");
    const deLaMarca = { ...plan, ritmo: { ...plan.ritmo, origen: "marca" as const } };
    expect(pieDeCifra("tiempo", deLaMarca)).toBe("en meta, según tu marca reciente");
    expect(pieDeCifra("ritmo", deLaMarca)).toBe("por km, según tu marca reciente");
  });
});

describe("titularDelInforme", () => {
  it("quién y a qué va; sin nombre (una petición), sin inventarlo", () => {
    expect(titularDelInforme("Laura", { objetivo: "mejorar", tiempo_objetivo_min: 95 })).toBe("Para Laura · Mejorar tu marca en 1 h 35 min");
    expect(titularDelInforme(null, { objetivo: "terminar" })).toBe("Tu plan para el día D · Terminar");
  });
});

describe("htmlDelInforme", () => {
  const recursos = { letra: "/*letra*/", estilo: "/*estilo*/" };
  it("un documento entero: la letra y el CSS dentro, la página A4 con el descargo en el pie (TEXTOS §4.1) y la portada a sangre", () => {
    const html = htmlDelInforme({ datos: datos(), aprobada: true }, recursos);
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain("/*letra*/");
    expect(html).toContain("/*estilo*/");
    expect(html).toContain("@page{size:210mm 297mm");
    expect(html).toContain("@page:first{margin:0");
    expect(html).toContain(DESCARGO_CORTO);
    expect(html).toContain("counter(pages)");
    expect(html).not.toContain(MARCA_DE_VISTA_PREVIA);
    expect(html).not.toContain("print()");
  });

  it("sin aprobar, con la marca; al abrir para guardar, el diálogo de imprimir", () => {
    expect(htmlDelInforme({ datos: datos(), aprobada: false }, recursos)).toContain(MARCA_DE_VISTA_PREVIA);
    expect(htmlDelInforme({ datos: datos(), aprobada: true, imprimirAlAbrir: true }, recursos)).toContain("print()");
  });
});

/* ── «Tus tomas», dentro de «Hidratos, bebida y sodio» (NUTRICION-TOMAS §6) ─ */

describe("Tus tomas en el A4", () => {
  const t = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA });
  const SUPER: LugarDelEntorno = { tipo: "supermercado", nombre: "Súper de la esquina", lat: 39.4, lon: -0.3, distancia_m: 450, subtipo: null, referencia: "salida", osm: "node/1", datos: { horario: "Mo-Sa 09:00-21:30" } };
  const entorno: EntornoDelInforme = { fecha: "2026-12-06", referencia: "salida", lugares: [SUPER] };
  const papel = (o: Partial<DatosDelInformePersonal> = {}) =>
    renderToStaticMarkup(
      <InformeCarrera
        datos={{ carrera: t.entradas.carrera!, cifras: t.cifras, secciones: t.secciones, respuestas: t.entradas.respuestas, version: 1, fecha: null, hoy: "2026-11-29", para: "Carla", entrenador: "Club de Prueba", entorno, ...o }}
        marcaDePrueba={null}
      />,
    );

  it("va en «Hidratos, bebida y sodio»: la tabla, lo que lleva y lo que da la carrera con lo que dice la organización y si cuenta en su plan", () => {
    const n = trozo(papel(), "nutricion");
    expect(n).toContain('data-bloque="tomas"');
    expect(n).toContain("Tus tomas");
    expect(n).toMatch(/banda 30–60 g\/h · con lo que llevas ≈ \d+ g\/h/);
    expect(n).toContain("Tu gel · Maurten · Gel 100");
    // Nuestro dibujo del producto, en línea delante de «Qué» (14 px: cabe en el A4).
    expect(n).toMatch(/<td><svg[^>]*width="14"[^>]*data-dibujo="gel"/);
    expect(n).toContain("100 mg");
    expect(n).toMatch(/Llevas:<\/strong> \d+ × Maurten · Gel 100 \(1 de reserva\)/);
    expect(n).toContain("Lo que da la carrera");
    expect(n).toContain("«gel de naranja sin cafeína»");
    expect(n).toContain("¿Cuenta en tu plan?");
    expect(n).toContain("No cuenta en tu plan: no lo has probado en tus entrenos → sigue con el tuyo");
    expect(n).not.toContain("segunda mitad");
    expect(n).not.toContain("Enervit");
    expect(n).toContain("Cafeína solo si ya la has probado en entrenos. Menores de 18, sin cafeína.");
  });

  it("al lado, el descargo corto y la línea de las cifras del envase con su fecha", () => {
    const n = trozo(papel(), "nutricion");
    expect(n).toContain(DESCARGO_CORTO);
    expect(n).toContain("Las cifras de cada producto son las de su envase o su fabricante a 29 de noviembre de 2026.");
  });

  it("«Para comprar lo que te falta»: los supermercados que abren la víspera, con OSM; sin nada que llevar, no sale", () => {
    const n = trozo(papel(), "nutricion");
    expect(n).toContain("Para comprar lo que te falta");
    expect(n).toContain("Súper de la esquina");
    expect(n).toContain("la víspera: 09:00–21:30");
    expect(n).toContain("© OpenStreetMap contributors · openstreetmap.org/copyright");
    const sinLlevar = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: { objetivo: "terminar", tiempo_objetivo_min: 240 }, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA });
    const html = renderToStaticMarkup(
      <InformeCarrera datos={{ carrera: sinLlevar.entradas.carrera!, cifras: sinLlevar.cifras, secciones: sinLlevar.secciones, respuestas: sinLlevar.entradas.respuestas, version: 1, fecha: null, hoy: "2026-11-29", para: null, entrenador: null, entorno }} marcaDePrueba={null} />,
    );
    expect(html).not.toContain("Para comprar lo que te falta");
  });

  it("con «Hidratos, bebida y sodio» oculta, no sale nada de las tomas", () => {
    const html = papel({ secciones: t.secciones.map((s) => (s.clave === "nutricion" ? { ...s, visible: false } : s)) });
    expect(html).not.toContain('data-bloque="tomas"');
    expect(html).not.toContain("Maurten");
  });

  it("no_llega: la frase con las dos cifras", () => {
    const pocas = { ...t.cifras, plan: { ...t.cifras.plan!, tomas: { ...t.cifras.plan!.tomas, tramos: t.cifras.plan!.tomas.tramos.map((x) => ({ ...x, conseguido_g_h: 12 })) } } };
    expect(trozo(papel({ cifras: pocas }), "nutricion")).toContain("Con lo que llevas no llegas a tu banda: ≈12 g/h de 30–60. Háblalo con tu entrenador.");
  });
});

describe("lo que ve la persona: sin juicios de marca ni marcas deducidas (VALIDACION-SALUD-CONSUMO §3.3)", () => {
  const t = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA });
  const papel = (cifras = t.cifras) =>
    renderToStaticMarkup(
      <InformeCarrera
        datos={{ carrera: t.entradas.carrera!, cifras, secciones: t.secciones, respuestas: t.entradas.respuestas, version: 1, fecha: null, hoy: "2026-11-29", para: "Carla", entrenador: null }}
        marcaDePrueba={null}
      />,
    );

  it("en todo el A4: ni «Te sirve», ni «No te sirve», ni «probablemente»", () => {
    const html = papel();
    expect(html).not.toMatch(/te sirve/i);
    expect(html).not.toMatch(/probablemente/i);
  });

  it("los avisos de la cafeína, el pie de las marcas y el crédito de OSM con su URL visible", () => {
    const n = trozo(papel(), "nutricion");
    expect(n).toContain("Los 200 mg incluyen el café o la bebida con cafeína del desayuno y de la víspera.");
    expect(n).toContain("Las marcas citadas son de sus titulares. Este informe no tiene relación con ellas ni con su publicidad.");
  });

  it("con calor (banda alta) y salida de tarde, los dos avisos más", () => {
    const plan = { ...t.cifras.plan!, bebida: { ...t.cifras.plan!.bebida, banda: "alta" as const } };
    const html = renderToStaticMarkup(
      <InformeCarrera
        datos={{ carrera: { ...t.entradas.carrera!, hora_salida: "18:00" }, cifras: { ...t.cifras, plan }, secciones: t.secciones, respuestas: t.entradas.respuestas, version: 1, fecha: null, hoy: "2026-11-29", para: null, entrenador: null }}
        marcaDePrueba={null}
      />,
    );
    expect(html).toContain("Con calor, su seguridad no está estudiada: confírmalo con tu entrenador.");
    expect(html).toContain("la cafeína puede quitarte el sueño");
  });

  it("con la previsión, el crédito de Open-Meteo (CC BY 4.0) y los cambios; con lo típico, no", () => {
    expect(papel()).not.toContain("Open-Meteo");
    const prevision = { ...t.cifras, clima: { ...(t.cifras.clima ?? {}), origen: "prevision" } as typeof t.cifras.clima };
    const conPrevision = renderToStaticMarkup(
      <InformeCarrera
        datos={{ carrera: t.entradas.carrera!, cifras: prevision, secciones: t.secciones, respuestas: t.entradas.respuestas, version: 1, fecha: null, hoy: "2026-11-29", para: null, entrenador: null, atribucionDelTiempo: ATRIBUCION_OPEN_METEO }}
        marcaDePrueba={null}
      />,
    );
    expect(conPrevision).toContain("Open-Meteo.com (https://open-meteo.com/) · CC BY 4.0");
    expect(conPrevision).toContain("WBGT y ritmos calculados por nosotros a partir de esos datos");
  });
});

describe("el mapa del recorrido en el A4 (MAPA-RECORRIDO.md)", () => {
  const salida: LatLonDelTest = [37.39, -5.99];
  const plano = planoParaPintar({
    clave: "salida_meta",
    base: { ...encuadre([salida], { ladoMinimoM: 1600 })!, zoom: 14, capas: { agua: "", verde: "", rios: "", tren: "", vias: { principal: "", secundaria: "", local: "" } }, nombres: [], colores: COLORES_DE_POSITRON },
    trazado: null,
    distancia_km: null,
    vueltas: 1,
    triatlon: false,
    salida: { lat: salida[0], lon: salida[1], lugar: "Estadio" },
    meta: null,
    puestos: [],
    lugares: [],
    trazado_de_osm: false,
  });
  const conMapa = (secciones: readonly SeccionDelInforme[] = e.secciones) => renderToStaticMarkup(<InformeCarrera datos={{ ...datos(secciones), mapas: [plano] }} marcaDePrueba={null} />);

  it("con mapas, «El recorrido» lleva el mapa y su crédito impreso; sin ellos, no", () => {
    const r = trozo(conMapa(), "recorrido");
    expect(r).toContain('aria-label="Mapa de la salida y la meta"');
    expect(r).toContain("Estadio");
    expect(r).toContain("openstreetmap.org/copyright");
    expect(trozo(pintar(), "recorrido")).not.toContain("Mapa de la salida");
  });

  it("si el entrenador oculta el recorrido, tampoco hay mapa", () => {
    // El personal solo trae la sección con el GPX oficial: aquí, la trae y está oculta.
    const ocultas: SeccionDelInforme[] = [...e.secciones, { clave: "recorrido", titulo: "El recorrido", texto: "Llano.", fuentes: [], origen: "reglas", visible: false }];
    expect(conMapa(ocultas)).not.toContain("Mapa de la salida");
  });
});

/* ── El externo: la segunda capa del aviso de privacidad, en la portada ─── */

describe("el aviso de privacidad del externo (pintar-aviso-del-externo.ts)", () => {
  const ID = "3f2a9c1e-77aa-4bcd-9e10-0123456789ab";
  const URL = "https://atleta.example/privacidad";
  const portada = (html: string) => html.slice(html.indexOf('data-hoja="portada"'), html.indexOf('class="flujo"'));
  const papel = (o: Partial<DatosDelInformePersonal>) => renderToStaticMarkup(<InformeCarrera datos={{ ...datos(), ...o }} marcaDePrueba={null} />);

  it("de un externo: el recuadro en la portada, con el responsable, el contacto, la política con su ancla y el código corto", () => {
    const html = papel({ esExterno: true, informeId: ID, politicaPrivacidadUrl: URL });
    const p = portada(html);
    expect(p).toContain('data-bloque="privacidad-del-externo"');
    const lineas = recuadroDePrivacidadDelExterno({ responsable: "Club de Prueba", contacto: CONTACTO_DATOS, politicaUrl: `${URL}#preparar-carrera`, codigo: codigoCortoDelInforme(ID) });
    for (const l of lineas) expect(p).toContain(l);
    expect(p).toContain("con el código 3F2A9C1E");
    expect(p).toContain(`${URL}#preparar-carrera`);
    // Tras «Antes de usar este informe», y antes de cualquier cifra.
    expect(html.indexOf("Antes de usar este informe")).toBeLessThan(html.indexOf("privacidad-del-externo"));
  });

  it("sin el nombre del entrenador, el responsable del producto; nunca «Nexo» en lo que lee el externo", () => {
    const lineas = lineasDePrivacidadDelExterno({ esExterno: true, informeId: ID, politicaPrivacidadUrl: URL, entrenador: null })!;
    expect(lineas[1]).toContain(`Responsable: ${RESPONSABLE_NOMBRE}`);
    expect(lineas.join(" ")).not.toMatch(/nexo/i);
  });

  it("de un atleta (o sin el id o la política), ni rastro", () => {
    expect(papel({ esExterno: false, informeId: ID, politicaPrivacidadUrl: URL })).not.toContain("privacidad-del-externo");
    expect(papel({ esExterno: true, informeId: null, politicaPrivacidadUrl: URL })).not.toContain("privacidad-del-externo");
    expect(papel({ esExterno: true, informeId: ID, politicaPrivacidadUrl: null })).not.toContain("privacidad-del-externo");
    expect(pintar()).not.toContain("Tus datos");
  });
});

/* ── Los avisos de la cafeína: una vez, junto a la cafeína, con o sin tomas ─ */

describe("los avisos de la cafeína en el A4 (VALIDACION-SALUD-CONSUMO §2.3)", () => {
  const t = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA });
  const plan = t.cifras.plan as PlanDelInforme;
  const DESAYUNO = `Los ${plan.cafeina.mg_max_toma} mg incluyen el café o la bebida con cafeína del desayuno y de la víspera.`;
  const papel = (p: PlanDelInforme) =>
    renderToStaticMarkup(
      <InformeCarrera
        datos={{ carrera: t.entradas.carrera!, cifras: { ...t.cifras, plan: p }, secciones: t.secciones, respuestas: t.entradas.respuestas, version: 1, fecha: null, hoy: "2026-11-29", para: null, entrenador: null }}
        marcaDePrueba={null}
      />,
    );
  const veces = (html: string, frase: string) => html.split(frase).length - 1;

  it("con tomas: una sola vez en todo el A4 (ni en la prosa ni en el día D)", () => {
    expect(plan.cafeina.aplica).toBe(true);
    const html = papel(plan);
    expect(veces(html, DESAYUNO)).toBe(1);
    expect(trozo(html, "nutricion")).toContain(DESAYUNO);
    expect(trozo(html, "dia_d")).not.toContain(DESAYUNO);
  });

  it("sin tomas que pintar (una versión de antes del 29-nov), salen igual, solos, en «Hidratos, bebida y sodio»", () => {
    const html = papel({ ...plan, tomas: undefined as never });
    expect(html).not.toContain('data-bloque="tomas"');
    expect(veces(html, DESAYUNO)).toBe(1);
    expect(trozo(html, "nutricion")).toContain('data-aviso="cafeina"');
  });

  it("sin cafeína, ninguno", () => {
    expect(papel({ ...plan, cafeina: { ...plan.cafeina, aplica: false }, tomas: undefined as never })).not.toContain("del desayuno y de la víspera");
  });
});
