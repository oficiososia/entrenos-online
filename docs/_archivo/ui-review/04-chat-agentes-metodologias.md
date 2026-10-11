# Revisión UI 04 — Chat · Agentes · Metodologías · Base de Conocimiento

**Fecha:** 2026-08-09
**Alcance:** `/chat` (copiloto), `/agentes`, `/metodologias`, `/knowledge` ("Base de Conocimiento").
**Método:** pilotaje EN VIVO con Playwright headless autenticado (`tests/.auth/coach.json`) contra `localhost:3000` + lectura de código. Las 4 pantallas cargaron **200** con **cero errores de consola**. Capturas en `.qa-shots/ui-04-*.png`.

> Nota de método: sólo lectura de código, sin cambios ni commits. NO se tocó `/mensajes` (sección aparte). El generador de nado del chat tarda ~60 s (normal ahora); el pilotaje sólo navegó a conversaciones ya existentes, no disparó una generación nueva.

---

## Resumen ejecutivo (en vivo vs código)

En vivo, las cuatro pantallas están **sólidas y muy pulidas**. El chat renderiza correctamente todas las cards nuevas: la **SwimSessionCard** completa (segmentos con badges de rol/estilo/material, volumen, "Por qué", "Copiar bloques", "Copiar descripción", "Guardar en Biblioteca"), la **SwimEditPartCard** ("REGENERAR PARTE" con diff antes→después, invariantes 4/4, aviso de volumen), y las **citas RAG** ("FUENTES") como tarjetas enlazadas. El routing de **técnica en `/chat` funciona** (verificado en código: `app/api/chat/route.ts:266` desvía al agente natación vía `isSwimAgentIntent`, y hay conversaciones de técnica en el historial). Metodologías y Base de Conocimiento se ven completas y bien diseñadas.

El código confirma un motor de cards maduro (máquina de estados `idle→saving→saved/error`, confirmaciones persistentes con deep-links, estados `faltan_metros` honestos). Los defectos son de pulido, no estructurales.

**Top hallazgos:**
1. **P1 — Ruido de tool en el hilo de nado:** entre el texto del agente y la card aparece un rojo **"Entreno no encontrado."** (`lib/ai/swim-tools.ts:212`), un output de tool fallida que se cuela como error suelto. Visible en la captura.
2. **P1 — Fallo silencioso al asociar calentamiento:** en `swim-warmups-card.tsx` (~:138-142) un fallo de `resolveBlockIdForWorkout` dispara `toast.warning("")` (toast VACÍO) y **guarda igualmente sin asociar** — el coach cree que quedó ligado al bloque.
3. **P1 — Doble render del entreno de nado:** el agente escribe la sesión completa en PROSA y acto seguido la misma sesión se pinta como card. El hilo es larguísimo y redundante.
4. **P2 — SwimEditPartCard sin acción:** muestra un diff (cambio conseguido) pero **no ofrece botón de aceptar/rechazar** ni candidatos clicables — si el cambio no está ya aplicado en servidor, no hay forma de confirmarlo desde la card.
5. **P2 — Muchas "Conversación sin título":** el auto-título no dispara para bastantes hilos; la rejilla de `/chat` se llena de tarjetas indistinguibles.

---

## 1) `/chat` — El copiloto

### 1.1 Inventario de controles (handler real)

**Índice `/chat`** (`app/(app)/chat/page.tsx`)
- **"Nueva conversación"** (`NewConversationButton`) → crea hilo y navega. Botón repetido en el empty-state.
- **Tarjeta de conversación** → `Link` a `/chat/{id}`. Título o "Conversación sin título" + fecha relativa (`formatRelative`).
- **Estado de error** (`conversationsError`) → card de error + `ChatRetryButton` (distingue "fallo al leer" de "sin historial", `page.tsx:40-45`). Bien pensado.
- Bloque estático "Sugerencias para empezar" (3 bullets, no interactivos).

**Conversación `/chat/[id]`** (`app/(app)/chat/[id]/page.tsx`)
- **`ChatSidebar`** — lista de hilos, hilo activo resaltado.
- **`ChatHeader`** (`components/chat/chat-header.tsx`) — menú `MoreHorizontal` → **Renombrar** (Dialog → `renameConversation`) y **Borrar** (AlertDialog → `deleteConversation` → `router.push("/chat")`). Ambos con toast de éxito/error. Correcto.
- **`ChatComposer`** (`components/chat/chat-composer.tsx`):
  - **Textarea** con auto-grow (máx ~200px/6 líneas), Enter envía / Shift+Enter salto.
  - **`VoiceButton` inline** (dictado por voz) → `handleVoiceTranscript` concatena al textarea.
  - **Enviar** / **Detener** (`Square`) → `handleSend` / `abortRef.current.abort()`.
  - Prefill desde starters y desde `sessionStorage` (dictado aparcado por el FAB de periodización).
