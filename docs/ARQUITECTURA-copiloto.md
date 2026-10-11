# Arquitectura del Copiloto de Biblioteca

> Mapa mantenible del copiloto de la Biblioteca de entrenamientos: el sistema que convierte
> conocimiento citado + voz del entrenador en **piezas reutilizables** del catálogo.
> Estado a 2026-06-27 (tras la sesión maratón de rediseño del copiloto).

Documentos relacionados (no duplicar, referenciar):
- **`docs/biblioteca/` — empieza por aquí si vienes a tocar biblioteca.**
  [`INVENTARIO.md`](./biblioteca/INVENTARIO.md) es el censo **generado** del dominio
  (qué módulos hay, quién llama a qué, qué no llama nadie) y
  [`README.md`](./biblioteca/README.md) el porqué de las decisiones, con el estado de
  fiabilidad del resto de documentos de esta lista.
- `docs/biblioteca-entrenamientos-propuesta.md` — visión de producto del catálogo de bloques.
- `docs/biblioteca-ux-rediseno.md`, `docs/specs/library-ui-redesign/` — UI de la Hoja del catálogo.
- `docs/specs/copiloto-biblioteca/plan.md` — plan por fases del copiloto (histórico).
- `docs/specs/copiloto-planificacion/` — copiloto en planificación.
- `docs/specs/familia-propagacion-niveles/` — familias N10→N1 y propagación viva.
- `docs/specs/deporte-multideporte/` — spec del gran pendiente (multideporte).

---

## 1. Visión en una frase

El copiloto deja de "generar solo sesiones" y pasa a un sistema de **piezas reutilizables**
(el **bloque** es la unidad, no la sesión) creadas con conocimiento **citado y enlazable**,
alimentadas por **voz** y un **modelo dual laps/texto**, con **linaje** visible, **multi-hilo**
de conversación y exportación a **TrainingPeaks**.

Tres pilares horizontales (swim / biblioteca / planificación):

1. **Modelo dual laps/texto** — el esqueleto numérico (que el parser domina) va en *laps*;
   la capa rica (drills, técnica, cues, material) va en *texto*. Mata el problema de parseo.
2. **RAG citado con enlace** — el copiloto cita el fragmento verbatim + enlace a
   `/knowledge/{id}#{ancla}`. Citas **persistidas**.
3. **Bucle voz→guardar→variar** — el coach dicta, se parte en laps+texto, se guarda como
   pieza de catálogo, el copiloto varía/enriquece (foco/material) fundamentado y citado.

---

## 2. Modelo dual laps/texto

Estilo TrainingPeaks. Un entreno tiene dos capas que NO compiten:

- **Laps (estructura)** — `WorkoutStructure` (`lib/workouts/structure.ts`): el esqueleto que
  el parser determinista entiende (distancia/duración + ritmo/zona, repeticiones, send-off,
  anidados). Es lo que NO debe fallar al parsear. Campos opcionales de natación en cada
  `Step`: `stroke` (crol/espalda/braza/mariposa/estilos), `mode` (nado/patada/brazada/tecnica),
  `equipment` (palas/pull_buoy/aletas/tabla/banda/snorkel/paracaidas); `pool_length_m` a nivel
  de estructura. Opcionales → no rompen las 2374 estructuras ya parseadas.
- **Texto (descripción)** — la prosa rica: drills, técnica, cues, material, intención. Vive
  como descripción del entreno y como `note` de los pasos.

Piezas clave:

| Fichero | Rol |
|---|---|
| `lib/workouts/structure.ts` | Modelo `Step`/`Target`/`WorkoutStructure` + validaciones (zona/stroke/mode/equipment). |
| `lib/workouts/parser.ts` | Parser determinista texto→`WorkoutStructure` (núcleo del laps). Status parsed/partial/unparsed. |
| `lib/workouts/stringify.ts` | Inverso del parser: `WorkoutStructure`→notación texto. |
| `lib/workouts/reparse-laps.ts` | Re-parseo cuando el coach edita laps a mano; preserva metadatos (stroke/mode/equipment) si la notación no cambia. |
| `lib/library/dictated-description.ts` | Deriva la descripción legible en cascada (notes → notación serializada → fallback). Módulo PURO (sin `"use server"`). |

> **Gotcha de notación (causa raíz de fallos de parseo, arreglado en `parser.ts`):** el parser
> nunca soportó **send-off/zona en la cola** de un grupo `Nx(A+B)Zn c/T`. No era la `C/`
> mayúscula. Endurecido en esta sesión.

