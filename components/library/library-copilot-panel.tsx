"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Loader2,
  MessagesSquare,
  PanelRightClose,
  Plus,
  Sparkles,
  X,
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
import type {
  LibraryAboutWorkout,
  LibraryCellContext,
  LibraryChatContext,
  LibraryGridContext,
} from "@/lib/ai/library-context";
import {
  getCatalogSuggestions,
  type CatalogSuggestion,
} from "@/app/(app)/library/copilot-suggestions-actions";
import { getWorkoutAbout } from "@/app/(app)/library/copilot-about-actions";
import { getCellContext } from "@/app/(app)/library/copilot-cell-actions";
import { getGridContext } from "@/app/(app)/library/copilot-grid-actions";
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
  /** Oculta el panel (cierra la columna anclada en desktop / la Sheet en móvil). */
  onCollapse: () => void;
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
 * Parsea un query param que lleva un `workouts.id` (`?improve=` para variar,
 * `?about=` para hablar del entreno). Solo acepta enteros positivos; cualquier
 * otra cosa → undefined (defensivo: la entrada viene de la URL).
 */
function parseWorkoutIdParam(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number.parseInt(value, 10);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** "Z4 · Umbral · N8 · peldaño 3/10" con lo que se haya podido resolver. */
function aboutCoordinate(about: LibraryAboutWorkout): string {
  const parts: string[] = [];
  if (about.zone) parts.push(about.zone);
  if (about.objectiveName) parts.push(about.objectiveName);
  if (about.level !== undefined) parts.push(`N${about.level}`);
  if (about.rung !== undefined) {
    parts.push(
      about.rungCount !== undefined
        ? `peldaño ${about.rung}/${about.rungCount}`
        : `peldaño ${about.rung}`,
    );
  }
  return parts.join(" · ");
}

/** "Carrera · Z7 · Desarrollo · N10" con lo que se haya podido resolver. */
function gridCoordinate(grid: LibraryGridContext): string {
  return [
    DISCIPLINE_LABEL[grid.discipline],
    grid.zone,
    grid.objectiveName || grid.objectiveCode,
    `N${grid.level}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Atajos de la REJILLA. El primero es literalmente lo que él pidió —*«que
 * añada una columna nueva de 15 minutos»*— y por eso está escrito como una
 * frase incompleta: la dosis la escribe él, que es de quien tiene que salir.
 */
const GRID_QUICK_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  {
    label: "Añadir una columna",
    prompt:
      "Añade una columna nueva a esta rejilla. Dime primero qué dosis propones y por qué encaja con las que ya hay, sin escribir nada todavía.",
  },
  {
    label: "¿Qué le falta?",
    prompt:
      "Mira esta rejilla: dime qué casillas están en blanco, cuáles chocan con un tope y por dónde la harías crecer.",
  },
];

/** Atajos que se ofrecen al abrir el copiloto DESDE un entreno del catálogo. */
const ABOUT_QUICK_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  {
    label: "Variación más suave",
    prompt: "Hazme una variación más suave de este entreno.",
  },
  {
    label: "Variación más dura",
    prompt: "Hazme una variación más dura de este entreno.",
  },
  {
    label: "¿Por qué está así?",
    prompt:
      "Explícame este entreno: qué estímulo busca, por qué encaja en esta zona y nivel, y qué le sobra o le falta.",
  },
];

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
}: LibraryCopilotPanelProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const apiRef = React.useRef<ChatThreadApi | null>(null);
  const [suggestions, setSuggestions] = React.useState<CatalogSuggestion[]>([]);

  // LA REJILLA vive en `/library/blocks/[blockId]`, y ésta es la ÚNICA
  // coordenada que hay en esa ruta: el segmento no lleva disciplina, ni zona,
  // ni objetivo — los cuatro ejes los da el `blockId` con una lectura.
  //
  // Es el mismo defecto que ya cazó el comentario de abajo, y por segunda vez:
  // se arregló para `/library/celda/…` y esta ruta se quedó fuera. Con el match
  // en `null` la disciplina caía al defecto (`natacion`) y el enrutador mandaba
  // a Swim Pro un turno de CARRERA — le pasó el 2026-08-27 con sus treinta
  // entrenos de carrera·Z7 en pantalla, y el copiloto le preguntó si la piscina
  // era de 25 o de 50 m.
  const blockMatch = pathname?.match(/^\/library\/blocks\/([^/]+)/);
  const blockIdFromRoute = blockMatch?.[1] ?? null;
  // La disciplina de `/library/celda/[disc]/[zone]/[obj]` vive en el SEGMENTO
  // de ruta, no en el query string — a diferencia de la hoja vieja
  // (`/library?type=block&disc=...`), esa pantalla nunca lleva `?disc=` en sus
  // enlaces (ver catalog-map.tsx::cellHref). Leer solo `searchParams.get
  // ("disc")` aquí hacía que el copiloto cayera SIEMPRE a "natacion" por
  // defecto en cualquier celda de ciclismo o carrera — bug confirmado, que
  // además contaminaba el enrutado entre agentes (usan `libraryContext.
  // discipline`). El segmento SIEMPRE está presente en esta ruta, así que es
  // la fuente robusta; el query string queda como fallback para el resto de
  // vistas de la biblioteca, que no tienen segmento de disciplina.
  // Las TRES coordenadas de `/library/celda/[disc]/[zone]/[obj]` viven en el
  // segmento de ruta — un solo match cubre la disciplina (ya explicado arriba)
  // y además zona/objetivo, que es lo que necesita el auto-relleno de `cell`
  // (contexto/design/copiloto-biblioteca-contexto-celda).
  const cellRouteMatch = pathname?.match(
    /^\/library\/celda\/([^/]+)\/([^/]+)\/([^/]+)/,
  );
  const discFromRoute = cellRouteMatch?.[1] ?? null;
  const zoneFromRoute = cellRouteMatch?.[2] ?? null;
  const objFromRoute = cellRouteMatch?.[3] ?? null;
  const cellRouteKey =
    discFromRoute && zoneFromRoute && objFromRoute
      ? `${discFromRoute}/${zoneFromRoute}/${objFromRoute}`
      : null;
  const improveWorkoutId = parseWorkoutIdParam(searchParams.get("improve"));
  const aboutWorkoutId = parseWorkoutIdParam(searchParams.get("about"));

  // El entreno del que se habla se resuelve en SERVIDOR a partir del id de la
  // URL (texto + coordenada + métricas). Así el gesto del catálogo solo tiene
  // que escribir `?about=<id>` y el chip nunca enseña algo distinto de la BD.
  //
  // Se guarda JUNTO al id que lo produjo y se DERIVA el resto: mientras el id
  // resuelto no sea el de la URL, lo que hay es del entreno anterior y no se
  // enseña ni se manda al agente. Evita sincronizar estado en un efecto (y que
  // un turno se vaya con el entreno equivocado si el coach cambia de celda).
  const [resolvedAbout, setResolvedAbout] = React.useState<{
    id: number;
    data: LibraryAboutWorkout | null;
  } | null>(null);

  const settledAbout =
    resolvedAbout && resolvedAbout.id === aboutWorkoutId ? resolvedAbout : null;
  const about = settledAbout?.data ?? null;
  const aboutLoading = aboutWorkoutId !== undefined && settledAbout === null;

  React.useEffect(() => {
    if (aboutWorkoutId === undefined) return;
    let cancelled = false;
    React.startTransition(() => {
      getWorkoutAbout(aboutWorkoutId)
        .then((data) => {
          if (!cancelled) setResolvedAbout({ id: aboutWorkoutId, data });
        })
        .catch(() => {
          if (!cancelled) setResolvedAbout({ id: aboutWorkoutId, data: null });
        });
    });
    return () => {
      cancelled = true;
    };
  }, [aboutWorkoutId]);

  // CELDA — igual patrón que `about` de arriba, pero para la coordenada
  // ENTERA (los 10 niveles) en vez de un peldaño: se resuelve en SERVIDOR sin
  // que el coach haga clic en nada, apenas entra en
  // `/library/celda/[disc]/[zone]/[obj]`. Se guarda junto a la clave que la
  // produjo para no enseñar la celda anterior mientras carga la nueva al
  // cambiar de coordenada (mismo motivo que `resolvedAbout`).
  const [resolvedCell, setResolvedCell] = React.useState<{
    key: string;
    data: LibraryCellContext | null;
  } | null>(null);

  const settledCell =
    resolvedCell && resolvedCell.key === cellRouteKey ? resolvedCell : null;
  const cell = settledCell?.data ?? null;

  React.useEffect(() => {
    if (!discFromRoute || !zoneFromRoute || !objFromRoute || !cellRouteKey) return;
    let cancelled = false;
    const key = cellRouteKey;
    React.startTransition(() => {
      getCellContext(discFromRoute, zoneFromRoute, objFromRoute)
        .then((data) => {
          if (!cancelled) setResolvedCell({ key, data });
        })
        .catch(() => {
          if (!cancelled) setResolvedCell({ key, data: null });
        });
    });
    return () => {
      cancelled = true;
    };
  }, [discFromRoute, zoneFromRoute, objFromRoute, cellRouteKey]);

  // REJILLA — mismo patrón que `about` y `cell`: se resuelve en SERVIDOR y se
  // guarda JUNTO a la clave que la produjo. Mientras el `blockId` resuelto no
  // sea el de la URL, lo que hay es de la rejilla anterior y no se enseña ni se
  // manda al agente. Es lo que evita que un turno se vaya con la celda
  // equivocada al saltar de un bloque a otro.
  const [resolvedGrid, setResolvedGrid] = React.useState<{
    key: string;
    data: LibraryGridContext | null;
  } | null>(null);

  const settledGrid =
    resolvedGrid && resolvedGrid.key === blockIdFromRoute ? resolvedGrid : null;
  const grid = settledGrid?.data ?? null;
  const gridLoading = blockIdFromRoute !== null && settledGrid === null;

  React.useEffect(() => {
    if (!blockIdFromRoute) return;
    let cancelled = false;
    const key = blockIdFromRoute;
    React.startTransition(() => {
      getGridContext(key)
        .then((data) => {
          if (!cancelled) setResolvedGrid({ key, data });
        })
        .catch(() => {
          if (!cancelled) setResolvedGrid({ key, data: null });
        });
    });
    return () => {
      cancelled = true;
    };
  }, [blockIdFromRoute]);

  const context: LibraryChatContext = React.useMemo(
    () => ({
      view: asView(searchParams.get("type")),
      // ORDEN DE AUTORIDAD, de más firme a más flojo: la rejilla (leída de
      // `workout_blocks` con el `blockId` de la ruta), el segmento de la ruta
      // de celda, y por último el query string. El defecto `natacion` de
      // `asDiscipline` es el último recurso y ya se ha cobrado dos bugs de
      // enrutado: cuanto menos se llegue a él, mejor.
      discipline: asDiscipline(
        grid?.discipline ?? discFromRoute ?? searchParams.get("disc"),
      ),
      query: searchParams.get("q")?.trim() || undefined,
      blockDetailId: blockIdFromRoute ?? undefined,
      cell: cell ?? undefined,
      grid: grid ?? undefined,
      improveWorkoutId,
      about: about ?? undefined,
    }),
    [
      searchParams,
      blockIdFromRoute,
      improveWorkoutId,
      about,
      discFromRoute,
      cell,
      grid,
    ],
  );

  /** Cierra la conversación sobre este entreno: quita `about` de la URL. */
  const clearAbout = React.useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("about");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : (pathname ?? "/library"), {
      scroll: false,
    });
  }, [router, pathname, searchParams]);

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

  /* --------------- Colapso de sugerencias con conversación ---------------- */
  // Hilo con ≥1 mensaje → las acciones rápidas y sugerencias se pliegan a una
  // fila para devolverle el alto a la conversación (auditoría P1-H: 145 px
  // fijos de chips dejaban los mensajes en el 43 % del panel). En hilo vacío
  // se enseñan enteras: son el estado-vacío útil.
  //
  // El "≥1 mensaje" vivo se detecta en getExtraBody: ChatThread lo evalúa al
  // POSTear CADA turno (tecleado o chip), así que es la señal fiable de "aquí
  // ya hay conversación" sin ampliar la API del thread. Se guarda el id del
  // hilo que la produjo: al cambiar de hilo deja de aplicar sola.
  const [sentInConversation, setSentInConversation] = React.useState<
    string | null
  >(null);
  const [showSuggestions, setShowSuggestions] = React.useState(false);

  // Al cambiar de hilo se recoge el desplegable (ajuste durante render, sin
  // efecto — mismo patrón que seenOpenParam en library-workspace).
  const [prevConversationId, setPrevConversationId] =
    React.useState(conversationId);
  if (prevConversationId !== conversationId) {
    setPrevConversationId(conversationId);
    setShowSuggestions(false);
  }

  const getExtraBody = React.useCallback(() => {
    // Cada llamada = un envío real en curso; ver comentario de arriba. De paso
    // se re-colapsan las sugerencias: el espacio es para la respuesta que viene.
    setSentInConversation(conversationId);
    setShowSuggestions(false);
    return { libraryContext: context };
  }, [context, conversationId]);

  const hasConversation =
    initialMessages.length > 0 || sentInConversation === conversationId;
  const suggestionsExpanded = !hasConversation || showSuggestions;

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

  return (
    <div className="flex h-full flex-col border-l bg-card/30">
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

      {/* LA REJILLA QUE TIENE DELANTE — nadie ha hecho clic en nada: sale del
          `blockId` de la ruta. El chip enseña lo MISMO que recibe el agente
          (coordenada, tamaño de la rejilla y sitios libres) porque el defecto
          que esto arregla era invisible: el copiloto contestaba como si
          estuviera en natación y en pantalla no había forma de saberlo. */}
      {blockIdFromRoute !== null && (grid || gridLoading) && (
        <div
          data-testid="grid-chip"
          className="flex shrink-0 flex-col gap-1.5 border-b bg-muted/40 px-3 py-2.5"
        >
          <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
            <LayoutGrid className="size-3.5 shrink-0" aria-hidden />
            Viendo esta rejilla
          </p>

          {grid ? (
            <>
              <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <Badge variant="secondary" className="shrink-0 font-normal">
                  {gridCoordinate(grid)}
                </Badge>
                <span className="shrink-0 tabular-nums">
                  {grid.filas.length > 0 && grid.columnas.length > 0
                    ? `${grid.filas.length}×${grid.columnas.length} casillas`
                    : "sin rejilla"}
                </span>
                <span className="shrink-0 tabular-nums">
                  {grid.peldanos}/{grid.topeEspina} peldaños
                </span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {GRID_QUICK_PROMPTS.map((p) => (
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
            </>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Leyendo la rejilla del bloque #{blockIdFromRoute}…
            </p>
          )}
        </div>
      )}

      {/* ENTRENO EN CONVERSACIÓN — el coach hizo clic en un peldaño del
          catálogo. El chip enseña lo MISMO que recibe el agente (coordenada +
          texto), para que sepa de qué está hablando el copiloto sin adivinar. */}
      {aboutWorkoutId !== undefined && (about || aboutLoading) && (
        <div
          data-testid="about-chip"
          className="flex shrink-0 flex-col gap-1.5 border-b bg-muted/40 px-3 py-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
              <MessagesSquare className="size-3.5 shrink-0" aria-hidden />
              Hablando de este entreno
            </p>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-1 -mt-0.5 size-6 shrink-0"
              onClick={clearAbout}
              aria-label="Dejar de hablar de este entreno"
              title="Dejar de hablar de este entreno"
            >
              <X className="size-3.5" />
            </Button>
          </div>

          {about ? (
            <>
              {/* Compacto: UNA línea de coordenada + texto truncado. Es el
                  ancla de la conversación, no la ficha del entreno — el
                  detalle completo vive en el popover de la celda (y en el
                  title); el agente sí recibe el texto entero. */}
              <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <Badge variant="secondary" className="shrink-0 font-normal">
                  {aboutCoordinate(about) || `Entreno #${about.workoutId}`}
                </Badge>
                {about.hardness != null && (
                  <span className="shrink-0 tabular-nums">
                    dureza {about.hardness.toFixed(2)}
                  </span>
                )}
                <span
                  className="min-w-0 flex-1 truncate font-mono text-foreground"
                  title={about.text}
                >
                  {about.text}
                </span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ABOUT_QUICK_PROMPTS.map((p) => (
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
            </>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Cargando el entreno #{aboutWorkoutId}…
            </p>
          )}
        </div>
      )}

      {improving && (
        <div className="flex shrink-0 flex-col gap-1.5 border-b bg-primary/5 px-3 py-2.5">
          {/* Compacto: título + entreno en una línea; la explicación larga
              queda en el title. Es el ancla del gesto, no su manual. */}
          <div className="flex items-center justify-between gap-2">
            <p className="flex min-w-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
              <Sparkles className="size-3.5 shrink-0" aria-hidden />
              Mejorar esta pieza
            </p>
            <span
              className="shrink-0 text-xs tabular-nums text-muted-foreground"
              title={`Estás trabajando el entreno #${improveWorkoutId}. Pide una variación y la propondré citada (sin guardarla).`}
            >
              entreno #{improveWorkoutId}
            </span>
          </div>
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

      {/* Acciones rápidas + sugerencias del catálogo. Con conversación activa
          se pliegan a una fila con toggle; en hilo vacío se ven enteras. */}
      <div className="flex shrink-0 flex-col gap-0 border-b">
        {hasConversation && (
          <button
            type="button"
            data-testid="suggestions-toggle"
            onClick={() => setShowSuggestions((v) => !v)}
            aria-expanded={suggestionsExpanded}
            className="flex h-8 shrink-0 items-center gap-1 px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight
              className={cn(
                "size-3.5 shrink-0 transition-transform",
                suggestionsExpanded && "rotate-90",
              )}
              aria-hidden
            />
            Sugerencias
          </button>
        )}

        {suggestionsExpanded && (
          <>
            <div
              className={cn(
                "flex flex-wrap gap-1.5 px-3 py-2",
                hasConversation && "pt-0",
              )}
            >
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
                {/* Con conversación el propio toggle ya titula la sección. */}
                {!hasConversation && (
                  <p className="mb-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Sugerencias
                  </p>
                )}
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
          </>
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
