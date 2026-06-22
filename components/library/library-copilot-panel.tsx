"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { PanelRightClose, Sparkles } from "lucide-react";

import { ChatThread, type ChatThreadApi } from "@/components/chat/chat-thread";
import { LibraryChatEmptyState } from "@/components/library/library-chat-empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { LibraryChatContext } from "@/lib/ai/library-context";
import {
  getCatalogSuggestions,
  type CatalogSuggestion,
} from "@/app/(app)/library/copilot-suggestions-actions";

interface LibraryCopilotPanelProps {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  onCollapse: () => void;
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

export function LibraryCopilotPanel({
  conversationId,
  initialMessages,
  onCollapse,
}: LibraryCopilotPanelProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const apiRef = React.useRef<ChatThreadApi | null>(null);
  const [suggestions, setSuggestions] = React.useState<CatalogSuggestion[]>([]);

  const blockMatch = pathname?.match(/\/library\/blocks\/([^/]+)/);
  const context: LibraryChatContext = React.useMemo(
    () => ({
      view: asView(searchParams.get("type")),
      discipline: asDiscipline(searchParams.get("disc")),
      query: searchParams.get("q")?.trim() || undefined,
      blockDetailId: blockMatch?.[1],
    }),
    [searchParams, blockMatch],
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

  return (
    <div className="flex h-full flex-col border-l bg-card/30">
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <span className="shrink-0">Copiloto</span>
          <Badge variant="secondary" className="truncate font-normal">
            {discLabel} · {viewLabel}
          </Badge>
        </div>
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
      </div>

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
        <ChatThread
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
