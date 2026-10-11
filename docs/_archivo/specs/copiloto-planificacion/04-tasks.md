# Spec — Copiloto de planificación — Task breakdown

## Task A — lib/ai/planning-conversation.ts

**ID**: A
**Owner**: agent-1 (sonnet)
**Dependencias**: ninguna
**Estimación**: 20 min
**Paralelizable con**: B

### Archivos a crear/tocar

- `lib/ai/planning-conversation.ts` — crear (nuevo)

### Responsabilidades

Implementación completa de `getOrCreatePlanningConversation(periodizationId: string)` según el diseño de `03-design.md §lib/ai/planning-conversation.ts`.

Clonar patrón de `lib/ai/library-conversation.ts` (líneas 1-69), adaptando:
- `LIBRARY_COPILOT_TITLE` → `PLANNING_COPILOT_TITLE_PREFIX = "Copiloto · "`
- `title` es dinámico: `"Copiloto · {periodizationId}"`
- La función acepta `periodizationId: string` como parámetro

### Firma

```typescript
export const PLANNING_COPILOT_TITLE_PREFIX: string;

export interface PlanningConversation {
  conversationId: string;
  initialMessages: ChatStoredMessage[];
}

export async function getOrCreatePlanningConversation(
  periodizationId: string,
): Promise<PlanningConversation>
```

### Acceptance criteria

1. `getOrCreatePlanningConversation("uuid-1")` crea una entrada en `ai_conversations` con `title = "Copiloto · uuid-1"` si no existe.
2. Segunda llamada con el mismo `periodizationId` devuelve el mismo `conversationId` (no duplica filas).
3. Periodizaciones distintas (`"uuid-1"` vs `"uuid-2"`) generan conversaciones distintas.
4. `initialMessages` contiene todos los mensajes previos ordenados por `created_at asc`.
5. Si el insert falla, lanza `Error` con mensaje descriptivo (no swallow silencioso).
6. `pnpm tsc --noEmit` sin errores.

### Tests requeridos

- `lib/ai/planning-conversation.test.ts` — crear
  - Caso: primera llamada para periodizationId → insert + devuelve conversationId + initialMessages vacío.
  - Caso: segunda llamada → no duplica, devuelve mismo conversationId.
  - Caso: dos periodizationIds distintos → dos conversationIds distintos.
  - Caso: mensajes previos existen → initialMessages los incluye ordenados.
  - Caso: insert falla → lanza Error.

---

## Task B — components/periodization/planning-copilot-panel.tsx

**ID**: B
**Owner**: agent-2 (sonnet)
**Dependencias**: ninguna (solo tipado de `lib/ai/planning-context.ts` que ya existe)
**Estimación**: 30 min
**Paralelizable con**: A

### Archivos a crear/tocar

- `components/periodization/planning-copilot-panel.tsx` — crear (nuevo)

### Responsabilidades

Implementar `PlanningCopilotPanel` según el diseño de `03-design.md §components/periodization/planning-copilot-panel.tsx`.

Referencias directas a clonar:
- `components/library/library-copilot-panel.tsx` — estructura de cabecera, quick actions, layout.
- `components/chat/chat-thread.tsx` — interfaz `ChatThreadApi` y prop `getExtraBody`.

El componente:
1. Recibe `athleteId`, `athleteName`, `periodizationId`, `initialMicrocycleId`, `currentPhase` como props fijas del Server Component.
2. Construye `context: PlanningChatContext` con `useMemo` (deps = props fijas → memoizado una vez).
3. `getExtraBody = useCallback(() => ({ planningContext: context }), [context])`.
4. Renderiza `ChatThread` con las props correctas.
5. Quick actions: "Planifícame esta semana", "Analiza el microciclo", "¿Qué falta esta fase?".
6. Botón de colapso `onCollapse` en cabecera.

### Firma

```typescript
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

export function PlanningCopilotPanel(props: PlanningCopilotPanelProps): React.ReactNode
```

### Acceptance criteria

1. `PlanningCopilotPanel` renderiza sin errores cuando `initialMicrocycleId` y `currentPhase` son `undefined`.
2. El body enviado a `/api/chat` al hacer submit contiene `planningContext: { athleteId, athleteName, periodizationId, microcycleId, currentPhase }`.
3. Las tres quick actions disparan mensajes con `apiRef.current?.send(prompt)`.
4. El botón de colapso llama `onCollapse`.
5. El badge de cabecera muestra `{athleteName}` y la fase si está disponible.
6. `pnpm tsc --noEmit` sin errores.

### Tests requeridos

- Snapshot/render test en `components/periodization/planning-copilot-panel.test.tsx` — crear
  - Caso: render con props mínimas → no lanza excepciones.
  - Caso: `getExtraBody()` devuelve `{ planningContext: { athleteId: "...", ... } }`.
  - Caso: click en quick action → `apiRef.current.send` llamado con el prompt correcto.

---

## Task C — components/periodization/planning-page-shell.tsx

**ID**: C
**Owner**: agent-1 (sonnet)
**Dependencias**: B
**Estimación**: 20 min
**Paralelizable con**: ninguna (necesita B para el tipo del copilotPanel)

### Archivos a crear/tocar

- `components/periodization/planning-page-shell.tsx` — crear (nuevo)

### Responsabilidades

Client Component mínimo que gestiona el estado `copilotOpen` y renderiza el grid de dos columnas. Recibe el `copilotPanel` como prop ReactNode (técnica de Server/Client boundary sin prop drilling).

