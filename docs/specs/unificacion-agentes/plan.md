# Plan de unificación del sistema de IA

> Estado: PROPUESTA · Autor: sesión IA · Fecha: 2026-07-13
> Relacionado: `docs/ARQUITECTURA-copiloto.md`, `docs/ESTRUCTURA.md`,
> `docs/specs/motor-mejora-continua/` (gate + juez), `docs/specs/entrenador-experto-pulido/`.
> Alcance: SOLO plan. La Fase 0 ya está hecha (ver §7). No re-planifica lo ya hecho.

## 0. TL;DR

Hoy conviven **dos paradigmas de IA que no comparten código** en la misma pantalla
(`/periodization/[id]`): **agentes de chat** (tool-calling + RAG + metodología tipada) y
**wizards de un turno** (`generateObject` + metodología como string suelto + RAG desigual).
El resultado: la metodología vive en **dos mecanismos que no se hablan**, "rellenar semana"
tiene **tres implementaciones** (dos tablas de propuestas distintas), y el juez experto está
**duplicado a mano**.

El objetivo: **un runtime de agente** que ensambla **posturas** (fragmentos de prompt) +
**capacidades** (tools) + **dos servicios transversales** (metodología-LENTE tipada y RAG con
cita), y un **router de nivel-app** que elige postura + modo (chat|un-turno) + capacidad + lente.
Por tarea se decide chat **O** wizard, nunca ambos.

---

## 1. Estado actual — los dos paradigmas (con file:línea)

### 1.1 Paradigma A — Agentes de chat (tool-calling, RAG, metodología TIPADA)

| Pieza | Ubicación | Nota |
|---|---|---|
| Entrada única | `app/api/chat/route.ts` | `streamText` + `stepCountIs(8)`, modelo `chat`=gpt-5 |
| Selección de tools | `app/api/chat/route.ts:58` (`selectTools`) | filtra `chatTools` por sets de `agent-tools.ts` |
| Router intra-chat | `lib/ai/agent-router.ts` | regex (`:32-70`) + gpt-5-nano para lo ambiguo (`:143`) |
| Postura Planificación | `lib/ai/planning-agent-prompt.ts` | **única** que inyecta metodología (`:277`) |
| Postura Biblioteca | `lib/ai/library-agent-prompt.ts` | **sin** metodología |
| Postura Natación | `lib/ai/swim-agent-prompt.ts` | **sin** metodología |
| Reglas de modificación | `lib/ai/modification-agent-prompt.ts` | sección compartida (ya no es agente) |
| Registro de tools | `lib/ai/tools.ts` (`chatTools`) | + sets en `lib/ai/agent-tools.ts` |
| Metodología (tipo) | `lib/ai/methodology-prompt.ts:46` (`MethodologyAiContext`) | render `buildMethodologyPromptSection` |
| Metodología (fetch) | `lib/ai/methodology-context.ts:45` | de `training_methodologies.ai_system_instructions` + `methodology_phase_guidance` |
| RAG | `lib/knowledge/search.ts:48` (`searchKnowledge`) | filtro `methodology`+`sport`, citas |
| Citas | `app/api/chat/route.ts:111` (`collectCitations`) | emite `data-citations` + persiste (`:452`) |

**Cómo enruta (`app/api/chat/route.ts:247-312`):**
- `libraryContext != null` → `routeLibraryAgent()` → postura `biblioteca` o `natacion`.
- `planningContext != null` → postura `planificacion` (+ **fetch tipado** de metodología `:296`).
- else → `planificacion` sin contexto.

`AgentId` solo tiene 3 valores (`agent-router.ts:18`), y el router **solo decide dentro del
copiloto de biblioteca** (biblioteca vs natación). Planificación se elige por presencia de
`planningContext`, no por el router.

### 1.2 Paradigma B — Wizards de un turno (`generateObject`, metodología STRING)

Cada uno con su `buildSystemPrompt()` local, salida `generateObject`, sin streaming:

