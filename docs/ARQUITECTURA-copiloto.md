# Arquitectura del copiloto

> Cómo funciona **hoy** la IA de `entrenos-online`: el copiloto conversacional
> (un hilo, tres agentes, un registro de tools), el RAG citado que lo alimenta,
> y los generadores que se llaman sin chat. Escrito contra el código **a
> 2026-10-11**; la fuente de verdad de cada pieza es el fichero que se cita, no
> este texto.

Documentos relacionados (no duplicar, referenciar):
- **[`biblioteca/`](./biblioteca/) — empieza por aquí si vienes a tocar biblioteca.**
  [`INVENTARIO.md`](./biblioteca/INVENTARIO.md) es el censo **generado** del dominio
  y [`README.md`](./biblioteca/README.md) el porqué de las decisiones.
- [`NUCLEO-PERIODIZACION.md`](./NUCLEO-PERIODIZACION.md) — el vocabulario que los
  agentes tienen que usar sin parafrasear (§4.5 de ese documento).
- [`specs/familia-propagacion-niveles/`](./specs/familia-propagacion-niveles/) — familias N10→N1.
- [`specs/deporte-multideporte/`](./specs/deporte-multideporte/) — multideporte.
- Históricos, ya en `_archivo/`: la visión de producto del catálogo
  ([`biblioteca-entrenamientos-propuesta.md`](./_archivo/biblioteca-entrenamientos-propuesta.md)),
  el rediseño de la Hoja ([`biblioteca-ux-rediseno.md`](./_archivo/biblioteca-ux-rediseno.md),
  [`specs/library-ui-redesign/`](./_archivo/specs/library-ui-redesign/)), el plan
  por fases del copiloto de junio ([`specs/copiloto-biblioteca/plan.md`](./_archivo/specs/copiloto-biblioteca/plan.md))
  y el copiloto de planificación ([`specs/copiloto-planificacion/`](./_archivo/specs/copiloto-planificacion/)).

---

## 1. El recorrido de un turno

```
SUPERFICIE (cliente)                         components/chat/chat-thread.tsx
  /chat/[id]            ChatCopilotThread     (components/chat/chat-copilot-thread.tsx)
  /library/*            LibraryCopilotPanel   (components/library/library-copilot-panel.tsx,
                                               montado por library-workspace.tsx)
  /periodization/[id]   PlanningCopilotPanel  (components/periodization/planning-copilot-panel.tsx)
        │   POST /api/chat  { conversationId, messages, libraryContext? | planningContext?, forcedAgentId? }
        ▼
app/api/chat/route.ts
  1. requireUser + checkRateLimit
  2. ¿agente fijado en la barra del hilo (forcedAgentId)? → se usa tal cual
     si no → routeLibraryAgent (lib/ai/agent-router.ts): heurística léxica
     barata y, solo si el turno es ambiguo, clasificación con el modelo de
     `workout_parse`
  3. prompt del agente (lib/ai/{swim,library,planning}-agent-prompt.ts)
     + contexto de la superficie (library-context.ts / planning-context.ts)
     + metodología del plan (methodology-context.ts)
  4. selectTools(agente) = chatTools filtrado por agentToolNames(agente)
  5. streamText con modelFor("chat"), parado por lib/ai/chat-presupuesto.ts
     (tokens por paso, presupuesto de salida y de tiempo, nº de pasos)
  6. guarda el mensaje en ai_messages (con citations y agent_id) y el coste
     en ai_usage (lib/ai/usage-recorder.ts)
```

Las tools **no escriben el calendario ni el catálogo por su cuenta**: devuelven
propuestas que la UI pinta como tarjetas (`components/chat/*-card.tsx`) y que el
entrenador acepta con una server action (`app/(app)/chat/proposals-actions.ts`,
`app/(app)/periodization/[id]/compose-mesocycle-actions.ts`, las de biblioteca).

## 2. Los tres agentes y sus tools

Registro de identidades en `lib/ai/agent-identity.ts` (`AGENT_META`); conjuntos
de tools en `lib/ai/agent-tools.ts`, compuestos por `agentToolNames` en
`lib/ai/agent-router.ts`. **Fuente única**: la pantalla `/agentes`
(`app/(app)/agentes/page.tsx`) pinta exactamente lo que la ruta del chat
selecciona, y `lib/ai/agent-router.test.ts` cruza los conjuntos contra `chatTools`.