---

## 3. El flujo end-to-end: voz → guardar → mejorar / base-en → aplicar → citar → exportar

Cableado de punta a punta (commits `9a2f3cd` voz→guardar, `6c361cc` mejorar,
`b828785` base-en, `4a08459` aplicar variación, `b93ecdb`/`fa4ca8b`/`c32b63a` TrainingPeaks).

```
[1] DICTAR (voz)
    components/library/dictate-piece-dialog.tsx
      → lib/ai/voice.ts (transcribeAudio, Whisper-1 vía AI Gateway / OpenAI)
      → lib/ai/voice-workout-split.ts (splitDictatedWorkout: parte en laps + notes)
      → components/voice/workout-split-card.tsx (modo catálogo: laps EDITABLES live-parse,
        selector de coordenada zona/objetivo/nivel + DISCIPLINA natación/ciclismo/carrera)

[2] GUARDAR como pieza del catálogo
    app/(app)/library/swim-catalog-actions.ts
      → structureDictatedWorkout + saveDictatedWorkoutToCatalog
      → lib/library/catalog-cell-core.ts (upsertCellWithStructureCore: persiste preservando
        estructura, variación max+1) + lib/library/catalog-scaffold.ts (validateScaffoldCoord)

[3] MEJORAR / BASE-EN (semilla)
    app/(app)/library/blocks/[blockId]/page.tsx (botón "Mejorar con IA" → ?improve=<workout.id>)
      → components/library/library-copilot-panel.tsx (banner + chips contextuales)
      → lib/ai/library-context.ts (improveWorkoutId + buildLibraryContextSection)
      → agente Natación: vary_swim_block / generate_swim_block sobre esa semilla

[4] APLICAR variación
    variación LIGADA (parent_workout_id) o REEMPLAZO del entreno referenciado
      → lib/library/version-lineage.ts (source: coach / llm_variation / voice)

[5] CITAR (transversal a [3]/[4])
    el rationale incluye cita inline verbatim + enlace a /knowledge/{id}#{ancla}
      → ver §4

[6] EXPORTAR a TrainingPeaks
    components/library/copy-to-trainingpeaks.tsx (botón en biblioteca + cards del chat
    + detalle de asignación en planificación)
      → lib/workouts/trainingpeaks-format.ts (doble formato: laps estructurados + descripción)
```

> **Bug arreglado en `app/api/chat/route.ts`:** el prompt del Agente Natación NO recibía
> `buildLibraryContextSection` (solo el agente general), así que la semilla `?improve` nunca
> llegaba a `vary_swim_block`. El seed usa el query param `?improve` (patrón nativo del panel),
> NO auto-envía mensaje (el coach elige chip / teclea). El objetivo de mejora es el peldaño
> canónico (variation_index 1) del bloque.

---

## 4. Sistema de citas RAG (citation.ts / slug.ts / anclas)

El corazón del rediseño: el copiloto no afirma "sin fuente", cita el fragmento **verbatim** y
ofrece un enlace profundo a la fuente.

| Fichero | Rol |
|---|---|
| `lib/knowledge/citation.ts` | Construye la cita verificable desde un chunk RAG: documento + heading + frase verbatim (recortada ~280c) + deep link + vigencia (`citationVigenciaLabel`). |
| `lib/knowledge/slug.ts` | Genera el ancla URL estable del heading (minúsculas, sin acentos, espacios→guion) para `/knowledge/{id}#{ancla}`. |
| `lib/knowledge/search.ts` | Búsqueda RAG: embedding + similitud coseno contra `knowledge_chunks`, filtrable por categoría / metodología / deporte. |
| `lib/knowledge/chunker.ts` | Troceo para indexar: `chunkMarkdown` (editor corto) / `chunkLongDocument` (libro, H1-H3) / `chunkNormativeText` (reglamentos, por número de capítulo/artículo — ver más abajo). |
| `lib/ai/knowledge-tools.ts` | Tools `search_knowledge` que el LLM invoca; devuelve citas. |
| `app/(app)/knowledge/[id]/page.tsx` | Ruta de lectura del documento con headings como anclas (destino del deep link). |

Persistencia y render:
- Las citas se guardan en `ai_messages.citations` (jsonb) → **sobreviven al recargar** el hilo.
- La respuesta muestra la cita **inline en el rationale** + un bloque "Fuentes".
- Los generadores (swim) pasan `sport_code` + `methodology_code` a `searchKnowledge` para
  aislar el RAG por deporte y metodología.