| Wizard | Ubicación | Metodología | RAG | Escribe | Modelo |
|---|---|---|---|---|---|
| Orchestrate (macro) | `lib/orchestrator/macro-pipeline.ts` + `prompts/macro.ts` | **string** (`macro.ts:193`); prompt sin metodología | no | `ai_plan_proposals` | week_generation=gpt-5-mini |
| Orchestrate (meso) | `lib/orchestrator/meso-pipeline.ts` + `prompts/meso.ts` | **string** | no | `ai_plan_proposals` | ídem |
| Orchestrate (micro) | `lib/orchestrator/micro-pipeline.ts` + `prompts/micro.ts` | **string** (`micro.ts:78`); default hardcode `"polarizado"` (`micro-pipeline.ts:207`); solo lee `zone_distribution` | no | `ai_plan_proposals:751` | ídem |
| generate-week-v2 | `app/api/ai/generate-week-v2/route.ts` | **tipado pero aplanado** (`:225` fetch, usa `.name`/`.code` como string) | **sí** `searchKnowledge:445` | `ai_workout_proposals:592` | week_generation |
| refine-mesocycles | `app/api/ai/refine-mesocycles/route.ts` | string `methodology_code` + `methodology_phase_guidance` (`:152`) | no | (no persiste) | mesocycle_refinement |
| suggest-methodology | `app/api/ai/suggest-methodology/route.ts` | catálogo `when_to_use` (`:102`) | no | (no persiste) | methodology_suggestion |
| propose-progression | `app/api/ai/propose-progression/route.ts` | **ninguna** | `findSimilarBlocks` (catálogo, no KB) | (no persiste) | workout_variation |
| regenerate-block-structure | `app/api/ai/regenerate-block-structure/route.ts` | **ninguna** | `findSimilarBlocks` | (no persiste) | workout_variation |

### 1.3 Por qué confunde — las tres patologías

**(a) Metodología = dos mecanismos que no se hablan.**
- Chat: `MethodologyAiContext` **tipado** (con `ai_system_instructions` + `ai_guidance`/`warnings`/`tss`
  por fase). Y solo llega a la **postura planificación** — biblioteca y natación en chat **no reciben
  metodología**, y la mayoría de wizards tampoco.
- Orchestrator/wizards: metodología como **string libre** (`name`/`code`) y como mucho `zone_distribution`.
- Consecuencia dura: **editar la doctrina en BD** (`ai_system_instructions`, `methodology_phase_guidance.ai_guidance`)
  **NO cambia el orchestrator ni refine/suggest**. Solo `methodology_zone_templates` (los %) se filtra al micro.
- `generate-week-v2` es el híbrido raro: **fetch tipado** que luego **aplana a string** en el prompt.
- (En vuelo, en paralelo) `resolveMethodologyCode` centraliza el lookup nombre→código en el RAG,
  pero eso resuelve el **código**, no la **doctrina** (la LENTE).

**(b) "Rellenar semana con IA" = tres implementaciones, dos tablas.**
1. `generate-week-v2` (route) → motor determinista compartido `selectWorkoutsForMicrocycle`
   (`route.ts:356`) + `generateObject` por-slot solo si no hay match → **`ai_workout_proposals`**.
2. `propose_microcycle_plan` (tool de chat, `tools.ts:1167`) → **mismo motor** `selectWorkoutsForMicrocycle`
   (`tools.ts:1348`) → **`ai_workout_proposals`**.
3. `runMicroPipeline` (orchestrate micro) → **query de candidatos propia inline** + selección LLM →
   **`ai_plan_proposals`**.
   → #1 y #2 comparten motor pero divergen en flujo; **#3 es un motor distinto Y otra tabla de propuestas**.
   Dos UIs de aceptación, dos contratos.

