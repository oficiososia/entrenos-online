/**
 * LA GUÍA EN EL NAVEGADOR, EN ESCRITORIO (la pestaña que abre «Abrir» en la
 * revisión: `htmlDeLaGuiaEnLaApp`, con `enNavegador`). Las hojas son las del
 * PDF, de tamaño fijo, y no cambian; desde 1024 px de ventana (escritorio y el
 * iPad en las dos posturas) se añade, solo en PANTALLA:
 *   · una columna fija a la izquierda con los datos de la carrera (salida,
 *     distancia, corte) y el índice de las hojas, con enlaces a cada una;
 *   · las hojas en rejilla (dos o tres por fila en el formato móvil, según el
 *     ancho), en vez de una sola columna con aire a los lados.
 * Por debajo de 1024 px (el móvil y el marco escalado de la revisión) no se ve
 * nada nuevo, y al imprimir tampoco: la columna es `display: none` y la
 * rejilla va en `@media screen`. El PDF del script no pasa por aquí. Solo, en
 * una pantalla más estrecha que la hoja (un móvil de 375 px y la hoja de 454),
 * la hoja a escala para que quepa entera (`estiloDeLaHojaEstrecha`).
 *
 * Puro: entra el HTML ya pintado de las hojas (`renderToStaticMarkup`) y sale
 * el mismo HTML con un `id` en cada hoja y la columna delante, más su CSS.
 */
import type { FormatoDeLaGuia } from "@/components/preparacion-carrera/guia-carrera";

import type { GuiaDeCarrera } from "./guia-carrera";
import { PAGINA_DE_LA_GUIA } from "./guia-html";

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** El nombre de una hoja en el índice cuando su título no sirve (la portada lleva el de la carrera; el cierre, uno largo). */
const NOMBRE_EN_EL_INDICE: Record<string, string | null> = {
  portada: "Portada",
  frase: null,
  cierre: "Tu plan personal",
};

