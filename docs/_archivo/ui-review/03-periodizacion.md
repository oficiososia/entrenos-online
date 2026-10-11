# Revisión de UI — Sección PERIODIZACIÓN

**Fecha:** 2026-08-09
**Método:** pilotaje EN VIVO (`:3000`, auth `tests/.auth/coach.json`, Chromium headless) + lectura de código.
**Plan de demo:** `/periodization/b57717bc-f094-4d43-a835-5ddb5f1811e0` (atleta DEMO-QA, sesión Z8/rampa el martes, fuerza el jueves).
**Pantallazos:** `.qa-shots/ui-03-*.png`.

---

## 0. Resumen ejecutivo (en vivo vs código)

**En vivo** — las tres pantallas cargan con **0 errores de consola, 0 respuestas 5xx**, todas 200:
- `/periodization` (lista), `/periodization/nueva` (alta conversacional), `/periodization/[id]` (detalle con 5 pestañas).
- El **sheet de la rampa automática se renderiza perfecto** (ver `ui-03-sheet-0.png`): Calentamiento 21' con "Piso de calentamiento Z1 (automático)" + "Puente de activación Z3→Z8 (automático)", Principal Ciclismo Z8 N1 (`5x6" al 100% R'=2'`, 2'30"), Vuelta a la calma "Bajada progresiva Z2→Z1 (automática)". La rampa puentea correctamente a la zona del main.
- La **StrengthBody de fuerza** aparece en el calendario (celda J: "GYM · 4x5(10)~80% 1RM · R:2m30") y el **calendario por día** pinta bien tipos de semana y disciplinas.
- El **copiloto** está anclado a la derecha con sus chips y starters contextualizados por atleta (DEMO-QA).

**En código** — la superficie es enorme (39 ficheros de ruta, ~80 componentes, ~100 módulos `lib/`) y en general está **bien construida**: preview→apply (Modo B) con zod + RLS, estados deshabilitados con explicación en los mejores controles (`mesocycle-structure-menu`, `compose-mesocycle-proposal-card`), y fail-soft en despliegues parciales de migración.

### Top hallazgos (priorizados)

1. **[P0] Las tarjetas-propuesta del copiloto NO refrescan la vista tras "Aceptar".** `FotoProposalCard`, `ComposeMesocycleProposalCard`, `MesocycleModeEditor.onApply`, `CoachDialsPanel.onApply/onRevert` — todas hacen la mutación + toast "la foto se ha recalculado", pero **ninguna llama a `router.refresh()`**. La foto/barra de meso montada a la izquierda queda **stale hasta recargar a mano**. Verificado en código. Inconsistente con el resto de la sección, que siempre refresca. *(El toast miente sobre lo que el coach ve.)*
2. **[P0] El CRUD de fuerza está muerto en la UI.** Los cuatro server actions de `strength-actions.ts` (add/update/delete/reorder) no los llama **nada** salvo su test. `StrengthBody` es solo-lectura: el coach **ve** los ítems de fuerza pero **no puede editarlos, añadirlos, borrarlos ni reordenarlos** desde ningún sitio del calendario.
3. **[P0] Fallo del evento-objetivo tragado/mal-reportado en AMBAS vías de creación.** `upsertPeriodizationGoalEvent` se `await`ea sin try/catch ni chequeo `.ok` en `new-periodization-dialog` y `conversational-periodization`. Si lanza, el error sale como "Error inesperado al crear" **cuando el plan YA existe** → el coach cree que falló y reintenta → **plan duplicado**. Si devuelve `{ok:false}` sin lanzar, el enlace al evento A se pierde en silencio.
4. **[P1] El Switch "Periodización inversa" ignora su propio clic** (`coach-dials-panel.tsx`): no hace flip optimista, solo envía un prompt al chat. Se siente muerto — el switch se queda en su valor viejo hasta aceptar una tarjeta y recuperar visibilidad de pestaña.
5. **[P1] La foto "Rellenar" arranca vacía y confusa sin metodología/CTL** (ver `ui-03-tab-foto.png`): cabecera y rejilla casi todo "—"; la fila "PERSONAL" pinta un `·` fijo que nunca muestra las notas; y validación asimétrica (km/h:mm borran en silencio, sesiones sí avisa).

