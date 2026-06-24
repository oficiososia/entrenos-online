"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PlanningPageShellProps {
  /**
   * Panel del copiloto (PlanningCopilotPanel) pre-construido en el Server
   * Component. Se muestra/oculta según el estado de `copilotOpen`.
   *
   * Técnica Server/Client boundary: el Server Component pasa el nodo ya
   * renderizado como prop ReactNode, evitando prop drilling de datos server.
   */
  copilotPanel: React.ReactNode;
  /** Contenido existente de la página de planificación (columna izquierda). */
  children: React.ReactNode;
}

/**
 * Client Component mínimo que gestiona el estado de visibilidad del panel
 * copiloto en /periodization/[id].
 *
 * - open=true  → grid de dos columnas (contenido | copiloto 340px)
 * - open=false → una sola columna + botón flotante para reabrir
 *
 * En pantallas < lg el panel derecho está oculto (`hidden lg:flex`) para no
 * romper el layout móvil de la página de periodización.
 */
export function PlanningPageShell({
  copilotPanel,
  children,
}: PlanningPageShellProps) {
  const [open, setOpen] = React.useState(true);

  return (
    <div
      className={
        open
          ? "grid h-full grid-cols-1 lg:grid-cols-[1fr_340px]"
          : "grid h-full grid-cols-1"
      }
    >
      {/* Columna izquierda — todo el contenido existente */}
      <div className="min-h-0 overflow-y-auto">{children}</div>

      {/* Columna derecha — copiloto (oculto en móvil) */}
      {open && (
        <div className="hidden lg:flex lg:h-full lg:flex-col">
          {React.isValidElement(copilotPanel)
            ? React.cloneElement(
                copilotPanel as React.ReactElement<{ onCollapse: () => void }>,
                { onCollapse: () => setOpen(false) },
              )
            : copilotPanel}
        </div>
      )}

      {/* Botón flotante para reabrir el copiloto cuando está colapsado */}
      {!open && (
        <div className="fixed right-4 top-20 z-40 hidden lg:block">
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5 shadow-md"
            onClick={() => setOpen(true)}
          >
            <Sparkles className="size-4" />
            Copiloto
          </Button>
        </div>
      )}
    </div>
  );
}
