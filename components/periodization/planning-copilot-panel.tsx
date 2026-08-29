"use client";

import * as React from "react";
import { ChevronDown, Command, PanelRightClose, Sliders, Sparkles } from "lucide-react";

import { ChatThread, type ChatThreadApi } from "@/components/chat/chat-thread";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { PlanningChatContext } from "@/lib/ai/planning-context";
import type { PlanTemporalStatus } from "@/lib/periodization/plan-temporal-state";
import { openCommandPalette } from "@/components/layout/command-palette";
import type { OpenPlanningCopilotDetail } from "@/lib/periodization/planning-copilot-bus";
import { CoachDialsPanel } from "@/components/periodization/coach-dials-panel";
import { PlanningChatEmptyState } from "@/components/periodization/planning-chat-empty-state";

interface PlanningCopilotPanelProps {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  /** UUID del atleta — viene del Server Component padre. */
  athleteId: string;
  /** Nombre legible del atleta (evita tool call adicional). */
  athleteName: string;
  /**
   * `first_name` del atleta (F3: los starters del empty state citan al
   * atleta del plan, no "Miguel" hardcodeado — ver planning-chat-empty-state.tsx).
   */
  athleteFirstName: string;
  /** UUID de la periodización. */
  periodizationId: string;
  /** Microciclo activo al momento de cargar la página (fallback antes del primer scroll). */
  initialMicrocycleId?: string;
  /**
   * Microciclo VISIBLE ahora mismo en la tabla-foto, actualizado por el
   * IntersectionObserver de la página (Fase 4, §3.2 diseno.md). Cuando está
   * presente, sustituye a `initialMicrocycleId`: "ajusta esta semana" apunta
   * siempre a lo que el coach está mirando, no a la semana del primer render.
   */
  activeMicrocycleId?: string;
  /**
   * Rango de fechas legible del microciclo activo (p.ej. "21 jul al 27 jul"),
   * calculado en el Server Component padre. F3: alimenta los starters del
   * empty state en vez del hardcode "1 al 7 de junio".
   */
  activeWeekRangeLabel?: string;
  /**
   * Estado temporal del plan (Hallazgo #6, Review 2.0): 'not_started' |
   * 'active' | 'finished'. Calculado en el Server Component padre con
   * `planTemporalState()`. Alimenta (a) los starters del empty state y (b) el
   * CONTEXTO DE PLANIFICACIÓN que viaja al agente en cada turno, para que el
   * copiloto nunca finja que un plan terminado tiene "semana activa".
   */
  planStatus?: PlanTemporalStatus;
  /** Fecha de inicio del plan legible ("2 feb 2026") — starters de plan no empezado. */
  planStartLabel?: string;
  /** Fecha de fin del plan legible ("12 abr 2026") — starters de plan terminado. */
  planEndLabel?: string;
  /** Código de la fase del mesociclo activo (p.ej. "base"). */
  currentPhase?: string;
  /** Nº total de semanas del plan (Fase 5: acota el rango del formulario de objetivos). */
  totalWeeks?: number;
  /**
   * Llamado cuando el coach hace clic en el botón de colapso. Lo inyecta
   * PlanningPageShell vía cloneElement (no se pasa desde el Server Component,
   * porque una función no puede serializarse server -> client).
   */
  onCollapse?: () => void;
  /**
   * Última petición de apertura recibida por PlanningPageShell (evento
   * OPEN_PLANNING_COPILOT_EVENT). El drawer/FAB de voz legado la usa como
   * alias de este panel (D5, diseno.md): en vez de mantener su propio flujo,
   * abre este panel y opcionalmente arranca el dictado.
   */
  openRequest?: OpenPlanningCopilotDetail | null;
}