```typescript
"use client";

interface PlanningPageShellProps {
  copilotPanel: React.ReactNode;
  children: React.ReactNode;
}

export function PlanningPageShell({ copilotPanel, children }: PlanningPageShellProps)
```

Comportamiento:
- `useState(true)` para `copilotOpen`.
- `open=true`: grid `grid-cols-[1fr_340px]`; muestra ambas columnas.
- `open=false`: grid `grid-cols-1`; botón flotante `Sparkles` en esquina superior derecha para reabrir.
- El `copilotPanel` recibe `onCollapse` via `React.cloneElement` o mediante un Context.

**Alternativa a cloneElement** (más limpia): pasar `onCollapse` desde el Server Component como prop al `PlanningCopilotPanel` directamente, y usar `PlanningPageShell` solo para el toggle de visibilidad.

Usar la alternativa: `PlanningPageShell` recibe `copilotOpen` y `onToggle` como lógica interna, y el `copilotPanel` ya tiene `onCollapse` correctamente wired al montar desde el Server Component. Ver `03-design.md` para el patrón exacto.

### Acceptance criteria

1. Con `copilotOpen=true`, el panel derecho ocupa ~340px y el contenido principal el resto.
2. Click en "Ocultar copiloto" dentro del panel → colapsa el panel, muestra botón de reapertura.
3. Click en el botón flotante de reapertura → vuelve al layout de dos columnas.
4. En pantallas < 1024px, el panel no se muestra (o se muestra como Sheet). Decisión: ocultar en `<lg` con `hidden lg:block`.
5. `pnpm tsc --noEmit` sin errores.

---

## Task D — Integración en app/(app)/periodization/[id]/page.tsx

**ID**: D
**Owner**: agent-3 (sonnet)
**Dependencias**: A, B, C
**Estimación**: 30 min
**Paralelizable con**: ninguna (integración)

### Archivos a crear/tocar

- `app/(app)/periodization/[id]/page.tsx` — modificar (existente)

### Responsabilidades

1. Añadir import de `getOrCreatePlanningConversation`.
2. Añadir import de `PlanningCopilotPanel` y `PlanningPageShell`.
3. Calcular `activeMicrocycle` (microciclo activo) — lógica descrita en `02-spec.md §Construcción del planningContext`.
4. Llamar `getOrCreatePlanningConversation(id)` para obtener `{ conversationId, initialMessages }`. Este fetch puede ir en paralelo con los otros fetches en el `Promise.all` existente (líneas 117-151).
5. Envolver el contenido existente en `PlanningPageShell` con `PlanningCopilotPanel` como `copilotPanel`.

**IMPORTANTE — no romper el contenido existente:**
- Todo el JSX actual de la página va dentro de `PlanningPageShell`'s `children`.
- `PeriodizationVoiceFab` se mantiene en su posición actual (dentro de children).
- No cambiar ningún Server Action existente.

### Acceptance criteria

1. La página `/periodization/[id]` carga sin errores (TypeScript y runtime).
2. El panel del copiloto aparece a la derecha con el historial de la conversación de esa periodización.
3. El contenido existente (timeline, sugerencias de coaching, etc.) ocupa la columna izquierda sin cambios visuales.
4. `PeriodizationVoiceFab` sigue funcionando (su `getOrCreateScratchConversation` usa un título distinto — sin colisión).
5. `pnpm tsc --noEmit` sin errores tras los cambios.
6. El botón de colapso del copiloto funciona correctamente (panel desaparece, botón de reapertura aparece).

### Tests requeridos

No se requieren tests unitarios para el Server Component de página — la acceptance criteria 1-6 se verifica manualmente o con tests E2E.

---

## Sección: Paralelismo

```
Tiempo →  [T+0]    [T+20m]  [T+40m]  [T+70m]
──────────────────────────────────────────────
Task A:   █████
Task B:   █████████
Task C:          ████
Task D:                   ████████████
```

- **Sprint 1** (~30 min, paralelo): A (planning-conversation.ts) + B (planning-copilot-panel.tsx) — sin dependencias entre sí.
- **Sprint 2** (~20 min, secuencial): C (planning-page-shell.tsx) — necesita B para el tipo.
- **Sprint 3** (~30 min, secuencial): D (integración en page.tsx) — necesita A + B + C.

**Total wall-clock con 2 agentes**: ~70 min.

**Ruta crítica**: B → C → D.

---

## Checklist de integración (previo a merge)

- [ ] `pnpm tsc --noEmit` sin errores
- [ ] `pnpm vitest run lib/ai/planning-conversation` — todos los tests pasan
- [ ] Navegar a `/periodization/[id]` → panel copiloto visible a la derecha
- [ ] Enviar "Planifícame esta semana" → body del POST a `/api/chat` contiene `planningContext` con los 5 campos
- [ ] El agente responde usando tools de planificación (`summarize_microcycle`, `get_active_methodology`)
- [ ] Recargar la página → historial de conversación se recupera
- [ ] Dos periodizaciones distintas → dos conversaciones independientes en `ai_conversations`
- [ ] `PeriodizationVoiceFab` abre el Sheet de voz sin errores (no afectado)
- [ ] Panel colapsa y se reabre correctamente
- [ ] En pantallas `< lg`, el panel del copiloto está oculto (no rompe el layout móvil)