/** Las hojas del HTML pintado, en orden: su clave y el texto de su primer título. */
export function hojasDelHtml(cuerpo: string): Array<{ clave: string; nombre: string }> {
  const fuera: Array<{ clave: string; nombre: string }> = [];
  const partes = cuerpo.split(/(?=<section class="hoja )/);
  for (const p of partes) {
    const clave = p.match(/^<section class="hoja [^"]*" data-hoja="([^"]+)"/)?.[1];
    if (!clave) continue;
    const titulo = (p.match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/)?.[1] ?? "")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .trim();
    const nombre = clave in NOMBRE_EN_EL_INDICE ? NOMBRE_EN_EL_INDICE[clave] : titulo;
    if (nombre) fuera.push({ clave, nombre });
  }
  return fuera;
}

/** El HTML de las hojas con su `id` (`hoja-<clave>`) y, delante, la columna de escritorio. */
export function conLaVistaWeb(cuerpo: string, guia: GuiaDeCarrera): string {
  const conIds = cuerpo.replace(/<section class="hoja ([^"]*)" data-hoja="([^"]+)"/g, (_m, clase: string, clave: string) => `<section id="hoja-${clave}" class="hoja ${clase}" data-hoja="${clave}"`);
  const c = guia.carrera;
  const datos = [
    c.hora_salida ? ["Salida", c.hora_salida] : null,
    c.distancia_texto ? ["Distancia", c.distancia_texto] : c.distancia_km ? ["Distancia", `${c.distancia_km.toLocaleString("es-ES")} km`] : null,
    c.participantes ? ["Corredores", c.participantes.toLocaleString("es-ES")] : null,
  ].filter((x): x is [string, string] => x !== null);
  const linea = [c.fecha_texto, c.ciudad].filter(Boolean).join(" · ");
  const indice = hojasDelHtml(cuerpo)
    .map((h) => `<li><a href="#hoja-${escapar(h.clave)}">${escapar(h.nombre)}</a></li>`)
    .join("");
  const columna =
    `<aside class="web-columna" aria-label="La guía">` +
    `<section class="web-clave"><p class="web-carrera">${escapar(c.nombre)}</p>${linea ? `<p class="web-linea">${escapar(linea)}</p>` : ""}` +
    (datos.length > 0 ? `<dl>${datos.map(([k, v]) => `<div><dt>${escapar(k)}</dt><dd>${escapar(v)}</dd></div>`).join("")}</dl>` : "") +
    `</section>` +
    `<nav class="web-indice" aria-label="Hojas de la guía"><ol>${indice}</ol></nav>` +
    `</aside>`;
  return columna + conIds;
}

/** Desde qué ancho de ventana (px) se escala la hoja en una pantalla más estrecha que ella, y de cuánto en cuánto. */
const ESCALAR_DESDE_PX = 280;
const PASO_DE_LA_ESCALA_PX = 10;

/**
 * EN UNA PANTALLA MÁS ESTRECHA QUE LA HOJA (QA 4-dic: en un móvil de 375 px la hoja de 454
 * salía centrada y cortada por los dos lados, y con ella la atribución del mapa, que es
 * obligatoria: ODbL): la hoja entera, a escala, al ancho de la ventana. Por tramos de
 * `PASO_DE_LA_ESCALA_PX` (cada uno con la escala de su ancho más pequeño: nunca se pasa) y de
 * mayor a menor, que gane el último que encaja. Solo en pantalla: el PDF no cambia.
 */
export function estiloDeLaHojaEstrecha(formato: FormatoDeLaGuia): string {
  const hoja = PAGINA_DE_LA_GUIA[formato].px;
  const tramos: string[] = [];
  for (let w = Math.floor((hoja - 1) / PASO_DE_LA_ESCALA_PX) * PASO_DE_LA_ESCALA_PX; w >= ESCALAR_DESDE_PX; w -= PASO_DE_LA_ESCALA_PX) {
    tramos.push(`@media screen and (max-width:${Math.min(hoja - 1, w + PASO_DE_LA_ESCALA_PX - 1)}px){.guia>.hoja{zoom:${Math.floor((w / hoja) * 1000) / 1000}}}`);
  }
  return tramos.join("\n");
}

/** El CSS de la vista de escritorio (va detrás del de la guía y del de pantalla); en una pantalla más estrecha que la hoja, la hoja a escala (`estiloDeLaHojaEstrecha`). */
export function estiloDeLaVistaWeb(formato: FormatoDeLaGuia): string {
  const a4 = formato === "a4";
  return `.web-columna{display:none}
@media screen and (min-width:1024px){
body{display:grid;grid-template-columns:232px minmax(0,1fr);align-items:start;column-gap:24px;padding:0 24px}
.web-columna{display:grid;gap:16px;position:sticky;top:16px;max-height:calc(100dvh - 32px);overflow-y:auto;padding:16px 0;font-size:13px;line-height:1.35}
.web-clave{display:grid;gap:2px;padding:16px;border-radius:6px;color:var(--papel);background:var(--noche);box-shadow:var(--sombra)}
.web-carrera{font-size:15px;font-weight:800;line-height:1.2;letter-spacing:-.01em;text-wrap:balance}
.web-linea{font-size:12px;color:rgb(247 245 240/.78)}
.web-clave dl{display:grid;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid rgb(247 245 240/.16)}
.web-clave dt{font-size:10.5px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:rgb(247 245 240/.72)}
.web-clave dd{font-size:19px;font-weight:800;line-height:1.2;letter-spacing:-.01em}
.web-indice ol{list-style:none;border-left:1px solid #bdb6a8}
.web-indice a{display:flex;align-items:center;min-height:40px;margin-left:-1px;padding:4px 10px 4px 13px;border-left:2px solid transparent;font-weight:600;color:#3a4250;text-decoration:none}
.web-indice a:hover{color:var(--tinta);border-left-color:var(--laton)}
.web-indice a:focus-visible{outline:2px solid var(--laton);outline-offset:1px;border-radius:2px}
.guia{--z:1;display:grid;grid-template-columns:repeat(auto-fill,calc(var(--W) * var(--z)));justify-content:center;align-items:start;gap:24px;padding:16px 0 40px}
.hoja{zoom:var(--z);scroll-margin-top:16px}
}
${a4 ? "@media screen and (min-width:1024px) and (max-width:1279px){.guia{--z:.9}}\n" : ""}@media print{.web-columna{display:none}}
${estiloDeLaHojaEstrecha(formato)}`;
}