| Agente | Conjuntos | Tools propias |
|---|---|---|
| `planificacion` | PLANNING_ONLY + MODIFICATION + SHARED | metodología activa, atletas, perfil, periodización activa, resumen de microciclo, `propose_assignment` / `propose_session` / `propose_microcycle_plan`, objetivos del mesociclo, ajustes de volumen y carga, `shape_foto_distribution`, `set_period_objective`, `set_inverse`, `compose_mesocycle` |
| `biblioteca` | LIBRARY_ONLY + MODIFICATION + ALTERNATIVE + SHARED | `abrir_escribir_entreno`, `create_library_piece` (solo calentamiento / vuelta), `create_library_session`, `edit_ladder` |
| `natacion` | NATACION + MODIFICATION + ALTERNATIVE + SHARED | `generate_swim_session`, `vary_swim_session`, `generate_swim_block`, `vary_swim_block`, `generate_swim_ladder`, `transform_swim_workout`, `propose_swim_warmups`, `generate_swim_technique_block`, `edit_swim_part` |

Compartidas: MODIFICATION (`explain_workout`, `progress_workout`,
`generate_variation`, `modify_workout`), ALTERNATIVE
(`generate_workout_alternative`, `raise_workout_volume`: alternativas colgadas
de un peldaño concreto del catálogo) y SHARED (`search_workouts`,
`search_knowledge`).

Dónde vive cada tool: `lib/ai/tools.ts` es el registro (`chatTools`) y define
las de planificación y modificación; el resto entra por spread desde
`lib/ai/library-write-tools.ts`, `knowledge-tools.ts`, `swim-tools.ts` y
`alternative-tools.ts`. Añadir una tool = definirla en su familia **y** poner su
nombre en el conjunto de `agent-tools.ts`.

## 3. Multi-hilo

Cada superficie tiene sus hilos. `ai_conversations.surface`
(`chat | library | planning`, migración `20260627120000_ai_conversations_surface.sql`)
permite VARIOS hilos de biblioteca, auto-titulados
(`lib/ai/library-conversation.ts`). Planificación (`lib/ai/planning-conversation.ts`)
tiene UN hilo por periodización, buscado por su título canónico
`Copiloto · {periodizationId}` aunque la fila lleve `surface: "planning"`; su
cabecera explica por qué no se migró. `lib/ai/chat-conversation.ts` sirve `/chat`. Qué agente respondió
cada turno queda en `ai_messages.agent_id` / `agent_name`
(`20260626190000_ai_messages_agent.sql`).

## 4. RAG citado

El copiloto no afirma «sin fuente»: cita el fragmento **verbatim** con enlace
profundo a `/knowledge/{id}#{ancla}`.

| Fichero | Rol |
|---|---|
| `lib/knowledge/chunker.ts` | Troceo: `chunkMarkdown` (editor), `chunkLongDocument` (libros, H1-H3), `chunkNormativeText` (reglamentos, por capítulo/artículo; no descarta artículos cortos) |
| `lib/knowledge/embedder.ts` | Embeddings `text-embedding-3-small` (1536d) |
| `lib/knowledge/ingest.ts` | Ingesta idempotente de documentos largos (txt/md); la llama `app/(app)/knowledge/import-book-dialog.tsx` |
| `lib/knowledge/search.ts` | Búsqueda por similitud (RPC `match_knowledge_chunks`), filtrable por categoría, metodología y deporte |
| `lib/knowledge/citation.ts` · `slug.ts` | La cita verificable (documento + heading + frase + enlace + vigencia) y el ancla estable del heading |
| `lib/ai/knowledge-tools.ts` | La tool `search_knowledge` |
| `app/(app)/knowledge/[id]/page.tsx` | El destino del enlace profundo |

Las citas se persisten en `ai_messages.citations`
(`20260627190200_ai_messages_citations.sql`) y sobreviven al recargar. Los
generadores de natación pasan `sport_code` + `methodology_code` para aislar el
RAG por deporte y escuela. `knowledge_documents` lleva `edition` y
`effective_on` (`20260829161404_knowledge_edition_and_effective_date.sql`).
**Gotcha**: cambiar el tipo de retorno de `match_knowledge_chunks` exige
DROP + CREATE, no `create or replace`.

## 5. El modelo dual laps/texto

Un entreno tiene dos capas que no compiten: **laps** — `WorkoutStructure`
(`lib/workouts/structure.ts`), el esqueleto que el parser determinista
(`lib/workouts/parser.ts`) domina, con `stroke`/`mode`/`equipment` opcionales
por paso — y **texto**, la prosa rica (drills, cues, intención) como
descripción y `note` de los pasos. `lib/workouts/stringify.ts` es el inverso
del parser; `lib/workouts/reparse-laps.ts` re-parsea cuando el entrenador edita
a mano preservando los metadatos; `lib/library/dictated-description.ts` deriva
la descripción legible (módulo puro, sin `"use server"`).

Los generadores emiten cada segmento como **notación de texto** que el parser
ya entiende + metadatos; los ensambladores de `lib/ai/swim-generator.ts`
exigen `status === "parsed"` y descartan con aviso lo que no parsea.

## 6. Los generadores

