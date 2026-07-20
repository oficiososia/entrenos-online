"use client";

import * as React from "react";

type BreadcrumbLabelMap = Record<string, string>;

interface BreadcrumbLabelContextValue {
  labels: BreadcrumbLabelMap;
  setLabel: (href: string, label: string) => void;
  clearLabel: (href: string) => void;
}

const BreadcrumbLabelContext =
  React.createContext<BreadcrumbLabelContextValue>({
    labels: {},
    setLabel: () => {},
    clearLabel: () => {},
  });

/**
 * Provee un mapa `href -> label legible` que {@link Breadcrumbs} consulta para
 * sustituir el segmento crudo de la URL (típicamente un UUID) por un nombre
 * humano (nombre del plan, del atleta, del bloque…).
 *
 * `Breadcrumbs` vive en el `header`, hermano de `{children}` dentro de
 * `AppShell` — no hay prop-drilling posible desde la page (Server Component)
 * hasta el header. Este contexto cierra ese hueco: la page renderiza
 * `<SetBreadcrumbLabel href=... label=... />` (client, no pinta nada) que
 * escribe aquí, y `Breadcrumbs` lee el valor por `href` al construir cada
 * migaja. Mismo patrón que `SidebarCollapseProvider`.
 */
export function BreadcrumbLabelProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [labels, setLabels] = React.useState<BreadcrumbLabelMap>({});

  const setLabel = React.useCallback((href: string, label: string) => {
    setLabels((prev) => (prev[href] === label ? prev : { ...prev, [href]: label }));
  }, []);

  const clearLabel = React.useCallback((href: string) => {
    setLabels((prev) => {
      if (!(href in prev)) return prev;
      const next = { ...prev };
      delete next[href];
      return next;
    });
  }, []);

  const value = React.useMemo(
    () => ({ labels, setLabel, clearLabel }),
    [labels, setLabel, clearLabel],
  );

  return (
    <BreadcrumbLabelContext.Provider value={value}>
      {children}
    </BreadcrumbLabelContext.Provider>
  );
}

/** Mapa actual `href -> label`. Usado por `Breadcrumbs` al renderizar. */
export function useBreadcrumbLabelOverrides(): BreadcrumbLabelMap {
  return React.useContext(BreadcrumbLabelContext).labels;
}

/**
 * Registra (y limpia al desmontar) el label legible de un `href` concreto.
 * `label` puede ser `null`/`undefined`/`""` (dato aún no cargado o
 * inexistente): en ese caso no se registra nada y el breadcrumb cae al
 * fallback humanizado de siempre — nunca se deja un hueco en blanco.
 */
export function useSetBreadcrumbLabel(
  href: string,
  label: string | null | undefined,
): void {
  const { setLabel, clearLabel } = React.useContext(BreadcrumbLabelContext);

  React.useEffect(() => {
    if (!label) return;
    setLabel(href, label);
    return () => clearLabel(href);
  }, [href, label, setLabel, clearLabel]);
}
