"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ACTIVE_MICROCYCLE_CHANGE_EVENT,
  OPEN_PLANNING_COPILOT_EVENT,
  type OpenPlanningCopilotDetail,
} from "@/lib/periodization/planning-copilot-bus";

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

interface CopilotPanelInjectedProps {
  onCollapse: () => void;
  /** Detalle del último `openPlanningCopilot()` recibido (Fase 4, D5: el FAB/drawer legado es un alias de este panel). */
  openRequest: OpenPlanningCopilotDetail | null;
  /** Microciclo visible ahora mismo en la tabla-foto (ver ACTIVE_MICROCYCLE_CHANGE_EVENT). */
  activeMicrocycleId?: string;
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
 *
 * Fase 4 (D5, diseno.md): además escucha `OPEN_PLANNING_COPILOT_EVENT` para
 * que `PeriodizationVoiceFab` (ahora un simple alias) pueda abrir esta MISMA
 * superficie en vez de mantener su propio drawer/reducer duplicado.
 */
export function PlanningPageShell({
  copilotPanel,
  children,
}: PlanningPageShellProps) {
  const [open, setOpen] = React.useState(true);
  const [openRequest, setOpenRequest] =
    React.useState<OpenPlanningCopilotDetail | null>(null);
  const [activeMicrocycleId, setActiveMicrocycleId] = React.useState<
    string | undefined
  >(undefined);

  React.useEffect(() => {
    function onOpenRequest(event: Event) {
      const detail =
        (event as CustomEvent<OpenPlanningCopilotDetail>).detail ?? {};
      setOpen(true);
      setOpenRequest(detail);
    }
    function onActiveMicrocycle(event: Event) {
      const id = (event as CustomEvent<string>).detail;
      if (id) setActiveMicrocycleId(id);
    }
    window.addEventListener(OPEN_PLANNING_COPILOT_EVENT, onOpenRequest);
    window.addEventListener(ACTIVE_MICROCYCLE_CHANGE_EVENT, onActiveMicrocycle);
    return () => {
      window.removeEventListener(OPEN_PLANNING_COPILOT_EVENT, onOpenRequest);
      window.removeEventListener(
        ACTIVE_MICROCYCLE_CHANGE_EVENT,
        onActiveMicrocycle,
      );
    };
  }, []);

  return (
    <div
      className={
        open
          // `2xl` y no `lg`: a 1024-1535px este panel de 340px + el de la
          // biblioteca (300px) dejaban al calendario 321px de 1280 — 39px por
          // dia, con el texto de la sesion cortado a la mitad. Por debajo de
          // 1536 el copiloto se apila DEBAJO y el calendario recupera el ancho.
          ? "grid h-full grid-cols-1 2xl:grid-cols-[1fr_340px]"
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
                copilotPanel as React.ReactElement<CopilotPanelInjectedProps>,
                {
                  onCollapse: () => setOpen(false),
                  openRequest,
                  activeMicrocycleId,
                },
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
