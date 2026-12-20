/**
 * pestanas-de-la-ficha.ts — LAS PESTAÑAS de la ficha del atleta
 * (`/athletes/[id]`): cuáles hay, adónde lleva cada una y cuál está marcada.
 *
 * Desde el 24-oct-2026 todas viven DENTRO de la ficha, bajo la misma cabecera
 * (`app/(app)/athletes/[id]/layout.tsx`): Resumen, Zonas y Carreras son
 * `?tab=` de la página de la ficha; Temporada, PMC, Carga, Actividades y
 * Segmentos (19-nov-2026) son rutas anidadas (`/athletes/[id]/temporada`,
 * `/pmc`, `/carga`, `/actividades`, `/segmentos`) con el layout compartido, así que se enlazan por su URL sin
 * salir de la ficha. «Análisis y carga» (y su «Calendario de cumplimiento»)
 * se retiró: `/athletes/[id]/analysis` redirige con `destinoDelAnalisisViejo`.
 *
 * Puro, sin React ni BD. Lo llaman `components/athletes/pestanas-de-la-ficha.tsx`
 * (la barra) y `app/(app)/athletes/[id]/analysis/page.tsx` (la redirección).
 */

import { urlPideLaCurva } from "@/lib/carga/periodo-curva";
import { urlPideLosPicos } from "@/lib/carga/periodo-picos";

export const PESTANAS_DE_LA_FICHA = [
  { clave: "overview", etiqueta: "Resumen" },
  { clave: "zones", etiqueta: "Zonas" },
  { clave: "carreras", etiqueta: "Carreras" },
  { clave: "temporada", etiqueta: "Temporada" },
  { clave: "pmc", etiqueta: "PMC" },
  { clave: "carga", etiqueta: "Carga" },
  { clave: "actividades", etiqueta: "Actividades" },
  { clave: "segmentos", etiqueta: "Segmentos" },
] as const;

export type PestanaDeLaFicha = (typeof PESTANAS_DE_LA_FICHA)[number]["clave"];

/** Las que son `?tab=` de la página de la ficha (las demás son rutas anidadas). */
const DE_LA_PAGINA = ["overview", "zones", "carreras"] as const;
type PestanaDeLaPagina = (typeof DE_LA_PAGINA)[number];

/** La pestaña de la página que pide `?tab=` (lo desconocido abre «Resumen»). */
export function pestanaDeLaPagina(tab: string | null | undefined): PestanaDeLaPagina {
  return (DE_LA_PAGINA as readonly string[]).includes(tab ?? "") ? (tab as PestanaDeLaPagina) : "overview";
}

/**
 * Adónde lleva cada pestaña. «Temporada» sale de la ficha a su pantalla propia
 * (`/temporada/atleta/[id]`, decisión 3 de la periodización, 20-dic-2026); la
 * pestaña vieja (`/athletes/[id]/temporada`) sigue viva detrás de «Editar
 * bloques» hasta la limpieza.
 */
export function hrefDePestana(athleteId: string, pestana: PestanaDeLaFicha): string {
  const ficha = `/athletes/${athleteId}`;
  if (pestana === "overview") return ficha;
  if (pestana === "temporada") return `/temporada/atleta/${athleteId}`;
  if ((DE_LA_PAGINA as readonly string[]).includes(pestana)) return `${ficha}?tab=${pestana}`;
  return `${ficha}/${pestana}`;
}

/**
 * La pestaña marcada: el segmento bajo `/athletes/[id]` (el de
 * `useSelectedLayoutSegment`, `null` en la página de la ficha) y, en la
 * página, su `?tab=`. Lo que cuelga de la temporada (`temporada/reserva`) es
 * Temporada.
 */
export function pestanaActiva(segmento: string | null, tab: string | null | undefined): PestanaDeLaFicha | null {
  if (segmento == null) return pestanaDeLaPagina(tab);
  return PESTANAS_DE_LA_FICHA.some((p) => p.clave === segmento) && !(DE_LA_PAGINA as readonly string[]).includes(segmento)
    ? (segmento as PestanaDeLaFicha)
    : null;
}

type ParametrosUrl = Readonly<Record<string, string | string[] | undefined>>;

/**
 * El sitio nuevo de un enlace viejo a `/athletes/[id]/analysis`: con un
 * periodo de «Carga» (`?curva=…`) o de los picos (`?picos=…`) abría «Carga» y
 * va a `/carga` con la misma consulta; sin ellos abría el calendario retirado
 * y va al PMC.
 */
export function destinoDelAnalisisViejo(athleteId: string, sp: ParametrosUrl): string {
  const carga = urlPideLaCurva(sp) || urlPideLosPicos(sp);
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    for (const x of Array.isArray(v) ? v : v != null ? [v] : []) q.append(k, x);
  }
  const consulta = q.toString();
  return `${hrefDePestana(athleteId, carga ? "carga" : "pmc")}${consulta ? `?${consulta}` : ""}`;
}
