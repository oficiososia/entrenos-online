# Auditoría de huecos UI vs. objetivos del producto

Fecha: 2026-07-16. Alcance: `app/(app)/**` + `components/**` del **copiloto del
entrenador**. Metodología: lectura exhaustiva de código (no ejecución de dev
server — auditoría estática, ver nota al final), contrastada contra
`docs/ARQUITECTURA-copiloto.md`, `docs/ESTRUCTURA.md`,
`docs/_archivo/specs/auditoria-interfaz-entrenador.md` (auditoría previa de BUGS —
punto de partida, no se repite aquí salvo cuando el bug también es el hueco),
`docs/specs/familia-propagacion-niveles/design.md`,
`docs/specs/planificacion-3-capas/arquitectura.md`, y
`docs/specs/copiloto-individualizacion/*`. **Ningún código fue modificado.**

Esto es una auditoría de **HUECOS DE FUNCIONALIDAD/FLUJO** — qué le falta a la
UI para cumplir cada objetivo del producto — no de calidad de código ni de
estética. Convención de prioridad: **P0** = el objetivo no se puede cumplir
sin esto · **P1** = se puede cumplir pero degradado/enterrado/parcial · **P2**
= pulido.

---

## Mapa de la UI actual (referencia rápida)

Rutas de `app/(app)/`: `dashboard` · `athletes` (+`[id]`, `[id]/analysis`) ·
`library` (+`new`, `blocks/[blockId]`, `admin/regenerate`,
`admin/migrate-families`) · `periodization` (+`nueva`, `[id]` con tabs
**Foto**/**Calendario**, `comparar`) · `knowledge` (+`new`, `[id]`,
`[id]/edit`) · `metodologias` · `agentes` · `chat` (+`[id]`) · `sessions/new`
· `settings` · `usage` · `perfil`.

Dos copilotos con patrones de interacción **distintos**: en `/library`,
`FloatingCopilot` (popup flotante arrastrable, `components/library/floating-
copilot.tsx`, montado solo en `components/library/library-workspace.tsx`); en
`/periodization/[id]`, un panel lateral fijo (`components/periodization/
planning-copilot-panel.tsx`), no flotante, con voz push-to-talk (Espacio) +
un FAB/drawer de voz legado que ahora es alias del mismo panel
(`periodization-voice-fab.tsx`/`periodization-voice-drawer.tsx`). Ambos
reutilizan `components/chat/chat-thread.tsx` / `chat-message.tsx` (incluida
la lista de citas RAG "Fuentes").

---

## Objetivo 1 — Plan editable de 3 vías (celda + coach + copiloto)

**Estado: PARCIAL.** El objetivo describe 5 sub-flujos (a-e); en la práctica
**(a), (b) y (c) convergen en el mismo mecanismo** (texto al copiloto →
tool-call → card de confirmación en el hilo de chat), no son 3 vías
independientes. Solo (e) es un camino verdaderamente distinto.

| Sub-flujo | Estado | Evidencia |
|---|---|---|
| (a) Editar volumen total y que el resto se adapte | **Solo vía copiloto** | `adjust_plan_volume` / `adjust_global_volume` / `adjust_microcycle_load` son tool-calls cuyo resultado (`components/periodization/adjust-plan-volume-card.tsx`, `global-volume-adjust-card.tsx`, `adjust-microcycle-load-card.tsx`) **solo se renderiza dentro de `components/chat/chat-message.tsx`**. No existe ningún control directo (slider/input) fuera del chat. `components/periodization/mesocycle-bar.tsx:34` tiene un `// TODO: edición inline de weekly_hours_target del mesociclo desde aquí` — **nunca implementado**: la barra del mesociclo en la línea de tiempo no se puede arrastrar ni editar. |
| (b) Copiloto propone mesociclo desde brief | **Existe, sin entrada dedicada** | `compose_mesocycle` (`lib/ai/tools.ts:3948-4020`, envuelve `lib/periodization/compose-mesocycle.ts`) — Modo B (preview sin persistir, el coach confirma). Solo se dispara si el coach lo pide por texto; no hay botón/quick-action en `planning-copilot-panel.tsx` que lo mencione explícitamente (los 5 `quickActions` de líneas 155-179 son "Planifícame esta semana", "Analiza el microciclo", "¿Qué falta esta fase?", "Ajustar volumen", "Cambiar tipo de semana" — ninguno dice "proponme un mesociclo"). |
| (c) "Quiero 2 sesiones de Z4/semana" | **Ausente tal cual; existe una aproximación distinta** | No hay ningún tool que fije un **conteo de sesiones** por zona/semana. Lo más cercano son `shape_foto_distribution` (reparte **% de tiempo** por zona, no nº de sesiones) y `set_period_objective` (texto libre 1-280 car. por disciplina/rango de semanas, interpretado cualitativamente — formulario en `components/periodization/coach-dials-panel.tsx:378-496`). Un coach que pida literalmente "2 sesiones de Z4" depende de que el LLM lo traduzca a `shape_foto_distribution`/`adjust_microcycle_load`, sin garantía de que el resultado sea "2 sesiones" y no "más % de Z4 repartido en las sesiones existentes". |
| (d) Enseñar entrenos del catálogo | **Existe** | `add-assignment-sheet.tsx` tiene pestaña "Del catálogo" (ya documentada en la auditoría previa, P1-7) + tool `explain_workout` en el chat. |
| (e) Editar desde las celdas del calendario/tabla | **Existe** | Celdas de zona de la foto (`upsertZoneDistribution`, `components/periodization/periodization-foto.tsx:477`), drag&drop de asignaciones en el Calendario (`assignWorkout`/`moveAssignment`/`deleteAssignment`, `app/(app)/periodization/actions.ts`). |

**Qué falta:** un control de edición directa (no-chat) para volumen total /
horas semanales — el `TODO` de `mesocycle-bar.tsx:34` es el hueco concreto.
Un tool/control explícito de "N sesiones de zona X por semana" — hoy no
existe ese contrato, solo aproximaciones por % de tiempo.

**Dónde:** `components/periodization/mesocycle-bar.tsx:34` (edición inline
pendiente) · `lib/ai/tools.ts` (falta tool de conteo de sesiones) ·
`components/periodization/planning-copilot-panel.tsx:155-179` (quick actions
no mencionan "proponme un mesociclo").

**Prioridad: P1.** El coach puede lograr casi todo esto hoy, pero siempre
pasando por texto al copiloto — la promesa de "3 vías" reales no se cumple;
la vía "coach directo" (a) está más incompleta que las otras.

---

## Objetivo 2 — Sesiones descompuestas (calentamiento + principal + suave intercambiables)

**Estado: EXISTE**, y más completo/descubrible de lo que sugiere el encargo.

- Modelo: una sesión (`workout_sessions`) tiene `segments` con
  `segment_kind` `warmup`/`main`/`cooldown`. El calendario ya lo muestra
  **directamente en la tarjeta compacta**, no solo en detalle:
  `components/periodization/assignment-card.tsx:211-259`
  (`SessionCardBody` → 3 `SegmentChip`, uno por segmento, con icono
  Flame/Target/Snowflake).
- Swap real: `components/library/block-warmup-cooldown-picker.tsx` (default
  por bloque de catálogo, en `app/(app)/library/blocks/[blockId]/page.tsx`) +
  `components/periodization/assignment-warmup-cooldown-override.tsx` (override
  por asignación individual, en `assignment-detail-sheet.tsx`), con badges de
  procedencia ("herencia bloque" / "override") resueltos por
  `lib/library/warmup-cooldown-resolver.ts` (precedencia override > default
  del bloque > ninguno — puro, testeado).
- Descubribilidad de catálogo: `components/library/library-sidebar.tsx:28-29`
  ya trata "Calentamientos" y "Cooldowns" como tipos de primera clase
  (`/library?type=warmup`, `/library?type=cooldown`), separados de "Bloques".

**Qué falta:**
1. El mecanismo solo aplica a asignaciones basadas en `workout_sessions` (con
   `segments`). La mayoría de celdas del catálogo (`catalog-sheet.tsx`, el
   grid Z1-Z8 × objetivo × N1-N10) son `workout_blocks` sueltos sin
   descomposición — no hay ningún indicador en el grid de qué bloques SÍ
   tienen calentamiento/vuelta a la calma vinculados y cuáles no.
2. El contenido que alimenta esto (p.ej. `default_warmup_session_id` en la
   familia Z4 de natación) está en fase de sembrado — `scripts/eval/seed-z4-
   swim-decomposed.ts` (sin trackear en git) es **dry-run por defecto**, no
   aplicado aún (confirma memoria del proyecto: "lote Z4 natación... PARA
   REVISIÓN sin sembrar"). Es un hueco de **contenido**, no de UI, pero
   explica por qué el mecanismo puede sentirse vacío hoy en natación Z4.

**Dónde:** `components/library/catalog-sheet.tsx` (falta indicador de
"tiene calentamiento/cooldown vinculado").

**Prioridad: P2.** El flujo central (ver + cambiar) está bien resuelto y
descubrible; el hueco es cobertura/indicador, no ausencia de mecanismo.

---

## Objetivo 3 — Modos de bloque (base/calidad/descarga/afinamiento)

**Estado: EXISTE pero mal ubicado — hueco de arquitectura de información.**

El picker está completo y bien hecho: `components/periodization/mesocycle-
mode-panel.tsx` — selector de modo con hint explicativo por modo, toggle de
"prioriza disciplina" (limitador por bloque), preview de impacto
(`previewMesocycleBlockMode`) antes de aplicar (`saveMesocycleBlockMode`),
respeta microciclos con edición manual/objetivo activo. Migración
`supabase/migrations/20260714130000_mesocycle_block_mode.sql`.

**Qué falta — descubribilidad:** para llegar a él, el coach debe: (1) abrir
el panel del copiloto en `/periodization/[id]`, (2) expandir el `<details>`
colapsado por defecto etiquetado **"Individualización"**
(`components/periodization/planning-copilot-panel.tsx:234-249`), (3) dentro,
`CoachDialsPanel` renderiza `MesocycleModePanel` como su **cuarta sección**
(`components/periodization/coach-dials-panel.tsx:364-365`, tras "Diales del
coach", antes de "Periodización inversa" y "Objetivos activos"), (4)
re-seleccionar el mesociclo de un `<Select>` propio que duplica información
ya visible en la línea de tiempo. **`components/periodization/mesocycle-
bar.tsx` — el bloque visual en la línea de tiempo — no tiene NINGUNA
referencia a "mode"** (confirmado por grep): no hay badge de color/etiqueta
que diga qué modo tiene un mesociclo, ni clic-directo para fijarlo. Un coach
que mira la línea de tiempo no tiene ninguna pista de que "modos de bloque"
existe, y mucho menos de qué mesociclos ya lo tienen fijado — y cuando lo
encuentra, está bajo una etiqeta ("Individualización") que no describe lo
que es (un modo de bloque no es individualización del atleta).

**Dónde:** `components/periodization/mesocycle-bar.tsx` (añadir badge de
modo + entrada directa) · `components/periodization/planning-copilot-
panel.tsx:234-249` (repensar el label/ubicación del `<details>`, o sacar
"Modo de bloque" a su propia sección visible, no anidada dentro de
"Individualización").

**Estado (2026-07-17):** HECHO — commits `c63338d` (badge de modo + acceso directo en
`mesocycle-bar.tsx`) + `84c61a9` (cableado del badge en el call site real,
`periodization-timeline.tsx`, que no pasaba los props necesarios y dejaba el badge sin
pintar en producción).

**Prioridad: P1.** Funcionalmente completo; en la práctica, oculto —
probablemente el hueco de descubribilidad más severo de los tres controles
del panel del copiloto (diales / modo / inversa), porque además está
mal-etiquetado semánticamente.

---

## Objetivo 4 — Familias y niveles / rescalado por nivel

**Estado: MAYORMENTE EXISTE dentro del grid**, con piezas construidas y
**huérfanas** (sin ningún punto de entrada en la UI).

Lo que SÍ está bien resuelto, en `components/library/catalog-sheet.tsx`:
niveles N1-N10 como columnas (N10 resaltado, `bg-primary/10`, líneas
774-787), celdas derivadas N1-N9 atenuadas (`opacity-60`, estado `"auto"`,
línea 1088-1123) vs. "fijado"/`level_locked` (override, líneas 1051-1123),
toggle de lock por nivel Y por peldaño (`peldano_locked`, líneas 1723-1737),
toast "Familia re-sincronizada · N niveles" tras guardar N10 (líneas 1373,
1611) — esto coincide casi exactamente con el diseño de
`docs/specs/familia-propagacion-niveles/design.md` §6 (adaptado: niveles en
columnas en vez de filas, pero el mismo efecto — N10 protagonista, derivados
atenuados, override explícito).

**Qué falta — 3 piezas construidas sin ningún punto de entrada:**

1. **`components/library/family-scaling-rule-pane.tsx` (355 líneas) está
   100% huérfano.** Implementa el F6 del design doc completo (3 estados:
   vacío/pendiente/aceptado, pedir regla a la IA, editar, aceptar/rechazar) y
   sus server actions (`requestAiFamilyScalingRule` / `acceptFamilyScalingRule`
   / `rejectFamilyScalingRule` en `app/(app)/library/families/[familyId]/
   actions.ts`, con test propio) **existen y funcionan**, pero **ningún
   componente de la app lo importa** (confirmado por grep en todo el repo,
   excluyendo worktrees). El coach no tiene forma de ver o editar la regla de
   escalado custom de una familia (`workout_families.scaling_rule`) desde
   ningún sitio — solo corre el default determinista.
   **Estado (2026-07-17): HECHO** — commit `c77b7d1` añade `FamilyScalingRuleTrigger`
   (botón + Sheet) en `blocks/[blockId]/page.tsx`, sección nueva "Escalado entre
   niveles (familia N1→N10)"; el pane ya no es huérfano.
2. **No existe `app/(app)/library/families/[familyId]/page.tsx`** — solo
   `actions.ts` + `actions.test.ts`. La familia como entidad no tiene vista
   propia; solo es visible implícitamente como una columna del grid de
   `catalog-sheet.tsx`.
3. **`FamilyLevelsModal`** (ver los 10 niveles juntos) solo se usa dentro de
   `components/library/family-proposal-card.tsx` — es decir, únicamente
   cuando la IA **propone una familia nueva** en el chat, antes de guardar.
   Para una familia ya guardada, no hay forma de reabrir esa vista-resumen
   (el coach tiene que reconstruirla mentalmente mirando columna por columna
   en el grid).
4. **`/library/admin/migrate-families`** (migración retroactiva,
   `components/library/family-migration-client.tsx`, spec §7) no tiene
   **ningún enlace** desde `library-sidebar.tsx` ni `library-topbar.tsx` —
   solo alcanzable escribiendo la URL a mano.
   **Estado (2026-07-17): HECHO** — commit `c77b7d1` añade el enlace desde
   `library-sidebar.tsx`.

**Dónde:** `components/library/family-scaling-rule-pane.tsx` (conectarlo
desde algún punto de `catalog-sheet.tsx` o `blocks/[blockId]/page.tsx`, p.ej.
un botón "Regla de escalado" en la celda N10) · `components/library/library-
sidebar.tsx` (enlace a migración).

**Prioridad: P1** para el scaling-rule huérfano (feature completa, cero
retorno de la inversión de build porque nadie puede llegar a ella) · **P2**
para el enlace de migración (herramienta de uso puntual, no de flujo diario).

**Estado global (2026-07-17): PARCIAL.** Puntos 1 y 4 (los dos con prioridad asignada
arriba) HECHOS en `c77b7d1`. Puntos 2 (`app/(app)/library/families/[familyId]/page.tsx`
sigue sin existir) y 3 (`FamilyLevelsModal` sigue solo alcanzable desde
`family-proposal-card.tsx`, sin forma de reabrirla para una familia ya guardada) **siguen
pendientes** — no se tocaron en `c77b7d1` ni en ningún commit posterior verificado.

---

## Objetivo 5 — Individualización (tabla/diales del atleta)

**Estado: PARCIAL — el coach controla las ENTRADAS, no ve el ESTADO
calculado.** Este es el hueco más profundo de los 8 auditados porque el
propio proyecto ya diseñó, revisó con 3 expertos y **decidió qué construir**
(`docs/_archivo/specs/copiloto-individualizacion/revision-mockup.md`), y lo que se
envió a producción es un subconjunto bastante más pobre que lo aprobado.

**Lo que existe (entradas del coach):**
- `components/athletes/athlete-form.tsx:701-755` — "Limitador de rendimiento
  por disciplina" (D-A), declarado por el coach, con badge de origen e
  historial por campo.
- `components/athletes/athlete-form.tsx:757+` — captura de género/ciclo
  menstrual (D-F, "V1: solo captura").
- `components/periodization/coach-dials-panel.tsx` — 3 diales de PLAN
  (volumen vs. intensidad, progresión base vs. específico, énfasis del
  limitador), con preview/aplicar. Genéricos, a nivel de plan completo, no
  del atleta individual per se.
- `components/athletes/athlete-thresholds-card.tsx` — umbrales por disciplina
  (pace/W·kg), editables.
- `components/strava/pmc-chart.tsx` / `components/profile/profile-pmc-card.tsx`
  — CTL/ATL/TSB (forma/fatiga/frescura), visible en `/perfil` (vista del
  propio atleta) y en `/athletes/[id]`.
- Sub-score de calidad "Afinamiento" (`taper_compliance`) — solo-lectura,
  visible únicamente dentro del wizard de revisión de fase
  (`components/periodization/ai-phase-wizard.tsx:89`), no en un panel
  permanente.

**Lo que el mockup aprobado pedía "conservar" y NO se construyó:**
`revision-mockup.md` §2 dice literalmente: *"Panel de individualización:
umbrales **con fecha y frescura**, limitador, ramp rate vs tolerancia. Es
justo lo que se le pide a una herramienta pro."* Verificado en el código
actual:
- **`athlete-thresholds-card.tsx` no tiene NINGÚN campo de fecha/antigüedad**
  (grep de `fecha|updated_at|hace \d|días|stale|vigente` sobre el fichero
  completo: 0 resultados). El propio hallazgo P2.4 del review ("el aviso >90
  días no se ve en acción") sigue sin resolver — el coach no tiene forma de
  saber si un umbral (FTP, ritmo) está caducado, ni ve el derivado
  (p.ej. FTP→W/kg) para validarlo de un vistazo.
- **No hay "ramp rate vs. tolerancia" ni "ACWR" visible por semana** en
  ningún sitio del calendario/foto — el `plan-quality-score.ts` calcula
  `ramp_rate` como sub-score interno (solo se ve en el wizard, no en
  operación semana a semana).
- **No hay columna TSB/forma proyectada integrada en la tabla-foto** (el PMC
  existe pero vive aparte, en el perfil/ficha del atleta, no junto a las
  semanas que el coach está planificando).
- El "sesgo" que resulta de declarar un limitador (`athlete-form.tsx:752`,
  "Sesgo proporcional a la brecha del limitador") se aplica **silenciosamente**
  al plan — no hay ningún sitio donde el coach vea el valor resultante del
  sesgo aplicado esa semana.

**Dónde:** `components/athletes/athlete-thresholds-card.tsx` (añadir
fecha/frescura por umbral) · `components/periodization/periodization-
foto.tsx` (columna TSB/forma + ramp/ACWR por fila, tal como pedía el
review) · un panel de individualización real (separado de "diales de plan")
que muestre el estado computado, no solo los inputs.

**Prioridad: P1.** El motor de individualización (sesgo/rampa/taper/frescura)
está construido y probado (memoria del proyecto: "F0-F5+gates HECHOS...
corrección 98, diversidad 60"), pero el coach opera sobre él a ciegas: puede
declarar inputs y ver el resultado final en el plan, pero no puede
**auditar** por qué el motor decidió lo que decidió, ni saber cuándo un dato
de entrada (umbral) está desactualizado.

---

## Objetivo 6 — Foto de planitud / reparto de volumen

**Estado: EXISTE.** Botón "Rellenar foto" (`components/periodization/
periodization-foto.tsx:682`), edición de celdas de distribución de zona
(`upsertZoneDistribution`, línea 477), toggle TSS/ECO (confirmado en
auditoría previa y memoria del proyecto). Comparte los controles de
volumen/diales de los Objetivos 1 y 5 (mismo panel).

**Qué falta:** la Fase F3 de `docs/specs/planificacion-3-capas/
arquitectura.md` — **"Cola de validación del coach"** — está explícitamente
marcada **PENDIENTE** en el propio doc: *"Panel por meso 'entrenos generados
a validar' con aprobar/editar/descartar."* Hoy, cuando el motor rellena un
hueco del catálogo con un entreno adaptado (`resolveOrGenerate`), el coach
solo ve una nota inline (`⚙ GENERADO: adaptado de Zx…` en
`custom_description`) y un aviso agregado en el panel de avisos
(`generatedContentWarning`/`plan-warnings.tsx`) — pero **no hay ningún panel
donde revisar, aprobar o descartar en bloque** esos entrenos generados
(confirmado en BD por el propio doc: "26/228 marcadas"). El plan queda
completo pero con contenido no-biblioteca sin cola de revisión.

**Dónde:** nuevo panel/tab cerca de `app/(app)/periodization/[id]/page.tsx`
(tabs actuales: solo "Foto" y "Calendario",
`components/periodization/periodization-detail-tabs.tsx:41-42`) o dentro de
`periodization-foto.tsx`.

**Prioridad: P1.** Es un hueco ya identificado y priorizado por el propio
proyecto (no es un descubrimiento nuevo de esta auditoría), pero sigue
bloqueando la promesa de "propone-no-pisa" para el contenido generado: hoy
se pisa/asigna directo, sin aprobación.

**Estado (2026-07-18): HECHO en lo esencial, con una pieza deploy-gated.** Commit
`f435731` añade la pestaña "Por validar" (`ValidationQueuePanel`), detecta el marcador
`⚙ GENERADO:` en `custom_description` (sin query nueva) y agrupa por mesociclo;
Editar/Descartar están cableados a las acciones existentes
(`AssignmentDetailSheet`/`deleteAssignment`). Commit `6c3e2a8` (P0) corrigió un crash de
`/periodization/[id]` que `f435731` había introducido (helpers puros exportados desde un
módulo `"use client"` — Next.js trata TODOS los exports de un módulo `"use client"` como
client references; el fix movió `isGeneratedPendingAssignment`/`countGeneratedPending` a
`lib/periodization/validation-queue.ts`, un módulo plano importable desde Server y Client
Components). **Pendiente:** el botón "Aceptar" queda deshabilitado con tooltip — no hay
columna de BD para persistir "validado" (`is_generated`/`validation_status` son solo
propuesta, nunca migrados); requiere schema nuevo, en curso.

---

## Objetivo 7 — Copiloto RAG citado

**Estado: EXISTE, bien surfaced.** Citas con "Fuentes" + enlace profundo
(`components/chat/chat-message.tsx:897-990`, `CitationsList`), dictado de voz
con entrada visible en la cabecera de `/library`
(`DictatePieceDialog` en `app/(app)/library/page.tsx`), linaje de versiones
en el detalle de bloque (`BlockVersionsPanel` en `app/(app)/library/blocks/
[blockId]/page.tsx`), multi-hilo (`ai_conversations.surface`), popup
flotante en biblioteca + panel lateral con voz push-to-talk en planificación.

**Qué falta:** ya está bien inventariado en `docs/ARQUITECTURA-copiloto.md`
§11 (multideporte — el hueco grande y conocido, natación-only hoy; PDF/EPUB
en ingesta de libros; race condition de `variation_index`; TP en cards de
propuesta antes de aceptar) — no se repite aquí. Único hallazgo nuevo de
esta pasada: el patrón de interacción **difiere entre superficies**
(`FloatingCopilot` — popup arrastrable — solo existe en `/library`; en
`/periodization` es un panel lateral fijo, no flotante, sin posibilidad de
arrastrar/colapsar-a-burbuja). Es una decisión de diseño documentada
(memoria "Dos copilotos: posturas distintas mismo motor"), no
necesariamente un bug, pero un coach que usa ambas secciones tiene que
reaprender la interacción (dónde está el chat, cómo se colapsa) entre una y
otra.

**Dónde:** N/A — remite a `docs/ARQUITECTURA-copiloto.md` §11 (ya rastreado).

**Prioridad: P2.** El único ítem nuevo (inconsistencia de patrón flotante vs.
panel fijo) es pulido, no bloqueo funcional.

---

## Objetivo 8 — Metodologías

**Estado: EXISTE.** `/metodologias` (`methodology-rules-client.tsx`, 1430
líneas) — visor+editor completo: `PhaseCard`, `ZonesEditor`, `KnowledgeRefs`
(referencias de conocimiento citadas por regla), `MethodologyDetail`/
`MethodologyEditDetail`. `/knowledge` tiene **ambos** filtros pedidos —
metodología y **deporte** (`app/(app)/knowledge/knowledge-client.tsx:36-124`,
`SPORT_LABELS` + `sportFilter`).

**Qué falta:** la auditoría previa ya documentó dos bugs aquí (P0-4: guardar
no refresca; P1-17: cancelar no cierra el editor de fase) — no se repiten
como hallazgo nuevo. **Estado (2026-07-18): P0-4 HECHO** — commit `4787776`
(`methodology-rules-client.tsx`: `onSaved` ahora llama `router.refresh()`).
**P1-17 sigue pendiente** (no verificado en ningún commit posterior). Único
hueco de **consistencia** encontrado: `/agentes`
(`app/(app)/agentes/page.tsx:89-99`, `getScopeBadge`) solo puede mostrar
metodología **o** deporte de un documento, nunca ambos a la vez, aunque el
schema lo permite — mientras que `/knowledge` y `/metodologias` sí muestran
ambos badges simultáneamente. Un documento con ambos campos rellenos pierde
visibilidad del deporte en `/agentes` únicamente.

**Dónde:** `app/(app)/agentes/page.tsx:89-99`.

**Prioridad: P2.**

---

## Tabla resumen — objetivo × prioridad del hueco mayor

| # | Objetivo | Estado | Prioridad del hueco mayor | Hueco mayor (1 línea) |
|---|---|---|---|---|
| 1 | Plan editable de 3 vías | Parcial | **P1** | No hay edición directa (no-chat) de volumen total — `mesocycle-bar.tsx:34` sigue siendo un TODO; (a)/(b)/(c) convergen todas en el mismo chat |
| 2 | Sesiones descompuestas | Existe | P2 | Sin indicador en `catalog-sheet.tsx` de qué bloques tienen calentamiento/cooldown vinculado |
| 3 | Modos de bloque | **HECHO** (2026-07-17, `c63338d`+`84c61a9`) | ~~P1~~ | Badge de modo + acceso directo ya en `mesocycle-bar.tsx` |
| 4 | Familias y niveles | **PARCIAL** (2026-07-17, `c77b7d1`) | **P1** | Puntos 1 y 4 resueltos (scaling-rule ya no huérfano + enlace de migración); puntos 2 (sin página de familia) y 3 (`FamilyLevelsModal` no reabrible) siguen pendientes |
| 5 | Individualización | Parcial | **P1** | El mockup aprobado (umbrales con fecha/frescura, TSB por semana, ramp/ACWR) no se construyó; el coach no ve el estado calculado del motor |
| 6 | Foto de planitud | **HECHO en lo esencial** (2026-07-18, `f435731`+`6c3e2a8`) | ~~P1~~ | Pestaña "Por validar" ya existe; "Aceptar" queda deshabilitado (deploy-gated, falta schema) |
| 7 | Copiloto RAG citado | Existe | P2 | Patrón de interacción (flotante vs. panel fijo) inconsistente entre `/library` y `/periodization` |
| 8 | Metodologías | Existe | P2 | `/agentes` no puede mostrar metodología+deporte a la vez (sí lo hacen `/knowledge` y `/metodologias`) |

**Nota metodológica:** como en la auditoría previa, esta pasada es
**estática** (lectura de código), sin sesión autenticada en vivo — mismo
bloqueo de login documentado en `docs/_archivo/specs/auditoria-interfaz-entrenador.md`
§5. Los hallazgos de "huérfano"/"sin punto de entrada" están verificados por
grep exhaustivo de imports en todo el repo (excluyendo `.claude/worktrees/`),
no por navegación visual; se recomienda una pasada en vivo para confirmar
antes de priorizar trabajo de implementación.
