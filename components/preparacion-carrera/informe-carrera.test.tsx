import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { filasDeCifras } from "@/lib/preparacion-carrera/filas-de-cifras";
import { CONTACTO_DATOS, RESPONSABLE_NOMBRE } from "@/lib/legal/titular";
import { ATRIBUCION_OPEN_METEO } from "@/lib/meteo/open-meteo";
import MUESTRAS from "@/lib/preparacion-carrera/carreras-de-muestra.json";
import { MARCA_DE_VISTA_PREVIA } from "@/lib/preparacion-carrera/guia-html";
import { textoDelCalentamiento } from "@/lib/preparacion-carrera/calentamiento";
import { catalogoDesdeJson } from "@/lib/preparacion-carrera/catalogo-desde-json";
import { TEXTO_DEL_DIA_D, textoDeAvisoDeCafeina, textoDeLaOleada } from "@/lib/preparacion-carrera/dia-d";
import { etiquetaDelPaso, fmtHoraDelPaso, fmtTiempoDelPaso, textoDelPlanB } from "@/lib/preparacion-carrera/estrategia-de-ritmo";
import { guiaDeLaCarrera } from "@/lib/preparacion-carrera/guia-carrera";
import { DESCARGO_CORTO, LAS_CIFRAS_SON_BANDAS, SENALES_DE_ALARMA } from "@/lib/preparacion-carrera/guia-textos";
import { seccionDeLaCarga } from "@/lib/preparacion-carrera/informe";
import { recursosDelInforme } from "@/lib/preparacion-carrera/guia-recursos";
import { htmlDelInforme } from "@/lib/preparacion-carrera/informe-html";
import { entradaDelCatalogoDeFila, type EntradaDelCatalogo, type SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import type { EntornoDelInforme, LugarDelEntorno } from "@/lib/preparacion-carrera/entorno-del-informe";
import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";
import { posicionDeLectura, tituloDe } from "@/lib/preparacion-carrera/motor/secciones";
import { CATALOGO_DE_MUESTRA, carreraConGeles, RESPUESTAS_CON_TOMAS } from "@/lib/preparacion-carrera/motor/tomas-de-muestra";
import { COLORES_DE_POSITRON, encuadre } from "@/lib/preparacion-carrera/mapa/base";
import { planoParaPintar } from "@/lib/preparacion-carrera/mapa/plano";
import { ritmoParaPintar } from "@/lib/preparacion-carrera/pintar-ritmo";
import type { LatLon as LatLonDelTest } from "@/lib/preparacion-carrera/mapa/trazado";
import { codigoCortoDelInforme, recuadroDePrivacidadDelExterno } from "@/lib/preparacion-carrera/pintar-aviso-del-externo";
import { avisosDeLaCafeina, avisosDeNoLlega, cabeceraDeLasTomas, filasDeLasTomas as filasDeLasTomasPintadas, loQueLleva, TEXTOS_DE_LAS_TOMAS, textoDeLoQueLleva, textoJuntoAlAgua } from "@/lib/preparacion-carrera/pintar-tomas";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";

import { VIENTO_EN_TU_PLAN } from "./grafica-del-ritmo";
import { GuiaCarrera } from "./guia-carrera";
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
  it("mejora 10: los capítulos, en el ORDEN CANÓNICO y con su título canónico, aunque la fila guardada traiga otro orden y otros títulos", () => {
    const viejas = [...e.secciones].reverse().map((x) => (x.clave === "gestion" ? { ...x, titulo: "Ritmo y estrategia" } : x));
    const html = pintar(viejas);
    const orden = [...html.matchAll(/data-seccion="([a-z_]+)"/g)].map((m) => m[1]!).filter((k) => k !== "fuentes");
    expect(orden.map(posicionDeLectura)).toEqual([...orden.map(posicionDeLectura)].sort((x, y) => x - y));
    expect(html).not.toContain("Ritmo y estrategia");
    if (orden.includes("gestion")) expect(trozo(html, "gestion")).toContain(tituloDe("gestion", "personal"));
  });

  it("mejora 8: arriba, en «Tu plan en cifras», TRES cifras como mucho; la bebida baja a «Comer y beber» con sus avisos", () => {
    const html = pintar();
    const arriba = trozo(html, "resumen");
    expect(arriba).toContain(tituloDe("resumen", "personal"));
    expect([...arriba.matchAll(/data-cifra="/g)].length).toBeLessThanOrEqual(3);
    expect(arriba).not.toContain('data-cifra="bebida"');
    expect(arriba).not.toContain('data-cifra="afinamiento"');
    // Lo que baja, en su capítulo: el afinamiento en «Días previos»; la bebida (si hay banda), en «Comer y beber».
    if (html.includes('data-cifra="afinamiento"')) expect(trozo(html, "dias_previos")).toContain('data-cifra="afinamiento"');
    if (html.includes('data-cifra="bebida"')) expect(trozo(html, "nutricion")).toContain('data-cifra="bebida"');
    expect(html).toContain('data-cifra="afinamiento"');
  });

  it("la portada: la carrera, para quién y su objetivo, quién lo prepara y el recuadro de TEXTOS §4.2 ANTES de cualquier cifra", () => {
    const html = pintar();
    expect(html).toContain(`id="${ID_DEL_INFORME}"`);
    expect(html).toContain("Informe personal");
    expect(html).toContain(carrera.nombre);
    expect(html).toContain("Para Laura · Terminar en 4 h");
    expect(html).toContain("Club de Prueba");
    expect(html).toContain("Antes de usar este plan");
    expect(html).toContain("No es consejo médico, dietético ni sanitario");
    expect(html).toContain("en especial diuréticos o antiinflamatorios");
    expect(html).toContain("Manda siempre el reglamento oficial");
    expect(html.indexOf("Antes de usar este plan")).toBeLessThan(html.indexOf('class="cifras-grandes"'));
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
   * QA 29-nov (Carla): las reglas dejan «Material y normas» SIN texto, y el
   * pintor tiraba la sección entera con su lista (había datos: los perdía).
   * Ahora sale con su lista y «Lo que puede descalificarte», que siempre dice
   * al menos dónde está el reglamento completo.
   */
  it("«Material y normas» sin texto: sale con su lista y la normativa, no se pierde", () => {
    const sinTexto = e.secciones.map((s) => (s.clave === "material" ? { ...s, texto: "" } : s));
    const material = trozo(pintar(sinTexto), "material");
    expect(material).not.toBe("");
    expect(material).toContain('data-bloque="material"');
    expect(material).toContain("Lo que puede descalificarte");
    expect(material).toContain("Todo lo demás: el reglamento completo");
  });

  it("«Material y normas» oculta: sin lista, pero la normativa sigue (como en la guía y en Nexo)", () => {
    const oculta = e.secciones.map((s) => (s.clave === "material" ? { ...s, visible: false } : s));
    const material = trozo(pintar(oculta), "material");
    expect(material).not.toContain('data-bloque="material"');
    expect(material).toContain("Lo que puede descalificarte");
  });

  it("una sección sin texto ni bloque no sale (ni su cabecera vacía)", () => {
    const sinTexto = e.secciones.map((s) => (s.clave === "gestion" ? { ...s, texto: "" } : s));
    // «Tu plan de ritmo» tiene bloque (sus cifras, los pasos, las pautas y la gráfica): sin ritmo, ni pasos, ni plan B, ni calentamiento, no queda nada.
    const sinBloque = { ...e.cifras, plan: { ...e.cifras.plan!, ritmo: { ...e.cifras.plan!.ritmo, aplica: false }, pasos: [], plan_b: null, calentamiento: null, ritmo_por_tramos: null } };
    expect(trozo(pintar(sinTexto, null, sinBloque), "gestion")).toBe("");
    // Con los pasos, sale aunque no tenga texto.
    expect(trozo(pintar(sinTexto), "gestion")).toContain('data-bloque="pasos"');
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

/* ── Juicio de calidad 29-nov: la logística, los cortes de página y el descargo ─ */

describe("el A4 del juicio de calidad (29-nov)", () => {
  const conLogistica = (logistica: Record<string, unknown>) => ({ ...e.entradas.carrera!, logistica: logistica as never });
  const papelCon = (o: Partial<DatosDelInformePersonal>) => renderToStaticMarkup(<InformeCarrera datos={{ ...datos(), ...o }} marcaDePrueba={null} />);

  it("BLOQUEANTE #2: la logística útil llega al A4 aunque no haya oleadas ni hechos (consigna, transporte y cómo llegar)", () => {
    const ESTACION: LugarDelEntorno = { tipo: "estacion", nombre: "Amado Granell", lat: 39.45, lon: -0.35, distancia_m: 600, subtipo: null, referencia: "salida", osm: "node/9", datos: {} };
    const html = papelCon({
      carrera: conLogistica({
        consigna: { lugar: "Av. Profesor López Piñero", cierre: "07:45", url: "https://www.ejemplo.org/consigna" },
        transporte: { nota: "Metro línea 10 desde las 06:00", url: "https://www.ejemplo.org/metro" },
      }),
      entorno: { fecha: "2026-12-06", referencia: "salida", lugares: [ESTACION] },
    });
    const l = trozo(html, "logistica");
    expect(l).toContain('data-bloque="logistica"');
    expect(l).toContain("Consigna");
    expect(l).toContain("Av. Profesor López Piñero");
    expect(l).toContain("cierra 07:45");
    expect(l).toContain("Metro línea 10 desde las 06:00");
    expect(l).toContain("Cómo llegar a la salida");
    expect(l).toContain("Amado Granell");
    expect(l).toContain("© OpenStreetMap contributors");
  });

  it("sin nada de logística ni lugares para llegar, la sección no sale (ni su cabecera)", () => {
    const html = papelCon({ carrera: { ...e.entradas.carrera!, logistica: null as never }, entorno: null, secciones: e.secciones.map((s) => (s.clave === "logistica" ? { ...s, texto: "" } : s)) });
    expect(trozo(html, "logistica")).toBe("");
  });

  it("una sección sin prosa no deja un `.prosa` vacío entre su título y su primer bloque (el corte que dejaba el título huérfano)", () => {
    const html = pintar(e.secciones.map((s) => (s.clave === "material" ? { ...s, texto: "" } : s)));
    const m = trozo(html, "material");
    expect(m).toContain("Material y normas");
    expect(m).not.toContain('<div class="prosa"></div>');
    expect(m).toMatch(/<div class="cuerpo"><(?!div class="prosa")/);
  });

  it("el descargo: el recuadro entero en la portada y el corto en el pie de página; el cierre no lo repite", () => {
    const html = pintar();
    const fuentes = trozo(html, "fuentes");
    expect(fuentes).not.toContain(DESCARGO_CORTO);
    expect(fuentes).not.toContain("Consulta antes con un profesional sanitario");
    expect(html.split("Consulta antes con un profesional sanitario").length - 1).toBe(1);
    expect(htmlDelInforme({ datos: datos(), aprobada: true }, { letra: "", estilo: "" })).toContain(`@bottom-left{content:"${carrera.nombre} · ${DESCARGO_CORTO}"`);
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
    expect(html).toMatch(/data-cifra="ritmo"[^]*?class="cifra-valor" data-k="ritmo" style="--em:\d+(\.\d+)?"[^>]*>\d:\d{2}–\d:\d{2}<small> \/km<\/small>/);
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
    // La portada a sangre salvo la franja del número, que también lleva «1 / N» (juicio 29-nov).
    expect(html).toContain("@page:first{margin:0 0 9mm");
    expect(html).toContain('@page:first{margin:0 0 9mm;@bottom-left{content:none}@bottom-right{content:counter(page) " / " counter(pages);');
    expect(html).toContain(".informe>.hoja-portada{height:288mm}");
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

/* ── «Tus tomas», dentro de «Comer y beber» (NUTRICION-TOMAS §6) ─ */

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

  it("va en «Comer y beber»: la tabla, lo que lleva y lo que da la carrera con lo que dice la organización y si cuenta en su plan", () => {
    const n = trozo(papel(), "nutricion");
    expect(n).toContain('data-bloque="tomas"');
    expect(n).toContain("Tus tomas");
    // pc-reglas-1.2: con «30_a_60» en entrenos, la banda de 4 h es 45–60 g/h.
    expect(n).toMatch(/tu banda, 45–60 gramos de hidratos por hora · con lo que llevas ≈ \d+ g\/h/);
    expect(n).toContain("Tu gel · Maurten · Gel 100");
    // Nuestro dibujo del producto, en línea delante de «Qué» (14 px: cabe en el A4).
    expect(n).toMatch(/<td class="toma-que"><svg[^>]*width="14"[^>]*data-dibujo="gel"/);
    expect(n).toContain("100 mg");
    expect(n).toMatch(/Llevas:<\/strong> \d+ × Maurten · Gel 100 \(1 de reserva\)/);
    expect(n).toContain("Lo que da la carrera");
    expect(n).toContain("«gel de naranja sin cafeína»");
    expect(n).toContain("¿Cuenta en tu plan?");
    expect(n).toContain("No cuenta en tu plan: no lo has probado en tus entrenos → sigue con el tuyo");
    // Lo que da la carrera, sin juicio («solo en la segunda mitad»): la prosa sí dice cuándo va SU cafeína.
    expect(n.slice(n.indexOf('class="tomas-carrera"'))).not.toContain("segunda mitad");
    expect(n).not.toContain("Enervit");
    expect(n).toContain("Cafeína solo si ya la has probado en entrenos. Menores de 18, sin cafeína.");
  });

  it("al lado, la línea de las cifras del envase con su fecha; el descargo NO se repite aquí (va en la portada y en el pie: juicio 29-nov #14)", () => {
    const n = trozo(papel(), "nutricion");
    expect(n).not.toContain(DESCARGO_CORTO);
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

  /* Portado de los tests de tomas del pintor viejo de Nexo (6-dic): la toma de antes de la salida y lo que lleva la tabla. */
  it("la tabla pinta TODAS las filas de `pintar-tomas.ts`; la toma de antes de la salida va la primera: km 0, −0:10, con agua que lleves", () => {
    const tomas = t.cifras.plan!.tomas;
    expect(tomas.previa, "la muestra trae la toma de antes de la salida").toBeTruthy();
    const filas = filasDeLasTomasPintadas(tomas);
    const n = trozo(papel(), "nutricion");
    expect(n).toContain(TEXTOS_DE_LAS_TOMAS.titulo);
    for (const c of cabeceraDeLasTomas(tomas)) expect(n).toContain(c);
    for (const f of filas) expect(n).toContain(f.que);
    expect(filas[0]!.km).toBe("0");
    expect(filas[0]!.hora).toBe("−0:10");
    expect(filas[0]!.agua).toBe(TEXTOS_DE_LAS_TOMAS.previa);
    const tabla = n.slice(n.indexOf("tomas-reparto"));
    const primera = tabla.slice(tabla.indexOf("<tbody>"), tabla.indexOf("</tr>", tabla.indexOf("<tbody>")));
    expect(primera).toMatch(/toma-km[^>]*>0<\/td>/);
    expect(primera).toContain("−0:10");
    expect(primera).toContain("Antes de la salida, con agua que lleves");
    for (const f of filas) if (f.agua) expect(n).toContain(f.agua);
  });

  it("junto al agua del puesto: la toma que cae en uno lo dice en su fila (km publicado, «7,5»)", () => {
    const plan = t.cifras.plan!;
    const tramos = plan.tomas.tramos.map((x, i) => (i === 0 ? { ...x, tomas: x.tomas.map((m, j) => (j === 0 ? { ...m, agua: { km: 7.5, km_publicado: "7,5" } } : m)) } : x));
    const n = trozo(papel({ cifras: { ...t.cifras, plan: { ...plan, tomas: { ...plan.tomas, tramos } } } }), "nutricion");
    expect(n).toContain(textoJuntoAlAgua("7,5"));
  });

  it("la cafeína de las tomas y de antes de la salida: la columna y lo que deja el tope tras las tomas (antes_mg_max), no el tope", () => {
    const plan = t.cifras.plan as PlanDelInforme;
    const n = trozo(papel(), "nutricion");
    expect(n).toContain(TEXTOS_DE_LAS_TOMAS.cafeina);
    expect(n).toMatch(/class="[^"]*toma-cafeina[^"]*"[^>]*>\d+ mg</);
    const c = plan.cafeina;
    if (c.antes_mg_max !== undefined && c.antes_mg_max !== c.mg_max_toma) expect(n).not.toContain(`hasta ${c.mg_max_toma} mg unos`);
  });

  it("lo que se lleva, con la reserva, sale entero tal como lo dice `pintar-tomas.ts`", () => {
    const n = trozo(papel(), "nutricion");
    expect(n).toContain(loQueLleva(t.cifras.plan!.tomas).map(textoDeLoQueLleva).join(" · "));
    expect(n).toContain(TEXTOS_DE_LAS_TOMAS.cuenta);
    expect(n).toContain(TEXTOS_DE_LAS_TOMAS.sigue_con_el_tuyo);
  });

  it("no_llega: la frase sale de `avisosDeNoLlega` y es una sola", () => {
    const tramos = t.cifras.plan!.tomas.tramos.map((x) => ({ ...x, conseguido_g_h: 12 }));
    const tomas = { ...t.cifras.plan!.tomas, tramos, avisos: ["no_llega" as const] };
    expect(avisosDeNoLlega(tomas)).toHaveLength(1);
    const html = trozo(papel({ cifras: { ...t.cifras, plan: { ...t.cifras.plan!, tomas } } }), "nutricion");
    for (const a of avisosDeNoLlega(tomas)) expect(html).toContain(a);
  });

  it("con «entorno» oculta no sale «Para comprar»; con «nutricion» oculta, ni las tomas ni lo que se lleva", () => {
    expect(trozo(papel(), "nutricion")).toContain(TEXTOS_DE_LAS_TOMAS.para_comprar);
    const sinEntorno = papel({ secciones: [...t.secciones.filter((x) => x.clave !== "entorno"), { clave: "entorno", titulo: "Alrededores", texto: "x", fuentes: [], origen: "reglas", visible: false } as SeccionDelInforme] });
    expect(sinEntorno).not.toContain(TEXTOS_DE_LAS_TOMAS.para_comprar);
    const sinNutricion = papel({ secciones: t.secciones.map((x) => (x.clave === "nutricion" ? { ...x, visible: false } : x)) });
    expect(sinNutricion).not.toContain(loQueLleva(t.cifras.plan!.tomas).map(textoDeLoQueLleva).join(" · "));
  });

  it("nunca «te sirve» ni «probablemente» en ningún estado de lo que da la carrera, confirmado o probable", () => {
    const plan = t.cifras.plan!;
    for (const estado of ["es_el_tuyo", "da_lo_mismo_o_mas", "da_menos", "sin_cifras", "sin_comparar", "con_cafeina_segunda_mitad", "con_cafeina_no"] as const) {
      for (const certeza of ["confirmado", "probable"] as const) {
        const tomas = { ...plan.tomas, carrera: plan.tomas.carrera.map((c) => ({ ...c, estado, certeza, cuenta: estado === "es_el_tuyo" && certeza === "confirmado" })) };
        const h = papel({ cifras: { ...t.cifras, plan: { ...plan, tomas } } });
        expect(h, `${estado}/${certeza}`).not.toMatch(/te sirven?|probablemente/i);
      }
    }
  });

  it("con «Comer y beber» oculta, no sale nada de las tomas", () => {
    const html = papel({ secciones: t.secciones.map((s) => (s.clave === "nutricion" ? { ...s, visible: false } : s)) });
    expect(html).not.toContain('data-bloque="tomas"');
    expect(html).not.toContain("Maurten");
  });

  it("no_llega: la frase con las dos cifras", () => {
    const pocas = { ...t.cifras, plan: { ...t.cifras.plan!, tomas: { ...t.cifras.plan!.tomas, tramos: t.cifras.plan!.tomas.tramos.map((x) => ({ ...x, conseguido_g_h: 12 })) } } };
    expect(trozo(papel({ cifras: pocas }), "nutricion")).toContain("Con lo que llevas no llegas a tu banda: ≈12 g/h de 45–60. Háblalo con tu entrenador.");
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
    // Sus dos CAF 100 van primero en la segunda mitad (P13): ya suman el tope, y el aviso lo dice.
    expect(n).toContain(textoDeAvisoDeCafeina("geles_al_tope", 200));
    expect(n).toContain("Las marcas citadas son de sus titulares. Este informe no tiene relación con ellas ni con su publicidad.");
  });

  it("con calor (banda alta) y salida de tarde, los dos avisos más", () => {
    // La hora es la de SU salida (`plan.salida`, la de su oleada), no la de la ficha.
    const plan = { ...t.cifras.plan!, bebida: { ...t.cifras.plan!.bebida, banda: "alta" as const }, salida: { ...t.cifras.plan!.salida!, hora: "18:00" } };
    const html = renderToStaticMarkup(
      <InformeCarrera
        datos={{ carrera: t.entradas.carrera!, cifras: { ...t.cifras, plan }, secciones: t.secciones, respuestas: t.entradas.respuestas, version: 1, fecha: null, hoy: "2026-11-29", para: null, entrenador: null }}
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
    // Tras «Antes de usar este plan», y antes de cualquier cifra.
    expect(html.indexOf("Antes de usar este plan")).toBeLessThan(html.indexOf("privacidad-del-externo"));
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
  // Con tomas, sus geles ya suman el tope (P13): «descafeinado»; sin ellas (una versión de antes), el café del desayuno cuenta.
  const AL_TOPE = textoDeAvisoDeCafeina("geles_al_tope", plan.cafeina.mg_max_toma);
  const DESAYUNO = textoDeAvisoDeCafeina("cuenta_el_desayuno", plan.cafeina.mg_max_toma);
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
    expect(plan.tomas.cafeina.total_mg).toBe(plan.cafeina.mg_max_toma);
    const html = papel(plan);
    expect(veces(html, AL_TOPE)).toBe(1);
    expect(trozo(html, "nutricion")).toContain(AL_TOPE);
    expect(trozo(html, "dia_d")).not.toContain(AL_TOPE);
    expect(html).not.toContain(DESAYUNO);
  });

  it("sin tomas que pintar (una versión de antes del 29-nov), salen igual, solos, en «Comer y beber»", () => {
    const html = papel({ ...plan, tomas: undefined as never });
    expect(html).not.toContain('data-bloque="tomas"');
    expect(veces(html, DESAYUNO)).toBe(1);
    expect(trozo(html, "nutricion")).toContain('data-aviso="cafeina"');
  });

  it("sin cafeína, ninguno", () => {
    expect(papel({ ...plan, cafeina: { ...plan.cafeina, aplica: false }, tomas: undefined as never })).not.toContain("del desayuno cuentan dentro");
  });
});

/* ── Lo que añadió el motor pc-reglas-1.2, en el A4 y en la guía: Carla en Valencia 2026 ─ */

describe("Carla en Valencia 2026 (datos/valencia-2026.json): lo del motor pc-reglas-1.2 en el A4 y en la guía", () => {
  const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");
  const valencia = (): EntradaDelCatalogo => {
    const f = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, "valencia-2026.json"), "utf8")), 2026, "valencia-2026.json").filas.find((x) => x.clave === "maraton-valencia")!;
    const { origen: _o, origen_detalle: _d, ...resto } = f;
    void [_o, _d];
    return { ...resto, id: "v", lat: 39.46, lon: -0.35, descripcion: null, normativa_texto: null, normativa_resumen: null, verificado_at: null };
  };
  const t = prepararPorReglas({ carrera: valencia(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-20", productos: CATALOGO_DE_MUESTRA });
  const plan = t.cifras.plan as PlanDelInforme;
  const html = renderToStaticMarkup(
    <InformeCarrera
      datos={{ carrera: t.entradas.carrera!, cifras: t.cifras, secciones: t.secciones, respuestas: t.entradas.respuestas, version: 1, fecha: null, hoy: "2026-11-20", para: "Carla", entrenador: "Club de Prueba" }}
      marcaDePrueba={null}
    />,
  );

  it("la portada cuenta los 9 puestos de AGUA (no los 12 con los de geles)", () => {
    expect(t.cifras.avituallamientos![0]!.recuento).toMatchObject({ agua: 9, geles: 3 });
    expect(html.slice(0, html.indexOf('class="flujo"'))).toMatch(/>9<[\s\S]{0,200}puestos de agua/);
  });

  it("el día D: SU oleada con la salida oficial al lado y el calentamiento debajo", () => {
    const d = trozo(html, "dia_d");
    expect(t.cifras.dia_d).toMatchObject({ hora_salida: "09:25", hora_oficial: "08:15", oleada: { n: 8 } });
    expect(d).toContain(textoDeLaOleada(t.cifras.dia_d)!);
    expect(d).toContain("oleada 8 · salida oficial 08:15");
    expect(d).toContain(TEXTO_DEL_DIA_D.cajones_abren);
    expect(d).toContain(TEXTO_DEL_DIA_D.calentamiento);
    expect(d).toContain(TEXTO_DEL_DIA_D.meta);
    expect(d).toContain(textoDelCalentamiento(plan.calentamiento!));
  });

  it("«Tu plan de ritmo»: las cifras, los pasos con su tiempo y su hora desde las 09:25, el aviso del km 10 en su fila y las pautas, sin repetir lo que la prosa ya dice", () => {
    const g = trozo(html, "gestion");
    const r = ritmoParaPintar(plan, t.cifras.clima ?? null)!;
    expect(g).toContain('data-bloque="ritmo-cifras"');
    for (const c of r.cifras) expect(g).toContain(c.valor);
    expect(g).toContain('data-bloque="pasos"');
    for (const p of plan.pasos!) {
      expect(g).toContain(`<td>${etiquetaDelPaso(p)}</td>`);
      expect(g).toContain(fmtTiempoDelPaso(p));
      expect(g).toContain(fmtHoraDelPaso(p)!);
    }
    // El aviso del km de control, en la fila del km 10 y en ningún otro sitio.
    expect(g).toContain("Si pasas antes de 56:39, vas rápido");
    expect(g.split("Si pasas").length - 1).toBe(1);
    // Cada pauta y el plan B (el muro; sin calor en Valencia en diciembre, sin el del calor) salen UNA vez.
    expect(r.pautas.map((p) => p.clave)).toEqual(["reparto", "rapido", "estomago", "calentamiento"]);
    for (const x of [...r.pautas.map((p) => p.texto), ...r.contingencias]) expect(g.split(x).length - 1).toBe(1);
    expect(r.contingencias).toEqual([textoDelPlanB("muro", plan.plan_b!)]);
    expect(g).not.toContain(textoDelCalentamiento(plan.calentamiento!));
    expect(g).not.toContain("Calor previsto");
    expect(g).not.toContain("banderas");
  });

  it("la carga comida a comida: sin peso, con sus ejemplos y sus líneas fijas; cada toma dice si va con agua; el material, lo que lleva", () => {
    const n = trozo(html, "nutricion");
    expect(n).toContain('data-bloque="carga"');
    const sc = seccionDeLaCarga(plan, valencia().fecha)!;
    expect(sc.filas.length).toBeGreaterThan(0);
    for (const f of sc.filas) {
      expect(n).toContain(f.g);
      // Las ideas, con «≈ g de hidratos» sin partir (`IdeaDeHidratos`): el texto, igual, sin las etiquetas.
      expect(n.replace(/<[^>]+>/g, "")).toContain(f.ejemplos[0]!);
    }
    for (const l of [...sc.decision, ...sc.desayuno]) expect(n).toContain(l);
    // Sin la tabla por peso de antes (su caption llevaba el g/kg); la GENERAL por kilos (VALIDACION-PESO §8.4), una vez.
    expect(n).not.toContain("g/kg y día");
    expect(n.split('data-bloque="por-kilos"')).toHaveLength(2);
    for (const f of filasDeLasTomasPintadas(plan.tomas)) if (f.agua) expect(n).toContain(f.agua);
    expect(trozo(html, "material")).toContain(loQueLleva(plan.tomas).map(textoDeLoQueLleva).join(" · "));
  });

  it("la guía (sin persona): las filas «según tu oleada», la tabla de oleadas y el desayuno «… 3 h antes de tu oleada» (pc-reglas-1.4: media hora, 3 h antes)", () => {
    const s = prepararPorReglas({ carrera: valencia(), alcance: "generico", respuestas: {}, adulto: null, prevision: null, entorno: [], hoy: "2026-11-20" });
    const guia = guiaDeLaCarrera(s, { hoy: "2026-11-20", ruta: null, abiertoEn: () => ({ estado: "desconocido" }) as never, entrenador: { nombre: null, whatsapp: null, correo: null } });
    expect(guia.dia_d?.segun_oleada).toBe(true);
    expect(guia.comer_y_beber.desayuno).toBeNull();
    expect(guia.portada.find((d) => d.icono === "avituallamiento")).toEqual({ icono: "avituallamiento", valor: "9", etiqueta: "puestos de agua" });
    const h = renderToStaticMarkup(<GuiaCarrera guia={guia} formato="a4" mapas={{ alrededores: null }} marcaDePrueba={null} atribucionDelTiempo={null} />);
    expect(h).toContain('aria-label="Oleadas"');
    for (const o of guia.dia_d!.oleadas!) expect(h).toContain(`<td>${o.hora}</td>`);
    expect(h).toMatch(/2[,.]5–3 h antes de tu oleada|2 h 30 min–3 h antes de tu oleada/);
    expect(h).toContain("antes de tu oleada</span>");
  });
});

describe("el día D con la fila de la meta: la llegada no sale dos veces", () => {
  it("con «Llegada prevista a meta» (dia_d), sin la «Tu llegada prevista» de la luz; sin ella, la de la luz", () => {
    const luz = { ...e.cifras.luz!, llegada_desde: "13:20", llegada_hasta: "13:30" };
    const conMeta = trozo(pintar(undefined, null, { ...e.cifras, luz }), "dia_d");
    expect((e.cifras.dia_d?.filas ?? []).some((f) => f.clave === "meta")).toBe(true);
    expect(conMeta).not.toContain("Tu llegada prevista");
    const sinMeta = { ...e.cifras, luz, dia_d: { ...e.cifras.dia_d!, filas: e.cifras.dia_d!.filas.filter((f) => f.clave !== "meta") } };
    expect(trozo(pintar(undefined, null, sinMeta), "dia_d")).toContain("Tu llegada prevista");
  });
});

/* ── Juicio 30-nov (el A4 de Carla): SU salida, SUS horas y el viento a SU paso; fuentes con autor y año ── */

describe("el A4 de quien sale en una oleada", () => {
  const plan = e.cifras.plan as PlanDelInforme;
  const hora = (h: string, temp: number, viento: number, racha: number, humedad: number) => ({ hora: h, temp_c: temp, sensacion_c: temp - 1.5, humedad_pct: humedad, viento_kmh: viento, racha_kmh: racha, viento_dir: 50, lluvia_mm: 0, lluvia_prob: 15 });
  const cifras = {
    ...e.cifras,
    clima: {
      origen: "prevision" as const,
      aire_min_c: 10.1,
      aire_max_c: 16,
      agua_c: null,
      humedad_pct: 84,
      viento_kmh: 17,
      wbgt_c: 14.6,
      consultado_at: "2026-11-30T22:28:52.396Z",
      fuente: null,
      horas: [hora("08:00", 10.1, 5, 11, 84), hora("09:00", 10.5, 6, 11, 81), hora("13:00", 15.5, 15, 32, 68), hora("14:00", 16, 17, 35, 67)],
    },
    plan: {
      ...plan,
      salida: { hora: "09:25", oficial: "08:15", oleada: { n: 8, hora: "09:25", marca_desde: "3:56:00", marca_hasta: "4:09:59" }, por: "objetivo" as const, tiempo_s: 14400, oleadas: [] },
      ritmo: { ...plan.ritmo, tiempo_s: { rapido: 14112, lento: 14688 } },
    },
  };
  /** El plan de ritmo con el viento de la previsión: lo que señala «El tiempo» (el viento va en la gráfica). */
  const conVientoEnElPlan = { ...cifras, plan: { ...cifras.plan, ritmo_por_tramos: { ...plan.ritmo_por_tramos!, viento: "prevision" as const } } };
  const papel = (o: Partial<DatosDelInformePersonal> = {}) => renderToStaticMarkup(<InformeCarrera datos={{ ...datos(e.secciones, cifras), ...o }} marcaDePrueba={null} />);

  it("la portada lleva SU hora y su oleada («09:25 · tu salida (oleada 8)»), no la oficial; la oficial sigue en «La carrera»", () => {
    const html = papel();
    const portada = html.slice(0, html.indexOf('class="flujo"'));
    expect(portada).toContain("09:25");
    expect(portada).toContain("tu salida (oleada 8)");
    expect(portada).not.toContain("08:15");
    // Sin oleada, la de siempre.
    expect(pintar().slice(0, pintar().indexOf('class="flujo"'))).toMatch(/>salida</);
  });

  it("«El tiempo y la luz»: SUS horas en la tabla (ni las 08:00 ni las 14:00), el recuadro de esas horas y el viento, solo señalado", () => {
    const t = trozo(papel({ cifras: conVientoEnElPlan }), "tiempo");
    expect(t).toContain("En tus horas de carrera, de 09:25 a 13:30");
    expect(t).toContain("Hora a hora");
    expect(t).toContain("<strong>09:00</strong>");
    expect(t).toContain("<strong>13:00</strong>");
    expect(t).not.toContain("<strong>08:00</strong>");
    expect(t).not.toContain("<strong>14:00</strong>");
    // El recuadro, de sus horas: 15 km/h (no los 17 de las 14:00) y su humedad de menos a más.
    expect(t).toContain("15 km/h");
    expect(t).not.toContain("17 km/h");
    expect(t).toContain("68–81 %");
    // UNA gráfica (decisión del dueño, 1-dic): aquí no hay un segundo mapa del viento, solo dónde está.
    expect(t).toContain(VIENTO_EN_TU_PLAN);
    expect(t).not.toContain("El viento en el recorrido");
    // Sin el viento en el plan (sin línea), la tabla igual; sin horas, el recuadro de siempre.
    expect(trozo(papel(), "tiempo")).not.toContain(VIENTO_EN_TU_PLAN);
    const sinHoras = trozo(papel({ cifras: { ...cifras, clima: { ...cifras.clima, horas: [] } } }), "tiempo");
    expect(sinHoras).toContain("17 km/h");
    expect(sinHoras).not.toContain("Hora a hora");
  });

  it("«Fuentes»: cada cita con autor y año; ningún «PMID 2046»", () => {
    const f = trozo(papel(), "fuentes");
    expect(f).toContain("Consensos científicos de las pautas:");
    expect(f).not.toMatch(/PMID|DOI \d/);
    expect(f).toContain("Cox 2010");
  });
});

describe("el papel sin medias hojas vacías (juicio 30-nov) y sin romper lo ganado", () => {
  const css = readFileSync(join(process.cwd(), "components", "preparacion-carrera", "informe-carrera.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  /** Las declaraciones de una regla con ese selector exacto (en cualquiera de sus apariciones). */
  const reglas = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.split(",").map((s) => s.trim()).includes(selector)).map((m) => m[2]!).join(";");

  it("ningún título huérfano; fuera del A4 (la guía, la pantalla) las tablas siguen sin partirse", () => {
    expect(reglas(".capitulo .cabecera")).toMatch(/break-after:\s*avoid/);
    for (const s of [".tomas-tabla", ":scope .tabla-av", ".tomas-arranque", ".bloque-plan"]) expect(reglas(s)).toMatch(/break-inside:\s*avoid/);
  });

  it("la tabla hora a hora y cada norma no se parten; los días previos sí, por sus días y nunca uno solo", () => {
    for (const s of [":scope .horas", ":scope .normas li"]) expect(reglas(s)).toMatch(/break-inside:\s*avoid/);
    expect(reglas(":scope .calendario .linea-tiempo")).toMatch(/break-inside:\s*auto/);
    expect(reglas(":scope .calendario .linea-tiempo li:last-child")).toMatch(/break-before:\s*avoid/);
    expect(reglas(":scope .calendario .linea-tiempo li:nth-child(2)")).toMatch(/break-before:\s*avoid/);
  });

  it("«Tus tomas» no deja el borde de una tarjeta vacía al pie: el hueco de arriba va dentro de su arranque", () => {
    expect(reglas(":scope.a4 .tomas")).toMatch(/padding-top:\s*0/);
    expect(reglas(":scope.a4 .tomas-arranque")).toMatch(/padding-top:\s*14px/);
  });
});

/*
 * QA 2-dic, el PDF del v8 de Carla (17 hojas): «Tu plan de ritmo» con su título y la
 * prosa en la p12 y el 60 % en blanco porque «Tu plan de ritmo» entero saltaba a la p13;
 * la logística, la tabla de puestos, la carga y las tomas, enteras a la hoja siguiente
 * (p4, p7, p8). Lo que se puede partir por sus filas se parte por sus filas; un dibujo,
 * nunca; ningún título solo.
 */
describe("el papel del v8 de Carla: cada título con lo suyo y las tablas por sus filas", () => {
  const css = readFileSync(join(process.cwd(), "components", "preparacion-carrera", "informe-carrera.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const reglas = (selector: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.split(",").map((s) => s.trim()).includes(selector)).map((m) => m[2]!).join(";");

  it("«Tu plan de ritmo»: la tarjeta se parte (la tabla de tramos, por filas), el dibujo con su leyenda nunca; la prosa de antes fluye (QA 3-dic: un tercio de hoja en blanco)", () => {
    const plan = reglas(':scope.a4 [data-bloque="plan-de-ritmo"]');
    expect(plan).toMatch(/break-inside:\s*auto/);
    expect(plan).not.toMatch(/break-before:\s*avoid/);
    expect(reglas(':scope.a4 [data-grafica="ritmo"] [data-parte="dibujo"]')).toMatch(/break-inside:\s*avoid[\s\S]*break-after:\s*avoid/);
    expect(reglas(':scope.a4 [data-grafica="ritmo"] [data-parte="leyenda"]')).toMatch(/break-inside:\s*avoid/);
    // Una caja con scroll no se parte al imprimir: la de la tabla, visible.
    expect(reglas(':scope.a4 [data-grafica="ritmo"] [data-parte="tabla"]')).toMatch(/overflow:\s*visible/);
    expect(reglas(':scope.a4 [data-grafica="ritmo"]')).toMatch(/display:\s*block\s*!important/);
  });

  it("en el HTML: el dibujo, la leyenda y la tabla de la gráfica, marcados; la tarjeta, justo detrás de la prosa de «Tu plan de ritmo»", () => {
    const g = trozo(renderToStaticMarkup(<InformeCarrera datos={datos()} marcaDePrueba={null} />), "gestion");
    expect(g).toMatch(/class="prosa"[\s\S]*data-bloque="plan-de-ritmo"[\s\S]*data-parte="dibujo"[\s\S]*data-parte="leyenda"[\s\S]*data-parte="tabla"/);
  });

  it("las tablas se parten por sus filas: la cabecera se repite, nunca menos de tres filas a un lado del corte, ninguna fila partida", () => {
    for (const s of [":scope.a4 .tomas-arranque", ":scope.a4 .tomas-tabla", ":scope.a4 .tabla-av", ':scope.a4 [data-bloque="logistica"] table', ':scope.a4 [data-bloque="carga"]', ':scope.a4 [data-bloque="pasos"]'])
      expect(reglas(s), s).toMatch(/break-inside:\s*auto/);
    expect(reglas(":scope.a4 tr")).toMatch(/break-inside:\s*avoid/);
    expect(reglas(":scope.a4 thead")).toMatch(/display:\s*table-header-group/);
    // Ninguna tabla deja menos de TRES filas a un lado del corte (QA 3-dic: «km 40–42,2» sola en la hoja siguiente):
    // sin corte antes de la 2.ª y la 3.ª fila (ni de la 1.ª: va con la cabecera) ni antes de las dos últimas.
    for (const s of [
      ":scope.a4 tbody > tr:nth-child(-n + 3)",
      ":scope.a4 tbody > tr:nth-last-child(-n + 2)",
      ":scope.a4 .tabla-av > .av-cab + .av-fila",
      ":scope.a4 .tabla-av > .av-cab + .av-fila + .av-fila",
      ":scope.a4 .tabla-av > .av-cab + .av-fila + .av-fila + .av-fila",
      ":scope.a4 .tabla-av > .av-fila:nth-last-child(-n + 2)",
    ])
      expect(reglas(s), s).toMatch(/break-before:\s*avoid/);
    expect(reglas(":scope.a4 tbody > tr:last-child")).toBe("");
    // `overflow: hidden` hace la tarjeta de puestos de una pieza al imprimir: `clip` recorta igual y deja partirla.
    expect(reglas(":scope.a4 .tabla-av")).toMatch(/overflow:\s*clip/);
    // Lo de arriba de «Tus tomas» (título, banda, avisos) nunca se queda sin su tabla.
    expect(reglas(":scope.a4 .tomas-arranque > :not(table)")).toMatch(/break-after:\s*avoid/);
  });

  it("la tabla de tramos del ritmo: la meta y las tres últimas filas, juntas; la nota del modelo, con la tabla", () => {
    expect(reglas(':scope.a4 [data-grafica="ritmo"] [data-parte="tabla"] tbody > tr:nth-last-child(-n + 4)')).toMatch(/break-before:\s*avoid/);
    expect(reglas(':scope.a4 [data-grafica="ritmo"] figcaption')).toMatch(/break-before:\s*avoid/);
  });

  it("la logística se parte por sus bloques (las oleadas, por filas), cada título con lo suyo y la fuente con su tabla", () => {
    // `BLOQUE` (logistica-del-informe.tsx) lleva `break-inside: avoid` en línea: un bloque entero saltaba y dejaba media hoja en blanco.
    expect(reglas(':scope.a4 [data-bloque="logistica"] > div')).toMatch(/break-inside:\s*auto\s*!important/);
    // En bloque: partida dentro de una rejilla, la tabla pisaba la fuente de debajo (medido en el PDF del v9).
    expect(reglas(':scope.a4 [data-bloque="logistica"] > div')).toMatch(/display:\s*block\s*!important/);
    expect(reglas(':scope.a4 [data-bloque="logistica"] > div > :first-child')).toMatch(/break-after:\s*avoid/);
    expect(reglas(':scope.a4 [data-bloque="logistica"] > div > table + a')).toMatch(/break-before:\s*avoid/);
  });

  it("toda línea de tiempo del A4 (también el día D) se parte por sus momentos, nunca menos de tres a un lado", () => {
    expect(reglas(":scope.a4 .linea-tiempo")).toMatch(/break-inside:\s*auto/);
    for (const s of [":scope.a4 .linea-tiempo li:nth-child(-n + 3)", ":scope.a4 .linea-tiempo li:nth-last-child(-n + 2)"]) expect(reglas(s), s).toMatch(/break-before:\s*avoid/);
  });

  it("las cifras impresas, sin el ancho fijo de las tabulares («4 : 00 : 00»): en Schibsted Grotesk separan los dos puntos", () => {
    expect(reglas(":scope.a4 [style*=\"tabular-nums\"]")).toMatch(/font-variant-numeric:\s*normal\s*!important/);
    expect(reglas(':scope.a4 [data-grafica="ritmo"] table')).toMatch(/font-variant-numeric:\s*normal\s*!important/);
  });

  it("el pie de la portada: el crédito de la foto sin la URL larga impresa (sigue en el enlace y en «Fuentes»)", () => {
    expect(reglas(":scope .hoja-portada .credito a[href]::after")).toMatch(/content:\s*none/);
  });
});

/*
 * Dos pintores separados (decisión del dueño, 6-dic): el personal se copia tal cual a
 * la app del atleta, así que no arrastra la guía ni el motor, y su CSS no sale de su raíz.
 */
describe("el pintor personal, independiente de la guía y acotado a su raíz", () => {
  const PC = join(process.cwd(), "components", "preparacion-carrera");
  const leer = (f: string) => readFileSync(join(PC, f), "utf8");

  it("ni el pintor ni sus piezas importan la guía (`guia-carrera.tsx`) ni la redacción del motor", () => {
    for (const f of ["informe-carrera.tsx", "piezas-del-informe.tsx"]) {
      const fuente = leer(f);
      expect(fuente, f).not.toMatch(/from "(\.\/|@\/components\/preparacion-carrera\/)guia-carrera"/);
      expect(fuente, f).not.toMatch(/motor\/redaccion"/);
      expect(fuente, f).not.toMatch(/@\/components\/competiciones\//);
    }
  });

  it("el CSS: todo dentro de `@scope (.informe) to ([data-hueco] > *)`, sin `:root`, `html`, `body` ni `@media` de pantalla; lo estrecho, por el ancho de la raíz", () => {
    const css = leer("informe-carrera.css").replace(/\/\*[\s\S]*?\*\//g, "").trim();
    // El límite: lo que la app mete en sus huecos `data-hueco` (botones, tarjetas) no lo toca el papel.
    expect(css.startsWith("@scope (.informe) to ([data-hueco] > *) {")).toBe(true);
    expect(css.endsWith("}")).toBe(true);
    expect(css).not.toMatch(/:root|(^|[\s,}])(html|body)\s*[{,]|@page|@media screen/);
    expect(css).toMatch(/:scope\s*\{[^}]*container:\s*informe\s*\/\s*inline-size/);
    expect(css).toContain("@container informe (max-width: 720px)");
    expect(css).toContain("@container informe (max-width: 440px)");
  });

  it("el documento del informe lleva la letra y SOLO su CSS (nada de `guia-carrera.css`)", () => {
    const html = htmlDelInforme({ datos: datos(), aprobada: true }, recursosDelInforme());
    expect(html).toContain("@scope (.informe)");
    expect(html).not.toContain(leer("guia-carrera.css").slice(0, 400));
    expect(html).toContain('class="guia a4 informe"');
  });
});

/*
 * EL PINTOR ÚNICO (6-dic): lo que pintaba el informe de Nexo, ya aquí — «La mañana» con
 * «Salir del hotel», «Alrededores», el dorsal en el calendario, el material para tachar, las
 * ideas de la carga sin partir, la frase sanitaria y la privacidad —, los huecos de la
 * pantalla (ausentes en el PDF) y los ganchos estables del DOM.
 */
describe("el pintor único: lo de Nexo, los huecos y los ganchos", () => {
  const DATOS = join(process.cwd(), "docs", "specs", "preparar-carrera", "datos");
  const f = catalogoDesdeJson(JSON.parse(readFileSync(join(DATOS, "valencia-2026.json"), "utf8")), 2026, "valencia-2026.json").filas.find((x) => x.clave === "maraton-valencia")!;
  const { origen: _o, origen_detalle: _d, ...resto } = f;
  void [_o, _d];
  const valencia: EntradaDelCatalogo = { ...resto, id: "v", lat: 39.46, lon: -0.35, descripcion: null, normativa_texto: null, normativa_resumen: null, verificado_at: null };
  const PUNTO = { lat: 39.461, lon: -0.35 };
  const lugares: LugarDelEntorno[] = [
    { tipo: "hotel", nombre: "Hotel de prueba", lat: 39.46, lon: -0.351, distancia_m: 170, subtipo: null, referencia: "salida", osm: "node/1", datos: { estrellas: 4 } },
    { tipo: "supermercado", nombre: "Súper de prueba", lat: 39.461, lon: -0.352, distancia_m: 300, subtipo: null, referencia: "salida", osm: "node/2", datos: { horario: "Mo-Sa 09:00-21:30" } },
    { tipo: "parque", nombre: "Parque de prueba", lat: 39.465, lon: -0.36, distancia_m: 900, subtipo: null, referencia: "salida", osm: "node/3", datos: {} },
  ];
  const t = prepararPorReglas({
    carrera: valencia,
    alcance: "personal",
    respuestas: { ...RESPUESTAS_CON_TOMAS, hotel: PUNTO },
    adulto: true,
    prevision: null,
    entorno: lugares,
    hotel: { punto: PUNTO, trayectos: [{ destinos: ["salida", "meta"], lat: 39.4566, lon: -0.3557, linea_m: 650, calles_m: 900 }], tiendas: [], calculado: "2026-11-20", datos_osm: null },
    hoy: "2026-11-20",
    productos: CATALOGO_DE_MUESTRA,
  });
  const base: DatosDelInformePersonal = {
    carrera: t.entradas.carrera!,
    cifras: t.cifras,
    secciones: t.secciones,
    respuestas: t.entradas.respuestas,
    version: 1,
    fecha: "2026-11-20",
    hoy: "2026-11-20",
    para: "Carla",
    entrenador: "Club de Prueba",
    entorno: t.entradas.entorno ?? null,
    parametros: t.entradas.parametros ?? null,
    informeId: "3f2a9c1e-77aa-4bcd-9e10-0123456789ab",
  };
  const pdf = renderToStaticMarkup(<InformeCarrera datos={base} marcaDePrueba={null} />);
  const nexo = renderToStaticMarkup(
    <InformeCarrera
      datos={base}
      marcaDePrueba={null}
      privacidadHref="https://atleta.example/privacidad"
      acciones={<button type="button">Descargar</button>}
      indice={<nav data-prueba="indice">En tu plan</nav>}
      calculadora={(sinPeso) => <div data-prueba="calculadora">tu peso · {sinPeso.filas.length} tomas</div>}
      dondeEntrenar={<div data-prueba="donde">dónde entrenar</div>}
    />,
  );

  it("«La mañana», arriba del reloj del día D, con «Salir del hotel» (el hotel de la versión)", () => {
    const d = trozo(pdf, "dia_d");
    expect(d).toContain('data-bloque="manana"');
    expect(d.indexOf('data-bloque="manana"')).toBeLessThan(d.indexOf('data-bloque="dia-d"'));
    expect(d).toContain('data-paso="salir_del_hotel"');
  });

  it("«Alrededores», con sus tablas (dormir, comprar, salud, el día antes) y la atribución de OSM", () => {
    const a = trozo(pdf, "entorno");
    expect(a).toContain('data-bloque="alrededores"');
    for (const k of ["dormir", "comprar", "salud", "dia-antes"]) expect(a, k).toContain(`data-tabla="${k}"`);
    expect(a).toContain("OpenStreetMap");
    expect(a).not.toContain('data-bloque="donde-entrenar"');
  });

  it("el dorsal, en su día del calendario; la carga enlaza a su tabla comida a comida", () => {
    const c = trozo(pdf, "dias_previos");
    expect(c).toContain('data-bloque="calendario"');
    if (t.entradas.carrera!.logistica?.dorsal) expect(c).toContain('data-bloque="dorsal"');
    if ((seccionDeLaCarga(t.cifras.plan as PlanDelInforme, valencia.fecha)?.filas.length ?? 0) > 0) {
      expect(c).toContain('href="#carga-comida-a-comida"');
      expect(pdf).toContain('id="carga-comida-a-comida"');
    }
  });

  it("el material para tachar: casillas vacías en el papel; las ideas de la carga, con «≈ g» sin partir", () => {
    const m = trozo(pdf, "material");
    expect(m).toContain('class="material material-tachar"');
    expect(m).toContain('type="checkbox"');
    expect(m).not.toContain("checked");
    expect(trozo(pdf, "nutricion")).toContain("data-idea");
  });

  it("los huecos de Nexo: ausentes en el PDF; con ellos, en su sitio", () => {
    expect(pdf).not.toContain('data-bloque="acciones"');
    expect(pdf).not.toContain('data-bloque="privacidad"');
    expect(pdf).not.toContain('data-bloque="indice"');
    expect(pdf).not.toContain("data-hueco");
    expect(nexo.indexOf('data-bloque="acciones"')).toBeLessThan(nexo.indexOf('data-hoja="portada"'));
    // El índice visual, DETRÁS de la portada y antes de la primera sección.
    expect(nexo.indexOf('data-bloque="indice"')).toBeGreaterThan(nexo.indexOf('data-hoja="portada"'));
    expect(nexo.indexOf('data-bloque="indice"')).toBeLessThan(nexo.indexOf('data-seccion="resumen"'));
    // Los huecos con el CSS de la app quedan fuera del ámbito del papel; la calculadora y «Dónde entrenar», dentro.
    expect(nexo).toMatch(/data-bloque="acciones" data-hueco=""/);
    expect(nexo).toMatch(/data-bloque="indice" data-hueco=""/);
    expect(nexo).not.toMatch(/data-bloque="donde-entrenar" data-hueco/);
    const n = trozo(nexo, "nutricion");
    const k = n.indexOf('data-bloque="por-kilos"');
    expect(k).toBeGreaterThan(-1);
    // La calculadora, en el sitio de la tabla de la carga (lo primero tras el título); la tabla por kilos, solo en el papel.
    const c = n.indexOf('data-prueba="calculadora"');
    expect(c).toBeGreaterThan(n.indexOf('data-bloque="carga"'));
    expect(c).toBeLessThan(k);
    expect(n).toMatch(/class="tomas-tabla por-kilos-tabla solo-papel"/);
    expect(n).not.toContain('class="tomas-tabla carga-comidas"');
    expect(trozo(pdf, "nutricion")).not.toContain("solo-papel");
    expect(trozo(nexo, "entorno")).toContain('data-bloque="donde-entrenar"');
    expect(trozo(nexo, "fuentes")).toContain('href="https://atleta.example/privacidad"');
    expect(trozo(nexo, "fuentes")).toContain("Preparado para ti por Club de Prueba");
  });

  it("los ganchos estables: id por sección y su título, data-bloque y data-k en las cifras", () => {
    for (const m of pdf.matchAll(/data-seccion="([a-z_]+)"/g)) {
      expect(pdf, m[1]).toContain(`id="sec-${m[1]}"`);
      if (m[1] !== "fuentes") expect(pdf, m[1]).toContain(`id="sec-${m[1]}-titulo"`);
    }
    expect(trozo(pdf, "resumen")).toContain('data-bloque="resumen"');
    expect(pdf).toMatch(/data-cifra="([a-z_]+)"[^]*?data-k="\1"/);
    for (const b of ["pie", "antes-de-usar", "firma", "fuentes", "avituallamientos", "tomas", "carga"]) expect(pdf, b).toContain(`data-bloque="${b}"`);
  });

  it("la frase sanitaria, en el cierre, si el plan la trae", () => {
    const plan = t.cifras.plan as PlanDelInforme;
    if (plan.sanitario?.texto) expect(trozo(pdf, "fuentes")).toContain('data-bloque="sanitario"');
  });

  it("nada del pintor viejo ni de módulos CSS: ni `informe-impreso*` ni `.module.css`", () => {
    const PC = join(process.cwd(), "components", "preparacion-carrera");
    for (const fichero of ["informe-carrera.tsx", "piezas-del-informe.tsx", "manana-del-dia-d.tsx", "material-para-tachar.tsx", "idea-de-hidratos.tsx"]) {
      const fuente = readFileSync(join(PC, fichero), "utf8");
      expect(fuente, fichero).not.toMatch(/informe-impreso/);
      expect(fuente, fichero).not.toMatch(/\.module\.css/);
      expect(fuente, fichero).not.toMatch(/ESPEJO de/);
    }
  });
});
