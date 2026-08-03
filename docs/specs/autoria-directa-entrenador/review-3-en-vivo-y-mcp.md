# Review 3.0 — en vivo con dev server + plan MCP/BD para agentes

> Fecha: 2026-08-02. Verificado contra `main`@`abec4fe` con el **dev server
> levantado** (localhost:3000) y sesión real en el navegador del preview.
> Método: docs previos (`mapa-procesos-entrenador.md`, `diagnostico.md`,
> `review-2-backlog.md`) + 2 agentes de exploración (mapa UI manual-vs-IA,
> inventario MCP/BD) + recorrido en vivo del plan "Ironman Vitoria 2027"
> (4 mesos / 38 micros / 368 sesiones) + verificación por código de cada
> afirmación. **Cero mutaciones**: la BD es producción; la review fue solo
> lectura (navegar, inspeccionar DOM, abrir pestañas).
>
> Contexto de la sesión: dos agentes de código trabajaban en paralelo en
> `lib/orchestrator/resolve-athlete-ctl.ts` y `lib/strava/metrics-backfill.ts`
> — esta review no tocó esos ficheros ni hizo operaciones git.

---

## 0. Resumen ejecutivo

1. **El arco manual-first avanzó mucho más de lo que los docs reflejan.** Del
   TOP 5 del `review-2-backlog.md` (2026-07-18), **4 de 5 ya están HECHOS** en
   `main` (verificado código + en vivo): edición inline de horas del mesociclo,
   ACWR/rampa en el roster, guardarraíl de pico de sesión
   (`analyzeSessionSpikes`), y "reintentar solo fallidas". Solo queda el #5
   (comunicación bidireccional coach↔atleta).
2. **Las 4 fases de autoría directa funcionan en vivo**: mover asignaciones
   arrastrando (428 elementos "Arrastrable. Suelta sobre un día." en el
   calendario), "Duplicar semana", quick-add montado en la celda, un único
   "Generar semana" consolidado **y además "Generar semanas (IA)" multi-semana**
   (el gap #2 del diagnóstico — "ningún camino rellena más de una semana" —
   está cerrado).
3. Lo que queda de manual-first es una **cola corta y bien definida** (§3):
   comunicación coach↔atleta, editar la sesión ya colocada, gestionar
   mesociclos post-creación, "Aceptar todo" de plan, ⌘K real, plantillas de
   semana, re-periodización tras imprevisto.
4. **MCP/BD (§4): el cuello de botella NO son los embeddings — es la capa
   semántica.** Un modelo potente conectado hoy al MCP oficial de Supabase ve
   ~60 tablas sin `COMMENT ON`, JSONB opacos (`structure`,
   `proposed_assignments`, `drill_config`, `thresholds`) y 20+ RPCs sin
   documentar. El plan propuesto: documentación semántica → COMMENT ON →
   **MCP propio de dominio (propone-no-pisa)** → embeddings solo selectivos.
5. Hallazgos nuevos de esta review en §2 (desplegable con UUID crudo, GETs
   repetidos del documento, la app del coach no gatea por rol).

---

## 1. Verificado EN VIVO (2026-08-02)

| Capacidad | Estado | Evidencia |
|---|---|---|
| Mover asignación ya colocada (drag&drop) | **Funciona** | 428 nodos con `aria-roledescription="Arrastrable. Suelta sobre un día."` en la pestaña Calendario del plan real |
| Duplicar semana | **Presente** | Botón "Duplicar semana" en la cabecera del calendario |
| Generación IA multi-semana | **Presente** | Botón "Generar semanas (IA)" (plural) junto a "Generar semana"; diálogo con "reintentar solo fallidas" (`generate-meso-weeks-button.tsx:34-41`) |
| Un solo botón "Generar semana" en cabecera | **Consolidado** | Solo 1 en header (antes 3 caminos con mecánicas distintas) |
| Quick-add en la celda | **Montado** | `quick-add-popover` importado por `day-cell.tsx` y `microcycle-grid.tsx` |
| Pestaña activa sobrevive a refresh | **Arreglado** | FIX C Review 2.0: tab en URL (`?tab=…`, `periodization-detail-tabs.tsx:105-115`) |
| Edición inline horas/objetivo del mesociclo | **Hecho** | "Edición inline (Obj1) — primitivo compartido" (`mesocycle-bar.tsx:98,127`) |
| ACWR/rampa en el roster | **Hecho** | `lib/athletes/roster-queries.ts:30,487` (real + ancla planeada) |
| Guardarraíl pico de sesión individual | **Hecho** | `analyzeSessionSpikes`, señal `session_spike` (`lib/coaching/principles.ts:21-22,77`) |
| Frescura de umbrales | **Hecho** | `FreshnessLabel` en `athlete-thresholds-card.tsx:198,306,463,609` |
| Clonar plan completo a otro atleta | **Presente** | Botón "Clonar a otro atleta" en cabecera (commit `505284f`) |
| Copiloto lateral con quick-actions + voz | **Presente** | 5 quick-actions + "Asistente de planificación por voz" + sugerencias contextuales del plan |
| Cabina (horas vs objetivo, ECO, semanas al A, avisos) | **Presente** | KPIs en la cabecera del plan con desvío % contra objetivo |

