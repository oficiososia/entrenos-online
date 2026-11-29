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

import { cifraParaLaPersona, ID_DEL_INFORME, InformeCarrera, pieDeCifra, tiempoEnHorasYMinutos, titularDelInforme, type DatosDelInformePersonal } from "./informe-carrera";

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

function datos(secciones: readonly SeccionDelInforme[] = e.secciones): DatosDelInformePersonal {
  return { carrera: e.entradas.carrera!, cifras: e.cifras, secciones, respuestas: e.entradas.respuestas, version: 3, fecha: "2026-11-28", hoy: "2026-11-28", para: "Laura", entrenador: "Club de Prueba" };
}
const pintar = (secciones?: readonly SeccionDelInforme[], marca: string | null = null) => renderToStaticMarkup(<InformeCarrera datos={datos(secciones)} marcaDePrueba={marca} />);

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

  it("en UNA línea con la unidad al lado: lo largo baja de tamaño (--k), no se parte", () => {
    const html = pintar();
    expect(html).not.toMatch(/class="cifra-valor larga/);
    expect(html).toMatch(/data-cifra="ritmo"[^]*?class="cifra-valor" style="--k:0\.\d+"[^>]*>\d:\d{2}–\d:\d{2}<small> \/km<\/small>/);
  });

  /*
   * Objetivo 4 h y marca de media 1:40: el motor da la DURACIÓN del objetivo
   * (R1) y el RITMO y el TIEMPO FINAL de la marca (R7, que manda si hay marca).
   * Son dos tiempos distintos por diseño; el pie de cada cifra dice de dónde sale.
   */
  it("con objetivo y marca, cada cifra de tiempo dice de dónde sale", () => {
    const plan = e.cifras.plan as PlanDelInforme;
    expect(plan.duracion.origen).toBe("objetivo");
    expect(plan.ritmo.origen).toBe("marca");
    expect(pieDeCifra("duracion", plan)).toBe("tu objetivo");
    expect(pieDeCifra("tiempo", plan)).toBe("en meta, según tu marca reciente");
    expect(pieDeCifra("ritmo", plan)).toBe("por km, según tu marca reciente");
    const html = pintar();
    expect(html).toContain("en meta, según tu marca reciente");
    expect(html).toContain("tu objetivo");
    const soloObjetivo = { ...plan, ritmo: { ...plan.ritmo, origen: "objetivo" as const } };
    expect(pieDeCifra("tiempo", soloObjetivo)).toBe("en meta, según tu objetivo");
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
