import { describe, expect, it } from "vitest";

import type { GuiaDeCarrera } from "./guia-carrera";
import { conElQrPulsable, conLaVistaWeb, conMapasAmpliables, ESCALA_MAXIMA_EN_LA_TABLETA, estiloDeLaHojaEnLaTableta, estiloDeLaHojaEstrecha, estiloDeLaVistaWeb, hojasDelHtml, TEXTOS_DE_LA_PANTALLA } from "./guia-web";

const HOJAS =
  '<main class="guia movil">' +
  '<section class="hoja hoja-portada sin-margen" data-hoja="portada"><div class="hoja-dentro"><h1>Zurich Maratón de Sevilla</h1></div></section>' +
  '<section class="hoja hoja-carrera " data-hoja="carrera"><div class="hoja-dentro"><h2>La carrera</h2></div></section>' +
  '<section class="hoja hoja-frase " data-hoja="frase"><div class="hoja-dentro"><p>Una frase</p></div></section>' +
  '<section class="hoja hoja-dia_d " data-hoja="dia_d"><div class="hoja-dentro"><h2>El día de <em>la</em> carrera &amp; más</h2></div></section>' +
  "</main>";

const guia = {
  carrera: { nombre: "Zurich Maratón de Sevilla", fecha_texto: "domingo 21 de febrero de 2027", ciudad: "Sevilla", hora_salida: "08:30", distancia_texto: null, distancia_km: 42.195, participantes: 20000 },
} as unknown as GuiaDeCarrera;