**(c) El juez experto está duplicado a mano.**
- Runtime: `lib/ai/swim/expert-review.ts` (`reviewSwimSession`) — checks deterministas
  (`expert-checks.ts`) + crítico LLM; rúbrica desde `expert-review-rubric.ts` (5 dimensiones).
  Cableado en `app/(app)/library/expert-review-action.ts` + `components/library/expert-review-button.tsx`.
  **Solo natación.**
- Offline: `.claude/agents/entrenador-juez.md` (opus) con la **rúbrica hardcodeada en el markdown**
  (`:24-28`). El propio `expert-review-rubric.ts:9` admite que debe ser "idéntico al del juez…
  no lo reinventes" → **sincronización manual**, sin fuente única.

---

## 2. Arquitectura objetivo

Un **runtime** ensambla, por invocación, cuatro cosas: **postura** (prompt) + **capacidades**
(tools) + **lente de metodología** + **RAG**. El mismo ensamblador sirve al **modo chat**
(streaming, multi-step) y al **modo un-turno** (`generateObject`). El **router de nivel-app**
decide qué se ensambla.

```
                         ┌───────────────────────────────────────────────┐
   superficie (UI)  ───► │  ROUTER DE NIVEL-APP  selectAgentPlan(...)      │
   userText + ctx        │  → { postura, modo: chat|single, capacidades,   │
                         │      lente }                                    │
                         └───────────────┬───────────────────────────────┘
                                         ▼
                         ┌───────────────────────────────────────────────┐
                         │  RUNTIME ÚNICO  runAgent(plan)                  │
                         │  ensambla: systemPrompt = base                 │
                         │    + POSTURA(fragmento)                        │
                         │    + LENTE.render(MethodologyAiContext)  ◄──┐  │
                         │    + contexto (atleta / biblioteca)         │  │
                         │  tools = CAPACIDADES[postura]               │  │
                         │  modo chat → streamText(stepCountIs)        │  │
                         │  modo single → generateObject(schema)       │  │
                         │  citas: collect + emit + persist (SIEMPRE)  │  │
                         └───────┬───────────────────────┬─────────────┘  │
                                 ▼                        ▼                │
        ┌────────────────────────────────┐  ┌──────────────────────────┐  │
        │ SERVICIO 1: LENTE metodología  │  │ SERVICIO 2: RAG          │  │
        │ buildMethodologyLens(periodId) │  │ retrieve() facade        │  │
        │ → MethodologyAiContext (tipado)│  │  · searchKnowledge (KB)  │  │
        │ render uniforme a TODAS las    │──┘  · findSimilarBlocks     │  │
        │ posturas y wizards             │     (catálogo)              │  │
        └────────────────────────────────┘  │  filtro metod+sport      │  │
                                             │  SIEMPRE devuelve citas ─┘
                                             └──────────────────────────┘
                                 ▲
        CAPACIDADES (tools, contrato "propone-no-pisa"):
          generar · variar · escalar · revisar · buscar · planificar-foto
```

**Piezas del modelo objetivo:**

- **Runtime único** (`runAgent`): hoy el ensamblado vive disperso en `chat/route.ts` (chat) y en
  cada `route.ts`/pipeline (single). Se extrae un núcleo que recibe un *plan de agente* y ejecuta
  en modo chat o single. Streaming y `generateObject` son **modos de invocación**, no dos bases de código.
- **Posturas** = fragmentos de prompt puros (ya casi existen: `buildPlanningAgentPrompt`,
  `buildLibraryAgentPrompt`, `buildSwimAgentPrompt`). **No son motores.** Natación es una
  especialización de biblioteca.
- **Registro de capacidades** = las tools, con contrato uniforme *propone, nunca persiste*
  (`modification-agent-prompt.ts` ya lo formaliza). Una postura = subconjunto de capacidades +
  fragmento de prompt.
- **Servicio 1 — LENTE de metodología**: `MethodologyAiContext` tipado es el **único** mecanismo.
  `buildMethodologyLens(periodizationId|methodologyId)` carga el contexto; `buildMethodologyPromptSection`
  lo renderiza. Se inyecta en **todas** las posturas y **todos** los wizards. Alimentada por
  `resolveMethodologyCode` (en vuelo). Editar doctrina en BD llega a todo.