---

## 1. Pantalla: `/periodization` (LISTA de planes)

Pantallazo: `ui-03-list.png`. Server component; todos los controles son navegaciones `next/link`. En vivo: h1 "Periodizaciones", 5 filas visibles, botón "Prefiero el formulario".

### (1) Inventario de controles y qué hacen

| Control | file:line | Handler real |
|---|---|---|
| Link nombre de atleta | `periodization-list-table.tsx:236` | `/athletes/{id}` |
| Link nombre de plan | `:253` | `/periodization/{id}` |
| Chevron "Abrir" | `:287` | `/periodization/{id}` (duplicado del anterior) |
| Toggle "Ver atletas de prueba" | `page.tsx:88` (`TestAthletesToggle`) | `?testAthletes=1` |
| "Nueva periodización" | `new-periodization-launcher.tsx:115` | `/periodization/nueva` |
| "Desde plantilla" (si hay) | `:124` | ancla `#plantillas` |
| "Prefiero el formulario" | `:137` | monta `NewPeriodizationDialog` |
| Sección plantillas: "Aplicar" / "Eliminar" | `plan-template-section.tsx:264` / `:126` | `PlanTemplateApplyDialog` / `deleteTemplate` |

### (2) Ojo humano
- **Doble link a la misma URL por fila** (nombre + chevron, `:253` y `:287`) — dos tab-stops al mismo destino. Redundante, no bug.
- **Lógica de progreso duplicada** entre `periodization-list-card.tsx:20-30` y `plan-list-rows.ts:152-161` — riesgo de divergencia (una usa `weeksBetween`, la otra recomputa inline). No es bug vivo.
- **Fragilidad sticky-header**: `periodization-list-table.tsx:189` depende de `--header-height`; si la var no está, el header no se pega.

### (3) Diseño mejorable
- Colapsar el doble enlace por fila en uno solo (toda la fila clicable) reduce ruido de tab-order.

### (4) Prioridad: **P2** (redundancia + limpieza de duplicación). Accesibilidad correcta (aria/sr-only bien).

---

## 2. Pantalla: `/periodization/nueva` (ALTA — copiloto conductor)

Pantallazo: `ui-03-nueva.png`. En vivo: h1 "Nueva periodización", lienzo editable a la derecha + chat a la izquierda. Inputs detectados: atleta, nombre, fechas, horas, evento/distancia/prioridad, notas. Botones: "Prefiero el formulario", "Dímelo todo de una vez", "Copiar ejemplo", "Refinar con IA", "Reiniciar a sugerida", "Crear periodización".

### (1) Inventario y qué hacen
- **Conductor:** NO hay chips discretos ni tarjetas "Aceptar" por campo. El modelo devuelve un `patch` que se fusiona al draft (`conversational-periodization.tsx:539` `runTurn`); los campos cambiados **parpadean un ring** 1.4s (`flashHighlight` `:362`, `ringFor` `:961`) — único affordance de "propuesta", **no interactivo**.
- **De draft a plan real:** "Crear periodización" (`:1658`) → `handleCreate` → `createFromDraft` (`:410`): valida requeridos + evento-en-rango + mesos → `createPeriodization` → `upsertPeriodizationGoalEvent` → persiste horas/días al perfil → `router.push('/{id}/objetivos')`. También el coach puede escribir "créalo ya" (intent `create_plan`, `:589`) y se crea en el mismo turno.
- **Estructura de mesos** auto-regenera mientras `mesosDirty===false`; cualquier edición la congela. "Reiniciar a sugerida" (`:1470`) la descongela (**correctamente deshabilitada** con fechas inválidas — buen patrón).