Nota de método: la sesión del preview era **atleta.demo** (ver §2.3), que por
RLS ve su propio plan — suficiente para verificar toda la superficie de
planificación. El roster/dashboard con atletas reales no se pudo ver en vivo
(esa cuenta tiene 0 atletas); su estado viene de código + backlog-2.

## 2. Hallazgos nuevos de esta review

### 2.1 Desplegable con UUID crudo en la pantalla del plan (P2, cosmético pero muy visible)

En la vista del plan aparece un `<select>`/trigger mostrando
`a328f334-d204-41c7-9eef-56a3ebe3bf2e▼` como etiqueta (junto a "Base▼" y
"El del perfil del atleta▼", zona de asignar objetivo del bloque). Un
identificador interno no debe ser jamás el label. Localizar el componente
(probablemente selector de objetivo/período en la zona de objetivos del
calendario) y renderizar el nombre humano.

### 2.2 GETs repetidos del documento completo (a reconfirmar en navegador visible)

Durante la review, los logs del dev server mostraron **ráfagas de 8-10 GET
idénticos** del documento completo (`/dashboard`, y
`/periodization/[id]?tab=porValidar`), cada uno con 2-8s de
`application-code` (queries reales contra Supabase). Sin errores de consola.
Se descartó por código que haya polling con `router.refresh()`/
`location.reload` (los únicos `setInterval` de la app son cuentas atrás
locales de "deshacer" en `proposal-card.tsx:229` y
`proposal-batch-card.tsx:136`). El entorno de la review era anómalo (panel de
navegador sin componer), así que **puede ser artefacto del entorno** (HMR/dev
overlay de Next 16 + pestaña de fondo). Acción: reproducir con el navegador
normal mirando la pestaña Network; si reproduce, es un problema de coste
serio (cada ciclo re-renderiza el árbol RSC completo del plan).

### 2.3 La app del coach no gatea por rol (P2-P1, decisión de producto)