- **`ChatThread`** (`components/chat/chat-thread.tsx`) — POST SSE a `/api/chat`, parseo de chunks, `applyChunk` (texto, tool parts, `data-agent`, `data-citations`). Remonta con `key={conversationId}`. Detecta redirect a `/login` (sesión caducada, `chat-thread.tsx:444`).
- **Empty-state** (`components/chat/empty-state.tsx`) — 4 starters clicables → `onPick` rellena el composer.

**Cards de tool** (routing en `components/chat/chat-message.tsx:882` `renderToolPart`):
- `search_workouts` → `WorkoutInlineCard` (grid).
- `propose_assignment` / `propose_session` → `ProposalCard` (+ legacy `ProposeAssignmentPart` con **Aceptar y crear** → `acceptAssignment`).
- `propose_microcycle_plan` → `ProposalBatchCard`.
- `generate_swim_session` / `vary_swim_session` / `generate_swim_block` / `vary_swim_block` / `transform_swim_workout` → **`SwimSessionCard`**.
- `generate_swim_technique_block` → **`SwimTechniqueCard`**.
- `edit_swim_part` → **`SwimEditPartCard`**.
- `propose_swim_warmups` → **`SwimWarmupsCard`**.
- `propose_family` → `FamilyProposalCard`.
- Periodización: `shape_foto_distribution`, `adjust_plan_volume`, `adjust_global_volume`, `adjust_microcycle_load`, `set_period_objective`, `compose_mesocycle`, `set_inverse` → sus cards dedicadas.
- Fallback → `GenericToolPart` (`<details>` con JSON crudo).
- **Citas RAG** → `CitationsList` ("Fuentes") con `citationHref`.

**SwimSessionCard** (`components/chat/swim-session-card.tsx`) — controles verificados:
- Selects **Objetivo** / **Nivel** (con `aria-label`) para corregir la celda de aterrizaje antes de guardar.
- **Guardar en {Z · Objetivo · N}** → `saveSwimBlockToCatalog` (con estado saving/saved/error, confirmación persistente + deep-link "Ver pieza").
- **Guardar en Biblioteca · Sesiones (natación)** → `saveSwimSessionToLibrary` (deep-link "Ver sesión").
- **Guardar como variación** (no destructivo) / **Reemplazar** (AlertDialog confirmado) → `applySwimVariation`.
- **CopyToTrainingPeaks** (estructura + notación).
- `<details>` "Por qué", bloque de warnings ámbar.

**SwimWarmupsCard** (`components/chat/swim-warmups-card.tsx`):
- Checkbox por propuesta (`aria-label`), radio "asociar esta al bloque", `<details>` "Por qué".
- **Guardar N (y asociar)** → `resolveBlockIdForWorkout` + `saveSwimWarmupsToLibrary`.

**SwimEditPartCard** (`components/chat/swim-edit-part-card.tsx`): diff antes→después, no tocado (verbatim), invariantes, stale parts. `<details>` "Invariantes" y "Por qué". **Sin botones de acción.**

**SwimTechniqueCard** (`components/chat/swim-technique-card.tsx`): presentacional (status, drills nombrados con cues, bloque de honestidad `achieved:false`). Único control: `<details>` "Por qué".

### 1.2 Ojo humano — bugs / controles muertos / latencia

