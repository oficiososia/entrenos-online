/**
 * EL INFORME PERSONAL COMO DOCUMENTO HTML ENTERO: el pintor
 * (`components/preparacion-carrera/informe-carrera.tsx`, `InformeCarrera`)
 * pasado por `renderToStaticMarkup`, con la letra y SU CSS (`informe-carrera.css`,
 * acotado a `.informe`; `guia-recursos.ts`, `recursosDelInforme`) dentro, en el
 * mismo envoltorio que la guía (`documentoDePapel`). Lo del DOCUMENTO (el
 * `@page`, `html` y `body`, las hojas sobre gris en pantalla) lo pone
 * `estiloDelPapel`, aquí: el CSS del pintor no sale de su raíz. UN SOLO HTML para lo que
 * enseña el informe en papel: la pestaña «A4» de la revisión y la hoja para
 * imprimir y entregar en PDF (`components/competiciones/informe-a4.tsx`).
 *
 * El papel: la portada es la primera página, a sangre salvo una franja de 9 mm
 * abajo con su número «1 / N», como las demás (`@page :first`; juicio 29-nov); el
 * resto fluye con margen arriba y abajo y, en el pie de cada página, el
 * descargo corto y el número (TEXTOS §4.1; cajas de margen de `@page`). En
 * pantalla, hojas sobre gris; estrecha, una columna.
 *
 * Con alguna sección de la IA, el documento lleva su marca legible por
 * máquina (RIA art. 50.2: `<meta name="ai-generated">`, `marca-de-ia.ts`).
 *
 * Se pinta en el NAVEGADOR (en el servidor de Next no hay `react-dom/server`,
 * como en la guía). Puro: los datos y los recursos entran.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { InformeCarrera, type DatosDelInformePersonal } from "@/components/preparacion-carrera/informe-carrera";

import { documentoDePapel, MARCA_DE_VISTA_PREVIA, type RecursosDeLaGuia } from "./guia-html";
import { DESCARGO_CORTO } from "./guia-textos";
import { conMarcaDeIa } from "./marca-de-ia";
import { unidadesPegadasEnElHtml } from "./rango";

/** Para el CSS: entre comillas dobles, sin romper la cadena. */
const cadenaCss = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ")}"`;

/** El tamaño y el pie de las páginas, y en pantalla las hojas sobre gris. */
export function estiloDelPapel(nombre: string): string {
  const pie = `font-family:"Nexo",system-ui,sans-serif;font-size:7pt;line-height:1.3;color:#5b6270;`;
  return `@page{size:210mm 297mm;margin:12mm 0 15mm;background:#f7f5f0;
@bottom-left{content:${cadenaCss(nombre ? `${nombre} · ${DESCARGO_CORTO}` : DESCARGO_CORTO)};${pie}padding:0 12px 0 40px;width:78%;vertical-align:middle}
@bottom-right{content:counter(page) " / " counter(pages);${pie}font-weight:800;color:#7d5f2c;padding-right:40px;vertical-align:middle}}
@page:first{margin:0 0 9mm;@bottom-left{content:none}@bottom-right{content:counter(page) " / " counter(pages);${pie}font-weight:800;color:#7d5f2c;padding-right:40px;vertical-align:middle}}
html,body{margin:0;padding:0;background:#f7f5f0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media print{.informe>.hoja-portada{height:288mm}.informe>.hoja-portada .pie-n{display:none}}
@media screen{html,body{background:#d9d4cb}.informe{display:flex;flex-direction:column;align-items:center;gap:16px;padding:16px 0}.informe>.hoja,.informe>.flujo{box-shadow:0 8px 24px -12px rgb(18 26 38/.5)}}
@media screen and (max-width:720px){.informe{gap:0;padding:0}.informe>.hoja,.informe>.flujo{box-shadow:none}}`;
}

export interface DocumentoDelInforme {
  datos: DatosDelInformePersonal;
  /** ¿Aprobada? Si no, la marca de vista previa. */
  aprobada: boolean;
  /** Abre el diálogo de imprimir al cargar. */
  imprimirAlAbrir?: boolean;
}

/** El documento HTML entero del informe personal (lo único que pinta un informe personal en papel). */
export function htmlDelInforme(d: DocumentoDelInforme, recursos: RecursosDeLaGuia): string {
  // Cada cifra pegada a su unidad en todo el texto (`unidadesPegadasEnElHtml`): «21,1 km» no se parte al cortar la línea.
  const cuerpo = unidadesPegadasEnElHtml(renderToStaticMarkup(createElement(InformeCarrera, { datos: d.datos, marcaDePrueba: d.aprobada ? null : MARCA_DE_VISTA_PREVIA })));
  const nombre = d.datos.carrera.nombre;
  const html = documentoDePapel({
    titulo: `${d.datos.para ? `${d.datos.para} · ` : ""}Informe · ${nombre}`,
    estilo: `${recursos.letra}\n${recursos.estilo}\n${estiloDelPapel(nombre)}`,
    cuerpo,
    imprimirAlAbrir: d.imprimirAlAbrir ?? false,
  });
  return conMarcaDeIa(html, d.datos.secciones);
}
