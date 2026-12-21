"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";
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

interface LibraryWorkspaceProps {
  children: React.ReactNode;
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  threads: LibraryThreadSummary[];
}

function useIsDesktop(): boolean {
  // Desktop-first para coincidir con el render del servidor; se corrige al montar.
  // Corte en xl (1280px): por debajo no hay sitio para rejilla + columna
  // lateral. El iPad Pro de 13" en vertical mide 1024: con el copiloto anclado
  // (380 px) la matriz se quedaba en ~500 px junto al lateral plegado en
  // carril, así que ahí el copiloto es un panel deslizante que se cierra
  // tocando fuera. El corte coincide con el de `MEDIA_RIEL_AUTO` (el lateral
  // vuelve a ir entero a partir de 1280), que es cuando de verdad hay sitio.
  const [isDesktop, setIsDesktop] = React.useState(true);
  React.useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isDesktop;
}

/** El botón «Copiloto»: en la franja de abajo, a la derecha, 44 px. */
const CLASE_BOTON_COPILOTO =
  "absolute right-4 bottom-2.5 z-30 flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-[0_4px_12px_rgb(15_46_44/0.2)] transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-primary/90 active:scale-[0.97] foco";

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
 * celda de la que se está hablando. Por debajo de 1280 px (móvil y el iPad en
 * vertical) es un panel deslizante (Sheet) de ancho acotado.
 *
 * A PETICIÓN (decisión del dueño, 11-oct): el panel arranca SIEMPRE cerrado y
 * solo se abre con su botón o con un gesto explícito sobre un entreno
 * («Mejorar con IA» → ?improve, «Hablar de este entreno» → ?about). Antes se
 * reabría solo al volver a la biblioteca porque recordaba el último estado en
 * localStorage. El botón flotante solo está con el panel CERRADO: abierto, el
 * panel ya trae su propio «Ocultar» (y Escape), y el botón dejaba de pisar la
 * tabla.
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
  // Siempre cerrado al llegar: el copiloto es a petición.
  const [desktopOpen, setDesktopOpen] = React.useState(false);

  // Al abrir el copiloto desde una pieza (?improve=<workoutId>) o al pedir
  // hablar de un entreno (?about=<workoutId>) el copiloto queda visible, UNA
  // sola vez por valor de la señal: se DERIVA (no se copia a un estado desde un
  // efecto) y vale para el canal que esté activo en ese momento (anclado o
  // Sheet). Si el coach lo cierra a mano, anotamos esa señal como cerrada y la
  // misma señal no lo vuelve a forzar; una señal nueva sí.
  const [senalCerrada, setSenalCerrada] = React.useState<string | null>(null);
  const forzado = openParam != null && openParam !== senalCerrada;
  const desktopAbierto = desktopOpen || forzado;
  const mobileAbierto = mobileOpen || forzado;
  const cerrarDesktop = React.useCallback(() => {
    setDesktopOpen(false);
    setSenalCerrada(openParam);
  }, [openParam]);
  const cerrarMobile = () => {
    setMobileOpen(false);
    setSenalCerrada(openParam);
  };

  /* ---------------------------- Cerrar con Esc ---------------------------- */
  // Solo el panel anclado de desktop: la Sheet móvil ya cierra con Esc sola.
  React.useEffect(() => {
    if (!isDesktop || !desktopAbierto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrarDesktop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDesktop, desktopAbierto, cerrarDesktop]);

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
        onCollapse={() => (isDesktop ? cerrarDesktop() : cerrarMobile())}
      />
    </React.Suspense>
  );

  /* ------------------------------- Móvil -------------------------------- */
  if (!isDesktop) {
    return (
      <>
        {/* El botón va en su FRANJA de abajo (`pb-16`), no encima de la
            tabla: flotando tapaba la última columna (pulido 3, 21-dic-2026). */}
        <div className="relative flex h-full min-h-0 min-w-0 flex-col pb-16">
          {children}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className={CLASE_BOTON_COPILOTO}
            aria-label="Abrir copiloto"
          >
            <Sparkles className="size-4" aria-hidden />
            Copiloto
          </button>
        </div>

        <Sheet
          open={mobileAbierto}
          onOpenChange={(abierto) => (abierto ? setMobileOpen(true) : cerrarMobile())}
        >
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
  // app-shell.tsx y auditoría P1-A) y el panel es una columna fija a la
  // derecha. En el iPad apaisado (1366 px − 240 de barra − 380 del copiloto)
  // la rejilla derivada no cabe a lo ancho: rueda dentro de su propia caja,
  // con la cabecera y la columna «#» fijas (`components/library/
  // rejilla-derivada.tsx`, `TarjetasDelNivel`).
  return (
    <div className="flex h-full w-full overflow-hidden">
      <div
        className={cn(
          "relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
          !desktopAbierto && "pb-16",
        )}
      >
        {children}

        {/* Botón de abrir: vive en una FRANJA bajo la rejilla (`pb-16`) y solo
            con el panel cerrado — abierto, se cierra desde el propio panel
            («Ocultar copiloto») o con Escape. Antes flotaba en la esquina y
            tapaba la última columna de la tabla (pulido 3, 21-dic-2026). */}
        {!desktopAbierto ? (
          <button
            type="button"
            onClick={() => setDesktopOpen(true)}
            aria-expanded={false}
            aria-controls="library-copilot-aside"
            aria-label="Abrir copiloto de la biblioteca"
            className={CLASE_BOTON_COPILOTO}
          >
            <Sparkles className="size-4" aria-hidden />
            Copiloto
          </button>
        ) : null}
      </div>

      {/* Columna anclada del copiloto: alto útil completo, ancho acotado.
          `hidden` (atributo nativo) en vez de desmontar: cerrar y reabrir no
          pierde la conversación en curso. El borde izquierdo lo pone el panel. */}
      <aside
        id="library-copilot-aside"
        aria-label="Copiloto de la biblioteca"
        hidden={!desktopAbierto}
        className="h-full w-[clamp(380px,26vw,420px)] shrink-0 overflow-hidden"
      >
        {panel}
      </aside>
    </div>
  );
}
