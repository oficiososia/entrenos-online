# Spec — Copiloto de planificación — Contratos y esquemas

## Ruta API consumida

`POST /api/chat` — ruta existente, sin cambios. Ya maneja `planningContext` (ver `app/api/chat/route.ts`).

**Auth**: cookie de sesión Supabase (RLS). No se expone ninguna ruta nueva.

**Rate limit**: heredado del existente en `/api/chat`.

---

## Tipo: PlanningChatContext

Definido en `lib/ai/planning-context.ts` (ya existe — NO crear):

```typescript
export interface PlanningChatContext {
  athleteId?: string;        // UUID del atleta
  athleteName?: string;      // Nombre legible (evita tool call adicional)
  periodizationId?: string;  // UUID de la periodización
  microcycleId?: string;     // UUID del microciclo activo
  currentPhase?: string;     // "base" | "especifico" | "pico" | "taper" | "transicion" | "mantenimiento"
}
```

---

## Request schema — POST /api/chat con contexto de planificación

```typescript
// Subconjunto relevante del body que envía PlanningCopilotPanel
interface PlanningChatRequest {
  conversationId: string;                // UUID obtenido de getOrCreatePlanningConversation()
  messages: UIMessage[];                 // historial del chat thread (AI SDK format)
  planningContext: PlanningChatContext;  // SIEMPRE presente cuando viene del panel de planificación
  // libraryContext: ausente (discriminante que activa el agente de planificación)
}
```

**Validaciones de input:**

1. `conversationId` debe ser UUID válido y pertenecer al `user_id` autenticado (RLS lo garantiza en la query de verificación del route handler).
2. `planningContext` debe ser un objeto no nulo (el type guard `isPlanningChatContext` en `lib/ai/planning-context.ts:20` acepta cualquier objeto — validación defensiva).
3. Si `planningContext.athleteId` está presente, el route handler intenta pre-cargar la metodología vía `fetchMethodologyAiContextByPeriodizationId(periodizationId)` (líneas 220-242 del route). Si falla, continúa sin metodología (no es un error fatal).
4. `messages` debe contener al menos un mensaje con `role: "user"`.

---

## Response schema — streaming SSE

Sin cambios respecto al patrón actual. El panel reutiliza `ChatThread` que ya parsea SSE via `readSseChunks()`. El formato de eventos es:

```
data: {"type":"text-delta","delta":"..."}
data: {"type":"tool-call","toolCallId":"...","toolName":"...","args":{...}}
data: {"type":"tool-result","toolCallId":"...","result":{...}}
data: {"type":"finish","usage":{"promptTokens":N,"completionTokens":M}}
```

---

## Función nueva: getOrCreatePlanningConversation

**Archivo a crear**: `lib/ai/planning-conversation.ts`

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

/**
 * Devuelve la conversación del copiloto de planificación para la periodización
 * indicada, creándola si no existe. Scope: (user_id, title) donde
 * title = "Copiloto · {periodizationId}".
 *
 * No requiere migración de esquema — reutiliza el campo `title` de
 * ai_conversations, mismo patrón que getOrCreateLibraryConversation.
 */
export async function getOrCreatePlanningConversation(
  periodizationId: string,
): Promise<PlanningConversation>
```

**Comportamiento**:
1. Llama `requireUser()` para obtener el user autenticado.
2. Busca en `ai_conversations` por `(user_id, title = "Copiloto · {periodizationId}")`.
3. Si no existe, inserta con ese título.
4. Carga todos los mensajes de esa conversación ordenados por `created_at asc`.
5. Devuelve `{ conversationId, initialMessages }`.

**Tabla consultada**: `ai_conversations` — sin cambios de esquema.

---

## Componente nuevo: PlanningCopilotPanel

**Archivo a crear**: `components/periodization/planning-copilot-panel.tsx`

```typescript
"use client";

interface PlanningCopilotPanelProps {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
  /** Datos fijos de la periodización — vienen del Server Component padre. */
  athleteId: string;
  athleteName: string;
  periodizationId: string;
  /** Microciclo activo al momento de cargar la página. */
  initialMicrocycleId?: string;
  /** Fase del mesociclo activo (p.ej. "base"). */
  currentPhase?: string;
  onCollapse: () => void;
}