### (2) Ojo humano
- **[P0] Fallo goal-event tragado** (`conversational-periodization.tsx:476-485` y `new-periodization-dialog.tsx:472-481`) — ver hallazgo #3 del resumen. Es la vía conversacional la peor: el `upsert` está **antes** del toast de éxito y del `router.push`.
- **[P1] `res.warning` de `createPeriodization` nunca se lee** (lo construye `actions.ts:397,470` para el fallo no-fatal de sembrado de objetivos-bloque). Ambas vías solo miran `res.ok`. El mecanismo de aviso está **muerto en la UI**.
- **[P1] Saludo de apertura puede quedarse vacío para siempre** (`:691`): si `getAthleteProfileLite` devuelve `null` (error) con atleta pre-seleccionado, el guard `athleteProfile===null` no se libera y el chat arranca mudo.
- **[P2] "Reiniciar" del diálogo clásico es no-op silencioso** con fechas ausentes (`new-periodization-dialog.tsx:858` → bail en `:259`), sin estado deshabilitado — su gemelo conversacional SÍ se deshabilita. Inconsistente.
- **[P2] `weekly_hours` `min/max` no se valida en cliente al enviar** (`:1210`); >40 pasaría al perfil.
- **[P2] "Refinar con IA" sin AbortController/timeout** en ambas superficies (errores sí van a toast).

### (3) Diseño mejorable
- El lienzo-que-parpadea es elegante pero no ofrece aceptar/rechazar por campo; para decisiones dudosas del modelo, un affordance de confirmación por campo daría más control.

### (4) Prioridad: **P0** (goal-event) + **P1** (warning muerto, saludo mudo).

---

## 3. Pantalla: `/periodization/[id]` (DETALLE)

Pantallazos: `ui-03-detail-resumen.png`, `ui-03-tab-*.png`, `ui-03-calendar-full.png`, `ui-03-sheet-0.png`, `ui-03-meso-dropdown.png`.
En vivo: h1 "QA — rampa y fuerza", pestañas **Resumen / Foto (1) / Calendario / Por validar / Cumplimiento**. Cabecera con Generar semana, Exportar (.zwo/CSV), Guardar como plantilla, Clonar, Editar. Aviso de motor "CTL de partida desconocido". Copiloto anclado a la derecha.

### 3.A — Calendario, timeline y sheet de asignación

`PeriodizationTimeline` es la raíz stateful (un `DndContext`, target de add/detail, drag/move; openers vía `TimelineProvider`). `MicrocycleGrid → DayCell → AssignmentCard`. El sheet de detalle y el de añadir se montan una vez en la raíz.

**Las 4 ramas del sheet** (`assignment-detail-sheet.tsx`, selección en `:201-215`, dispatch `:326-345`):
1. **Workout normal** → `WorkoutBody` (`:796`). OK.
2. **StrengthBody (fuerza)** → decidida en `:209-214`, render `:329`. **Renderiza, pero solo-lectura** (ver P0-fuerza). Empty state honesto.
3. **Brick (2 disciplinas + transición)** → `isBrickSession` (`:1012`) → `BrickSessionBody` (`:1073`) con `BrickTransitionBlock` (`:1144`). Es la rama mejor construida. Renderiza bien.
4. **Rampa auto (Z8)** → **NO existe rama dedicada.** La "rampa" es (a) rampa de calentamiento en `lib/workouts/effective-segments.ts` (se pinta dentro del `SessionBody`/acordeón de warmup — **verificado en vivo, se ve perfecto**), y (b) texto en `explain.ts`. Un Z8 sin `session` cae por `WorkoutBody` normal. **No se rompe** — pero si se esperaba una rama propia de rampa, no está implementada.

**(1) Controles y qué hacen** — estado (`updateAssignment`), borrar (`deleteAssignment`), editar sesión (`editableWorkout` gate), override warmup/cooldown (`assignment-warmup-cooldown-override.tsx`), copiar bloques/descripción, conversación (`markThreadReadAsCoach`), mover (`moveAssignment` vía DnD), quick-add (`quick-add-popover.tsx`), añadir (`add-assignment-sheet.tsx`), generar semana (`generate-week-button.tsx`).