- **Servicio 2 — RAG**: `searchKnowledge` es el servicio de recuperación de conocimiento;
  `findSimilarBlocks` es recuperación de ejemplos de catálogo (distinta). Ambas detrás de un facade
  `retrieve()` que **siempre** devuelve fragmentos citables, y el runtime **siempre** recolecta+emite+persiste
  citas (hoy solo el chat lo hace).
- **Router de nivel-app** (`selectAgentPlan`): generaliza `routeLibraryAgent`. Decide postura + modo +
  capacidades + lente. Aquí se codifica "chat **O** wizard por tarea".

---

## 3. Tabla de migración — cada agente/wizard hoy → modelo nuevo

| Hoy | En el modelo nuevo | Acción |
|---|---|---|
| `chat/route.ts` (ensamblado chat) | **Runtime** (modo chat) | refactor: pasa a `runAgent` |
| `planning-agent-prompt.ts` | **Postura** `planificacion` (+ lente) | conserva; lente ya llega |
| `library-agent-prompt.ts` | **Postura** `biblioteca` (+ lente) | **añadir lente** |
| `swim-agent-prompt.ts` | **Postura** `natacion` (+ lente) | **añadir lente** |
| `agent-router.ts` (`routeLibraryAgent`) | **Router** `selectAgentPlan` | generalizar (postura+modo) |
| `modification-agent-prompt.ts` | Contrato de **capacidades** (propone-no-pisa) | conserva como sección compartida |
| `tools.ts` + `agent-tools.ts` | **Registro de capacidades** por postura | conserva; formaliza sets |
| `methodology-context.ts` / `methodology-prompt.ts` | **Servicio LENTE** | promover a servicio único |
| `knowledge/search.ts` (`searchKnowledge`) | **Servicio RAG** (KB) | envolver en `retrieve()` |
| `findSimilarBlocks` | **Servicio RAG** (ejemplos de catálogo) | envolver en `retrieve()`; emitir citas |
| **Rellenar semana #1** `generate-week-v2` | **Capacidad `generar-semana`** (impl. canónica: motor compartido) | conservar como impl. única |
| **Rellenar semana #2** `propose_microcycle_plan` (tool) | **misma capacidad** invocada desde chat | delegar en la impl. canónica |
| **Rellenar semana #3** `runMicroPipeline` (orchestrate micro) | **se fusiona** en la capacidad canónica | **retirar** motor propio; delegar (⚠ decisión de tabla, §6) |
| Orchestrate **macro** | **Capacidad `estructura-macro`** (determinista + rationale LLM) — wizard-only | conservar; **inyectar lente** |
| Orchestrate **meso** | **Capacidad `estructura-meso`** — wizard-only | conservar; **inyectar lente** |
| `refine-mesocycles` | **Capacidad `refinar-estructura`** (sub-paso de macro/meso) — wizard-only | **inyectar lente** (reemplaza string); fusionar con meso si procede |
| `suggest-methodology` | **Capacidad `sugerir-metodologia`** — wizard-only (advisory) | conservar; lee catálogo (no necesita lente propia) |
| `propose-progression` | **Capacidad `escalar/progresion`** (biblioteca) | conservar; RAG por facade + citas |
| `regenerate-block-structure` | **Capacidad `generar-estructura-bloque`** (biblioteca) | conservar; RAG por facade + citas |
| `reviewSwimSession` + `expert-checks` | **Capacidad `revisar`** (hoy natación → generalizar) | conservar; rúbrica de fuente única |
| `expert-review-rubric.ts` | **Fuente única de la rúbrica** | generar el `.md` del juez desde aquí |
| `.claude/agents/entrenador-juez.md` | Juez **offline** que consume la rúbrica generada | de-duplicar (sección auto-generada) |