| Qué | Dónde | Quién lo llama |
|---|---|---|
| Natación: sesión, variación, bloque, escalera | `lib/ai/swim-generator.ts` + `lib/ai/swim/` (calentamientos, técnica, transformaciones, edición de parte, revisión experta, pegado) | las tools de `swim-tools.ts`; `app/(app)/library/catalog-ai-actions.ts`; el PATH B del motor (`lib/periodization/generate-on-miss-production.ts`) |
| Peldaño de bici/carrera buscado o generado y verificado | `lib/ai/rung-generator.ts` | `alternative-tools.ts`, `lib/mcp/workouts.ts`, PATH B |
| Calentamientos (agente propio, fuera del chat) | `lib/ai/swim/warmup-*.ts`, `lib/ai/bike/warmup-*.ts` (carrera usa `bike/`) | `app/(app)/library/warmup-agent-actions.ts`, `lib/library/warmup-proposal-for-block.ts` |
| Semana del plan con IA | `lib/ai/week-planner.ts` + `lib/planning/workout-selector.ts` | `POST /api/ai/generate-week-v2` → `ai_workout_proposals` |
| Alta de plan | `/api/ai/refine-mesocycles`, `/api/ai/suggest-methodology`, `lib/ai/periodization-draft-prompt.ts` | `components/periodization/new-periodization-dialog.tsx`, `conversational-periodization.tsx` |
| «Cuéntame la temporada» | `lib/ai/season-brief.ts` | `app/(app)/periodization/[id]/season-brief-actions.ts` |
| Borrador de respuesta al atleta | `lib/ai/messages/draft.ts` | `app/(app)/mensajes/actions.ts` |
| Voz | `lib/ai/voice.ts` (Whisper) + `lib/ai/voice-workout-split.ts` (respaldo con modelo de «Que lo lea la IA») | `POST /api/voice/transcribe`; `app/(app)/library/escribir-entreno-actions.ts` |

El **servidor MCP de dominio** (`app/api/mcp/route.ts` + `lib/mcp/`) expone el
mismo dominio a clientes externos con la misma postura: lectura + propuesta.
Referencia en [`bd/MCP.md`](./bd/MCP.md).

## 7. El flujo de biblioteca: escribir → guardar → mejorar → exportar

Desde el 2026-10-14 hay UNA puerta para meter un entreno: el panel «Escribir un
entreno». Se abre tocando una casilla de la rejilla, con «Escribir un entreno»
en la pantalla del bloque, con «+ Nuevo › Entreno» o desde la tarjeta del
copiloto cuando le piden «créame esto» (`abrir_escribir_entreno`: el copiloto
prepara, el entrenador guarda).

```
[1] ESCRIBIR components/library/escribir-entreno-panel.tsx (+ escribir-entreno-context.tsx)
               · escribir / dictar (POST /api/voice/transcribe) / pegar, en UNA caja
               · lectura al instante y sin IA: lib/library/lectura-de-entreno.ts
                 (= lib/workouts/import-trainingpeaks.ts); lo no entendido, en ámbar
               · «Que lo lea la IA» SOLO con botón y solo con ámbar:
                 escribir-entreno-actions.ts::leerConIA → voice-workout-split.ts
               · desde la rejilla del nivel (rejilla-derivada.tsx): llega con el texto de
                 la casilla, el peldaño del que sale y las demás derivadas de su columna
               · varios entrenos pegados → importador por lotes (/library/new?kind=import_tp)
[2] GUARDAR  app/(app)/library/escribir-entreno-actions.ts::escribirEntreno
               → lib/library/catalog-cell-core.ts::escribirPeldanoCore (EL peldaño tocado,
                 o uno nuevo al final; sin propagar)
               → calentamiento / vuelta como piezas del nivel (warmup-save-actions.ts)
               → aviso con «Deshacer» (deshacerEscribirEntreno)
               → en N10 se OFRECE «Bajar a los otros niveles» (AdaptToLevelsDialog), nunca solo
[3] MEJORAR  app/(app)/library/blocks/[blockId]/page.tsx (?improve=<id>)
               → library-copilot-panel → agente natación / biblioteca sobre esa semilla
[4] LINAJE   parent_workout_id + source (coach_authored / coach_dictated / coach_imported /
             coach_approved si lo tradujo la IA) → lib/library/version-lineage.ts
[5] EXPORTAR components/library/copy-to-trainingpeaks.tsx → lib/workouts/trainingpeaks-format.ts
```

El linaje vive en `20260627190100_workout_variation_lineage.sql`. Escribir en
el catálogo pasa por módulos puros sin `"use server"` (`catalog-cell-core.ts`),
porque un fichero `"use server"` exige que todo export sea `async`.

## 8. Modelos