**(2) Ojo humano**
- **[P0] CRUD de fuerza muerto** — `strength-actions.ts` (add/update/delete/reorder) sin cablear; `StrengthBody:897-978` es read-only.
- **[P1] Auto-progresión: la píldora y los números pueden discrepar** (`assignment-detail-sheet.tsx:825-830`): con `computed_value` 0/undefined ambas celdas muestran base mientras la píldora dice "Descarga". Inconsistencia visible para el coach.
- **[P1] Borrar en la tarjeta NO confirma** (`assignment-card.tsx:105`) mientras el sheet SÍ usa `AlertDialog` (`:473`). Acción destructiva sin confirmar a ~24px de otros dos botones (el propio código cita incidentes de misclick, `:178-189`).
- **[P1] Tarjeta: status/borrar NO hacen `router.refresh()`** (`:86,105`) — dependen del `revalidatePath`; si el tag no cubre la ruta (clase de bug que el propio repo cita), la tarjeta queda stale. El sheet sí refresca — inconsistente.
- **[P1] "Marcar como leído" escribe + refresca en CADA apertura del sheet** con no-leídos (`:587-609`) — amplificación de escritura + refresh completo que el coach no pretende.
- **[P2] Múltiples `router.refresh()` por interacción** (`:177,193` + overrides) — refetch del árbol entero; latencia dominante en planes grandes.
- **[P2] `generate-week-button.tsx:154` sin timeout duro** — si el endpoint cuelga, el toast "Analizando…" queda permanente.
- **[P2] Ternario muerto** `kind: transition?"main":"main"` (`:1044-1052`); `autoFocus` en Sheet portalado (`add-assignment-sheet.tsx:467`) puede pelear con el focus-trap.

**(3) Diseño mejorable**
- Unificar el patrón destructivo (confirmar siempre) y el de refresco (siempre `router.refresh()` tras mutación) entre tarjeta y sheet.

**(4) Prioridad:** P0 (fuerza) · P1 (progresión, confirmación, refresh de tarjeta, mark-read).

### 3.B — Foto / Totales

Pantallazo `ui-03-tab-foto.png`. **En vivo, con este plan sin metodología ni CTL, la foto arranca casi vacía** (cabecera HORAS/SEM, RANGO, NIVEL, MODO todo "—"; rejilla "—" salvo TIPO=CARGA; barras Z8→Z1 pintadas). Es el estado esperado, pero visualmente árido.

**(1) Controles:** "Rellenar foto" (`periodization-foto.tsx:958` → `fillFotoGrid` fill-empty), "Regenerar" (`:967` → overwrite tras AlertDialog), banner de drift (`resyncCalendarWithFoto`), `MicrocycleTypeCell` (`upsertMicrocycleType`), `PlanVolumeCell` (km/h:mm/sesiones → `upsertPlanVolume`), `ZoneDistributionCell` (`upsertZoneDistribution`), `TestCell`, toggles ECO/TSS y sesiones/tiempo.

**(2) Ojo humano**
- **[P1] Fila "PERSONAL" nunca muestra las notas** (`:1554-1559`): pinta un `·` fijo; contenido solo en `title` al hover. Casi-dead cell. **Visible en el pantallazo.**
- **[P1] `ZoneDistributionCell`: fallo parcial mal reportado** (`:614-620`): `Promise.all` solo reporta el PRIMER fallo y el popover ya se cerró (`:591`) — celdas a medias sin feedback. Además editar sesiones aquí **no** marca override → un "Regenerar" las borra en silencio (el tooltip habla de targets, no de sesiones).
- **[P1] Validación asimétrica en `PlanVolumeCell`**: km/h:mm coercen a vacío en silencio; solo sesiones avisa "Número inválido" (`:486`).
- **[P2] `isComputedFallback` (≈) parece read-only pero es editable** (`:448`) — sin affordance de edición.
- **[P2] Drift tragado a `null`** (`:842-849`) — si la query de drift falla, el banner no aparece aunque el calendario haya divergido.
- **[P2] a11y:** toggles segmentados sin `aria-pressed` (`:1046`); triggers de celda solo con `title`.

**(4) Prioridad:** P1 (fila Personal, fallo parcial de zonas, validación asimétrica).

### 3.C — Barra de MESOCICLO / modos / editar horas

Pantallazo `ui-03-meso-dropdown.png`. En vivo la barra muestra "Base · 03/08–09/08 ▾", "Sin modo (usa los diales) ▾", "El del perfil del atleta ▾", "Asignar objetivo".
*(Nota de método: en el pilotaje headless el `<Select>` de Base UI no desplegó el menú vía click sintético — no capturé sus opciones en vivo; el cableado se verificó en código.)*