**Nota sobre macro/meso:** producen **estructura** (fases, patrones de carga, TSS determinista;
`prompts/macro.ts` solo pide *rationale*). Es trabajo genuinamente distinto al chat conversacional.
Encaja como **capacidad en modo un-turno**, no como turno de chat — respeta la regla "chat O wizard,
no ambos". La unificación aquí es **la lente y el RAG**, no fusionarlo con el chat.

---

## 4. Unificación de METODOLOGÍA y RAG (el corazón)

### 4.1 Metodología — un solo tipo, un solo mecanismo

**Regla:** `MethodologyAiContext` (tipado) es el único vehículo de doctrina en chat **y** wizards.
Nadie vuelve a interpolar `metodología: ${string}` para transmitir doctrina.

- **Servicio LENTE** (`lib/ai/methodology-lens.ts`, nuevo — envuelve `methodology-context.ts`):
  - `buildMethodologyLens({ periodizationId? | methodologyId? }) → MethodologyAiContext | null`.
  - `renderLens(ctx) → string` (= `buildMethodologyPromptSection`, ya existe).
  - Alimentado por `resolveMethodologyCode` (en vuelo) para el caso nombre→código.
- **Chat**: las tres posturas reciben `renderLens(ctx)`. Hoy solo planificación (`chat/route.ts:305`);
  se extiende a biblioteca y natación (el `libraryContext`/contexto de atleta ya trae con qué resolver).
- **Wizards**: `micro-pipeline`, `macro-pipeline`, `meso-pipeline`, `refine-mesocycles` dejan de pasar
  `methodology.name`/`code` como doctrina y pasan `renderLens(ctx)` en su system prompt. `zone_distribution`
  sigue viajando aparte (es dato numérico, no doctrina).
- **generate-week-v2**: deja de aplanar; usa `renderLens(ctx)` en el prompt por-slot.
- **Resultado**: editar `ai_system_instructions` o `methodology_phase_guidance` en BD se refleja en
  **todos** los generadores.

⚠ **Cuidado (§6):** el micro/macro tienen un núcleo determinista afinado (gate mejora-continua ≈89.6).
Inyectar doctrina de texto libre puede desestabilizarlo → decidir la **superficie de inyección**
(¿doctrina completa o solo `warnings`+`ai_guidance` de la fase activa?) y re-correr el gate.

### 4.2 RAG — un servicio, citar en todos

**Regla:** toda recuperación pasa por un facade y **toda** invocación que recupere **cita**.

- **Facade** `lib/knowledge/retrieve.ts` (nuevo):
  - `retrieveKnowledge(query, { methodology, sport, category })` → `searchKnowledge` (KB).
  - `retrieveExamples({ disciplineId, zoneId, tagCodes })` → `findSimilarBlocks` (catálogo).
  - Ambos devuelven objetos citables (`buildCitations` uniforme).
- **Filtrado consistente**: `methodology`+`sport` se derivan de la **lente** activa, no ad-hoc por call site.
- **Citas siempre**: el runtime recolecta (`collectCitations`), emite (`data-citations`) y **persiste**.
  Hoy solo el chat persiste; `generate-week-v2` **usa RAG pero no emite citas** → se corrige.
  Los wizards de bloque (`propose-progression`, `regenerate-block-structure`) empiezan a devolver
  `citations` con la propuesta.

---

## 5. Plan por fases (tras la Fase 0 ya hecha)

Ordenadas por **valor ÷ riesgo**. `R` = reversible sin migración de datos · `M` = requiere migración.

