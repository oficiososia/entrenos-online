# Spec — Copiloto de planificación — Diseño técnico

## Diagrama de flujo

```
app/(app)/periodization/[id]/page.tsx  (Server Component async)
  │
  ├─ fetchPeriodizationById(id)         → periodization (con athlete, mesocycles, microcycles)
  ├─ getCurrentPhase(periodization)     → activePhase (ya importado en page.tsx:16)
  ├─ activeMicrocycle = find(mc => ...)  → mc.id, mc.week_start
  ├─ getOrCreatePlanningConversation(id) → { conversationId, initialMessages }
  │
  └─ render: <PlanningPageLayout>
       ├─ <PlanningContent>              (columna izquierda — todo el contenido existente)
       │    PeriodizationTimeline, CoachingSuggestionsPanel, etc.
       └─ <PlanningCopilotPanel          (columna derecha — NUEVO)
             conversationId
             initialMessages
             athleteId={periodization.athlete.id}
             athleteName={`${first} ${last}`}
             periodizationId={id}
             initialMicrocycleId={activeMicrocycle?.id}
             currentPhase={activePhase?.phase_code}
             onCollapse={...}
           />
```

```
PlanningCopilotPanel  (Client Component)
  │
  ├─ context: PlanningChatContext = useMemo(() => ({
  │     athleteId, athleteName, periodizationId,
  │     microcycleId: initialMicrocycleId,   // fijo al cargar; no reactivo al scroll
  │     currentPhase
  │   }), [])
  │
  ├─ getExtraBody = useCallback(() => ({ planningContext: context }), [context])
  │
  └─ <ChatThread
         conversationId={conversationId}
         initialMessages={initialMessages}
         getExtraBody={getExtraBody}
         onApiReady={handleApiReady}
         renderEmptyState={...}
       />
```

```
/api/chat  (POST — sin cambios de código, ya funciona)
  │
  ├─ validateConversationOwnership(conversationId, userId)
  ├─ persist user message → ai_messages
  │
  ├─ planningContext != null ?
  │    ├─ if athleteId → fetchMethodologyAiContextByPeriodizationId(periodizationId)
  │    ├─ systemPrompt = buildPlanningAgentPrompt(methodologyCtx)
  │    │                + buildPlanningContextSection(planningContext)
  │    └─ tools = selectTools("planning")
  │
  └─ streamText({ model, system, messages, tools, maxSteps: 8 })
       └─ onFinish → persist assistant message + tool_calls → ai_messages
```

---

## lib/ai/planning-conversation.ts — implementación completa

```typescript
import "server-only";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ChatStoredMessage } from "@/components/chat/types";

export const PLANNING_COPILOT_TITLE_PREFIX = "Copiloto · ";

export interface PlanningConversation {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
}

export async function getOrCreatePlanningConversation(
  periodizationId: string,
): Promise<PlanningConversation> {
  const user = await requireUser();
  const supabase = await createClient();
  const title = `${PLANNING_COPILOT_TITLE_PREFIX}${periodizationId}`;

  const { data: existing } = await supabase
    .from("ai_conversations")
    .select("id")
    .eq("user_id", user.id)
    .eq("title", title)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let conversationId: string;
  if (existing) {
    conversationId = existing.id;
  } else {
    const { data: created, error } = await supabase
      .from("ai_conversations")
      .insert({ user_id: user.id, title })
      .select("id")
      .single();
    if (error || !created) {
      throw new Error(
        `No se pudo crear la conversación del copiloto: ${error?.message ?? "desconocido"}`,
      );
    }
    conversationId = created.id;
  }

  const { data: messages } = await supabase
    .from("ai_messages")
    .select("id, role, content, tool_calls, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  const initialMessages: ChatStoredMessage[] = (messages ?? []).map((m) => ({
    id: m.id,
    role: m.role as "user" | "assistant" | "tool",
    content: m.content,
    tool_calls: m.tool_calls,
    created_at: m.created_at,
  }));

  return { conversationId, initialMessages };
}
```