Migraciones que lo sostienen:
- `20260627190000_knowledge_citation_title.sql` — la RPC `match_knowledge_chunks` ahora
  devuelve `document_title` (necesario para nombrar la fuente en la cita clicable).
  **Gotcha:** requiere DROP+CREATE, no `create or replace` (cambia el tipo de retorno).
- `20260627190200_ai_messages_citations.sql` — columna `citations` jsonb en `ai_messages`.
- `20260829161404_knowledge_edition_and_effective_date.sql` — dos columnas nuevas en
  `knowledge_documents` (`edition` texto libre, `effective_on` fecha — la de vigencia del
  CONTENIDO, no la de impresión del PDF, que puede diferir) + `match_knowledge_chunks` devuelve
  `document_edition`/`document_effective_on` (mismo gotcha DROP+CREATE). Preparado para el
  reglamento de competición de la FETRI; nada se ha ingerido todavía con este dato relleno.

**Texto normativo (reglamentos) — `chunkNormativeText`:** tercer modo de troceo, independiente
de `chunkMarkdown`/`chunkLongDocument` (no un parche dentro de ellos). Corta por capítulo/artículo
("2. CONDUCTA…", "2.1. DEPORTISTAS", o "Artículo 5"/"Art. 5.3"), no por encabezado Markdown — un
PDF de reglamento convertido no marca los artículos como `#`/`##`. El ancla de la cita llega al
ARTÍCULO (capítulo › artículo en el heading), igual que el propio reglamento se cita a sí mismo
("el artículo 2.3"). A diferencia de los otros dos modos, **no descarta secciones por longitud**
(solo secciones genuinamente vacías, con `console.warn`) — un artículo corto sigue siendo
citable, y borrarlo en silencio es el fallo que motivó este modo. Ver el JSDoc de la función en
`lib/knowledge/chunker.ts` para la calibración completa (contrastada contra el reglamento real de
la FETRI, edición 2026) y los tests en `chunker.test.ts`/`citation.test.ts`.

---

## 5. Linaje de versiones (parent_workout_id / source)

Un bloque puede tener una historia de variaciones visible.

| Fichero | Rol |
|---|---|
| `lib/library/version-lineage.ts` | Mapea `source` (coach / llm_variation / voice) + `parent_workout_id` → badge legible + "derivado de #N". **Vivo**: lo importan `block-ladder-view.tsx`, `catalog-map.ts`, `catalog-cell-core.ts` y `save-block-actions.ts`. |
| ~~`components/library/block-versions-panel.tsx`~~ | ⚠️ **Borrado.** La pestaña «Versiones» se retiró el 2026-08-16 por decisión suya («las versiones yo creo que no hace falta que estén»). El 2026-08-18 esta fila decía que «el fichero sigue en el repo» sin llamantes; ya no: se borró en el commit `abad4d0` («tres piezas sin llamante…»), y `BlockVersionsPanel` no aparece en ningún sitio del repo (recomprobado 2026-08-21). El linaje NO se perdió: se lee en la columna «Origen» de la propia escalera. |

Migración: `20260627190100_workout_variation_lineage.sql` — añade `parent_workout_id` + `source`
a la tabla de workouts. (Opcional pendiente: regen `lib/database.types.ts` para estos campos.)

---

## 6. Multi-hilo de conversaciones (ai_conversations.surface)

Cada copiloto (chat general, biblioteca, planificación) tiene sus propios hilos.

- Columna `surface` (`chat` | `library` | `planning`) en `ai_conversations`
  (migración `20260627120000_ai_conversations_surface.sql`, con backfill de hilos antiguos).
- `lib/ai/library-conversation.ts` / `lib/ai/planning-conversation.ts` — cargar/crear hilos por
  superficie, historial de mensajes.
- El panel del copiloto ofrece lista de hilos + "nueva conversación".

> **Gotcha:** `surface` arregló un bug latente por el que `/chat` listaba TODOS los hilos
> (incluidos los de biblioteca/planificación).

Atribución de agente: `ai_messages.agent_id` / `agent_name`
(migración `20260626190000_ai_messages_agent.sql`) registran qué especialista respondió cada turno.

---

## 7. Motor de natación (swim-generator)

Núcleo PURO de generación/variación de natación. El LLM emite cada segmento como **notación de
texto** (que `parser.ts` ya domina) + metadatos estructurados; los **ensambladores** parsean cada
segmento (exigen `status==="parsed"`, si no avisan y descartan) e inyectan stroke/mode/equipment.