### F1 — LENTE de metodología como mecanismo único · `R` · valor ALTO / riesgo bajo-medio
**Toca:** `methodology-lens.ts` (nuevo, envuelve `methodology-context.ts`); `chat/route.ts` (inyectar
lente en biblioteca+natación); los system prompts de `micro/macro/meso` + `refine-mesocycles` +
`generate-week-v2` (reemplazar string por `renderLens`).
- **F1a (chat):** lente en posturas biblioteca y natación. Aditivo, sin tocar datos.
- **F1b (wizards):** lente en micro/macro/meso/refine/generate-week-v2 (reemplaza el string).
**No romper:** el núcleo determinista del micro (rangos TSS, anti-alucinación); el gate mejora-continua.
**Verificar:** `npm test` (rutas `orchestrate`, `chat`); baterías
`scripts/eval/{plan-quality-battery,copilot-quality-battery}.ts`; **re-correr el
gate** de `docs/specs/motor-mejora-continua/` (≥90, 0 P0/P1) y comparar contra baseline 89.6.
> **Ojo:** de las tres baterías que pedía esta línea, `macro-quality-battery.ts`
> **ya no existe** — cayó el 2026-08-21 en `b4aa91a` y su alias
> `npm run eval:macro-quality` se retiró el 2026-08-29 en `c7b98fd`, sin
> reemplazo decidido. Tampoco existe un script `npm run eval` a secas (sólo los
> `eval:*`). Las otras dos baterías siguen vivas.

### F2 — RAG como un servicio + citar en todos · `R` (migración aditiva menor) · valor ALTO / riesgo bajo
**Toca:** `knowledge/retrieve.ts` (facade); `generate-week-v2` (emitir+persistir citas);
`propose-progression` + `regenerate-block-structure` (devolver `citations`); derivar `methodology`+`sport`
de la lente.
**No romper:** el aislamiento metod+deporte del RAG (`search.ts:20-30`); el formato de citas del chat.
**Migración:** si hay que persistir citas en propuestas de wizard, columna `citations jsonb` **nullable**
(aditiva) en la tabla de propuestas elegida. Sin backfill.
**Verificar:** `scripts/eval/rag-recall-probe.ts`; test de citas del chat; smoke de "Pulir con experto".

### F3 — Juez de fuente única · `R` · valor MEDIO / riesgo muy bajo
**Toca:** generar la sección de rúbrica de `.claude/agents/entrenador-juez.md` desde
`expert-review-rubric.ts` (script de build o bloque marcado auto-generado). El runtime del juez
(`reviewSwimSession`) ya consume el rubric constante — no cambia.
**No romper:** el texto de las 5 dimensiones (debe seguir idéntico entre runtime y offline).
**Verificar:** `lib/ai/swim/expert-review.test.ts`; diff de que el `.md` regenerado == rúbrica actual.
*(Se puede hacer en paralelo a F1/F2: no depende de ellas.)*

### F4 — Runtime + posturas + registro de capacidades · `R` · valor ALTO (estructural) / riesgo medio
**Toca:** extraer `lib/ai/runtime/run-agent.ts` (ensamblado postura+lente+capacidades+RAG, modos
chat|single). `chat/route.ts` pasa a llamarlo; las capacidades se registran como datos (postura →
tools + prompt). Refactor **preservando comportamiento**.
**No romper:** streaming + `stepCountIs(8)` + `reasoningEffort:"minimal"`; la firma de agente
(`data-agent`) y la persistencia de mensajes/tool_calls/citas.
**Verificar:** toda la suite de `chat`; smoke manual de los tres copilotos en `/periodization/[id]` y
biblioteca (revisar **visualmente**, no solo tsc/tests, por la nota de `feedback_verificar_specs_y_ui`).

### F5 — Colapsar "rellenar semana" a UNA implementación · `M` · valor ALTO / riesgo ALTO
**Toca:** elegir impl. canónica (motor compartido `selectWorkoutsForMicrocycle`); `propose_microcycle_plan`
(chat) y el botón de UI delegan en ella; **retirar el motor propio de `runMicroPipeline`** (o hacerlo
delegar).
**Decisión previa (bloqueante, §6):** **qué tabla de propuestas gana** — `ai_workout_proposals`
(chat/motor) vs `ai_plan_proposals` (orchestrator). Afecta a dos UIs de aceptación y dos contratos.
**No romper:** el flujo aceptar/rechazar del coach (cards + server actions de ambos caminos); los
locks de fase del orchestrator (meso aceptado antes de micro).
**Migración:** unificar tablas/flags de propuesta → **no trivialmente reversible**. Requiere plan de
datos + doble escritura temporal o corte limpio con backfill.
**Verificar:** `scripts/eval/{plan-quality-battery,integration-planner}.ts`; e2e de aceptar un plan
semanal desde chat y desde botón; gate mejora-continua.