Con sesión de **atleta.demo** (rol atleta), la app del coach renderiza la
superficie completa de coach: dashboard con copy de coach ("Sin atletas
todavía"), y el plan propio con botones "Generar semana", "Clonar a otro
atleta", "Editar". RLS limita los DATOS (0 atletas listados, solo su plan
visible) y las actions fallarían al escribir, pero la SUPERFICIE confunde —
es exactamente la trampa que ya mordió una vez ("la biblioteca vacía era
sesión de atleta demo, no un bug"). Recomendación barata: en
`app/(app)/layout.tsx`, si `profile.role === "athlete"`, redirigir a
`/perfil` (o mostrar banner permanente "estás viendo como atleta"). Esto
también protege el norte "app del entrenador": la cuenta con la que se abre
define qué producto se ve.

### 2.4 Artefacto de entorno (no bug): página "en blanco" con panel sin componer

`innerText` devuelve vacío cuando el panel del preview no está compuesto;
`textContent` contiene todo. No es un bug de la app — se documenta para
futuras reviews automatizadas: leer DOM con `textContent`/queries, no con
`innerText`, y las micro-interacciones (popovers Radix) no abren con clicks
sintéticos en panel oculto.

## 3. Cola manual-first restante (rankeada, tras descontar lo ya hecho)

Lo ya HECHO del backlog-2 (TOP 5: #1, #2, #3, #4) queda fuera. Ranking por
impacto-en-el-día-a-día / esfuerzo:

| # | Hueco | Origen | Esfuerzo | Nota de diseño |
|---|---|---|---|---|
| 1 | **Comunicación bidireccional coach↔atleta** (responder a un feedback, hilo por sesión) | backlog-2 #5, gap #1 del mapa | L | `/perfil` ya es la superficie del atleta en este repo; falta tabla de hilo + RLS por vínculo. Desbloquea también sRPE (punto de captura natural) |
| 2 | **Editar la sesión YA colocada** (estructura/bloques inline desde el calendario) | agente UI (gap crítico #1) | M | `assignment-detail-sheet.tsx` muestra `structure` solo-lectura; hoy el camino es borrar→biblioteca→re-asignar. Reusar el builder de `/sessions` embebido en el sheet |
| 3 | **Mesociclos post-creación: añadir / quitar / reordenar** | agente UI (gaps #2-3) | M | "Añadir mesociclo" existe SOLO en las superficies de creación (`conversational-periodization.tsx:1595`, `new-periodization-dialog.tsx:982`); `updateMesocycle` ya edita fechas/fase/horas — falta add/delete/reorder en `/periodization/[id]` |
| 4 | **"Aceptar todo" a nivel de PLAN** | diagnóstico #6 | S | Sigue siendo por `batch_id` (`periodization-proposals-panel.tsx:160-182`, aria-label "del batch"). Con generación multi-semana ya existente, aceptar N semanas exige N clics |
| 5 | **⌘K búsqueda real de contenido** (atletas/planes/entrenos) | diagnóstico #7 | S-M | TODO literal sigue en `command-palette.tsx:133`. Con el catálogo a 2.672 workouts, saltar por nombre es el atajo de navegación más rentable |
| 6 | **Plantillas de semana con nombre, reutilizables entre planes/atletas** | mapa T2, backlog-2 #9 | M | `duplicateMicrocycleAssignments` copia solo dentro del mismo plan; "Clonar a otro atleta" (505284f) cubre el plan ENTERO — falta la granularidad semana |
| 7 | **Re-periodización asistida tras imprevisto** (lesión/parón >10-14 días) | mapa E5, backlog-2 #12 | L | Sigue sin existir (grep 2026-08-02). Apoyarse en `build-default-macro.ts`/`compose-mesocycle.ts`; la regla "cuánto retroceder" es lo que hay que diseñar (doctrina Friel/TP ya en memoria) |
| 8 | **Bulk actions del roster + feed "qué pasó ayer"** | mapa T3/D1, backlog-2 #10-11 | M | Ambos son agregación sobre datos ya existentes |
| 9 | **Ritual de cierre de semana/bloque + panel de individualización** | backlog-2 #7-8 | M | Composición de señales ya construidas (TSB/ramp/ACWR/frescura/por-validar) en una pantalla |
| 10 | **sRPE (columna muerta) + recordatorios automáticos** | backlog-2 #6/#13 | M/L | sRPE depende de #1 para el punto de captura; recordatorios requieren infra nueva (cron + email/push) |

**Sugerencia de próxima cola (3 items):** #2 + #3 + #4 — los tres viven en la
misma pantalla (`/periodization/[id]`), son S/M, y juntos completan la
sensación TrainingPeaks de "todo se edita donde se ve" sin depender de la IA.
El #1 (comunicación) es el de más impacto pero merece diseño propio (tabla,
RLS, superficie en ambos lados) — arrancarlo como spec, no como quick-win.

## 4. MCP / que los modelos potentes entiendan la BD

### 4.1 Estado hoy (inventario verificado)

- **MCP configurado** (`.mcp.json`): Supabase oficial
  (`project_ref=nlxoxzvtykvjuzbwkubs`, **`read_only=false`**, features
  completos), Notion, Vercel, GitHub. **No existe MCP propio del proyecto.**
- **BD**: 101 migraciones (última 2026-08-02), ~60 tablas en 9 dominios
  (atletas, periodización, meso, micro, workouts, zonas, IA/propuestas,
  knowledge/RAG, Strava). `lib/database.types.ts` regenerado HOY (100%
  tablas + funciones).
- **RAG existente**: pgvector 1536 + HNSW, `match_knowledge_chunks()`
  (threshold 0.35), OpenAI `text-embedding-3-small`, ingesta idempotente
  (`lib/knowledge/{embedder,ingest}.ts`). Indexados: 9 documentos de doctrina
  (zonas, objetivos, escaleras, planificación, 5 metodologías). Filtros por
  categoría/metodología/deporte.
- **RPCs**: 20+ (orchestrate_macro/meso/micro_commit, accept_batch_atomic,
  filter_workouts, match_knowledge_chunks, seed_microcycle_plan_volume…),
  **ninguna documentada fuera del SQL**.
- **Dureza en BD** (`workout_hardness_metrics`, commit 427dd22): construida
  explícitamente "lista para que la consulten agentes" — todavía sin
  consumidor agente.

### 4.2 Los huecos reales (por qué un modelo potente hoy va a ciegas)

1. **JSONB opacos sin esquema documentado**: `workouts.structure` /
   `workout_blocks.structure` (el árbol de pasos — EL dato central),
   `ai_plan_proposals.proposed_assignments`, `progression_rules`,
   `proposed_workout_structure`. Un LLM no puede escribir/interpretar estos
   campos sin ingeniería inversa. *(Corrección 2026-08-02: este informe citaba
   también `session_segments.drill_config` y `zone_definitions.thresholds` —
   NO EXISTEN; error del inventario inicial, ver
   `docs/bd/JSONB_SCHEMAS.md` § "columnas que NO existen".)*
2. **Cero `COMMENT ON`** en 101 migraciones → el MCP oficial de Supabase
   (que expone comentarios en `list_tables`) no puede transmitir semántica.
3. **Sin referencia de RPCs** (firmas, parámetros JSONB esperados, errores).
4. **Semántica de dominio no legible**: valores válidos de `loading_pattern`,
   `microcycle_type` (CARGA/IMPACTO/REC), códigos de metodología, RLS (quién
   ve/edita qué).
5. **El catálogo no es buscable semánticamente** (2.672 workouts sin
   indexar) — aunque OJO: la búsqueda determinista por coordenada+dureza del
   `rung-generator` es MEJOR que embeddings para su caso de uso.

### 4.3 Plan propuesto (en orden; F0 desbloquea todo lo demás)

- **F0 — Capa semántica documental** (S, sin código de producto):
  1. `docs/bd/DATABASE_SCHEMA.md`: tabla→propósito, columnas clave,
     relaciones, RLS resumido por rol.
  2. `docs/bd/JSONB_SCHEMAS.md`: esquema + **ejemplos reales** (de fixtures
     de tests) de `structure`, `proposed_assignments`, `progression_rules` y
     demás JSONB vivos. **HECHO 2026-08-02.**
  3. `docs/bd/RPC_REFERENCE.md`: firma + params + return + ejemplo por RPC.
  4. Migración de `COMMENT ON TABLE/COLUMN` para las ~25 tablas núcleo →
     cualquier modelo conectado por el MCP oficial los ve al instante.
- **F1 — MCP propio de DOMINIO** (M): servidor MCP del proyecto (route
  handler en la propia app Next o paquete `mcp/` con
  `@modelcontextprotocol/sdk`) con tools tipadas que REUSAN `lib/`:
  `get_athlete_context`, `get_plan_state(periodization_id)`,
  `search_catalog(coordenada, dureza, nivel)`, `measure_hardness`,
  `find_or_generate_rung`, `list_methodologies/phases/zones`, y
  `propose_assignment`/`propose_week` que **crean propuestas pending**
  (doctrina propone-no-pisa: el MCP NUNCA escribe directo — el coach acepta
  en la cola "Por validar" ya existente). Postura de seguridad: lectura +
  propuesta; service-role solo server-side; auth por token de coach.
- **F2 — Embeddings selectivos** (S, solo si F1 revela el caso de uso):
  indexar resúmenes de los 2.672 workouts del catálogo (coste ~céntimos con
  text-embedding-3-small) para "sesiones parecidas a <texto libre>" — medir
  con un eval de recall ANTES de sembrar más contenido (existe
  `eval/rag-recall-probe`). No indexar lo que el SQL determinista ya resuelve
  mejor (coordenada, dureza, nivel, volumen).
- **F3 — Un solo contrato**: servir las MISMAS tools del MCP al copiloto
  interno (chat) para no mantener dos catálogos de herramientas divergentes.
- Recomendación de seguridad inmediata (S): bajar el MCP oficial de Supabase
  a `read_only=true` en `.mcp.json` una vez exista el MCP de dominio — las
  escrituras siempre por propuestas.

## 5. Estado operativo al cierre de la review

- Dev server del entrenador queda levantado en `localhost:3000`.
- La sesión del navegador del preview sigue siendo **atleta.demo** — para
  reviews visuales como coach, iniciar sesión manualmente con la cuenta de
  coach en esa pestaña (esta review no puede introducir credenciales).
- Sin cambios de código ni de BD; los dos agentes paralelos
  (`lib/orchestrator/`, `lib/strava/`) no fueron tocados.
