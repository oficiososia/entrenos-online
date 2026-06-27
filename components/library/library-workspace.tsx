"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, PanelRightOpen, Sparkles } from "lucide-react";
import type { ImperativePanelHandle } from "react-resizable-panels";

import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { LibraryCopilotPanel } from "@/components/library/library-copilot-panel";
import type { ChatStoredMessage } from "@/components/chat/types";
import { cn } from "@/lib/utils";

interface LibraryWorkspaceProps {
  children: React.ReactNode;
  conversationId: string;
  initialMessages: ChatStoredMessage[];
}

function useIsDesktop(): boolean {
  // Desktop-first para coincidir con el render del servidor; se corrige al montar.
  const [isDesktop, setIsDesktop] = React.useState(true);
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isDesktop;
}

function CopilotFallback() {
  return (
    <div className="flex h-full items-center justify-center border-l bg-card/30 text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden />
    </div>
  );
}

/**
 * Vista dividida de la biblioteca: el catálogo a la izquierda y el copiloto
 * (chat + voz) a la derecha. En desktop es un split redimensionable/colapsable
 * (tamaño persistido vía `autoSaveId`); en móvil el copiloto se abre como panel
 * deslizante desde un botón flotante.
 */
export function LibraryWorkspace({
  children,
  conversationId,
  initialMessages,
}: LibraryWorkspaceProps) {
  const isDesktop = useIsDesktop();
  const searchParams = useSearchParams();
  const improveParam = searchParams.get("improve");
  const copilotRef = React.useRef<ImperativePanelHandle>(null);
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  // Al abrir el copiloto desde una pieza (?improve=<workoutId>) garantizamos que
  // sea visible, UNA sola vez por valor de `improve`:
  //  · Móvil: abrimos la hoja deslizante ajustando estado DURANTE el render
  //    (patrón recomendado de React frente a un efecto con setState).
  //  · Desktop: expandimos el panel vía su API imperativa (sistema externo), lo
  //    que sí cabe en un efecto.
  const [seenImprove, setSeenImprove] = React.useState<string | null>(null);
  if (improveParam && seenImprove !== improveParam) {
    setSeenImprove(improveParam);
    if (!isDesktop) setMobileOpen(true);
  }
  React.useEffect(() => {
    if (improveParam && isDesktop) {
      copilotRef.current?.expand();
    }
  }, [improveParam, isDesktop]);

  const toggleCopilot = React.useCallback(() => {
    const panel = copilotRef.current;
    if (!panel) return;
    if (panel.isCollapsed()) {
      panel.expand();
    } else {
      panel.collapse();
    }
  }, []);

  /* ------------------------------- Móvil -------------------------------- */
  if (!isDesktop) {
    return (
      <>
        {children}

        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="fixed bottom-4 right-4 z-30 flex items-center gap-2 rounded-full border bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg transition-transform hover:scale-105"
          aria-label="Abrir copiloto"
        >
          <Sparkles className="size-4" />
          Copiloto
        </button>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent
            side="right"
            showCloseButton={false}
            className="w-full gap-0 p-0 sm:max-w-md"
          >
            <SheetTitle className="sr-only">Copiloto de biblioteca</SheetTitle>
            <React.Suspense fallback={<CopilotFallback />}>
              <LibraryCopilotPanel
                conversationId={conversationId}
                initialMessages={initialMessages}
                onCollapse={() => setMobileOpen(false)}
              />
            </React.Suspense>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  /* ------------------------------ Desktop ------------------------------- */
  return (
    <div className="relative h-full w-full overflow-hidden">
      <ResizablePanelGroup
        direction="horizontal"
        autoSaveId="library-split-v2"
        className="h-full"
      >
        <ResizablePanel
          id="library-content"
          order={1}
          defaultSize={62}
          minSize={48}
          className="min-w-0"
        >
          <div className="h-full flex flex-col min-h-0 overflow-hidden">{children}</div>
        </ResizablePanel>

        <ResizableHandle
          withHandle
          className={cn(collapsed && "pointer-events-none opacity-0")}
        />

        <ResizablePanel
          id="library-copilot"
          order={2}
          ref={copilotRef}
          defaultSize={30}
          minSize={22}
          collapsible
          collapsedSize={0}
          onCollapse={() => setCollapsed(true)}
          onExpand={() => setCollapsed(false)}
          className="min-w-0"
        >
          <React.Suspense fallback={<CopilotFallback />}>
            <LibraryCopilotPanel
              conversationId={conversationId}
              initialMessages={initialMessages}
              onCollapse={toggleCopilot}
            />
          </React.Suspense>
        </ResizablePanel>
      </ResizablePanelGroup>

      {/* Rail flotante para reabrir el copiloto cuando está colapsado */}
      {collapsed && (
        <button
          type="button"
          onClick={toggleCopilot}
          className="absolute right-0 top-3 z-10 flex items-center gap-2 rounded-l-md border border-r-0 bg-card px-2.5 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent"
          aria-label="Abrir copiloto"
        >
          <PanelRightOpen className="size-4 text-primary" />
          <span className="hidden sm:inline">Copiloto</span>
        </button>
      )}
    </div>
  );
}
