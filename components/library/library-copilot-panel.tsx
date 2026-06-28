"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  Loader2,
  MessagesSquare,
  PanelRightClose,
  Plus,
  Sparkles,
} from "lucide-react";

import { ChatThread, type ChatThreadApi } from "@/components/chat/chat-thread";
import { LibraryChatEmptyState } from "@/components/library/library-chat-empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { LibraryThreadSummary } from "@/lib/ai/library-conversation";
import type { LibraryChatContext } from "@/lib/ai/library-context";
import {
  getCatalogSuggestions,
  type CatalogSuggestion,
} from "@/app/(app)/library/copilot-suggestions-actions";
import { cn } from "@/lib/utils";

interface LibraryCopilotPanelProps {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  threads: LibraryThreadSummary[];
  activeId: string;
  switching: boolean;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onThreadsChanged: () => void;
  onCollapse: () => void;
  /**
   * Presentación del contenedor:
   *  · "panel" (por defecto): borde izquierdo + botón de ocultar en la cabecera
   *    (uso histórico en split / Sheet).
   *  · "popup": sin borde ni botón de ocultar — el contenedor flotante ya aporta
   *    su propia cabecera arrastrable con cerrar/minimizar.
   */
  variant?: "panel" | "popup";
}

function threadLabel(t: LibraryThreadSummary | undefined): string {
  return t?.title?.trim() || "Nueva conversación";
}

const VIEW_LABEL: Record<LibraryChatContext["view"], string> = {
  block: "el catálogo",
  warmup: "calentamientos",
  cooldown: "vueltas a la calma",
  session: "sesiones",
};

const DISCIPLINE_LABEL: Record<LibraryChatContext["discipline"], string> = {
  natacion: "Natación",
  ciclismo: "Ciclismo",
  carrera: "Carrera",
};

function asView(value: string | null): LibraryChatContext["view"] {
  return value === "warmup" ||
    value === "cooldown" ||
    value === "session" ||
    value === "block"
    ? value
    : "block";
}

function asDiscipline(value: string | null): LibraryChatContext["discipline"] {
  return value === "ciclismo" || value === "carrera" || value === "natacion"
    ? value
    : "natacion";
}

/**
 * Parsea el query param `?improve=<workoutId>` (id de entreno a mejorar). Solo
 * acepta enteros positivos; cualquier otra cosa → undefined (defensivo: la
 * entrada viene de la URL).
 */
function parseImproveId(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** Atajos de variación que se ofrecen al abrir el copiloto desde una pieza. */
const IMPROVE_QUICK_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  { label: "Con pull + palas", prompt: "Haz una variación de este entreno con pull-buoy y palas." },
  { label: "Con aletas", prompt: "Haz una variación de este entreno con aletas." },
  { label: "Enfócalo a técnica", prompt: "Varía este entreno enfocándolo a técnica." },
  { label: "Con snorkel", prompt: "Haz una variación de este entreno con snorkel, enfocada a la posición." },
];