**(1) Controles:** badge de modo → `MesocycleModePanel` (popover); `editar horas` inline (`mesocycle-bar.tsx:435` → `updateMesocycle`, con optimista+rollback); "X" quitar override de horas (`:451` → `hours:null`); objetivo inline (`:462` → `notes`); menú "⋯" estructural (`MesocycleStructureMenu`). En el panel: `<Select>` modo/limitador → `previewMesocycleBlockMode` (preview) + `emitDraft`; "Aplicar cambios" → `saveMesocycleBlockMode`.
**Modos base/calidad/descarga/afinamiento** se aplican vía `saveMesocycleBlockMode` (`mesocycle-mode-actions.ts:311`) que recalcula la foto scoped al mesociclo.

**(2) Ojo humano**
- **[P0] `MesocycleModeEditor.onApply` no hace `router.refresh()`** (`mesocycle-mode-panel.tsx:415-439`): toast "La foto se ha recalculado" pero la tabla montada (embebida en `CoachDialsPanel` del copiloto) queda stale. Mismo bug de clase que las tarjetas.
- **[P2] Badge de modo puede desaparecer** sin `periodizationId` y sin `modeMeta` (`mesocycle-bar.tsx:359`) — dead-control latente (el padre siempre pasa id, riesgo bajo).
- **[P2] a11y:** `MesoInlineField` editable sin `aria-label`.

**Bien hecho:** `MesocycleStructureMenu` (insertar/adelantar/retrasar/eliminar) es el control **mejor diseñado** de la sección — deshabilitados explicados por posición, impacto de borrado real cargado on-open con guard de respuesta stale, fail-closed. Sin issues.

**(4) Prioridad:** P0 (refresh del onApply) · P2 (badge, a11y).

### 3.D — COPILOTO de planificación

Pantallazos `ui-03-tab-foto.png`/`ui-03-sheet-0.png` (anclado a la derecha). En vivo: chips "Planifícame esta semana / Analiza el microciclo / ¿Qué falta esta fase? / Ajustar volumen / Cambiar tipo de semana", "Individualización" (diales), y 4 starters contextualizados por DEMO-QA.

**(1) Controles:** chips → `apiRef.send(prompt)` (`planning-copilot-panel.tsx:284`); paleta de comandos (`:260`); colapsar (`:270`); push-to-talk Espacio (`:144`); `CoachDialsPanel` (diales → `previewCoachDials`; "Aplicar" → `saveCoachDials`; Switch inversa → prompt al chat; "Asignar objetivo" → `onGenerateObjectiveProposals`). Tarjetas de chat: `FotoProposalCard` (Aceptar → `upsertMicrocycleZoneTargets`), `ComposeMesocycleProposalCard` (Aceptar → `acceptComposedMesocycle`).

**(2) Ojo humano**
- **[P0] `FotoProposalCard.onAccept` y `ComposeMesocycleProposalCard.onAccept` NO refrescan** (`foto-proposal-card.tsx:197-216`, `compose-mesocycle-proposal-card.tsx:85-106`) — **verificado leyendo el código**: hacen la mutación + toast de éxito y `setStatus("accepted")`, sin `router.refresh()`. Foto/barra de meso stale hasta recargar.
- **[P0] `CoachDialsPanel.onApply/onRevert` no refrescan** (`coach-dials-panel.tsx:207-239`) — el save de diales es plan-wide (fillFotoGridCore overwrite) → toda la tabla stale, y el toast dice "recalculado".
- **[P1] Switch "Periodización inversa" ignora su propio clic** (`:241-254,421`) — no hace flip; solo manda prompt. Se siente muerto.
- **[P1] "Generar propuestas" con las 3 áreas vacías: no-op silencioso** (`:256-269`) — cierra el form sin enviar ni avisar. Inputs de semana sin clamp superior ni `from≤to` (`:475-491`).
- **[P2] Chips no-op antes de que el chat esté listo** (`:284` — `apiRef?.send` optional-chain sin feedback).
- **[P2] Copiloto inalcanzable por debajo de `lg`** (`planning-page-shell.tsx:97,113`) — en tablet/móvil todos sus controles quedan ocultos (documentado como intencional).
- **[P2] a11y:** `Slider` de diales sin `aria-label`/`aria-valuetext`.