### F6 — Router de nivel-app + generalización del juez · `R` · valor MEDIO / riesgo bajo-medio
**Toca:** `selectAgentPlan` (generaliza `routeLibraryAgent`: superficie+texto+contexto → postura+modo+
capacidades+lente); retirar ramas muertas del `chat/route.ts`; (opcional) generalizar `reviewSwimSession`
→ `reviewWorkout` para bici/carrera.
**No romper:** el enrutado natación vs biblioteca ya afinado (`agent-router.test.ts`).
**Verificar:** `lib/ai/agent-router.test.ts` ampliado; batería de enrutado; si se generaliza el juez,
nuevas dimensiones/escenarios en `scripts/eval/`.

**Dependencias:** F1, F2, F3 independientes (paralelizables). F4 se apoya en que lente+RAG ya sean
servicios (F1/F2). F5 se apoya en F4 (el runtime aloja la impl. única) y en la decisión de tabla.
F6 cierra.

---

## 6. Riesgos y decisiones abiertas (para el humano, antes de ejecutar)

**Decisiones que bloquean fases:**

1. **[bloquea F5] ¿Qué tabla de propuestas gana?** `ai_workout_proposals` (chat + motor compartido,
   dos de los tres "rellenar semana") vs `ai_plan_proposals` (orchestrator macro/meso/micro). Y:
   ¿`runMicroPipeline` se **retira** o se **refactoriza** para delegar en el motor compartido? Es la
   única fase con migración de datos y afecta a dos UIs de aceptación.

2. **[bloquea F1b] Superficie de inyección de la lente en el orchestrator.** El micro/macro tienen un
   núcleo determinista afinado (gate ≈89.6). ¿Se inyecta la doctrina completa (`ai_system_instructions`
   + toda la guía de fase) o solo `warnings` + `ai_guidance` de la fase activa? Riesgo de regresión del
   gate si se mete demasiado texto libre en un prompt hoy minimalista.

3. **[afecta F3/F6] ¿Se generaliza el juez a bici/carrera ahora o sigue swim-only?** Coste de contenido
   (rúbrica + escenarios de eval) vs. de-duplicar solo la parte de natación ya existente.

**Decisiones de diseño (no bloquean, conviene fijar):**

4. **¿macro/meso son wizard-only para siempre?** La regla "chat O wizard" sugiere que la **estructura**
   (determinista) es wizard, y el chat solo la *ajusta* vía tools de foto (`shape_foto_distribution`,
   `adjust_*`). Confirmar que no se quiere "generar periodización desde el chat".

5. **¿`findSimilarBlocks` se mantiene separado de `searchKnowledge`?** Son dos tipos de recuperación
   (ejemplos de catálogo vs. doctrina). Propuesta: mantenerlos distintos **detrás de un facade común**
   que siempre emita citas. Confirmar.

**Riesgos técnicos a vigilar:**

- **Regresión del gate** al inyectar doctrina (F1b) — mitigación: baseline + re-correr gate por fase.
- **Streaming vs single-shot** en el runtime unificado (F4): no regresar la UX de streaming ni el
  `stepCountIs`/`reasoningEffort` por postura.
- **Doble UI de aceptación** (F5): mapear ambos caminos aceptar/rechazar antes de fusionar tablas.
- **Aislamiento del RAG** (F2): no romper el filtro metod+deporte al centralizarlo en el facade.
- **Verificación visual** (F4/F6): tsc+tests no bastan; revisar los tres copilotos en pantalla.
