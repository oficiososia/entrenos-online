# Spec — Copiloto de planificación (panel chat en /periodization/[id])

> Estado: PROPUESTA · Fecha: 2026-06-24

## Problema

El copiloto IA existe en la sección de **biblioteca** (`/library`) como panel dividido persistente y en un FAB de voz en `/periodization/[id]` (`PeriodizationVoiceDrawer`). Los dos canales de interacción tienen arquitecturas divergentes:

| Canal | Ubicación | Conversación | Contexto al agente |
|---|---|---|---|
| Copiloto biblioteca | `components/library/library-copilot-panel.tsx` | Persistente, una por usuario (`LIBRARY_COPILOT_TITLE`) | `libraryContext` en body de `/api/chat` (ephemeral, construido en cliente) |
| FAB de voz | `components/periodization/periodization-voice-drawer.tsx` | Por atleta-nombre (`"Periodización · {name}"`), creada por `getOrCreateScratchConversation` | Contexto embebido en el texto del mensaje vía `buildContextualMessage()` — NO usa el campo `planningContext` del body |

La carencia concreta:

1. **No hay panel de chat de texto persistente en `/periodization/[id]`**. El coach no puede mantener una conversación estructurada con historial mientras planifica.
2. El FAB de voz **incrusta el contexto en texto libre**, lo que impide que el backend (a) pre-cargue la metodología server-side, (b) filtre correctamente el conjunto de tools al set `"planning"` via `selectTools("planning")`, ni (c) use `buildPlanningContextSection` para estructurar el prompt del agente.
3. El backend YA tiene toda la tubería hecha (`planningContext` en `/api/chat`, `buildPlanningAgentPrompt`, `buildPlanningContextSection` en `lib/ai/planning-context.ts`, `lib/ai/planning-agent-prompt.ts`) pero ningún cliente la usa correctamente.
4. El agente de planificación tiene tools potentes (`propose_microcycle_plan`, `propose_assignment`, `get_active_methodology`, `summarize_microcycle`, `get_mesocycle_targets`) que solo son accesibles desde el FAB de voz sin el contexto estructurado.

## Solución propuesta

Añadir un **PlanningCopilotPanel** — componente análogo a `LibraryCopilotPanel` — que se monte en la página de planificación como un panel fijo en la columna derecha. El panel:

- Construye `planningContext` a partir de los datos ya disponibles en el Server Component (`periodization.id`, `periodization.athlete.id`, `athleteName`, `currentPhase`, `microcycleId` activo).
- Persiste la conversación por `(user_id, periodization_id)` con título canónico `"Copiloto · {periodizationId}"`, reutilizando el patrón `getOrCreateLibraryConversation` pero scoped a la periodización.
- Envía `planningContext` como campo estructurado en cada POST a `/api/chat` (sin embedding en texto).
- No requiere migración de esquema: la tabla `ai_conversations(id, user_id, title, created_at, updated_at)` ya permite distinguir conversaciones por título — se usa `title = "Copiloto · {periodizationId}"`.

### Relación con el FAB de voz (PeriodizationVoiceDrawer)

El FAB de voz se **mantiene independiente** con su conversación `"Periodización · {athleteName}"`. Su canal es dictado rápido conversacional, sin historial visible. El nuevo panel es historial de texto persistente con herramientas de planificación completas. Son complementarios, no rivales (ver §Decisión).

### Dependencia declarada: planificador-familias-metodologia

El motor de selección de workouts (family/peldaño-aware, metodología-aware) será invocado por tools como `propose_microcycle_plan` y `propose_assignment`. Este spec NO reimplementa esa lógica; solo garantiza que el copiloto pase `athleteId` y `microcycleId` correctamente para que esas tools funcionen. El motor de selección es una dependencia externa — si no está disponible, las tools devuelven propuestas de fallback del catálogo base.

## Alternativas consideradas

### A — Extender el FAB de voz para que también maneje texto

Descartada. El drawer de voz tiene un UX de "dictado rápido + propuesta de asignaciones" sin historial visible. Convertirlo en chat con texto requeriría rediseñar la UX del Sheet, añadir scroll de historial, y manejar colisión entre grabación de voz y envío de texto. Además, el FAB usa `getOrCreateScratchConversation` con scope por nombre de atleta — no por periodización — lo que daría colisiones si el coach lleva dos periodizaciones del mismo atleta en paralelo.

### B — Panel lateral colapsable como en biblioteca (react-resizable-panels)

Considerada para V1 y descartada en favor de una columna fija de ancho fijo para simplificar la implementación. La página de periodización ya tiene una estructura de columnas complejas; añadir un panel redimensionable requiere refactorizar el layout (grid → ResizablePanelGroup). Se marca como mejora en V2.

### C — Nueva ruta dedicada `/periodization/[id]/chat`

Descartada. Rompe el flujo de "ver plan y preguntar al copiloto sin cambiar de página". El valor del copiloto en planificación es exactamente la coubicación con el calendario.

## Decisión

**Implementar PlanningCopilotPanel como columna derecha fija** (ancho ~340px, colapsable con toggle en la cabecera de la página). La conversación se scopa por `periodization_id` usando el título `"Copiloto · {periodizationId}"` en `ai_conversations`. No se migra el esquema.

El FAB de voz (PeriodizationVoiceDrawer) se mantiene tal como está — voz rápida, su propia conversación. Los dos canales conviven sin tocarse.

Por qué esta decisión:
- **No requiere migración**: el campo `title` ya permite distinguir conversaciones. Añadir una columna `periodization_id` sería más elegante pero no aporta valor hasta que haya una UI de "mis conversaciones" (fuera de scope).
- **Máximo reuso de tubería backend**: el campo `planningContext` del body de `/api/chat` ya funciona — solo falta el cliente que lo rellene correctamente.
- **Bajo riesgo de regresión**: el FAB de voz no se toca. El layout de la página se extiende, no se reemplaza.

## Out of scope

| Feature | Track |
|---|---|
| Panel redimensionable (react-resizable-panels) | V2 |
| Voz integrada en el panel de chat de planificación | V2 (coordinación con voice-drawer) |
| Historial de conversaciones por atleta/periodización | V3 |
| Sugerencias proactivas basadas en el estado del microciclo | V2 |
| Columna `periodization_id` en `ai_conversations` | V3 (cuando haya UI de historial) |
| Migración del FAB de voz para usar `planningContext` estructurado | V2 |
| Soporte multi-atleta en el mismo panel | indefinido |