**Fuente de verdad: `lib/ai/model-config.ts`** (`AiTask` → proveedor + modelo
+ esfuerzo, y `modelFor(task, { override })` para los A/B; el proveedor del
`override` sale del id: `claude-…` es Anthropic). Desde el **14-dic-2026 toda
la IA va con Claude** por el AI SDK (`@ai-sdk/anthropic`), por gama y sin
medir (decisión del dueño); cada entrada dice qué modelo de OpenAI tenía,
para poder volver:

| Modelo (antes) | Esfuerzo | Tareas |
|---|---|---|
| `claude-opus-5-5` (gpt-5) | `low` | `chat`, `swim_session`, `season_history_summary` |
| `claude-opus-5-5` (gpt-5.6-terra) | `medium` / `low` | `workout_ladder` (sin llamante) / `week_progression_review` |
| `claude-sonnet-5-5` (gpt-5-mini) | `high` | `week_generation` |
| `claude-sonnet-5-5` (gpt-5-mini) | `medium` | `methodology_suggestion`, `mesocycle_refinement`, `workout_modify`, `workout_variation`, `period_objective_interpretation`, `season_brief_interpretation` |
| `claude-sonnet-5-5` (gpt-5-mini) | `low` | `workout_explain`, `conversational_draft_extraction`, `message_draft` |
| `claude-haiku-5-5` (gpt-5-nano, gpt-4.1-mini) | `low` | `workout_parse` (y el clasificador del router), `workout_request` |
| `claude-opus-5-5` por el SDK oficial | `medium` | `race_report_prose` (`lib/ai/claude.ts`, origen del espejo de Nexo) |

Siguen en OpenAI los **embeddings** del RAG (`lib/knowledge/embedder.ts`) y
la **voz** (Whisper, `lib/ai/voice.ts`): Anthropic no tiene ninguno de los dos.

`lib/ai/ajustes-de-claude.ts` es el middleware que envuelve cada modelo de
Claude: el `effort` de la tarea (el call site lo pisa con
`providerOptions.anthropic.effort`), `fallbacks: "default"` en Opus/Sonnet
(si el clasificador de seguridad rechaza, la API reintenta del lado del
servidor), `blockBinding: drop_block` (el «pensamiento preservado» de Opus y
Sonnet 5.5: el chat cambia sistema y herramientas entre turnos), la caché de
prompt del sistema (copiloto y generadores; en el copiloto también la
conversación, que se reenvía en cada paso del bucle) y un aviso en el sistema
cuando un `generateObject` va por la herramienta `json` sin forzar. Tres
cosas de estos modelos que no hay que olvidar: el `tool_choice` forzado da
400 en Opus y Sonnet 5.5 (el proveedor usa la salida nativa
`output_config.format`; un esquema recursivo —el árbol de pasos— o con más de
10 opcionales cae a la herramienta `json` con `tool_choice: auto`);
`temperature`/`top_p` dan 400; y el pensamiento cuenta dentro de
`maxOutputTokens` aunque su texto no vuelva.

Los calentamientos de bici/carrera y `rung-generator.ts` usan
`workout_variation`. Las decisiones de OpenAI llevan su medida al lado en
`model-config.ts` (p. ej. el A/B de `swim_session`); las de Claude están SIN
MEDIR. Antes de citar un modelo desde cualquier sitio, míralo ahí.

## 9. Pendientes vivos

- **Race condition de `variation_index`** al guardar: `catalog-cell-core.ts`
  calcula `max + 1` sin atomicidad.
- **PDF/EPUB** en la ingesta de libros (hoy txt/md; `TODO(pdf/epub)` en
  `import-book-dialog.tsx`).
- **Exportar a TrainingPeaks desde la tarjeta de propuesta**, antes de aceptarla.
- **Multideporte de generación**: bici y carrera tienen calentamientos y
  peldaños (`bike/`, `rung-generator.ts`), pero no un generador de sesión
  completa desde cero como el de natación; por eso el PATH B de bici/carrera
  declina cuando la zona entera está vacía (lo dice
  `lib/periodization/generate-on-miss-production.ts`).

## Retirado

- **Copiloto flotante arrastrable** (`floating-copilot`) y `library-sidebar.tsx`:
  borrados en `f7dc5c6`. El copiloto vive en los paneles de cada superficie.
- **Pestaña «Versiones»** (`block-versions-panel.tsx`): retirada el 2026-08-16
  por decisión del entrenador y borrada en `abad4d0`; el linaje se lee en la
  columna «Origen» de la escalera.
- **El asistente de fases** (wizard macro/meso/micro, `app/api/ai/orchestrate/`)
  y sus pipelines: fuera en `ce08a82` (2026-08-20) y `b4aa91a` (2026-08-21).
  Ver [`NUCLEO-PERIODIZACION.md`](./NUCLEO-PERIODIZACION.md#retirado).
