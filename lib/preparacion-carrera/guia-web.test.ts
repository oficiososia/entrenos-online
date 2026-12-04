import { describe, expect, it } from "vitest";

import type { GuiaDeCarrera } from "./guia-carrera";
import { conLaVistaWeb, estiloDeLaHojaEstrecha, estiloDeLaVistaWeb, hojasDelHtml } from "./guia-web";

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
      .replace(/@media screen and \(max-width:\d+px\)\{\.guia>\.hoja\{zoom:[\d.]+\}\}/g, "");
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