**Clona exactamente el patrón de `lib/ai/library-conversation.ts`** — única diferencia es el `title` dinámico basado en `periodizationId`.

---

## components/periodization/planning-copilot-panel.tsx — estructura

```typescript
"use client";

import * as React from "react";
import { Sparkles, PanelRightClose } from "lucide-react";
import { ChatThread, type ChatThreadApi } from "@/components/chat/chat-thread";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ChatStoredMessage } from "@/components/chat/types";
import type { PlanningChatContext } from "@/lib/ai/planning-context";

interface PlanningCopilotPanelProps {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  athleteId: string;
  athleteName: string;
  periodizationId: string;
  initialMicrocycleId?: string;
  currentPhase?: string;
  onCollapse: () => void;
}

export function PlanningCopilotPanel({
  conversationId,
  initialMessages,
  athleteId,
  athleteName,
  periodizationId,
  initialMicrocycleId,
  currentPhase,
  onCollapse,
}: PlanningCopilotPanelProps) {
  const apiRef = React.useRef<ChatThreadApi | null>(null);

  const context: PlanningChatContext = React.useMemo(
    () => ({
      athleteId,
      athleteName,
      periodizationId,
      microcycleId: initialMicrocycleId,
      currentPhase,
    }),
    [athleteId, athleteName, periodizationId, initialMicrocycleId, currentPhase],
  );

  const getExtraBody = React.useCallback(
    () => ({ planningContext: context }),
    [context],
  );

  const quickActions = React.useMemo(
    () => [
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
    ],
    [athleteName],
  );

  return (
    <div className="flex h-full flex-col border-l bg-card/30">
      {/* Cabecera */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b px-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 shrink-0 text-primary" />
          <span className="shrink-0">Copiloto</span>
          <Badge variant="secondary" className="truncate font-normal">
            {athleteName}
            {currentPhase ? ` · ${currentPhase}` : ""}
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          onClick={onCollapse}
          aria-label="Ocultar copiloto"
        >
          <PanelRightClose className="size-4" />
        </Button>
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

      {/* Chat */}
      <div className="flex min-h-0 flex-1 flex-col">
        <ChatThread
          conversationId={conversationId}
          initialMessages={initialMessages}
          getExtraBody={getExtraBody}
          onApiReady={(api) => { apiRef.current = api; }}
        />
      </div>
    </div>
  );
}
```

---

## Modificaciones en app/(app)/periodization/[id]/page.tsx

### Imports a añadir

```typescript
import { getOrCreatePlanningConversation } from "@/lib/ai/planning-conversation";
import { PlanningCopilotPanel } from "@/components/periodization/planning-copilot-panel";
```

### Cálculo del microciclo activo (añadir después de línea ~90 del page.tsx)

```typescript
// Microciclo activo = semana actual o la más próxima al futuro
const allMicrocycles = periodization.mesocycles.flatMap((m) => m.microcycles);
const activeMicrocycle =
  allMicrocycles.find((mc) => mc.week_start <= today && mc.week_end >= today) ??
  allMicrocycles
    .filter((mc) => mc.week_start >= today)
    .sort((a, b) => a.week_start.localeCompare(b.week_start))[0];
```

### Llamada a getOrCreatePlanningConversation (añadir al Promise.all o después)

```typescript
// Añadir en el bloque de fetches paralelos (mismo Promise.all existente o fetch separado)
const { conversationId: copilotConversationId, initialMessages: copilotMessages } =
  await getOrCreatePlanningConversation(id);
```

### Render (añadir columna derecha alrededor del contenido existente)

```typescript
// Wrapper: grid de dos columnas; la derecha es el panel del copiloto (colapsable)
// El contenido existente va en la columna izquierda sin cambios.
// Estado de colapso manejado con un Client Component wrapper liviano (PlanningPageShell).
```

Se introduce un Client Component mínimo `PlanningPageShell` para manejar el estado `copilotOpen` sin convertir el Server Component en cliente:

```typescript
// components/periodization/planning-page-shell.tsx
"use client";
export function PlanningPageShell({ copilotPanel, children }) {
  const [open, setOpen] = React.useState(true);
  return (
    <div className={`grid h-full ${open ? "grid-cols-[1fr_340px]" : "grid-cols-1"}`}>
      <div className="min-h-0 overflow-y-auto">{children}</div>
      {open && React.cloneElement(copilotPanel, { onCollapse: () => setOpen(false) })}
      {!open && (
        <Button onClick={() => setOpen(true)} className="fixed right-4 top-20">
          <Sparkles /> Copiloto
        </Button>
      )}
    </div>
  );
}
```

---

## Migración de BD

**No se requiere migración.** La tabla `ai_conversations` ya tiene:
- `id uuid PK`
- `user_id uuid FK → auth.users`
- `title text` — usado para distinguir conversaciones (patrón establecido)
- RLS: `user_id = auth.uid()`

La nueva conversación de planificación usa `title = "Copiloto · {periodizationId}"`. El índice existente `ai_conversations_user_idx ON (user_id, updated_at desc)` cubre la query de lookup (`eq user_id + eq title`). Suficiente para la carga esperada.

---

## Tools de planificación disponibles (selectTools("planning"))

Las tools ya filtradas al set `"planning"` en `lib/ai/tools.ts` que el agente usará son:

| Tool | Descripción | Usa microcycleId |
|---|---|---|
| `get_active_methodology` | Fetch metodología del atleta | No (usa athleteId) |
| `list_my_athletes` | Lista atletas del coach | No |
| `get_athlete_profile` | Perfil del atleta | No |
| `get_active_periodization` | Periodización activa | No |
| `summarize_microcycle` | Resumen de la semana | Sí |
| `propose_assignment` | Propone una asignación | Sí |
| `propose_session` | Propone una sesión completa | Sí |
| `propose_microcycle_plan` | Propone el plan de la semana | Sí |
| `list_recent_assignments` | Historial reciente | No |
| `get_mesocycle_targets` | Targets de la fase | No |
| `explain_workout` | Explica un workout | No |
| `search_workouts` | Busca en catálogo | No |
| `cancel_proposals_in_batch` | Cancela propuestas | No |

El campo `microcycleId` del `planningContext` es inyectado por `buildPlanningContextSection` en el system prompt, por lo que el agente lo usa sin tener que pedirlo al usuario.

---

## Observabilidad y logging

- Los mensajes se persisten en `ai_messages` (existente) — trazabilidad completa.
- `logEvent` existente en `/api/chat` registra tokens in/out sin PII.
- No se añaden logs nuevos.

---

## Decisión: PlanningCopilotPanel vs voice drawer — convivencia

| Aspecto | PlanningCopilotPanel (NUEVO) | PeriodizationVoiceDrawer (existente) |
|---|---|---|
| Tipo de interacción | Chat de texto con historial | Voz dictado rápido |
| Conversación | `"Copiloto · {periodizationId}"` | `"Periodización · {athleteName}"` |
| Context al agente | `planningContext` (campo estructurado en body) | Texto embebido en mensaje |
| Tool filtering | `selectTools("planning")` | Sin filtro explícito (default) |
| Persistencia visible | Sí (scroll de historial en panel) | No (sheet se cierra tras confirmar) |
| Mounted desde | Server Component `page.tsx` + `PlanningPageShell` | `PeriodizationVoiceFab` en page.tsx |

Las dos conversaciones son independientes. Si el coach usa ambas, tienen historial separado. No se unifican en V1 para no romper el UX del FAB de voz.

---

## Limitaciones conocidas

1. `microcycleId` en el contexto es fijo al momento de carga de la página. Si el coach scrollea a otra semana en el timeline, el copiloto sigue viendo el microciclo activo inicial. En V2 se puede añadir un selector de microciclo en el panel.
2. El ancho fijo de 340px de la columna del copiloto puede ser insuficiente en pantallas < 1280px. En V2 se reemplaza por `react-resizable-panels`.
3. En móvil, el panel del copiloto debería mostrarse como Sheet en lugar de columna. No cubierto en V1 — la página de periodización no está optimizada para móvil actualmente.
