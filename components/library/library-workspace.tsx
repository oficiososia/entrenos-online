"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { LibraryCopilotPanel } from "@/components/library/library-copilot-panel";
import { FloatingCopilot } from "@/components/library/floating-copilot";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { LibraryThreadSummary } from "@/lib/ai/library-conversation";
import {
  createLibraryThreadAction,
  loadLibraryThreadAction,
  listLibraryThreadsAction,
} from "@/app/(app)/library/copilot-thread-actions";
import { toast } from "sonner";

interface LibraryWorkspaceProps {
  children: React.ReactNode;
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  threads: LibraryThreadSummary[];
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
    <div className="flex h-full items-center justify-center bg-card/30 text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden />
    </div>
  );
}

/**
 * Biblioteca: el catálogo (children) ocupa todo el ancho y el copiloto (chat +
 * voz) es un ASISTENTE flotante, no contenido principal. En desktop vive en una
 * ventana flotante arrastrable (estilo widget de ayuda) que se abre desde un FAB
 * y recuerda su posición; en móvil sigue siendo un panel deslizante (Sheet).
 *
 * Este componente sigue siendo el dueño del estado de hilo activo y de los
 * handlers (seleccionar/crear hilo); el contenedor flotante solo cambia la
 * PRESENTACIÓN del panel, no su lógica.
 */
export function LibraryWorkspace({
  children,
  conversationId,
  initialMessages,
  threads: initialThreads,
}: LibraryWorkspaceProps) {
  const isDesktop = useIsDesktop();
  const searchParams = useSearchParams();
  const improveParam = searchParams.get("improve");
  const aboutParam = searchParams.get("about");
  // Señal de apertura: cualquiera de los dos gestos que traen un entreno al
  // copiloto ("Mejorar con IA" → ?improve, "Hablar de este entreno" → ?about).
  // Se prefija con el gesto para que pasar de uno a otro cuente como señal
  // NUEVA aunque sea el mismo entreno.
  const openParam = aboutParam
    ? `about:${aboutParam}`
    : improveParam
      ? `improve:${improveParam}`
      : null;
  const [mobileOpen, setMobileOpen] = React.useState(false);

  /* ------------------------- Estado de hilos --------------------------- */
  // El hilo activo y sus mensajes viven en cliente: al cambiar de hilo cargamos
  // sus mensajes vía action y remontamos el ChatThread (key=conversationId).
  const [threads, setThreads] =
    React.useState<LibraryThreadSummary[]>(initialThreads);
  const [activeId, setActiveId] = React.useState(conversationId);
  const [activeMessages, setActiveMessages] =
    React.useState<ChatStoredMessage[]>(initialMessages);
  const [switching, setSwitching] = React.useState(false);

  const refreshThreads = React.useCallback(async () => {
    const result = await listLibraryThreadsAction();
    if (result.ok) setThreads(result.threads);
  }, []);

  const handleSelectThread = React.useCallback(
    (id: string) => {
      if (id === activeId || switching) return;
      setSwitching(true);
      React.startTransition(() => {
        loadLibraryThreadAction(id)
          .then((result) => {
            if (result.ok) {
              setActiveId(result.conversation.conversationId);
              setActiveMessages(result.conversation.initialMessages);
            } else {
              toast.error(result.error);
            }
          })
          .catch(() => toast.error("No hemos podido cargar el hilo."))
          .finally(() => setSwitching(false));
      });
    },
    [activeId, switching],
  );

  const handleNewThread = React.useCallback(() => {
    if (switching) return;
    setSwitching(true);
    React.startTransition(() => {
      createLibraryThreadAction()
        .then((result) => {
          if (result.ok) {
            setThreads(result.threads);
            setActiveId(result.conversationId);
            setActiveMessages([]);
          } else {
            toast.error(result.error);
          }
        })
        .catch(() => toast.error("No hemos podido crear la conversación."))
        .finally(() => setSwitching(false));
    });
  }, [switching]);

  // Al abrir el copiloto desde una pieza (?improve=<workoutId>) o al pedir
  // hablar de un entreno (?about=<workoutId>) garantizamos que sea visible, UNA
  // sola vez por valor de la señal:
  //  · Móvil: abrimos la hoja deslizante ajustando estado DURANTE el render
  //    (patrón recomendado de React frente a un efecto con setState).
  //  · Desktop: pasamos la señal como `openSignal` al popup flotante, que se
  //    abre (y des-minimiza) una vez por cada valor nuevo.
  const [seenOpenParam, setSeenOpenParam] = React.useState<string | null>(null);
  if (openParam && seenOpenParam !== openParam) {
    setSeenOpenParam(openParam);
    if (!isDesktop) setMobileOpen(true);
  }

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
                conversationId={activeId}
                initialMessages={activeMessages}
                threads={threads}
                activeId={activeId}
                switching={switching}
                onSelectThread={handleSelectThread}
                onNewThread={handleNewThread}
                onThreadsChanged={refreshThreads}
                onCollapse={() => setMobileOpen(false)}
              />
            </React.Suspense>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  /* ------------------------------ Desktop ------------------------------- */
  // El catálogo ocupa el ancho completo; el copiloto es un widget flotante.
  return (
    <div className="relative h-full w-full overflow-hidden">
      <div className="flex h-full min-h-0 flex-col overflow-hidden">
        {children}
      </div>

      <FloatingCopilot openSignal={openParam}>
        <React.Suspense fallback={<CopilotFallback />}>
          <LibraryCopilotPanel
            conversationId={activeId}
            initialMessages={activeMessages}
            threads={threads}
            activeId={activeId}
            switching={switching}
            onSelectThread={handleSelectThread}
            onNewThread={handleNewThread}
            onThreadsChanged={refreshThreads}
            onCollapse={() => {}}
            variant="popup"
          />
        </React.Suspense>
      </FloatingCopilot>
    </div>
  );
}