| Export en `lib/ai/swim-generator.ts` | Rol |
|---|---|
| `generateSwimSession` | Genera una sesión completa variada (objetivo→entreno). |
| `generateSwimVariation` | Varía una sesión para corregir UNA debilidad; preserva zona+volumen del MAIN. |
| `generateSwimBlock` | Genera un BLOQUE (pieza reutilizable: warmup/drill/main/pull/kick/cooldown). |
| `generateSwimBlockVariation` | Varía un bloque (la palanca de "Mejorar con IA"). |
| `assembleSwimStructure` / `assembleSwimVariation` / `assembleSwimBlock` | Ensambladores: parsean los segmentos del LLM y construyen la `WorkoutStructure` final fiel. |

Soporte:
- `lib/ai/swim-tools.ts` — tools `generate_swim_session`, `vary_swim_session`,
  `generate_swim_block`, `vary_swim_block` (no persisten; devuelven propuesta).
- `lib/ai/swim-agent-prompt.ts` — system prompt del Agente Natación; distingue CREAR (semilla)
  de VARIAR (preservar original + atarlo). Cita inline en el rationale.
- `lib/ai/agent-router.ts` — orquestador: heurística barata + gpt-5-nano solo si ambiguo;
  enruta a Agente Natación / Biblioteca / Planificación dentro de un hilo.
