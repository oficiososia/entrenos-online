"use client";

import * as React from "react";

/**
 * Enlace que cambia de pestaña DENTRO de la ficha del plan, sin refetch.
 *
 * Por qué no un `<Link>`: la pestaña activa vive en `?tab=` y un `<Link>` (o un
 * `router.push`) refetchearía el payload RSC ENTERO de esta pantalla — ~12
 * queries en paralelo, con historial de `statement_timeout` (57014). Se usa el
 * MISMO mecanismo que ya usa la propia barra de pestañas al pulsarlas
 * (`handleTabChange` en periodization-detail-tabs.tsx): `replaceState` nativo,
 * que Next sincroniza con `useSearchParams` sin recargar nada.
 *
 * `replaceState` y no `pushState`: saltar a una pestaña no debe apilar
 * historial — "atrás" tiene que salir de la página, no deshacer el salto.
 */
export function TabJumpLink({
  tab,
  children,
}: {
  /** `value` de la pestaña destino (los de `TAB_VALUES`). */
  tab: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        const params = new URLSearchParams(window.location.search);
        params.set("tab", tab);
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}?${params.toString()}`,
        );
      }}
      className="font-medium text-foreground underline decoration-muted-foreground/40 underline-offset-2 transition-colors hover:decoration-foreground"
    >
      {children}
    </button>
  );
}
