"use client";

import * as React from "react";

import {
  COOKIE_LATERAL,
  MEDIA_ESCRITORIO,
  MEDIA_RIEL_AUTO,
  seVeComoRiel,
  type EstadoLateral,
} from "@/components/layout/lateral-estado";

/**
 * Estado del lateral (desplegado / plegado a carril de iconos) compartido por
 * el `<aside>` (`sidebar.tsx`), su contenido (`sidebar-content.tsx`) y el
 * relleno del contenido principal (`app-shell.tsx`).
 *
 * La APARIENCIA la decide CSS con la variante `riel:` (ver `app/globals.css`)
 * a partir del atributo `data-lateral` que pinta `app-shell.tsx`; este
 * contexto da a JS lo que CSS no puede: el rótulo del botón de plegar, si los
 * iconos llevan tooltip, y el cambio de estado (que se guarda en cookie, ver
 * `lateral-estado.ts`).
 */

interface SidebarCollapseContextValue {
  estado: EstadoLateral;
  /** true si AHORA se ve como carril de iconos (estado + ancho de pantalla). */
  riel: boolean;
  toggle: () => void;
}

const SidebarCollapseContext = React.createContext<SidebarCollapseContextValue>({
  estado: "auto",
  riel: false,
  toggle: () => {},
});

function suscribirMedia(query: string) {
  return (avisar: () => void) => {
    const mql = window.matchMedia(query);
    mql.addEventListener("change", avisar);
    return () => mql.removeEventListener("change", avisar);
  };
}

const suscribirEscritorio = suscribirMedia(MEDIA_ESCRITORIO);
const suscribirTramoAuto = suscribirMedia(MEDIA_RIEL_AUTO);

/** Ancho de pantalla como estado de React, sin desajuste de hidratación. */
function useMedia(query: string, suscribir: (avisar: () => void) => () => void) {
  return React.useSyncExternalStore(
    suscribir,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function SidebarCollapseProvider({
  estadoInicial,
  children,
}: {
  estadoInicial: EstadoLateral;
  children: React.ReactNode;
}) {
  const [estado, setEstado] = React.useState<EstadoLateral>(estadoInicial);
  const esEscritorio = useMedia(MEDIA_ESCRITORIO, suscribirEscritorio);
  const enTramoAuto = useMedia(MEDIA_RIEL_AUTO, suscribirTramoAuto);
  const riel = seVeComoRiel(estado, esEscritorio, enTramoAuto);

  const toggle = React.useCallback(() => {
    // Se invierte lo que se VE, no el estado guardado: en `auto` a 1024 px el
    // lateral ya está plegado, y pulsar el botón tiene que desplegarlo.
    const siguiente: EstadoLateral = riel ? "desplegado" : "plegado";
    setEstado(siguiente);
    document.cookie = `${COOKIE_LATERAL}=${siguiente}; path=/; max-age=31536000; samesite=lax`;
  }, [riel]);

  const value = React.useMemo(() => ({ estado, riel, toggle }), [estado, riel, toggle]);

  return (
    <SidebarCollapseContext.Provider value={value}>
      {children}
    </SidebarCollapseContext.Provider>
  );
}

export function useSidebarCollapse(): SidebarCollapseContextValue {
  return React.useContext(SidebarCollapseContext);
}
