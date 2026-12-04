import { describe, expect, it } from "vitest";

import { correoDeD7, correoDeEntrega, type DatosDelCorreo } from "./correo";
import { correoDeEntregaParaVer, correoDeLaGuiaParaVer, htmlDelCorreo, presentacionDeLaGuia, presentacionDelInforme } from "./correo-html";
import { FOTOS_DE_LA_GUIA, fotosDeLaCarrera } from "./fotos-de-la-guia";
import type { SeccionDelInforme } from "./modelo";
import { prepararPorReglas } from "./motor/preparar";
import { CATALOGO_DE_MUESTRA, carreraConGeles, RESPUESTAS_CON_TOMAS } from "./motor/tomas-de-muestra";

const D: DatosDelCorreo = {
  para: "persona@ejemplo.es",
  carrera: "Maratón <Valencia>",
  responsable: "Club de Prueba",
  contacto: "hola@ejemplo.es",
  paginaUrl: "https://nexo.test/preparar/borja/maraton-valencia",
  privacidadUrl: "https://nexo.test/privacidad#preparar-carrera",
  enlacePersonalUrl: "https://nexo.test/preparar/mis-datos/abc",
};

describe("htmlDelCorreo: el mismo correo de correo.ts, en HTML", () => {
  const c = correoDeEntrega(D, "https://nexo.test/preparar/informe/abc", "29 de noviembre", "https://nexo.test/preparar/mis-datos/abc");
  const html = htmlDelCorreo(c, { responsable: "Club de Prueba" });

  it("la marca arriba (entrenador y Nexo) y el enlace principal de botón con el rótulo de TEXTOS", () => {
    expect(html).toContain("Club de Prueba");
    expect(html).toContain(">N</span>exo");
    expect(html).toMatch(/<a href="https:\/\/nexo\.test\/preparar\/informe\/abc"[^>]*>Abrir mi informe &rarr;<\/a>/);
  });

  it("todas las frases del texto están (no es otro cuerpo) y el pie legal va aparte", () => {
    for (const l of c.texto.split("\n").filter((x) => x.trim() && x !== "—")) {
      for (const trozo of l.split(/https?:\/\/\S+/)) {
        const t = trozo.replace(/^[.\s]+|[:?\s]+$/g, "");
        if (t) expect(html).toContain(t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"));
      }
    }
    expect(html).toContain("Gestiona tus datos");
    expect(html).toContain('href="https://nexo.test/privacidad#preparar-carrera"');
  });

  it("escapa lo de fuera", () => {
    expect(html).not.toContain("<Valencia>");
    expect(html).toContain("&lt;Valencia&gt;");
  });

  it("la D-7 lleva su botón «Abrir»", () => {
    expect(htmlDelCorreo(correoDeD7(D, "https://nexo.test/i/abc", false), { responsable: "X" })).toMatch(/>Abrir &rarr;<\/a>/);
  });
});

const SEVILLA = {
  clave: "maraton-sevilla",
  nombre: "Zurich Maratón de Sevilla",
  fecha: "2027-02-21",
  ciudad: "Sevilla",
  hora_salida: "08:30",
  distancia: "marathon",
  recorrido: {},
  deporte: "running",
};
const SECCIONES = [
  { clave: "nota", titulo: "Nota de tu entrenador", texto: "Sal tranquila: nos vemos en meta.", fuentes: [], origen: "entrenador", visible: true },
  { clave: "resumen", titulo: "Resumen", texto: "Hidratos: 30–60 g/h. Ritmo 5:10 /km.", fuentes: [] },
  { clave: "nutricion", titulo: "Hidratos, bebida y sodio", texto: "30–60 g/h", fuentes: [] },
  { clave: "gestion", titulo: "Ritmo y estrategia", texto: "5:10 /km", fuentes: [], visible: false },
  { clave: "dia_d", titulo: "El día D", texto: "…", fuentes: [] },
] as unknown as SeccionDelInforme[];
const PARA_VER = { base: "https://nexo.test/", entrenador: "borja", carrera: SEVILLA, responsable: "Club de Prueba", hoy: "2026-11-29", secciones: SECCIONES } as unknown as Parameters<typeof correoDeLaGuiaParaVer>[0];

describe("correoDeEntregaParaVer: el de una petición, en la revisión", () => {
  const c = correoDeEntregaParaVer({ ...PARA_VER, fechaD7: "14 de febrero" });

  it("con el asunto de TEXTOS §2.2 y lo que no se sabe entre llaves", () => {
    expect(c.asunto).toBe("Tu informe para Zurich Maratón de Sevilla");
    expect(c.para).toBe("{su correo}");
    expect(c.de).toContain("Club de Prueba");
    expect(c.html).toContain("https://nexo.test/preparar/informe/{enlace}");
  });

  it("el pie lleva la página del formulario de SU entrenador; sin dirección, sin enlace (nunca uno roto)", () => {
    expect(c.texto).toContain(`Te escribimos porque pediste un informe de carrera en https://nexo.test/preparar/borja/${SEVILLA.clave}.`);
    const sin = correoDeEntregaParaVer({ ...PARA_VER, entrenador: null, fechaD7: null });
    expect(sin.texto).toContain("Te escribimos porque pediste un informe de carrera.");
    expect(sin.texto).not.toContain(`/preparar/${SEVILLA.clave}`);
  });

  it("engancha: la foto con su crédito y alt, «Tu plan para…», la fecha, los días que faltan y lo que hay dentro", () => {
    expect(c.html).toContain("Tu plan para Zurich Maratón de Sevilla");
    expect(c.html).toContain("domingo 21 de febrero de 2027 · Sevilla");
    expect(c.html).toMatch(/>84<\/div>[^]*días<\/div>/);
    expect(c.html).toMatch(/<img src="https:\/\/[^"]+" width="600" alt="[^"]+"/);
    expect(c.html).toContain("Wikimedia Commons");
    expect(c.html).toContain("Dentro de tu informe");
    expect(c.html).toContain("El día de la carrera, hora a hora");
    // Lo oculto («Ritmo y estrategia») no se anuncia.
    expect(c.html).not.toContain("Tu ritmo y cómo repartir la carrera");
    expect(c.html).toContain("Sal tranquila: nos vemos en meta.");
    expect(c.html).toContain("Nota de Club de Prueba");
    expect(c.html).toMatch(/>Abrir mi informe &rarr;<\/a>/);
    // Una frase entera antes del botón (nada de «Ya está:»), sin cifras.
    expect(c.html).toContain("<strong>Tu informe para Zurich Maratón de Sevilla está listo.</strong>");
    expect(c.html).not.toContain("Ya está");
  });

  it("sin cifras del informe (H-05) aunque las secciones las lleven, y con todo lo legal", () => {
    expect(c.html).not.toMatch(/g\/h|\/km|ml\/h|5:10/);
    expect(c.texto).not.toMatch(/g\/h|\/km|ml\/h|5:10/);
    expect(c.html).toContain("no consejo médico ni dietético");
    expect(c.html).toContain("Te escribimos porque pediste un informe de carrera en");
    expect(c.html).toContain("Gestiona tus datos");
    expect(c.html).toContain("Privacidad:");
    expect(c.html).toContain("Responsable: Club de Prueba");
    expect(c.html).toContain("El 14 de febrero te mandaremos la versión con la previsión del tiempo.");
  });

  it("es HTML de correo: tablas, 600 px, sin scripts ni hojas de estilo de fuera", () => {
    expect(c.html).toContain('role="presentation"');
    expect(c.html).toContain("max-width:600px");
    expect(c.html).not.toMatch(/<script|<link|@import|<style/);
  });

  it("el texto plano lleva lo mismo, en el mismo orden", () => {
    const orden = ["Tu plan para Zurich Maratón de Sevilla", "Tu informe para Zurich Maratón de Sevilla está listo: https://nexo.test/preparar/informe/{enlace}", "Dentro de tu informe:", "Nota de Club de Prueba:", "Recuerda:", "El 14 de febrero", "—", "Te escribimos porque", "Foto:"];
    let desde = -1;
    for (const x of orden) {
      const i = c.texto.indexOf(x);
      expect(i, x).toBeGreaterThan(desde);
      desde = i;
    }
    for (const l of c.texto.split("\n").filter((x) => x.trim() && x !== "—")) {
      for (const trozo of l.split(/https?:\/\/\S+/)) {
        const limpio = trozo.replace(/^[·.\s]+|[:?().\s]+$/g, "");
        if (limpio && !/^Foto/.test(limpio) && !/^\d+ días/.test(limpio)) expect(c.html, limpio).toContain(limpio.replace(/&/g, "&amp;"));
      }
    }
  });
});

describe("la foto del correo es la de la portada de la guía, por LUGAR, o ninguna (juicio 29-nov #13: Mallorca con un puente de California)", () => {
  const base = { hoy: "2026-11-29", secciones: [] as SeccionDelInforme[], responsable: null };
  it("para cada carrera del manifiesto, la misma que la portada de su guía", () => {
    for (const clave of Object.keys(FOTOS_DE_LA_GUIA.carreras)) {
      const carrera = { ...SEVILLA, clave } as typeof SEVILLA;
      const portada = fotosDeLaCarrera(clave).portada;
      expect(presentacionDeLaGuia({ ...base, carrera }).foto).toEqual(portada);
      expect(presentacionDelInforme({ ...base, carrera }).foto).toEqual(portada);
    }
  });
  it("IRONMAN 70.3 Mallorca: una de Alcúdia, nunca la de Santa Rosa (California)", () => {
    const f = presentacionDeLaGuia({ ...base, carrera: { ...SEVILLA, clave: "im703-mallorca" } as typeof SEVILLA }).foto;
    expect(f).not.toBeNull();
    expect(JSON.stringify(f)).not.toMatch(/Santa Rosa|McCullough|California/);
    expect(JSON.stringify(f)).toMatch(/Alc[uú]dia/);
  });
  it("una carrera sin lugar en el manifiesto: sin foto (nunca la de otro sitio)", () => {
    const c = correoDeLaGuiaParaVer({ ...PARA_VER, carrera: { ...SEVILLA, clave: "carrera-que-no-esta" } as typeof SEVILLA });
    expect(c.html).not.toContain("<img");
  });
});

describe("correoDeLaGuiaParaVer: la guía a quien la pidió", () => {
  it("sin dirección del entrenador, la dirección entre llaves (nunca un enlace roto que parezca bueno)", () => {
    const sin = correoDeLaGuiaParaVer({ ...PARA_VER, entrenador: null });
    expect(sin.texto).toContain("https://nexo.test/preparar/guia/{dirección}/maraton-sevilla");
  });
  const c = correoDeLaGuiaParaVer(PARA_VER);
  it("misma plantilla, su texto: «Tu guía de…», «Abrir la guía», es independiente y el pie dice qué pidió", () => {
    expect(c.asunto).toBe("Tu guía de Zurich Maratón de Sevilla");
    expect(c.html).toContain("Tu guía de Zurich Maratón de Sevilla");
    // El enlace PÚBLICO de la guía (la 56): la dirección del entrenador y la clave de la carrera, estable.
    expect(c.html).toMatch(/<a href="https:\/\/nexo\.test\/preparar\/guia\/borja\/maraton-sevilla"[^>]*>Abrir la guía &rarr;<\/a>/);
    expect(c.texto).toContain("https://nexo.test/preparar/guia/borja/maraton-sevilla");
    expect(c.html).toContain("Dentro de la guía");
    expect(c.html).toContain("<strong>Tu guía de Zurich Maratón de Sevilla está lista.</strong>");
    expect(c.html).toContain("no es de la organización ni está avalada por ella");
    expect(c.html).toContain("Te escribimos porque pediste la guía de carrera en");
    expect(c.texto).toContain("Te escribimos porque pediste la guía de carrera en");
    expect(c.html).not.toMatch(/g\/h|\/km/);
  });
});

describe("H-05 y C-08: el correo de entrega con un informe CON tomas no lleva ni productos, ni marcas, ni cifras de las tomas", () => {
  const e = prepararPorReglas({ carrera: carreraConGeles(), alcance: "personal", respuestas: RESPUESTAS_CON_TOMAS, adulto: true, prevision: null, entorno: [], hoy: "2026-11-29", productos: CATALOGO_DE_MUESTRA });
  const c = correoDeEntregaParaVer({ base: "https://nexo.test", carrera: e.entradas.carrera!, responsable: "Club de Prueba", hoy: "2026-11-29", secciones: e.secciones, fechaD7: null });

  it("las tomas están en la versión, pero el correo no las nombra", () => {
    expect(e.cifras.plan!.tomas.estado).toBe("plan");
    for (const cuerpo of [c.html, c.texto, c.asunto]) {
      for (const marca of ["Maurten", "Enervit", "Gel 100", "CAF"]) expect(cuerpo).not.toContain(marca);
      expect(cuerpo).not.toMatch(/\d+\s?(g\/h|mg)\b/);
      expect(cuerpo).not.toMatch(/\btomas?\b/i);
    }
  });
});