- **P1 — "Entreno no encontrado." suelto en el hilo** (captura `ui-04-chat-conv.png`). Es el error de `getSwimWorkoutStructure` (`lib/ai/swim-tools.ts:212`) pintado como texto rojo entre el resumen del agente y la card. Es ruido de una tool que no resolvió un `workout_id`; no aporta nada al coach y ensucia. Debería silenciarse o degradarse a nota discreta cuando la siguiente tool sí produjo una card válida.
- **P1 — Fallo silencioso al asociar calentamiento** (`swim-warmups-card.tsx` ~:138-142): si `resolveBlockIdForWorkout` falla, `toast.warning(res.ok ? "" : res.error)` puede emitir un **toast vacío** y el guardado **continúa sin asociar**; el coach cree que quedó ligado al bloque. Bug real.
- **P1 — Doble render del entreno de nado:** el agente natación describe la sesión ENTERA en prosa (Segmentos, Volumen, Notas rápidas, Fuentes) y justo debajo la misma sesión se repite como card estructurada. Duplicación literal → hilos kilométricos. Decidir una fuente de verdad (card) y recortar la prosa a 1-2 frases.
- **P2 — SwimEditPartCard sin aceptar/rechazar:** muestra "Cambio conseguido" y el diff, pero **ningún control** para aplicar/descartar; los `candidates` de desambiguación (p.ej. "#3, #5") son texto plano, no clicables. Si el cambio no se persiste solo en servidor, el coach se queda mirando un diff sin salida.
- **P2 — "Guardar" deshabilitado sin explicación** (`swim-warmups-card.tsx:345`): con 0 propuestas marcadas el botón se apaga sin pista ("marca al menos una"). El texto de ayuda no lo dice.
- **P2 — Error no persistido en ApplyVariationButtons** (`swim-session-card.tsx:545-573`): el estado `saved` deja un enlace persistente, pero `error` sólo re-etiqueta el botón primario "Reintentar"; **Reemplazar** nunca refleja saving/error en su label. Inconsistencia menor.
- **P2 — CopyToTrainingPeaks deshabilitado en silencio** (`swim-session-card.tsx:727`): si `data.structure` es null, el botón se deshabilita sin decir por qué (el comentario del código lo asume; el coach no lo ve).
- **P2 — Muchas "Conversación sin título":** en la rejilla de `/chat` abundan (captura `ui-04-chat-index.png`). El auto-título no se dispara de forma fiable; degrada la navegación.
- **P3 — Starters personales quemados:** `STARTER_PROMPTS` (`empty-state.tsx:12`) están hardcodeados a "Miguel" (el atleta del coach). Para un producto multi-coach, deberían usar `[atleta]` como los del índice, o el primer atleta del roster.
- **P3 — Latencia sin señal por card:** durante la generación de nado (~60 s) sólo hay "Pensando…" global; el tool-part muestra "Ejecutando generate_swim_session…" pero sin ninguna estimación. Aceptable, pero 60 s sin progreso es largo.

### 1.3 Diseño mejorable

- Reducir la redundancia prosa+card (ver P1) recortaría el hilo a la mitad y elevaría la legibilidad.
- El `GenericToolPart` (JSON crudo en `<details>`) es correcto como fallback pero conviene vigilar que ninguna tool "de coach" caiga ahí en producción.
- Las citas ("Fuentes") se ven bien; podrían colapsarse por defecto cuando son 3+ para no alargar.

### 1.4 Verificación pedida (técnica en `/chat` + cards nuevas)

- **Técnica en `/chat`: OK.** `app/api/chat/route.ts:266` → rama natación cuando `planningContext != null && isSwimAgentIntent(...)`. `isSwimAgentIntent` (`lib/ai/agent-router.ts:280`) enruta técnica/edit-part/pegado a natación de forma determinista, evitando que el agente de planificación (sin `generate_swim_technique_block`) devuelva prosa.
- **Cards nuevas (técnica / edición / sesión): OK en vivo.** SwimSessionCard y SwimEditPartCard renderizan correctamente (captura). El parseo defensivo (`parseSwimSession`, `parseSwimEditPart`, `parseSwimTechnique`, `parseSwimWarmups` en `chat-message.tsx`) degrada a `GenericToolPart`/mensaje de error en vez de romper.

---

## 2) `/agentes` — Los 3 agentes, tools y RAG

`app/(app)/agentes/page.tsx` — pantalla server que LEE de `lib/ai/agent-router.ts` (fuente única: mismo registro que usa el router). No hay controles interactivos; es informativa.

### 2.1 Inventario
- Cabecera: "3 agentes · 39 herramientas · 16 documentos y 241 fragmentos".
- 3 cards: **Biblioteca** (12 tools, RAG transversal), **Planificación** (24 tools, RAG scoped por metodología+deporte), **Natación** (17 tools, transversal). Cada una: descripción, "Cuándo responde" (regla REAL de enrutado), lista de tools como badges mono, alcance RAG.
- Tabla "Base de conocimiento (RAG)": documento · categoría · fragmentos · alcance (con candado en los scoped).

