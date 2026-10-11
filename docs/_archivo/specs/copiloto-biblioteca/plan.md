# Plan de implementación — Copiloto de biblioteca (chat + voz en vista dividida)

> [!IMPORTANT]
> **DOCUMENTO HISTÓRICO. Aviso puesto el 2026-08-24 — y hasta hoy no lo llevaba**, aunque
> [`../../biblioteca/README.md`](../../../biblioteca/README.md) lo diera por avisado desde agosto.
> Esa fila del censo era falsa; queda corregida en los dos sitios.
>
> **El copiloto de biblioteca está construido**, y no como aquí se dibujó. Lo que ya no vale:
>
> - Su lista «lo que NO existe y hay que añadir» describe cosas que existen: el hilo, las
>   sugerencias proactivas (su Fase 5), la ficha de la celda y el «de qué va esto» viven en
>   `app/(app)/library/copilot-*-actions.ts`.
> - «❌ ROTO: `proposeMicrocyclePlan` usa columnas inexistentes» — **arreglado**: hoy lee los
>   eventos objetivo del atleta.
> - «Estado: **Zustand**» — esa elección **no se tomó**: `zustand` no está ni en
>   `package.json`. Se resolvió con acciones de servidor.
> - «coordinar con el refacto de familia-propagación en curso» — aquel refacto se cerró.
>
> Se conserva por el porqué: es donde se argumentó la vista dividida.
> Relacionado: `docs/specs/familia-propagacion-niveles/` (refacto biblioteca), memoria `project_dictado_voz_biblioteca`.

## 1. Objetivo

Que el entrenador trabaje en la biblioteca con un **copiloto en vista dividida**:

- **Izquierda:** la interfaz de biblioteca/catálogo actual.
- **Derecha:** un panel de chat (texto **y** voz) donde el copiloto sugiere, crea y edita contenido,
  y puede **operar la interfaz** (abrir una coordenada del catálogo, prefijar un formulario, resaltar lo que cambió).

Toda escritura pasa por **previsualización + confirmación** antes de tocar la DB. El stack es el existente:
Whisper (vía AI Gateway) + gpt-5 + AI SDK v6 (`streamText` con tools). Visión "tipo MCP": un **toolkit único**
(read + write) que el modelo invoca, y que más adelante puede envolverse como servidor MCP real.

## 2. Lo que YA existe (reuso, no se reconstruye)

| Pieza | Ubicación | Estado |
|---|---|---|
| Chat con streaming + tool-calling | `app/api/chat/route.ts` (`streamText`, `stepCountIs(8)`) | ✅ |
| UI de chat | `components/chat/chat-thread.tsx`, `chat-message.tsx`, `chat-composer.tsx`, `chat-sidebar.tsx` | ✅ |
| Cards de propuesta | `components/chat/proposal-card.tsx`, `proposal-batch-card.tsx` | ✅ |
| Persistencia conversación | tablas `ai_conversations`, `ai_messages` (con `tool_calls`) | ✅ |
| Toolkit de lectura | `lib/ai/tools.ts` (`search_workouts`, `list_my_athletes`, `summarize_microcycle`, …) | ✅ (ver §6) |
| Voz completa | `components/voice/use-voice-recorder.ts`, `dictation-overlay.tsx`, `/api/voice/transcribe`, `ai_voice_transcripts` | ✅ |
| AI SDK | `ai@6`, `@ai-sdk/openai@3`, AI Gateway | ✅ |
| UI kit | shadcn (Sheet, Dialog, Tabs, …) | ✅ |

**Lo que NO existe y hay que añadir:**

1. Layout de **vista dividida redimensionable** (no hay `resizable` ni `react-resizable-panels`).
2. **Tools de escritura** sobre el modelo nuevo familia/propagación (la pieza central).
3. **Puente de estado cliente** para que el chat opere la interfaz y se sincronice tras escrituras (no hay store global; hoy todo es `useState` local).
4. **Sugerencias proactivas** según lo que el coach está viendo.
5. Fix del tool roto `proposeMicrocyclePlan` (prerequisito, ver §6).

## 3. Arquitectura