export function PlanningCopilotPanel(props: PlanningCopilotPanelProps): React.ReactNode
```

**Contrato de comportamiento**:
- Construye `planningContext: PlanningChatContext` a partir de las props (datos fijos) combinados con estado cliente para `microcycleId` si el usuario navega entre semanas (ver §Construcción del contexto).
- Llama `getExtraBody = () => ({ planningContext: context })` — memo de `context` para evitar re-renders innecesarios.
- Renderiza `ChatThread` con `conversationId`, `initialMessages`, y `getExtraBody`.
- Incluye acciones rápidas (quick actions) predefinidas: "Planifícame esta semana", "Analiza el microciclo", "¿Qué falta en esta fase?".
- Botón de colapso `onCollapse` en la cabecera (igual que `LibraryCopilotPanel`).

---

## Construcción del planningContext — fuentes de datos

| Campo | Fuente | Dónde vive |
|---|---|---|
| `athleteId` | `periodization.athlete.id` | Server Component `page.tsx:58` (fetchPeriodizationById) |
| `athleteName` | `${periodization.athlete.first_name} ${periodization.athlete.last_name}` | Server Component `page.tsx:58` |
| `periodizationId` | `params.id` | Route params `page.tsx:56` |
| `microcycleId` | Microciclo cuyo rango de fechas incluye `todayIso()` | Calculado server-side en `page.tsx` — pasar como `initialMicrocycleId` |
| `currentPhase` | `getCurrentPhase(periodization)?.phase_code` | Importado en `page.tsx:16` — ya calculado |

**Lógica de microciclo activo** (a calcular en `page.tsx` antes de pasar como prop):
```typescript
// Microciclo activo = primero cuyo week_start <= today y week_end >= today
// Si ninguno, usar el más cercano al futuro
const activeMicrocycle = periodization.mesocycles
  .flatMap(m => m.microcycles)
  .find(mc => mc.week_start <= today && mc.week_end >= today)
  ?? periodization.mesocycles
      .flatMap(m => m.microcycles)
      .sort((a, b) => a.week_start.localeCompare(b.week_start))
      .find(mc => mc.week_start >= today);
```

---

## Modificación del layout de la página

**Archivo a modificar**: `app/(app)/periodization/[id]/page.tsx`

El Server Component debe:
1. Llamar `await getOrCreatePlanningConversation(periodizationId)` para obtener `{ conversationId, initialMessages }`.
2. Calcular `activeMicrocycleId` y `currentPhase` (ya calculado — `getCurrentPhase`).
3. Renderizar `PlanningCopilotPanel` con todas las props, dentro de un contenedor colapsable.

**No existe `app/(app)/periodization/[id]/layout.tsx`** — el montaje ocurre directamente en `page.tsx`, a diferencia de biblioteca donde el Server Component es `layout.tsx`. Este es un trade-off aceptable: la página de periodización ya es un Server Component async y puede llamar `getOrCreatePlanningConversation` directamente.

---

## Tabla de errores

| Código HTTP | Condición | Respuesta |
|---|---|---|
| 401 | Sin sesión autenticada | `{ error: "No autenticado" }` |
| 404 | `conversationId` no pertenece al usuario | `{ error: "Conversación no encontrada." }` |
| 400 | Body inválido o `messages` vacío | `{ error: "..." }` |
| 500 | Error en insert de `ai_messages` | `{ error: "..." }` |

Todos los errores son manejados por el route handler existente en `app/api/chat/route.ts` — sin cambios.

---

## Criterios de aceptación verificables

1. Al navegar a `/periodization/[id]`, el panel de copiloto se renderiza a la derecha con el historial de conversación del atleta asociado a esa periodización.
2. Al enviar un mensaje, el body del POST a `/api/chat` contiene `planningContext` con `athleteId`, `periodizationId`, y `microcycleId` del microciclo activo.
3. El agente llama `get_active_methodology` y/o `propose_microcycle_plan` usando el `microcycleId` del contexto (no lo solicita al usuario).
4. Al recargar `/periodization/[id]`, el historial de la conversación se recupera sin pérdidas.
5. El FAB de voz (`PeriodizationVoiceFab`) sigue funcionando independientemente — sus mensajes van a la conversación `"Periodización · {athleteName}"`, no a la del copiloto.
6. Si hay dos periodizaciones del mismo atleta, cada una tiene su propia conversación de copiloto (distinguidas por `periodizationId` en el título).
7. Con el panel colapsado (botón toggle), el ancho de la página de planificación vuelve al 100% y el panel desaparece.
8. `pnpm tsc --noEmit` sin errores tras la implementación.