### 2.2 Ojo humano
- **Sin bugs.** La pantalla no puede "mentir" porque deriva de `AGENT_META`/`agentToolNames` (comentado explícitamente en el código). Muy buen patrón.
- **P3 — micro-typo de espaciado:** en vivo el header renderiza "39herramientas" (falta el espacio antes de "herramientas"). Ver `agentes/page.tsx:143-147` (`{allToolCount} herramientas` con `&middot;` — revisar el nodo, el `bodyText` del pilotaje muestra "39herramientas en total").
- **P3 — Duplicación conceptual con `/knowledge`:** la tabla RAG aquí y la rejilla de `/knowledge` muestran los mismos 16 documentos con distinta forma. No es un bug (aquí es read-only para explicar a los agentes), pero conviene un enlace "Gestionar en Base de Conocimiento" para no confundir dónde se edita.

### 2.3 Diseño
- Sólido. Las tablas/badges leen bien. Un enlace desde la tabla RAG a `/knowledge/{id}/edit` cerraría el círculo (hoy la tabla no es clicable).

---

## 3) `/metodologias` — Visor de reglas fijas

`app/(app)/metodologias/page.tsx` + `methodology-rules-client.tsx`. Visor + editor por metodología y por fase.

### 3.1 Inventario
- **Tabs** de metodología (`role="tablist"`, `aria-selected`) — 9 metodologías.
- **Editar metodología** / **Cancelar edición** (toggle).
- **Vista lectura** (`MethodologyDetail`): descripción corta/larga, "Cuándo aplicar" / "Cuándo NO aplicar", "Consejos para el entrenador", `<details>` "Resumen de evidencia".
  - Por fase (`PhaseCard`): badge + foco, **patrón semanal** (chips por día si casa `Día:contenido`, si no texto), stat tiles (TSS/sem, sesiones calidad, reducción descarga), estrategia de taper, **TID** como barra apilada con color por zona (`ZoneDistribution`, con `role="img"` + aria-label del resumen), **continuidad objetivo por zona** (monocromo), **advertencias** (ámbar), `<details>` "Guidance para la IA".
  - **Conocimiento RAG vinculado** (`KnowledgeRefs`): lista enlazada a `/knowledge/{id}/edit` + botón "Ver en Base de Conocimiento".
- **Modo edición** (`MethodologyEditDetail` + `PhaseEditCard`): edita identidad (nombre, descripciones, listas cuándo sí/no, consejos, explicación al atleta, resumen de evidencia, **instrucciones de sistema IA**) → `updateMethodologyAction`; y por fase (foco, patrón, TSS min/max, calidad, descarga, taper, **TID con validador de suma ~100%**, advertencias, guidance IA) → `updatePhaseGuidanceAction` + `updateZoneTemplatesAction`. Guarda con spinner y toast; `router.refresh()` tras guardar (P0-4 ya resuelto).

### 3.2 Ojo humano
- **Sin bugs funcionales.** El editor tiene validaciones (suma TID, avisos de plantilla compartida entre fases) y avisa cuándo editar una fase toca también otra (`zone_shared_with`). Muy cuidado.
- **P2 — Aviso de plantilla compartida no visible en LECTURA:** en modo lectura, `ZoneTemplateSource` dice "compartida con Transición, Mantenimiento", pero el aviso fuerte (que editar cambia también esas fases) sólo aparece en edición. Un coach que mire la TID de "Base" no sabe que es la misma que "Mantenimiento" hasta que entra a editar. Menor.
- **P3 — Densidad:** cada metodología con 6 fases produce una página muy larga (captura `ui-04-metodologias.png` ≈ 4000px). Un índice/anclas por fase o colapsar fases ayudaría.
- **P3 — El botón "Editar fase" aparece en hover** (`opacity-0 group-hover:opacity-100`, :1358). En táctil/teclado hay `focus-visible:opacity-100`, pero un control oculto por defecto es fácil de no descubrir.

### 3.3 Diseño
- Es de las pantallas mejor diseñadas: jerarquía clara, TID legible con código de zona dentro del segmento (no sólo color), leyenda con %, advertencias con color semántico. Poco que tocar salvo densidad.

---

## 4) `/knowledge` — Base de Conocimiento (documentos RAG, chunks)

`app/(app)/knowledge/knowledge-client.tsx`. Gestor de documentos RAG.

### 4.1 Inventario
- **Buscar documento** (filtra por título/descripción/fuente en cliente).
- **Filtros de categoría** (Todos / Material Técnico / Zonas / Periodización / General).
- **Selects de alcance**: metodología (Toda / Transversal / cada code) y deporte (Todo / Transversal / cada deporte). Ambos con `aria-label`.
- **Importar libro** (`ImportBookDialog` → `onIngested` refresca).
- **Añadir Documento** → `/knowledge/new`.
- **Card de documento**: título, badges (categoría, metodología, deporte o "Transversal"), descripción (line-clamp), fuente, **fragmentos indexados**, fecha. Acciones: **Editar** (`/knowledge/{id}/edit`) y **Eliminar** (AlertDialog → `deleteDocumentAction`, con toast + refresh).
- **Empty-state** con "Subir primer documento" (sólo si no hay filtros activos).