```
┌──────────────────────────────┬───────────────────────────────┐
│  PANEL IZQUIERDO (biblioteca) │  PANEL DERECHO (copiloto)      │
│  catalog-sheet / library      │  ChatThread (reuso)            │
│   ▲ resalta / abre coord      │   + voz (use-voice-recorder)   │
│   │                           │   + sugerencias contextuales   │
│   │  CopilotBridge (Zustand)  │                                │
│   └───────────────◄───────────┤  tool result → UI intent       │
│        router.refresh()       │                                │
└──────────────────────────────┴───────────────────────────────┘
                 │                          │
                 ▼                          ▼
        Server Actions            /api/chat (streamText + toolkit)
        (createPiece, …)                    │
                 └───────────┬──────────────┘
                             ▼
              LIBRARY TOOLKIT (núcleo, §5)
   read: search/get …   write: create_block→propagateFamily, edit_ladder,
   set_scaling_rule, lock/unlock, create_session …  (Zod + scope owner)
                             │
                             ▼
              Helpers nuevos del refacto (NO SQL crudo)
   createPiece · resolveOrCreateFamily · propagateFamily ·
   setCatalogLadder · defaultScalingRule
                             │
                             ▼
                        Supabase (RLS)
```

Principio rector: **las write-tools nunca tocan la DB directo**. Entran por los helpers del refacto, así heredan
propagación viva, overrides (`level_locked`/`peldano_locked`) e invariante "10 niveles siempre".

## 4. Fases

### Fase 0 — Prerrequisitos (independiente del refacto)
- **0.1** Fix `proposeMicrocyclePlan`: `lib/ai/tools.ts:1171` pide `periodizations.target_event`/`event_type` (inexistentes). Migrar a `athlete_goal_events` (ver §6). Verificar contra DB.
- **0.2** Decidir patrón de confirmación: reusar `ai_workout_proposals` (ya existe, encaja) **o** un "preview" efímero en el stream sin persistir hasta confirmar. *Recomendado:* preview efímero para crear/editar biblioteca (no es una asignación); `ai_workout_proposals` se queda para asignaciones a microciclo.
- **Aceptación:** `proposeMicrocyclePlan` no da 400; documento de decisión de confirmación.

### Fase 1 — Toolkit de escritura (núcleo "MCP")  ⟵ pieza central
Crear `lib/ai/library-toolkit/` con tools nuevas, cada una: `inputSchema` Zod, `scope` por `owner_user_id`, modo `preview`/`commit`, y salida estructurada para renderizar card.
- **1.1** `create_block` — crea N10 vía `createPiece` → dispara `propagateFamily`. Devuelve familia + niveles materializados.
- **1.2** `edit_ladder` — edita peldaños de una coordenada vía `setCatalogLadder` (si N10 → propaga; si N1–N9 → marca override).
- **1.3** `set_scaling_rule` — escribe `workout_families.scaling_rule` (NO `block.progression_rules`).
- **1.4** `lock_level` / `unlock_level` / `lock_peldano` — overrides (`markBlockLevelLocked`, `unlockBlockLevel`, `markPeldanoLocked`).
- **1.5** `create_session` / `add_segment` — vía `createSession` + `sessionSegmentInputSchema` (regla XOR workout_id vs custom_description).
- **1.6** Re-exportar tools de lectura existentes desde el toolkit (superficie única).
- **Diseño para MCP:** la lógica vive en funciones puras `*Core(supabase, userId, input)`; las tools AI SDK son envoltorios finos. Mismo core → futuro servidor MCP.
- **Aceptación:** harness/tests por tool (preview no escribe; commit escribe y propaga; respeta locks). Sin SQL crudo.

Ejemplo de forma (ilustrativo):
```ts
export const createBlock = tool({
  description: "Crea un bloque canónico (N10) y propaga N1–N9 en la familia.",
  inputSchema: z.object({
    discipline_code: z.enum(["natacion","ciclismo","carrera"]),
    name: z.string(),
    structure_text: z.string(),         // se parsea con lib/workouts/parser.ts
    mode: z.enum(["preview","commit"]).default("preview"),
  }),
  execute: async (input) => createBlockCore(supabase, userId, input),
});
```

### Fase 2 — Backend de chat con contexto de biblioteca
- **2.1** Reusar `app/api/chat/route.ts` o variante `/api/chat/library`: mismo `streamText`, `tools: libraryToolkit`, `system` con contexto (disciplina activa, coordenada seleccionada, familia abierta).
- **2.2** Inyectar contexto de UI en cada turno (qué está mirando el coach) como mensaje de sistema/estado.
- **Aceptación:** el modelo llama tools de escritura en modo preview y devuelve cards.

### Fase 3 — Vista dividida
- **3.1** Añadir `react-resizable-panels` (o `components/ui/resizable.tsx` de shadcn). Layout: biblioteca | copiloto, colapsable, ancho persistido (localStorage).
- **3.2** Montar `ChatThread` (reuso) en el panel derecho, scope conversación "library".
- **3.3** Botón de voz push-to-talk en el composer (reusar `use-voice-recorder` + `dictation-overlay`).
- **Aceptación:** coach abre/cierra/redimensiona; chat y voz funcionan en el panel.

