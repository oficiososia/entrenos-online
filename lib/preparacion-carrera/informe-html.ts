/**
 * EL INFORME PERSONAL COMO DOCUMENTO HTML ENTERO: el pintor
 * (`components/preparacion-carrera/informe-carrera.tsx`, `InformeCarrera`)
 * pasado por `renderToStaticMarkup`, con la letra y SU CSS (`informe-carrera.css`,
 * acotado a `.informe`; `guia-recursos.ts`, `recursosDelInforme`) dentro, en el
 * mismo envoltorio que la guía (`documentoDePapel`). Lo del DOCUMENTO (el
 * `@page`, `html` y `body`, las hojas sobre gris en pantalla) lo pone
 * `estiloDelPapel` (`estilo-del-papel.ts`, puro): el CSS del pintor no sale de su raíz. UN SOLO HTML para lo que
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
import { estiloDelPapel } from "./estilo-del-papel";
import { conMarcaDeIa } from "./marca-de-ia";
import { unidadesPegadasEnElHtml } from "./rango";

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