### 4.2 Ojo humano
- **P2 — Borrado silencioso si `res.ok===false` sin throw:** `handleDelete` (`knowledge-client.tsx:83-101`) sólo muestra éxito cuando `res.ok`; si la action devuelve `{ok:false}` **sin lanzar**, no hay toast de error ni cierre — el diálogo se queda y el coach no sabe qué pasó. Añadir un `else toast.error(res.error)`.
- **P2 — No se ven los chunks:** la card muestra el CONTEO de fragmentos pero no hay forma de INSPECCIONARLOS desde aquí (ni "ver chunks"); la única entrada es el editor. Para depurar RAG (chunks mal escritos degradan el retrieval en silencio, según doctrina del proyecto) sería útil un visor de chunks.
- **P3 — La card no es clicable** entera; sólo los iconos edit/delete. Un clic al cuerpo → editor sería lo esperable.
- **P3 — Filtro de búsqueda sin "limpiar":** con filtros activos el empty-state lo dice, pero no hay botón de reset rápido.

### 4.3 Diseño
- Limpio y consistente con el resto (captura `ui-04-knowledge.png`). Badges con color por categoría. Bien.

---

## Priorización consolidada

### P0 (rompe / engaña)
- Ninguno. Las 4 pantallas cargan 200, sin errores de consola, y los flujos críticos funcionan.

### P1
- **P1-1** — "Entreno no encontrado." suelto en el hilo de nado (`lib/ai/swim-tools.ts:212` aflorando como tool-part de error). Silenciar/degradar.
- **P1-2** — Fallo silencioso al asociar calentamiento: toast vacío + guarda sin asociar (`swim-warmups-card.tsx` ~:138-142).
- **P1-3** — Doble render prosa+card del entreno de nado (agente natación). Recortar la prosa.

### P2
- **P2-1** — SwimEditPartCard sin aceptar/rechazar ni candidatos clicables (`swim-edit-part-card.tsx`).
- **P2-2** — Borrado de documento silencioso si `res.ok===false` sin throw (`knowledge-client.tsx:83-101`).
- **P2-3** — "Guardar" deshabilitado sin explicación con 0 propuestas (`swim-warmups-card.tsx:345`).
- **P2-4** — Error no persistido / label estático en Reemplazar (`swim-session-card.tsx:545-573`).
- **P2-5** — CopyToTrainingPeaks deshabilitado en silencio si falta estructura (`swim-session-card.tsx:727`).
- **P2-6** — Muchas "Conversación sin título": auto-título poco fiable.
- **P2-7** — Sin visor de chunks en `/knowledge` (depuración de RAG a ciegas).
- **P2-8** — Aviso de TID compartida entre fases sólo visible en edición (`metodologias`).

### P3
- **P3-1** — Micro-typo "39herramientas" en `/agentes` (falta espacio).
- **P3-2** — Starters del chat quemados a "Miguel" (`empty-state.tsx:12`).
- **P3-3** — Densidad/longitud de `/metodologias`; "Editar fase" oculto en hover.
- **P3-4** — Tabla RAG de `/agentes` no enlaza a `/knowledge`; cards de `/knowledge` no clicables en el cuerpo.
- **P3-5** — Sin señal de progreso durante la generación de nado (~60 s).

---

## Positivos a preservar
- Máquina de estados de guardado consistente (`idle→saving→saved/error`) con **confirmaciones persistentes en la card** y deep-links ("Ver pieza"/"Ver sesión").
- Estados honestos: `faltan_metros` (pregunta en vez de inventar metros), `achieved:false` (lista lo no cumplido), invariantes en la edición de partes.
- `/agentes` y `/metodologias` derivan de la **fuente de verdad** (`agent-router.ts`, tablas de reglas) → no pueden desincronizarse de lo que hace el motor.
- Manejo de errores de carga que distingue "fallo puntual" de "sin datos" en índice y conversación de `/chat`.
- Accesibilidad decente: aria-labels en botones de icono y selects, `role="tablist"`, `role="img"` con resumen en las barras TID, dictado con `aria-pressed`/`aria-live`.
