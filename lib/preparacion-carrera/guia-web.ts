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
 * Y lo que solo tiene sentido EN PANTALLA (juez de producto, 4-dic), sin JavaScript (la guía
 * publicada la sirve Nexo con `script-src 'none'`) y sin tocar el PDF:
 *   · EL MAPA SE AMPLÍA (`conMapasAmpliables`): en el móvil la hoja va a escala y el mapa
 *     quedaba en ~230 px con letra de 7 px. Tocarlo abre una copia a pantalla completa
 *     (`:target`), en un lienzo desplazable de al menos `ANCHO_DEL_MAPA_GRANDE_PX` (las
 *     etiquetas, a ~18 px), con su leyenda en letra de leer y «Cerrar» (vuelve a la hoja);
 *   · EL QR DE LA PORTADA SE PULSA ENTERO (`conElQrPulsable`): en el móvil no puedes escanear
 *     tu propia pantalla; el QR, su rótulo y un «Pedir mi plan» son un solo enlace;
 *   · EN LA TABLETA, LA HOJA CRECE (`estiloDeLaHojaEnLaTableta`): cuando solo cabe una hoja
 *     por fila (de 486 px hasta que caben dos con la columna, 1236), la hoja a escala hasta
 *     ~680 px, en vez de una columna de 454 px sobre fondo vacío.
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
  return columna + conMapasAmpliables(conElQrPulsable(conIds));
}

/* ── En pantalla: el mapa a pantalla completa y el QR pulsable ─────────────── */

/** El ancho mínimo (px) del mapa ampliado: la letra de sus etiquetas (26 de 1000) queda en ~18 px. */
export const ANCHO_DEL_MAPA_GRANDE_PX = 680;

/** Lo que dicen el botón del mapa, su cierre y el del QR de la portada. */
export const TEXTOS_DE_LA_PANTALLA = {
  ampliar: "Ampliar el mapa",
  cerrar: "Cerrar el mapa",
  pista: "Desliza para moverte por el mapa; pellizca para acercarte más.",
  pedir: "Pedir mi plan",
} as const;

/**
 * Cada mapa de una hoja (`<div class="mapa-tramo">`, su `<figure>`) se vuelve un enlace a
 * su copia a pantalla completa (`#mapa-grande-<n>`), que va al final, fuera de las hojas
 * (que van con `zoom`): sin JavaScript, con `:target`. «Cerrar» vuelve a la hoja del mapa.
 */
export function conMapasAmpliables(html: string): string {
  const grandes: string[] = [];
  const fuera = html.replace(/(<div class="mapa-tramo"[^>]*>)(<figure[\s\S]*?<\/figure>)/g, (_m, caja: string, figura: string, donde: number) => {
    const n = grandes.length + 1;
    const hoja = [...html.slice(0, donde).matchAll(/<section id="(hoja-[^"]+)"/g)].at(-1)?.[1] ?? null;
    grandes.push(
      `<div class="mapa-grande" id="mapa-grande-${n}" role="dialog" aria-label="Mapa ampliado">` +
        `<a class="mapa-cerrar" href="#${hoja ?? ""}">${TEXTOS_DE_LA_PANTALLA.cerrar}</a>` +
        `<div class="mapa-grande-lienzo">${figura}<p class="mapa-grande-pista">${TEXTOS_DE_LA_PANTALLA.pista}</p></div>` +
        `</div>`,
    );
    return `${caja}<a class="mapa-ampliable" href="#mapa-grande-${n}" aria-label="${TEXTOS_DE_LA_PANTALLA.ampliar}">${figura}<span class="mapa-ampliar" aria-hidden="true">⤢ Ampliar</span></a>`;
  });
  return fuera + grandes.join("");
}

/**
 * El QR de la portada (`<div class="portada-qr">`: su enlace, el SVG y el rótulo) como UN
 * enlace, con un «Pedir mi plan» debajo que solo se ve en pantalla. Sin QR, igual.
 */
export function conElQrPulsable(html: string): string {
  return html.replace(
    /<div class="portada-qr"><a href="([^"]+)"[^>]*>(<svg[\s\S]*?<\/svg>)<\/a><span>([^<]*)<\/span><\/div>/,
    (_m, enlace: string, svg: string, rotulo: string) =>
      `<a class="portada-qr" href="${enlace}" data-qr="${enlace}">${svg}<span>${rotulo}</span><span class="portada-pedir">${TEXTOS_DE_LA_PANTALLA.pedir} →</span></a>`,
  );
}

