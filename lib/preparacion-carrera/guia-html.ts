/**
 * LA GUÍA DE CARRERA COMO DOCUMENTO HTML ENTERO (GUIA-CARRERA.md §3): el
 * pintor de verdad (`components/preparacion-carrera/guia-carrera.tsx`,
 * `GuiaCarrera`) pasado por `renderToStaticMarkup`, con su CSS y la letra de
 * Nexo incrustados. UN SOLO HTML para todo lo que enseña la guía: la vista
 * previa de la revisión y la hoja para imprimir y entregar en PDF
 * (`components/competiciones/vista-de-la-guia.tsx`, en el navegador) y el PDF
 * del script (`scripts/guia-carrera/generar.ts`).
 *
 * Se pinta en el NAVEGADOR (o en el script), no en una ruta: en las rutas y
 * páginas del servidor de Next, `react-dom/server` no existe (capa de React
 * Server Components). La ruta `/competiciones/[id]/guia` da los datos ya
 * armados (`guia-de-la-version.ts`) y los recursos (`guia-recursos.ts`).
 *
 * Puro: la guía y los recursos (letra y CSS) entran como datos.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { GuiaCarrera, type FormatoDeLaGuia, type PropsDeLaGuia } from "@/components/preparacion-carrera/guia-carrera";
import type { GuiaDeCarrera } from "./guia-carrera";
import { conLaVistaWeb, estiloDeLaVistaWeb } from "./guia-web";
import { conMarcaDeIa } from "./marca-de-ia";
import { unidadesPegadasEnElHtml } from "./rango";

/** La letra (`@font-face` en `data:`) y el CSS de la guía (`guia-recursos.ts` los lee del disco). */
export interface RecursosDeLaGuia {
  letra: string;
  estilo: string;
}

/** El tamaño de página de cada formato (el mismo que usa el script para el PDF). */
export const PAGINA_DE_LA_GUIA: Record<FormatoDeLaGuia, { ancho_mm: number; alto_mm: number; px: number }> = {
  movil: { ancho_mm: 120, alto_mm: 240, px: 454 },
  a4: { ancho_mm: 210, alto_mm: 297, px: 794 },
};

/**
 * En el navegador (no en el PDF del script, que fija la página él): el tamaño
 * de página al imprimir y, en pantalla, las hojas separadas sobre gris.
 */
function estiloDelNavegador(formato: FormatoDeLaGuia): string {
  const p = PAGINA_DE_LA_GUIA[formato];
  return `@page{size:${p.ancho_mm}mm ${p.alto_mm}mm;margin:0}
@media screen{html,body{background:#d9d4cb}.guia{display:flex;flex-direction:column;align-items:center;gap:16px;padding:16px 0}.hoja{box-shadow:0 8px 24px -12px rgb(18 26 38/.5)}}`;
}

export interface DocumentoDeLaGuia extends PropsDeLaGuia {
  /** Para el navegador: tamaño de página y hojas separadas en pantalla. */
  enNavegador?: boolean;
  /** Abre el diálogo de imprimir al cargar (fotos y letra incluidas). */
  imprimirAlAbrir?: boolean;
}

/**
 * El documento de papel entero (la guía y el informe personal, `informe-html.ts`):
 * la letra y el CSS dentro y, si se pide, el diálogo de imprimir al cargar
 * (con las fotos y la letra ya puestas).
 */
export function documentoDePapel(o: { titulo: string; estilo: string; cuerpo: string; imprimirAlAbrir?: boolean }): string {
  const imprimir = o.imprimirAlAbrir ? `<script>addEventListener("load",function(){(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){print()},250)})})</script>` : "";
  const titulo = o.titulo.replace(/[<&]/g, (c) => (c === "<" ? "&lt;" : "&amp;"));
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo}</title><style>${o.estilo}</style>${imprimir}</head><body>${o.cuerpo}</body></html>`;
}

/** El documento HTML entero de la guía (lo único que pinta una guía en HTML). */
export function htmlDeLaGuia(d: DocumentoDeLaGuia, recursos: RecursosDeLaGuia): string {
  const { enNavegador = false, imprimirAlAbrir = false, ...props } = d;
  const hojas = unidadesPegadasEnElHtml(renderToStaticMarkup(createElement(GuiaCarrera, props)));
  // En el navegador, en escritorio: la columna con los datos y el índice, y las hojas en rejilla (`guia-web.ts`; solo pantalla).
  const cuerpo = enNavegador ? conLaVistaWeb(hojas, props.guia) : hojas;
  const extra = enNavegador ? [estiloDelNavegador(props.formato), estiloDeLaVistaWeb(props.formato)].join("\n") : "";
  const html = documentoDePapel({ titulo: `Guía de carrera · ${props.guia.carrera.nombre}`, estilo: `${recursos.letra}\n${recursos.estilo}\n${extra}`, cuerpo, imprimirAlAbrir });
  // RIA art. 50.2: con texto de la IA, los `<meta>` legibles por máquina (los hereda el PDF que sale de este HTML).
  return conMarcaDeIa(html, props.guia.secciones_ia);
}

/** La marca de lo que aún no está aprobado: se ve en la vista previa, nunca en lo que se entrega. */
export const MARCA_DE_VISTA_PREVIA = "Vista previa · sin aprobar";

/**
 * El documento de la app: con los mapas del recorrido (SVG, ya en la guía:
 * MAPA-RECORRIDO.md), sin el de «Alrededores» (PNG que pinta el script con
 * Chromium) y con la marca de vista previa si la versión no está aprobada.
 */
export function htmlDeLaGuiaEnLaApp(
  o: { guia: GuiaDeCarrera; aprobada: boolean; atribucionDelTiempo: string | null; formato: FormatoDeLaGuia; imprimirAlAbrir?: boolean },
  recursos: RecursosDeLaGuia,
): string {
  return htmlDeLaGuia(
    {
      guia: o.guia,
      formato: o.formato,
      mapas: { alrededores: null },
      marcaDePrueba: o.aprobada ? null : MARCA_DE_VISTA_PREVIA,
      atribucionDelTiempo: o.atribucionDelTiempo,
      enNavegador: true,
      imprimirAlAbrir: o.imprimirAlAbrir ?? false,
    },
    recursos,
  );
}

/** El margen que se tolera antes de dar una hoja por desbordada (redondeos del navegador), en px. */
export const HOLGURA_DEL_DESBORDE_PX = 2;

/**
 * LA GUARDA DE «NINGUNA HOJA DESBORDA» (GUIA-CARRERA.md §5), una sola para el script
 * del PDF y su prueba con Chromium (`guia-desborde.test.ts`): una EXPRESIÓN de
 * JavaScript para `page.evaluate` (texto, no una función: lo que compila tsx
 * no se puede serializar a la página). Da las hojas cuyo contenido más su pie pasa
 * del alto de la hoja: `[{ hoja, sobra }]` (px), vacía si todo cabe.
 */
export const HOJAS_QUE_DESBORDAN_JS = `[...document.querySelectorAll(".hoja")].map((h) => ({
  hoja: h.getAttribute("data-hoja"),
  sobra: Math.max(0, (h.querySelector(".hoja-dentro")?.scrollHeight ?? 0) + (h.classList.contains("sin-margen") ? 0 : (h.querySelector(".pie")?.clientHeight ?? 0)) - h.clientHeight),
})).filter((x) => x.sobra > ${HOLGURA_DEL_DESBORDE_PX})`;
