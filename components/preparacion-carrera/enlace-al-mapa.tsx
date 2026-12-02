/** @jsxRuntime automatic */
/**
 * EL ENLACE A GOOGLE MAPS de un sitio público (la URL la arma
 * `lib/preparacion-carrera/enlace-al-mapa.ts`, que dice qué se enlaza y por qué
 * nunca el hotel de la persona). Lo pintan la logística (`logistica-del-informe.tsx`:
 * el A4, Nexo y la revisión), la guía (`guia-carrera.tsx`) y los bloques de Nexo
 * (`informe-impreso-bloques.tsx`).
 *
 * Un `<a href>` corriente, en una pestaña nueva y sin `Referer` (`noreferrer`):
 * el PDF lo guarda como enlace pulsable (Chromium `page.pdf`) y no pide nada a
 * Google hasta que alguien lo pulsa. Con estilos en línea (lo pintan hojas con
 * CSS distinto): azul y subrayado, con una chincheta, para que se vea que es un
 * enlace también impreso. Con `children` (una lista prieta, como «Alrededores»
 * de la guía), el enlace es el propio nombre, subrayado y con la chincheta
 * detrás: sin una línea más por sitio.
 *
 * ESPEJO idéntico en entrenos-atleta (el original es este).
 */
import type { CSSProperties, ReactNode } from "react";

import type { EnlaceAlMapa as Enlace } from "@/lib/preparacion-carrera/enlace-al-mapa";

/** Azul de enlace, legible impreso en blanco y negro (subrayado) y en color. */
const AZUL = "#1d5fa8";
const ESTILO: CSSProperties = {
  display: "inline-block",
  marginLeft: "0.4em",
  color: AZUL,
  fontSize: "0.88em",
  fontWeight: 600,
  lineHeight: 1.2,
  textDecoration: "underline",
  textDecorationThickness: "1px",
  textUnderlineOffset: "2px",
  whiteSpace: "nowrap",
};
/** El nombre hecho enlace: su letra y su color, subrayado. */
const EN_EL_NOMBRE: CSSProperties = { color: "inherit", textDecoration: "underline", textDecorationThickness: "1px", textUnderlineOffset: "2px" };
const CHINCHETA: CSSProperties = { width: "0.95em", height: "0.95em", marginRight: "0.15em", verticalAlign: "-0.12em", color: "inherit" };

const Chincheta = ({ estilo }: { estilo: CSSProperties }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={estilo}>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

export function EnlaceAlMapa({ enlace, nombre, children }: { enlace: Enlace | null | undefined; nombre?: string | null; children?: ReactNode }) {
  if (!enlace) return <>{children}</>;
  const titulo = `${enlace.texto === "Cómo llegar" ? "Cómo llegar a" : "Ver en el mapa"}${nombre ? ` «${nombre}»` : ""} (Google Maps)`;
  if (children !== undefined && children !== null) {
    return (
      <a href={enlace.url} target="_blank" rel="noopener noreferrer" style={EN_EL_NOMBRE} title={titulo} aria-label={titulo} data-enlace="mapa">
        {children}
        <Chincheta estilo={{ ...CHINCHETA, marginRight: 0, marginLeft: "0.25em", color: AZUL }} />
      </a>
    );
  }
  return (
    <a href={enlace.url} target="_blank" rel="noopener noreferrer" style={ESTILO} title={titulo} aria-label={titulo} data-enlace="mapa">
      <Chincheta estilo={CHINCHETA} />
      {enlace.texto}
    </a>
  );
}