describe("la guía en el navegador, en escritorio", () => {
  it("el índice sale de las hojas pintadas: la portada con su nombre, sin la frase", () => {
    expect(hojasDelHtml(HOJAS)).toEqual([
      { clave: "portada", nombre: "Portada" },
      { clave: "carrera", nombre: "La carrera" },
      { clave: "dia_d", nombre: "El día de la carrera & más" },
    ]);
  });

  it("cada hoja lleva su id y el índice enlaza a ella; las hojas no cambian", () => {
    const h = conLaVistaWeb(HOJAS, guia);
    expect(h).toContain('<section id="hoja-carrera" class="hoja hoja-carrera " data-hoja="carrera">');
    expect(h).toContain('href="#hoja-dia_d"');
    expect(h).toContain("08:30");
    expect(h).toContain("42,195 km");
    expect(h.replace(/ id="hoja-[^"]+"/g, "").endsWith(HOJAS)).toBe(true);
  });

  it("la columna no sale al imprimir y la rejilla es solo de pantalla", () => {
    const css = estiloDeLaVistaWeb("movil");
    expect(css).toMatch(/@media print\{\.web-columna\{display:none\}\}/);
    expect(css.startsWith(".web-columna{display:none}")).toBe(true);
    // Todo lo que cambia el cuerpo o las hojas va dentro de `@media screen`.
    const fuera = css
      .replace(/@media screen[^{]*\{[\s\S]*?\n\}/g, "")
      .replace(/@media screen[^{]*\{\.guia\{--z:[^}]*\}\}/g, "")
      .replace(/@media screen and (\(min-width:\d+px\) and )?\(max-width:\d+px\)\{\.guia>\.hoja\{zoom:[\d.]+\}\}/g, "");
    expect(fuera).not.toMatch(/\.guia|\.hoja|body/);
  });

  it("en una pantalla más estrecha que la hoja, la hoja entera a escala (QA 4-dic: a 375 px se cortaba, y con ella la atribución del mapa)", () => {
    const tramos = [...estiloDeLaHojaEstrecha("movil").matchAll(/max-width:(\d+)px\)\{\.guia>\.hoja\{zoom:([\d.]+)\}/g)].map((m) => ({ hasta: Number(m[1]), zoom: Number(m[2]) }));
    // Gana el último tramo que encaja: van de mayor a menor.
    for (let i = 1; i < tramos.length; i++) expect(tramos[i]!.hasta).toBeLessThan(tramos[i - 1]!.hasta);
    // En cada ancho de ventana, la hoja (454 px) a escala cabe entera, sin pasarse.
    for (const v of [300, 320, 360, 375, 390, 414, 430, 453]) {
      const t = [...tramos].reverse().find((x) => v <= x.hasta)!;
      expect(454 * t.zoom, `${v} px`).toBeLessThanOrEqual(v);
      expect(454 * t.zoom, `${v} px`).toBeGreaterThan(v - 12);
    }
    // Desde el ancho de la hoja, nada; el A4, igual con sus 794 px.
    expect(tramos[0]!.hasta).toBe(453);
    expect(estiloDeLaHojaEstrecha("a4")).toContain("max-width:793px");
    expect(estiloDeLaVistaWeb("movil")).toContain(estiloDeLaHojaEstrecha("movil"));
  });
});

/* Juez de producto, 4-dic: el mapa se amplía, el QR se pulsa y la tableta usa el ancho (solo en pantalla). */
describe("la guía en pantalla: mapa, QR y tableta", () => {
  const conMapa =
    '<section id="hoja-recorrido" class="hoja hoja-recorrido " data-hoja="recorrido"><div class="hoja-dentro">' +
    '<div class="mapa-tramo" style="--ancho-del-dibujo:300px"><figure style="margin:0"><svg viewBox="0 0 10 10"></svg><figcaption>leyenda</figcaption></figure></div>' +
    "</div></section>";

  it("el mapa es un enlace a su copia a pantalla completa, fuera de las hojas, y «Cerrar» vuelve a su hoja", () => {
    const h = conMapasAmpliables(conMapa);
    expect(h).toContain('<a class="mapa-ampliable" href="#mapa-grande-1"');
    expect(h.indexOf('id="mapa-grande-1"')).toBeGreaterThan(h.indexOf("</section>"));
    expect(h).toContain(`<a class="mapa-cerrar" href="#hoja-recorrido">${TEXTOS_DE_LA_PANTALLA.cerrar}</a>`);
    // La misma figura dos veces: en la hoja y en grande.
    expect(h.split("<figure").length - 1).toBe(2);
    expect(conMapasAmpliables(HOJAS)).toBe(HOJAS);
  });

  it("el QR de la portada, su rótulo y «Pedir mi plan» son un solo enlace", () => {
    const portada = '<div class="portada-qr"><a href="https://nexo/preparar/borja/media-sevilla" data-qr="x"><svg viewBox="0 0 1 1"><path d="M0 0"/></svg></a><span>Tu plan personal</span></div>';
    const h = conElQrPulsable(portada);
    expect(h).toMatch(/^<a class="portada-qr" href="https:\/\/nexo\/preparar\/borja\/media-sevilla"[^>]*><svg[\s\S]*<span>Tu plan personal<\/span><span class="portada-pedir">Pedir mi plan →<\/span><\/a>$/);
    expect(h.match(/<a /g)).toHaveLength(1);
  });

  it("en la tableta la hoja del móvil crece hasta la escala máxima; en el A4 y al imprimir, nada", () => {
    const css = estiloDeLaHojaEnLaTableta("movil");
    expect(css).toContain(`@media screen and (min-width:1016px) and (max-width:1023px){.guia>.hoja{zoom:${ESCALA_MAXIMA_EN_LA_TABLETA}}}`);
    expect(css).toContain(`@media screen and (min-width:1024px) and (max-width:1235px){.guia{--z:${ESCALA_MAXIMA_EN_LA_TABLETA}}}`);
    expect(Math.max(...[...css.matchAll(/zoom:([\d.]+)/g)].map((m) => Number(m[1])))).toBeLessThanOrEqual(ESCALA_MAXIMA_EN_LA_TABLETA);
    expect(estiloDeLaHojaEnLaTableta("a4")).toBe("");
    expect(estiloDeLaVistaWeb("movil")).toMatch(/@media print\{\.mapa-grande,\.mapa-ampliar,\.portada-pedir\{display:none!important\}\}/);
  });
});
