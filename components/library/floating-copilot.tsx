"use client";

import * as React from "react";
import { Minus, Sparkles, X } from "lucide-react";

import {
  clampPosition,
  defaultPosition,
  isValidPosition,
  type PopupPosition,
} from "@/components/library/floating-copilot-position";
import { cn } from "@/lib/utils";

const POPUP_WIDTH = 380;
const POPUP_HEIGHT = 600;
const POS_STORAGE_KEY = "library-copilot-popup-pos-v1";
const OPEN_STORAGE_KEY = "library-copilot-popup-open-v1";

interface FloatingCopilotProps {
  /** Contenido del copiloto (LibraryCopilotPanel completo). */
  children: React.ReactNode;
  /**
   * El padre fuerza la apertura del popup (p. ej. al llegar con `?improve`).
   * Cada valor nuevo de esta señal abre el popup una sola vez.
   */
  openSignal?: string | null;
}

function readStoredOpen(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(OPEN_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function readStoredPosition(): PopupPosition | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidPosition(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Contenedor flotante del copiloto de la biblioteca (estilo widget de ayuda):
 * un FAB abajo a la derecha abre/cierra una ventana flotante ARRASTRABLE que
 * envuelve el `LibraryCopilotPanel`. Este componente solo gestiona la
 * PRESENTACIÓN (posición, abierto/cerrado, minimizado, arrastre) — la lógica de
 * hilos sigue viviendo en el `LibraryWorkspace`, que pasa el panel como
 * `children`.
 *
 * Notas de hidratación: el primer render del cliente DEBE coincidir con el SSR
 * (cerrado, posición por defecto). La posición y el estado abierto se leen de
 * localStorage DESPUÉS de montar (effect), igual que `sidebar-collapse-provider`.
 */
export function FloatingCopilot({ children, openSignal }: FloatingCopilotProps) {
  const [open, setOpen] = React.useState(false);
  const [minimized, setMinimized] = React.useState(false);
  const [position, setPosition] = React.useState<PopupPosition>({
    x: 0,
    y: 0,
  });
  const [hydrated, setHydrated] = React.useState(false);

  const popupRef = React.useRef<HTMLDivElement>(null);
  // Offset entre el puntero y la esquina del popup durante el arrastre.
  const dragOffset = React.useRef<{ dx: number; dy: number } | null>(null);

  /* ---------------------- Hidratación desde localStorage ------------------- */
  // El primer render del cliente DEBE coincidir con el SSR (cerrado, posición
  // por defecto); leemos localStorage DESPUÉS de montar. Esto requiere setState
  // en un effect (no se puede leer localStorage en SSR) — patrón deliberado de
  // hidratación, igual que `sidebar-collapse-provider`.
  React.useEffect(() => {
    const stored = readStoredPosition();
    const initial =
      stored ??
      defaultPosition(
        POPUP_WIDTH,
        POPUP_HEIGHT,
        window.innerWidth,
        window.innerHeight,
      );
    // Re-clamp por si la ventana cambió de tamaño desde la última visita.
    const clamped = clampPosition({
      ...initial,
      width: POPUP_WIDTH,
      height: POPUP_HEIGHT,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
    const storedOpen = readStoredOpen();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratación SSR-safe
    setPosition(clamped);
    setOpen(storedOpen);
    setHydrated(true);
  }, []);

  /* ------------------------- Persistencia en storage ----------------------- */
  React.useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(OPEN_STORAGE_KEY, String(open));
    } catch {
      // ignore — localStorage no disponible (modo incógnito, etc.)
    }
  }, [open, hydrated]);

  const persistPosition = React.useCallback((pos: PopupPosition) => {
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
    } catch {
      // ignore
    }
  }, []);

  /* ----------------------- Apertura forzada (?improve) --------------------- */
  // Cada valor nuevo de openSignal abre el popup una sola vez (lo des-minimiza
  // también), sin volver a forzarlo si el coach lo cierra a mano.
  const seenSignal = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (openSignal && seenSignal.current !== openSignal) {
      seenSignal.current = openSignal;
      setOpen(true);
      setMinimized(false);
    }
  }, [openSignal]);

  /* ------------------------------ Cerrar con Esc --------------------------- */
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  /* --------------------------- Re-clamp al redimensionar ------------------- */
  React.useEffect(() => {
    if (!hydrated) return;
    const onResize = () => {
      setPosition((prev) => {
        const next = clampPosition({
          ...prev,
          width: POPUP_WIDTH,
          height: POPUP_HEIGHT,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        });
        if (next.x !== prev.x || next.y !== prev.y) persistPosition(next);
        return next;
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [hydrated, persistPosition]);

  /* -------------------------------- Arrastre ------------------------------- */
  // Guardamos los listeners activos en refs para poder añadir/quitar el MISMO
  // par de funciones sin dependencias circulares entre callbacks.
  const moveRef = React.useRef<((e: PointerEvent) => void) | null>(null);
  const upRef = React.useRef<((e: PointerEvent) => void) | null>(null);

  const detachDragListeners = React.useCallback(() => {
    if (moveRef.current) window.removeEventListener("pointermove", moveRef.current);
    if (upRef.current) window.removeEventListener("pointerup", upRef.current);
    moveRef.current = null;
    upRef.current = null;
  }, []);

  const handleHeaderPointerDown = React.useCallback(
    (e: React.PointerEvent) => {
      // Solo arrastre con el botón principal; ignora clicks en botones (cerrar,
      // minimizar) que están dentro de la cabecera.
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
      const rect = popupRef.current?.getBoundingClientRect();
      if (!rect) return;
      dragOffset.current = {
        dx: e.clientX - rect.left,
        dy: e.clientY - rect.top,
      };

      const onMove = (ev: PointerEvent) => {
        const offset = dragOffset.current;
        if (!offset) return;
        setPosition(
          clampPosition({
            x: ev.clientX - offset.dx,
            y: ev.clientY - offset.dy,
            width: POPUP_WIDTH,
            height: POPUP_HEIGHT,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
          }),
        );
      };
      const onUp = () => {
        dragOffset.current = null;
        detachDragListeners();
        setPosition((pos) => {
          persistPosition(pos);
          return pos;
        });
      };

      moveRef.current = onMove;
      upRef.current = onUp;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [detachDragListeners, persistPosition],
  );

  React.useEffect(() => detachDragListeners, [detachDragListeners]);

  /* --------------------------------- Render -------------------------------- */
  return (
    <>
      {/* FAB: abre/cierra el popup. Oculto cuando el popup está abierto y a la
          vista (no minimizado) para no duplicar el control. */}
      {!(open && !minimized) && (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setMinimized(false);
          }}
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full border bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          aria-label="Abrir copiloto de la biblioteca"
        >
          <Sparkles className="size-4" aria-hidden />
          Copiloto
        </button>
      )}

      {open && (
        <div
          ref={popupRef}
          role="dialog"
          aria-label="Copiloto de la biblioteca"
          className={cn(
            "fixed z-40 flex flex-col overflow-hidden rounded-xl border bg-card shadow-2xl",
            // Evita flash en la esquina (0,0) antes de hidratar la posición.
            !hydrated && "invisible",
          )}
          style={{
            left: position.x,
            top: position.y,
            width: POPUP_WIDTH,
            height: minimized ? "auto" : POPUP_HEIGHT,
          }}
        >
          {/* Cabecera arrastrable */}
          <div
            onPointerDown={handleHeaderPointerDown}
            className="flex h-10 shrink-0 cursor-grab touch-none select-none items-center justify-between gap-2 border-b bg-muted/40 px-3 active:cursor-grabbing"
            aria-label="Arrastra para mover el copiloto"
          >
            <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
              <Sparkles className="size-4 shrink-0 text-primary" aria-hidden />
              <span className="truncate">Copiloto</span>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                data-no-drag
                onClick={() => setMinimized((m) => !m)}
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={minimized ? "Expandir copiloto" : "Minimizar copiloto"}
                title={minimized ? "Expandir" : "Minimizar"}
              >
                <Minus className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                data-no-drag
                onClick={() => setOpen(false)}
                className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Cerrar copiloto"
                title="Cerrar"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          </div>

          {/* Contenido: el panel del copiloto completo. Se mantiene MONTADO al
              minimizar (display:none) para no perder el estado del chat. */}
          <div
            className={cn(
              "min-h-0 flex-1 overflow-hidden",
              minimized && "hidden",
            )}
          >
            {children}
          </div>
        </div>
      )}
    </>
  );
}
