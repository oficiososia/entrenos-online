"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { LibraryCopilotPanel } from "@/components/library/library-copilot-panel";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { LibraryThreadSummary } from "@/lib/ai/library-conversation";
import {
  createLibraryThreadAction,
  loadLibraryThreadAction,
  listLibraryThreadsAction,
} from "@/app/(app)/library/copilot-thread-actions";
import { toast } from "sonner";

/**
 * Clave persistida del estado abierto/cerrado del copiloto. Se CONSERVA de la
 * era popup para no perder la preferencia ya guardada de cada coach.
 *
 * La clave hermana "library-copilot-popup-pos-v1" (posición x/y del popup
 * arrastrable) queda OBSOLETA con el panel anclado: no se lee ni se escribe;
 * si existe en el navegador simplemente se ignora.
 */
const OPEN_STORAGE_KEY = "library-copilot-popup-open-v1";

interface LibraryWorkspaceProps {
  children: React.ReactNode;
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  threads: LibraryThreadSummary[];
}

function useIsDesktop(): boolean {
  // Desktop-first para coincidir con el render del servidor; se corrige al montar.
  // Corte en lg (1024px): por debajo no hay sitio para rejilla + columna lateral.
  const [isDesktop, setIsDesktop] = React.useState(true);
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isDesktop;
}

function readStoredOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function CopilotFallback() {
  return (
    <div className="flex h-full items-center justify-center bg-card/30 text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden />
    </div>
  );
}

/**
 * Biblioteca: el catálogo (children) es el contenido principal y el copiloto
 * (chat + voz) es un ASISTENTE. En desktop vive ANCLADO como columna lateral
 * derecha a alto completo — nunca flota sobre la rejilla, así jamás tapa la
 * celda de la que se está hablando. Un FAB abajo a la derecha de la rejilla lo
 * abre/cierra (también Escape y el botón de ocultar del propio panel), y el
 * estado abierto persiste en localStorage. En móvil sigue siendo un panel
 * deslizante (Sheet).
 *
 * Este componente sigue siendo el dueño del estado de hilo activo y de los
 * handlers (seleccionar/crear hilo); el contenedor solo cambia la PRESENTACIÓN
 * del panel, no su lógica.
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
  // SSR y primer render de cliente: cerrado. localStorage se lee al montar.
  const [desktopOpen, setDesktopOpen] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);

  /* ------------------- Persistencia del abierto/cerrado ------------------- */
  React.useEffect(() => {
    // `prev ||`: si una señal de apertura (?about / ?improve) ya abrió el panel
    // durante el primer render, un "cerrado" guardado no debe pisarla.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratación SSR-safe desde localStorage
    setDesktopOpen((prev) => prev || readStoredOpen());
    setHydrated(true);
  }, []);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(OPEN_STORAGE_KEY, String(desktopOpen));
    } catch {
      // ignore — localStorage no disponible (modo incógnito, etc.)
    }
  }, [desktopOpen, hydrated]);

  /* ---------------------------- Cerrar con Esc ---------------------------- */
  // Solo el panel anclado de desktop: la Sheet móvil ya cierra con Esc sola.
  React.useEffect(() => {
    if (!isDesktop || !desktopOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDesktopOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDesktop, desktopOpen]);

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
  // sola vez por valor de la señal. Se hace en un efecto (no durante el render)
  // porque el primer render usa isDesktop=true (SSR-safe default) y en móvil no
  // corregiría el canal correcto — el efecto corre DESPUÉS de que isDesktop sea
  // el valor real del dispositivo. Si el coach lo cierra a mano después, la misma
  // señal no lo vuelve a forzar.
  const [seenOpenParam, setSeenOpenParam] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!openParam || seenOpenParam === openParam) return;
    setSeenOpenParam(openParam);
    if (isDesktop) setDesktopOpen(true);
    else setMobileOpen(true);
  }, [openParam, seenOpenParam, isDesktop]);

  const panel = (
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
        onCollapse={() => (isDesktop ? setDesktopOpen(false) : setMobileOpen(false))}
      />
    </React.Suspense>
  );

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
            {panel}
          </SheetContent>
        </Sheet>
      </>
    );
  }

  /* ------------------------------ Desktop ------------------------------- */
  // Rejilla y copiloto conviven en FILA: la rejilla encoge (min-w-0, ver
  // app-shell.tsx y auditoría P1-A) y su scroll interno + columna sticky
  // siguen funcionando; el panel es una columna fija a la derecha.
  return (
    <div className="flex h-full w-full overflow-hidden">
      <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {children}

        {/* FAB conmutador: vive en la esquina de la REJILLA (no del viewport),
            así nunca tapa el panel y sigue a mano cuando este está abierto. */}
        <button
          type="button"
          onClick={() => setDesktopOpen((o) => !o)}
          aria-expanded={desktopOpen}
          aria-controls="library-copilot-aside"
          aria-label={
            desktopOpen
              ? "Cerrar copiloto de la biblioteca"
              : "Abrir copiloto de la biblioteca"
          }
          className="absolute bottom-6 right-6 z-40 flex items-center gap-2 rounded-full border bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Sparkles className="size-4" aria-hidden />
          Copiloto
        </button>
      </div>

      {/* Columna anclada del copiloto: alto útil completo, ancho acotado.
          `hidden` (atributo nativo) en vez de desmontar: cerrar y reabrir no
          pierde la conversación en curso. El borde izquierdo lo pone el panel. */}
      <aside
        id="library-copilot-aside"
        aria-label="Copiloto de la biblioteca"
        hidden={!desktopOpen}
        className="h-full w-[clamp(380px,26vw,420px)] shrink-0 overflow-hidden"
      >
        {panel}
      </aside>
    </div>
  );
}