export function LibraryCopilotPanel({
  conversationId,
  initialMessages,
  threads,
  activeId,
  switching,
  onSelectThread,
  onNewThread,
  onThreadsChanged,
  onCollapse,
  variant = "panel",
}: LibraryCopilotPanelProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const apiRef = React.useRef<ChatThreadApi | null>(null);
  const [suggestions, setSuggestions] = React.useState<CatalogSuggestion[]>([]);

  const blockMatch = pathname?.match(/\/library\/blocks\/([^/]+)/);
  const improveWorkoutId = parseImproveId(searchParams.get("improve"));
  const context: LibraryChatContext = React.useMemo(
    () => ({
      view: asView(searchParams.get("type")),
      discipline: asDiscipline(searchParams.get("disc")),
      query: searchParams.get("q")?.trim() || undefined,
      blockDetailId: blockMatch?.[1],
      improveWorkoutId,
    }),
    [searchParams, blockMatch, improveWorkoutId],
  );

  React.useEffect(() => {
    let cancelled = false;
    React.startTransition(() => {
      getCatalogSuggestions(context.discipline)
        .then((result) => {
          if (!cancelled) setSuggestions(result);
        })
        .catch(() => {
          if (!cancelled) setSuggestions([]);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [context.discipline]);

  const getExtraBody = React.useCallback(
    () => ({ libraryContext: context }),
    [context],
  );

  const handleApiReady = React.useCallback((api: ChatThreadApi) => {
    apiRef.current = api;
  }, []);

  const improving = improveWorkoutId != null;

  const viewLabel = VIEW_LABEL[context.view];
  const discLabel = DISCIPLINE_LABEL[context.discipline];

  const quickActions = React.useMemo(
    () => [
      {
        label: "Resumir lo que veo",
        prompt: `Estoy viendo ${viewLabel} de ${discLabel} en la biblioteca. Resúmemelo y detecta carencias o huecos por cubrir.`,
      },
      {
        label: "Recomendar workouts",
        prompt: `Busca en la biblioteca workouts de ${discLabel}${
          context.query ? ` relacionados con "${context.query}"` : ""
        } y recomiéndame algunos con su id.`,
      },
      {
        label: "Sugerir mejoras",
        prompt: `Revisa ${viewLabel} de ${discLabel} y propón mejoras concretas.`,
      },
    ],
    [viewLabel, discLabel, context.query],
  );

  const activeThread = threads.find((t) => t.id === activeId);

  const isPopup = variant === "popup";

  return (
    <div
      className={cn(
        "flex h-full flex-col bg-card/30",
        !isPopup && "border-l",
      )}
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
          <Sparkles className="size-4 shrink-0 text-primary" />

          {/* Selector compacto de hilos: hilo activo + dropdown de recientes. */}
          <DropdownMenu onOpenChange={(open) => open && onThreadsChanged()}>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 min-w-0 gap-1 px-1.5 font-semibold"
                  disabled={switching}
                  aria-label="Cambiar de conversación"
                >
                  <span className="max-w-[10rem] truncate">
                    {threadLabel(activeThread)}
                  </span>
                  {switching ? (
                    <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
                  ) : (
                    <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                  )}
                </Button>
              }
            />
            <DropdownMenuContent align="start" className="w-64">
              <DropdownMenuItem onClick={onNewThread}>
                <Plus className="size-4" aria-hidden />
                Nueva conversación
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Recientes</DropdownMenuLabel>
                {threads.length === 0 ? (
                <DropdownMenuItem disabled>Aún no hay hilos.</DropdownMenuItem>
              ) : (
                threads.map((t) => (
                  <DropdownMenuItem
                    key={t.id}
                    onClick={() => onSelectThread(t.id)}
                    className={cn(t.id === activeId && "bg-muted")}
                  >
                    <MessagesSquare className="size-4 shrink-0 opacity-60" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{threadLabel(t)}</span>
                    {t.id === activeId && (
                      <Check className="size-4 shrink-0 text-primary" aria-hidden />
                    )}
                  </DropdownMenuItem>
                ))
              )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <Badge
            variant="secondary"
            className="hidden truncate font-normal sm:inline-flex"
          >
            {discLabel} · {viewLabel}
          </Badge>
        </div>
        {!isPopup && (
          <Button
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            onClick={onCollapse}
            aria-label="Ocultar copiloto"
            title="Ocultar copiloto"
          >
            <PanelRightClose className="size-4" />
          </Button>
        )}
      </div>

      {improving && (
        <div className="flex shrink-0 flex-col gap-1.5 border-b bg-primary/5 px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="size-3.5" aria-hidden />
            Mejorar esta pieza
          </p>
          <p className="text-xs text-muted-foreground">
            Estás trabajando el entreno #{improveWorkoutId}. Pide una variación y
            la propondré citada (sin guardarla).
          </p>
          <div className="flex flex-wrap gap-1.5">
            {IMPROVE_QUICK_PROMPTS.map((p) => (
              <Button
                key={p.label}
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => apiRef.current?.send(p.prompt)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="flex shrink-0 flex-col gap-0 border-b">
        <div className="flex flex-wrap gap-1.5 px-3 py-2">
          {quickActions.map((action) => (
            <Button
              key={action.label}
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => apiRef.current?.send(action.prompt)}
            >
              {action.label}
            </Button>
          ))}
        </div>

        {suggestions.length > 0 && (
          <div className="flex flex-col gap-1 border-t px-3 py-2">
            <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Sugerencias
            </p>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <Button
                  key={s.id}
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => apiRef.current?.send(s.prompt)}
                >
                  {s.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {/* key=conversationId: al cambiar de hilo remontamos el thread para que
            ChatThread re-hidrate sus mensajes (inicializa estado desde props). */}
        <ChatThread
          key={conversationId}
          conversationId={conversationId}
          initialMessages={initialMessages}
          getExtraBody={getExtraBody}
          onApiReady={handleApiReady}
          renderEmptyState={(onPick) => (
            <LibraryChatEmptyState onPick={onPick} />
          )}
        />
      </div>
    </div>
  );
}
