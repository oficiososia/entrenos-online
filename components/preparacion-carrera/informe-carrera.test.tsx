import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { filasDeCifras } from "@/components/competiciones/informe-denso";
import MUESTRAS from "@/lib/preparacion-carrera/carreras-de-muestra.json";
import { MARCA_DE_VISTA_PREVIA } from "@/lib/preparacion-carrera/guia-html";
import { DESCARGO_CORTO, LAS_CIFRAS_SON_BANDAS, SENALES_DE_ALARMA } from "@/lib/preparacion-carrera/guia-textos";
import { htmlDelInforme } from "@/lib/preparacion-carrera/informe-html";
import { entradaDelCatalogoDeFila, type SeccionDelInforme } from "@/lib/preparacion-carrera/modelo";
import { prepararPorReglas } from "@/lib/preparacion-carrera/motor/preparar";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";

import { anchoEnEm, cifraParaLaPersona, ID_DEL_INFORME, InformeCarrera, pieDeCifra, tiempoEnHorasYMinutos, titularDelInforme, type DatosDelInformePersonal } from "./informe-carrera";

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
