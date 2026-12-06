/**
 * EL CSS DEL PAPEL del informe personal: lo del DOCUMENTO, no del pintor. El
 * tamaño y el pie de cada página (`@page`: descargo corto y «n / N»,
 * TEXTOS §4.1), la portada a sangre salvo su franja de 9 mm (`@page :first`),
 * `html` y `body`, y en pantalla las hojas sobre gris (una columna si es
 * estrecha). El CSS del pintor (`informe-carrera.css`) no sale de su raíz
 * `.informe`; esto es lo que le falta para ser una hoja.
 *
 * PURO a propósito: sin `react-dom/server` ni el pintor, para que la app del
 * atleta pueda COPIARLO tal cual para su impresión. Lo llama `htmlDelInforme`
 * (`informe-html.ts`).
 */
import { DESCARGO_CORTO } from "./guia-textos";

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