const ESTILO_DE_LA_PANTALLA = `@media screen{
.mapa-ampliable{position:relative;display:block;color:inherit;text-decoration:none;cursor:zoom-in}
.mapa-ampliable>figure>svg{max-width:var(--ancho-del-dibujo,100%);justify-self:center}
.mapa-ampliar{position:absolute;top:8px;right:calc((100% - min(100%,var(--ancho-del-dibujo,100%)))/2 + 8px);display:inline-flex;align-items:center;min-height:26px;padding:0 10px;border-radius:999px;background:rgb(18 26 38/.86);color:#f7f5f0;font-size:12px;font-weight:800;line-height:1;box-shadow:0 4px 12px -4px rgb(18 26 38/.6)}
.mapa-ampliable:focus-visible{outline:3px solid var(--laton,#b08a4a);outline-offset:2px}
.mapa-grande{display:none}
.mapa-grande:target{display:block;position:fixed;inset:0;z-index:100;overflow:auto;overscroll-behavior:contain;background:#f7f5f0}
.mapa-grande-lienzo{box-sizing:border-box;width:max(min(100%,1100px),${ANCHO_DEL_MAPA_GRANDE_PX}px);margin:0 auto;padding:68px 12px 32px}
.mapa-grande figcaption{position:sticky;left:12px;max-width:calc(100vw - 24px);font-size:14px!important;line-height:1.5!important;gap:6px!important}
.mapa-grande-pista{position:sticky;left:12px;max-width:calc(100vw - 24px);margin:12px 0 0;font-size:14px;color:#5b6270}
.mapa-cerrar{position:fixed;z-index:101;top:max(12px,env(safe-area-inset-top));right:12px;display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;background:#121a26;color:#f7f5f0;font-size:15px;font-weight:800;text-decoration:none;box-shadow:0 8px 20px -8px rgb(18 26 38/.7)}
.mapa-cerrar:focus-visible{outline:3px solid var(--laton,#b08a4a);outline-offset:2px}
body:has(.mapa-grande:target) .mi-plan{display:none}
a.portada-qr{color:inherit;text-decoration:none}
.portada-pedir{display:inline-flex;align-items:center;min-height:30px;margin-top:4px;padding:0 12px;border-radius:999px;background:#d9ad66;color:#121a26!important;font-size:12px!important;font-weight:900!important;letter-spacing:0!important;text-transform:none!important}
a.portada-qr:focus-visible{outline:3px solid #d9ad66;outline-offset:3px;border-radius:6px}
}
@media print{.mapa-grande,.mapa-ampliar,.portada-pedir{display:none!important}}`;

/**
 * EN LA TABLETA (y en cualquier ventana donde solo cabe UNA hoja por fila), la hoja del
 * móvil a escala hasta ~680 px (juez 4-dic, I8: en el iPad en vertical era una columna de
 * 454 px con fondo vacío a los lados). Sin la columna (486–1023 px), al ancho de la ventana
 * menos su margen, por tramos de `PASO_DE_LA_ESCALA_PX`; con ella (1024–1235 px, donde aún
 * no caben dos hojas), la escala de la rejilla (`--z`). Solo el formato móvil y solo en pantalla.
 */
export const ESCALA_MAXIMA_EN_LA_TABLETA = 1.5;

export function estiloDeLaHojaEnLaTableta(formato: FormatoDeLaGuia): string {
  if (formato !== "movil") return "";
  const hoja = PAGINA_DE_LA_GUIA.movil.px;
  const margen = 32;
  const tramos: string[] = [];
  for (let w = hoja + margen; w < 1024; w += PASO_DE_LA_ESCALA_PX) {
    const z = Math.min(ESCALA_MAXIMA_EN_LA_TABLETA, Math.floor(((w - margen) / hoja) * 100) / 100);
    if (z <= 1) continue;
    tramos.push(`@media screen and (min-width:${w}px) and (max-width:${Math.min(1023, w + PASO_DE_LA_ESCALA_PX - 1)}px){.guia>.hoja{zoom:${z}}}`);
  }
  // Con la columna (232 + márgenes y huecos: 304 px), una sola hoja por fila hasta 1236 px.
  tramos.push(`@media screen and (min-width:1024px) and (max-width:${304 + 2 * hoja + 24 - 1}px){.guia{--z:${ESCALA_MAXIMA_EN_LA_TABLETA}}}`);
  return tramos.join("\n");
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
${estiloDeLaHojaEstrecha(formato)}
${estiloDeLaHojaEnLaTableta(formato)}
${ESTILO_DE_LA_PANTALLA}`;
}