**Bien hecho:** `ComposeMesocycleProposalCard` es el **modelo de estado deshabilitado** (botón disabled + mensaje "Falta el contexto del plan…") — salvo el refresh que le falta.

**(4) Prioridad:** P0 (refresh de las 2 tarjetas + diales) · P1 (switch inversa, generar-propuestas vacío).

---

## 4. Escalera-como-forma

**No está presente** en ningún componente de `components/periodization/` (grep de escalera/staircase/ladder-shape sin resultados de render). La lógica de escalera por dureza vive en `lib/periodization/` (asignación) y la *forma* visual, si existe, es de la biblioteca — no de esta sección. **No aplicable a esta revisión.**

---

## 5. Tabla de prioridades consolidada

| # | Prioridad | Hallazgo | file:line |
|---|---|---|---|
| 1 | **P0** | Tarjetas-propuesta + panels no hacen `router.refresh()` (foto/barra stale, toast miente) | `foto-proposal-card.tsx:197`, `compose-mesocycle-proposal-card.tsx:85`, `mesocycle-mode-panel.tsx:415`, `coach-dials-panel.tsx:207` |
| 2 | **P0** | CRUD de fuerza muerto (view-only) | `strength-actions.ts` (sin callers) · `assignment-detail-sheet.tsx:897` |
| 3 | **P0** | Fallo goal-event tragado → error engañoso → plan duplicado | `new-periodization-dialog.tsx:472`, `conversational-periodization.tsx:476` |
| 4 | **P1** | Switch "inversa" ignora su clic | `coach-dials-panel.tsx:241,421` |
| 5 | **P1** | Fila "PERSONAL" nunca muestra notas (`·` fijo) | `periodization-foto.tsx:1554` |
| 6 | **P1** | Auto-progresión: píldora vs números discrepan | `assignment-detail-sheet.tsx:825` |
| 7 | **P1** | Borrar en tarjeta sin confirmar; tarjeta no refresca | `assignment-card.tsx:105,86` |
| 8 | **P1** | `res.warning` de crear nunca se surface | `actions.ts:397,470` (sin lector) |
| 9 | **P1** | Saludo copiloto conversacional puede quedar mudo | `conversational-periodization.tsx:691` |
| 10 | **P1** | ZoneDistribution: fallo parcial mal reportado + sesiones sin override | `periodization-foto.tsx:614` |
| 11 | **P1** | "Generar propuestas" no-op vacío; semana sin clamp | `coach-dials-panel.tsx:256,475` |
| 12 | **P1** | Mark-read escribe + refresca en cada apertura de sheet | `assignment-detail-sheet.tsx:587` |
| 13 | **P2** | "Reiniciar" clásico no-op silencioso | `new-periodization-dialog.tsx:858` |
| 14 | **P2** | Doble link a misma URL por fila; progreso duplicado | `periodization-list-table.tsx:287`; `periodization-list-card.tsx:20` |
| 15 | **P2** | Validación asimétrica km/h:mm vs sesiones | `periodization-foto.tsx:486` |
| 16 | **P2** | generate-week sin timeout; refresh-storm; a11y (aria-pressed/valuetext) | varios |
| 17 | **P2** | Copiloto inalcanzable < `lg` | `planning-page-shell.tsx:97` |

---

## 6. Nota de método

- Pilotaje en vivo con Chromium headless único, cerrado limpio; el dev server no se tocó. 0 errores de consola / 0 5xx en las 3 pantallas + 5 pestañas + apertura del sheet de rampa.
- Los `<Select>` de Base UI no desplegaron menú vía click sintético en headless (limitación del pilotaje, no bug de la app): las opciones de modo/limitador se verificaron leyendo el código, no en pantalla.
- Los hallazgos P0 de `router.refresh()` ausente se **verificaron directamente en el código fuente** (no solo por análisis de agente).