### Fase 4 — Puente: el copiloto opera la interfaz + sincronización viva
- **4.1** Introducir un store cliente ligero (Zustand) `CopilotBridge`: intents de UI (`openCoord`, `highlightCell`, `prefillForm`, `refreshLibrary`).
- **4.2** Al renderizar un tool-result en el chat, emitir el intent correspondiente; la biblioteca se suscribe y reacciona (abre coord, resalta lo cambiado).
- **4.3** Tras `commit`, `router.refresh()` / `revalidatePath` del panel izquierdo + resaltado optimista de lo creado/editado.
- **Aceptación:** "crea un bloque Z4 de natación" → preview card → confirmar → aparece en el catálogo y se resalta, sin recargar la página.

### Fase 5 — Sugerencias proactivas
- **5.1** Generar sugerencias según el contexto visible: familias incompletas, bloques `structure_status="unparsed"`, niveles sin override donde tendría sentido, huecos de cobertura por zona.
- **5.2** UI: tira de "sugerencias" sobre el composer o semillas de chat ("¿estructuro este bloque?", "¿completo los peldaños de N3?").
- **Aceptación:** al abrir una familia con un bloque sin parsear, aparece una sugerencia accionable que dispara la tool correcta.

### Fase 6 — Seguridad, pulido y eval
- **6.1** Gating de confirmación en TODA escritura; audit de transcripciones (`ai_voice_transcripts`).
- **6.2** Manejo de permisos de micro/errores, estados de carga, latencia.
- **6.3** Eval del toolkit (frases de dictado típicas → estructura esperada), reusando el harness existente.

## 5. Decisiones técnicas
- **Resizable:** `react-resizable-panels` (lo que usa shadcn `resizable`). Ligero, accesible.
- **Estado/puente:** Zustand (no existe store hoy; es el patrón más simple para el bus chat↔interfaz). Alternativa: Context, pero Zustand evita re-renders amplios.
- **Confirmación:** preview efímero en el stream para crear/editar biblioteca; `ai_workout_proposals` para asignaciones.
- **Núcleo compartido:** funciones `*Core` puras → reuso en AI SDK tools **y** futuro servidor MCP.

## 6. Estado de las tools actuales vs modelo nuevo (auditoría)
- ✅ OK: `search_workouts`, `list_my_athletes`, `get_athlete_profile`, `get_active_periodization`, `summarize_microcycle`, `getMesocycleTargets`, `propose_assignment`, `propose_session`, `list_recent_assignments`, `explainWorkout`, `getActiveMethodology`, `cancelProposalsInBatch`.
- ❌ ROTO: `proposeMicrocyclePlan` (`lib/ai/tools.ts:1171`, `1196-1198`, `1352-1354`) — usa `periodizations.target_event`/`event_type` inexistentes. Eventos viven en `athlete_goal_events(event_date, name, priority, sport, distance)` con FK `periodization_id`. → Fix en Fase 0.
- **Regla escritura:** la regla de escalado es `workout_families.scaling_rule`; `workout_blocks.progression_rules` está **deprecado como fuente**. Crear = crear SOLO N10 → `propagateFamily`.

## 7. Riesgos y coordinación
- **Refacto mid-flight:** F2 (motor `propagateFamily`)/F3 (wiring)/F4 (UI) del refacto familia-propagación están en curso. **Las Fases 1 y 4 dependen de helpers que aún cambian.** → Empezar por Fase 0 + Fase 3 (independientes), y arrancar Fase 1 solo cuando `propagateFamily`/`setCatalogLadder` estén estables. Coordinar con el agente del refacto.
- **Ruido/jerga en voz:** panel de confirmación obligatorio mitiga errores de transcripción (precisión real 90–95%).
- **Escritura por IA:** todo en preview→commit; scope `owner_user_id`; RLS.

## 8. Secuencia recomendada
1. Fase 0 (fix + decisión confirmación) — ya, independiente.
2. Fase 3 (vista dividida + montar chat/voz existentes) — ya, independiente; valor visible rápido.
3. Fase 1 (toolkit escritura) — cuando el refacto estabilice helpers.
4. Fase 2 (chat con contexto) + Fase 4 (puente UI).
5. Fase 5 (sugerencias) + Fase 6 (seguridad/eval).
```
```