export function PlanningCopilotPanel({
  conversationId,
  initialMessages,
  athleteId,
  athleteName,
  athleteFirstName,
  periodizationId,
  initialMicrocycleId,
  activeMicrocycleId,
  activeWeekRangeLabel,
  planStatus,
  planStartLabel,
  planEndLabel,
  currentPhase,
  totalWeeks,
  onCollapse,
  openRequest,
}: PlanningCopilotPanelProps) {
  const apiRef = React.useRef<ChatThreadApi | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  const effectiveMicrocycleId = activeMicrocycleId ?? initialMicrocycleId;

  // El contexto sigue al microciclo VISIBLE en la tabla (IntersectionObserver
  // en la página), no al que estaba activo al cargar. Así "ajusta esta
  // semana" apunta a lo que el coach mira ahora mismo.
  const context: PlanningChatContext = React.useMemo(
    () => ({
      athleteId,
      athleteName,
      periodizationId,
      microcycleId: effectiveMicrocycleId,
      currentPhase,
      planStatus,
      planStartDate: planStartLabel,
      planEndDate: planEndLabel,
    }),
    [
      athleteId,
      athleteName,
      periodizationId,
      effectiveMicrocycleId,
      currentPhase,
      planStatus,
      planStartLabel,
      planEndLabel,
    ],
  );

  const getExtraBody = React.useCallback(
    () => ({ planningContext: context }),
    [context],
  );

  const handleApiReady = React.useCallback((api: ChatThreadApi) => {
    apiRef.current = api;
  }, []);

  /* ------------------------- Push-to-talk (Espacio) ------------------------ */
  // Mientras el panel tiene el foco (no un input/textarea dentro de él),
  // mantener pulsada la barra espaciadora arranca el dictado; soltarla lo
  // detiene. Evita interceptar Espacio cuando el coach escribe en el
  // composer (haría scroll o metería espacios en el texto).
  const [voiceStartSignal, setVoiceStartSignal] = React.useState(0);
  const [voiceStopSignal, setVoiceStopSignal] = React.useState(0);
  const spaceHeldRef = React.useRef(false);

  React.useEffect(() => {
    // Cualquier control interactivo donde Espacio tiene su propia semántica
    // nativa: escribir (input/textarea/contentEditable) o activar (button, y
    // los roles ARIA que se comportan como botón). Sobre estos, el push-to-talk
    // NO debe dispararse — si no, pulsar Espacio en un botón grababa voz además
    // de activar el botón.
    function isInteractiveTarget(el: EventTarget | null): boolean {
      if (!(el instanceof HTMLElement)) return false;
      if (el.isContentEditable) return true;
      const tag = el.tagName;
      if (
        tag === "TEXTAREA" ||
        tag === "INPUT" ||
        tag === "BUTTON" ||
        tag === "SELECT" ||
        tag === "A"
      ) {
        return true;
      }
      const role = el.getAttribute("role");
      return (
        role === "button" ||
        role === "tab" ||
        role === "menuitem" ||
        role === "switch" ||
        role === "checkbox" ||
        role === "radio"
      );
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.code !== "Space" || e.repeat) return;
      const root = panelRef.current;
      if (!root) return;
      const active = document.activeElement;
      // Solo activa el atajo si el foco está dentro del panel Y no es un
      // control interactivo (donde Espacio tiene su propia semántica: escribir
      // o activar).
      if (!active || !root.contains(active)) return;
      if (isInteractiveTarget(active)) return;
      e.preventDefault();
      spaceHeldRef.current = true;
      setVoiceStartSignal((n) => n + 1);
    }

    function onKeyUp(e: KeyboardEvent) {
      if (e.code !== "Space") return;
      if (!spaceHeldRef.current) return;
      spaceHeldRef.current = false;
      setVoiceStopSignal((n) => n + 1);
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  /* --------------- Alias del drawer/FAB de voz legado (D5) ------------------ */
  // Cuando PeriodizationVoiceFab (u otro punto de entrada) pide abrir el
  // copiloto, este panel reacciona: si pide arrancar dictado, dispara el
  // mismo push-to-talk que Espacio.
  const lastOpenRequestRef = React.useRef<OpenPlanningCopilotDetail | null>(null);
  React.useEffect(() => {
    if (!openRequest || openRequest === lastOpenRequestRef.current) return;
    lastOpenRequestRef.current = openRequest;
    if (openRequest.startDictation) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacciona a un evento externo (bus), no a un cambio de props derivable en render
      setVoiceStartSignal((n) => n + 1);
    }
    if (openRequest.prefillText && openRequest.prefillText.trim().length > 0) {
      apiRef.current?.send(openRequest.prefillText.trim());
    }
  }, [openRequest]);

  /**
   * Los chips SIGUEN AL ESTADO DEL PLAN, igual que el estado vacío.
   *
   * Antes no lo hacían: este `useMemo` dependía solo de `athleteName`, así que
   * sobre un plan TERMINADO se leía «Planifícame esta semana» justo encima del
   * «Este plan ya terminó» que sí pinta `PlanningChatEmptyState`. Es
   * exactamente lo que la cabecera de este fichero promete evitar («el
   * copiloto nunca finja que un plan terminado tiene "semana activa"»).
   *
   * Un plan terminado admite lectura (resúmenes, comparativas, lecciones) y
   * uno que no ha empezado admite repaso previo; ninguno de los dos admite
   * «planifícame esta semana», porque no hay semana activa que planificar.
   */
  const quickActions = React.useMemo(() => {
    if (planStatus === "finished") {
      return [
        {
          label: "Resume el plan",
          prompt: `Resume cómo fue el plan de ${athleteName} de principio a fin: volumen, reparto de zonas por fase y qué se cumplió.`,
        },
        {
          label: "¿Qué funcionó?",
          prompt: `Dime qué funcionó y qué no en el plan terminado de ${athleteName}, y qué me llevo para el siguiente.`,
        },
        {
          label: "Compara sus fases",
          prompt: `Compara las fases del plan terminado de ${athleteName}: carga, distribución de zonas y progresión entre ellas.`,
        },
      ];
    }
    if (planStatus === "not_started") {
      return [
        {
          label: "Repasa el plan",
          prompt: `Repasa el plan de ${athleteName} antes de que empiece: fases, reparto de horas y coherencia con su metodología.`,
        },
        {
          label: "¿Qué falta por decidir?",
          prompt: `Dime qué le falta al plan de ${athleteName} para poder arrancar: objetivos de fase, zonas o semanas sin rellenar.`,
        },
        {
          label: "Ajustar volumen",
          prompt: `Quiero ajustar el volumen de una o varias semanas para ${athleteName}. Explícame el impacto y propón el cambio.`,
        },
      ];
    }
    return [
      {
        label: "Planifícame esta semana",
        prompt: `Planifica los entrenamientos de esta semana para ${athleteName}. Usa el microciclo activo y la metodología del atleta.`,
      },
      {
        label: "Analiza el microciclo",
        prompt: `Analiza el microciclo activo de ${athleteName}: carga, distribución de zonas, y coherencia con la fase actual.`,
      },
      {
        label: "¿Qué falta esta fase?",
        prompt: `Dime qué tipo de entrenamientos faltan o están infrarrepresentados en la fase actual de ${athleteName}.`,
      },
      {
        label: "Ajustar volumen",
        prompt: `Quiero ajustar el volumen de una o varias semanas para ${athleteName}. Explícame el impacto y propón el cambio.`,
      },
      {
        // «TSS» estaba vacío en 502/502 casos medidos (27-ago): pedirle al
        // copiloto el impacto en TSS es pedirle un número que no existe. La
        // moneda de esta app es el ECO, que es lo que pinta la Foto.
        label: "Cambiar tipo de semana",
        prompt: `Quiero cambiar el tipo de una semana (recuperación, carga, impacto, ajuste) para ${athleteName}. Dime cómo afecta a horas y ECO.`,
      },
    ];
  }, [athleteName, planStatus]);

  return (
    <div ref={panelRef} className="flex h-full flex-col border-l bg-card/30">
      {/* Cabecera */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <span className="shrink-0">Copiloto</span>
          <Badge variant="secondary" className="truncate font-normal">
            {athleteName}
            {currentPhase ? ` · ${currentPhase}` : ""}
          </Badge>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => openCommandPalette()}
            aria-label="Abrir paleta de comandos"
            title="Paleta de comandos (Cmd/Ctrl+K)"
          >
            <Command className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={onCollapse}
            aria-label="Ocultar copiloto"
            title="Ocultar copiloto"
          >
            <PanelRightClose className="size-4" />
          </Button>
        </div>
      </div>

      {/* Quick actions */}
      <div className="flex shrink-0 flex-wrap gap-1.5 border-b px-3 py-2">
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

      {/* Fase 5: diales + objetivos activos + toggle inversa (colapsable para
          no restar espacio permanente al chat).
          Objetivo 3 (revision-diseno-entrenador.md): el acceso PRIMARIO al
          modo de bloque (base/calidad/descarga/afinamiento) pasa a ser el
          badge de la barra de mesociclos (mesocycle-bar.tsx, sobre la
          tabla-foto) — clic directo, sin bucear aquí. Este <details> se
          queda como acceso SECUNDARIO a propósito (mismo selector,
          MesocycleModePanel, embebido en CoachDialsPanel más abajo); la
          etiqueta ahora lo deja explícito para quien sí entra a buscarlo. */}
      <details className="group shrink-0 border-b">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-foreground">
          <span className="flex min-w-0 items-center gap-1.5">
            <Sliders className="size-3.5 shrink-0 text-primary" aria-hidden />
            <span className="truncate">Individualización</span>
            <span className="hidden shrink-0 font-normal text-muted-foreground sm:inline">
              · modo de bloque y diales
            </span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="max-h-[50vh] overflow-y-auto">
          <CoachDialsPanel
            periodizationId={periodizationId}
            totalWeeks={totalWeeks ?? 1}
            onSendToChat={(text) => apiRef.current?.send(text)}
          />
        </div>
      </details>

      {/* Chat: texto siempre visible + mic push-to-talk (Espacio) integrados
          en ChatComposer (superficie única, Fase 4 §3.2 diseno.md). */}
      <div className="flex min-h-0 flex-1 flex-col">
        <ChatThread
          // Remonta al cambiar de conversación para no arrastrar historial stale
          // como contexto del modelo (F8; paridad con library-copilot-panel).
          key={conversationId}
          conversationId={conversationId}
          initialMessages={initialMessages}
          getExtraBody={getExtraBody}
          onApiReady={handleApiReady}
          voiceStartSignal={voiceStartSignal}
          voiceStopSignal={voiceStopSignal}
          renderEmptyState={(onPick) => (
            <PlanningChatEmptyState
              athleteFirstName={athleteFirstName}
              weekRangeLabel={activeWeekRangeLabel}
              planStatus={planStatus}
              planStartLabel={planStartLabel}
              planEndLabel={planEndLabel}
              onPick={onPick}
            />
          )}
        />
      </div>
      <p className="shrink-0 border-t px-3 py-1 text-center text-xs text-muted-foreground">
        Mantén <kbd className="rounded border px-1 font-mono">Espacio</kbd>{" "}
        para dictar (con el panel enfocado) · Cmd/Ctrl+K para comandos
      </p>
    </div>
  );
}