- Anti-repetición: ejemplos reales de la BD + `avoid_signatures` / `mainSignature`.
- Helpers de calidad endurecidos: `cooldownRequirementForZone(zone)` (Z4+→≥300-400m),
  `objectiveMainGuidance(code)` (progresión real / anti-monotonía), `normalizeNotation`
  (quita `\` antes de comilla + comillas unicode) antes de parsear, `isHighIntensityZone`,
  veto de material imposible (`equipmentCoherent`).

> Calidad verificada por el agente `entrenador-juez` (`.claude/agents/entrenador-juez.md`) con
> `scripts/eval/swim-quality-battery.ts`: generate ≈8.4/10, vary ≈8.2/10. La eval del DISEÑO del
> N10 por IA es excelente; la propagación determinista NO sirve para entrenos arbitrarios de IA
> (por eso `propose_family` pide a la IA diseñar los 10 niveles, no se propaga con el motor).

---

## 8. Persistencia del catálogo (catalog-cell-core)

| Fichero | Rol |
|---|---|
| `lib/library/catalog-cell-core.ts` | Núcleo PURO de escritura del catálogo (sin `"use server"`): `upsertCellWithStructureCore` preserva la estructura y asigna variación max+1. |
| `lib/library/catalog-scaffold.ts` | Single source of truth de la grilla: **Z1–Z8 × 5 objetivos × N1–N10** (coordenadas fijas). `validateScaffoldCoord`. |
| `app/(app)/library/swim-catalog-actions.ts` | Server actions del flujo de voz: `structureDictatedWorkout` + `saveDictatedWorkoutToCatalog`. |
| `lib/library/propagate-family.ts` | Familias: materializa N1–N9 desde el canónico N10, respeta locks (`level_locked`/`peldano_locked`). Ver `docs/specs/familia-propagacion-niveles/`. |

> **Gotcha de escritura:** `"use server"` exige que TODO export sea `async`. Los helpers PUROS
> (p.ej. `deriveDictatedDescription`, `catalog-cell-core`) viven en módulos aparte SIN `"use server"`.

---

## 9. Ingesta de libros en el RAG

Ingesta de documentos largos / libros para alimentar el conocimiento citable.

| Fichero | Rol |
|---|---|
| `lib/knowledge/chunker.ts` | Trocea Markdown por H1/H2/H3 en chunks (~600-800 tokens, con overlap). |
| `lib/knowledge/ingest.ts` | Ingesta idempotente: trocea, embeds, reutiliza `document_id` si existe y borra chunks viejos. |
| `lib/knowledge/embedder.ts` | Wrapper `text-embedding-3-small` (vector 1536d). |
| `app/(app)/knowledge/import-book-dialog.tsx` | Dialog de importación (txt/md). |

> **Pendiente:** PDF/EPUB en la ingesta (hoy solo txt/md; PDF=TODO).

---

## 10. Modelo de IA

- Configurado por tarea en `lib/ai/model-config.ts` (mapea `AiTask`→modelo).
- **Esta sección decía lo contrario que el código y PROHIBÍA lo que el código ya
  había hecho** (corregido 2026-08-17). Decía: «se queda en `gpt-5-mini`, NO subir a
  `gpt-5`». La decisión real, con la misma metodología (A/B en
  `scripts/eval/swim-model-ab.ts` (archivo 2026-10-11-scripts-versionados)) y anotada en `lib/ai/model-config.ts`, fue la
  contraria: **`gpt-5` para chat y sesiones de natación**, porque da más variedad y
  es MÁS fiable (`gpt-5-mini` soltaba sesiones sin serie principal) con latencia
  comparable (~60-70 s). Un documento que prohíbe una acción ya tomada es peor que
  uno desactualizado: el siguiente que lo lea «arregla» el motor hacia atrás.
- El catálogo de modelos incluye además `gpt-5.6-sol` y `gpt-5.6-terra`, en uso hoy
  (`lib/ai/bike/warmup-proposals.ts` y los harnesses de `scripts/eval/`).
- **La fuente de verdad es `lib/ai/model-config.ts`**, no esta sección. Antes de
  citar un modelo desde aquí, míralo ahí.

---

## 11. Estado actual y pendientes

**Hecho (todo verde — tsc + eslint + vitest + next build; ~30 commits en main esta sesión):**
- Citas RAG con enlace persistidas + cita inline + ruta de lectura con anclas.
- Modelo dual laps/texto: voz→split→guardar como pieza (coordenada + disciplina + laps editables).
- Generación/variación por BLOQUE + "trabajar en base a" (semilla) + aplicar variación (ligada/reemplazo).
- Multi-hilo (`surface`) + copiloto popup flotante arrastrable.
- Exportar a TrainingPeaks (laps + descripción) en biblioteca / chat / planificación.
- Linaje de versiones visible (badges Coach/IA/Voz + derivado-de).
- Ingesta de libros (txt/md) en el RAG.
- Notación/material endurecidos; segments fieles al ensamblador; `methodology_code` en tools.
- Migraciones aplicadas a `app-entrenamientos` (ref `nlxoxzvtykvjuzbwkubs`): citations,
  workout lineage, `ai_conversations.surface`, cejuela, document_title en RPC.

**Pendientes:**
- 🔲 **MULTIDEPORTE (ciclismo / carrera)** — el mayor gap. Hoy los generadores/variación/dictado
  son de natación. Extraer el motor a una capa por disciplina. Spec en `docs/specs/deporte-multideporte/`.
- 🔲 **Race condition de `variation_index`** al guardar (max+1 no atómico). Chip de tarea `task_d9525e1d`.
- 🔲 **TP en cards de propuesta** (exportar antes de aceptar la propuesta, no solo tras guardar).
- 🔲 **PDF/EPUB** en la ingesta de libros (hoy txt/md).
- 🔲 Re-correr el juez en vivo para confirmar la subida de calidad de la notación (eval con coste).
- 🔲 Smoke en vivo del flujo completo en la app con sesión autenticada.
- 🔲 (Opcional) regen `lib/database.types.ts` para `parent_workout_id` / `source`.

---

## 12. Mapa rápido de ficheros por área

```
Modelo dual laps/texto   lib/workouts/{structure,parser,stringify,reparse-laps}.ts
                         lib/library/dictated-description.ts
Citas RAG                lib/knowledge/{citation,slug,search}.ts · lib/ai/knowledge-tools.ts
                         app/(app)/knowledge/[id]/page.tsx
Linaje                   lib/library/version-lineage.ts · components/library/block-versions-panel.tsx
Multi-hilo               lib/ai/{library,planning}-conversation.ts (ai_conversations.surface)
Motor natación           lib/ai/swim-generator.ts · swim-tools.ts · swim-agent-prompt.ts · agent-router.ts
Persistencia catálogo    lib/library/{catalog-cell-core,catalog-scaffold,propagate-family}.ts
                         app/(app)/library/swim-catalog-actions.ts
Ingesta libros           lib/knowledge/{chunker,ingest,embedder}.ts
                         app/(app)/knowledge/import-book-dialog.tsx
Voz / UI                 lib/ai/{voice,voice-workout-split}.ts
                         components/voice/workout-split-card.tsx
                         components/library/{dictate-piece-dialog,
                           library-copilot-panel,library-workspace,copy-to-trainingpeaks}.tsx
TrainingPeaks            lib/workouts/trainingpeaks-format.ts · components/library/copy-to-trainingpeaks.tsx
Modelo IA                lib/ai/model-config.ts (chat y swim_session = gpt-5; ver §10)
Migraciones              supabase/migrations/2026062619000* .. 2026062719020*_*.sql
```
