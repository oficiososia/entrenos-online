# Revisión interactiva de la app del entrenador — hallazgos

> Recorrido como entrenador primerizo sobre producción (entrenos-online.vercel.app),
> con engram + memoria de archivo + audits previos como referencia de "lo que debería
> estar hecho". Cada hallazgo: severidad, evidencia, causa (si se conoce), fix propuesto.
> Fecha: 2026-07-16.

## Leyenda severidad
- **P0** bloquea un flujo central del entrenador · **P1** lo degrada seriamente · **P2** pulido/UX.

---

## F1 — [P1 · datos] El roster y la lista de periodizaciones están inundados de atletas de PRUEBA
**Dónde:** `/dashboard` (tabla "Mis atletas") y `/periodization` (lista de planes).
**Síntoma:** de 14 atletas activos, **13 son de la batería de eval** ("(batería) it17": *10k tier C, 70.3 limitador natación, IM ancla, Olímpico modo CALIDAD*…) y **1 es real** (Miguel Benito Castellanos). El atleta real queda enterrado; parece "una mezcla de periodizaciones".
**Causa:** NO es bug de código — el query es correcto (`fetchCoachRoster`: `coach_id = tú` + `is_active`). Es **dato de test en PRODUCCIÓN**: la batería (`scripts/eval/build-plans.ts`) creó atletas de escenario bajo la cuenta real.
**Fix propuesto:** (a) `is_active=false` a los 13 "(batería)" (reversible, salen del roster) — requiere OK; (b) guarda en código: flag `is_test` en athletes + excluirlo del roster; (c) prevención: la batería usa un coach de test separado.
**Estado (2026-07-18):** HECHO (b)+(c) — commit `94d7383` añade `athletes.is_test` (con
fallback defensivo si la migración aún no corrió) + toggle "Mostrar atletas de prueba" en
el dashboard; la batería ya siembra `is_test=true`. **Pendiente de aplicar en deploy:** la
migración `20260717120000_athletes_is_test.sql` no se ha ejecutado en este entorno
(Supabase no autenticado). (a) sigue sin aplicarse — no bloqueante ahora que (b) existe.

## F2 — [P0/P1] El copiloto de CREAR periodización no rellena el borrador
**Dónde:** `/periodization/nueva`, copiloto de la izquierda.
**Síntoma:** con un brief completo y explícito ("triatlón olímpico, 16 semanas, 8 horas semana pico, prioridad A, **rellena el borrador**") el copiloto responde DOS veces lo mismo — *"Tomo nota. ¿Me confirmas la prueba objetivo y la fecha?"* — y **no rellena NI UN campo** (distancia, horas, fechas, metodología).
**Evidencia:** `POST /periodization/nueva → 200` (sin errores de consola), pero un POST sale `net::ERR_ABORTED`. Responde el chat pero la extracción del borrador no puebla los campos.
**Estado (2026-07-18):** HECHO — commit `29dee34` (el copiloto de creación extrae el
borrador; fix en la extracción `conversational_draft_extraction`).

---

## F3 — [P1] Los starters del copiloto de plan citan al atleta EQUIVOCADO
**Dónde:** detalle de periodización (`/periodization/{id}`), panel copiloto derecha.
**Síntoma:** en el plan del atleta *"10k (run) · tier C (batería)"*, los prompts sugeridos dicen
*"Genera la semana de **Miguel**…"*, *"Para **Miguel** este lunes…"*, *"¿Cómo va la semana de **Miguel**?"*
— usan **Miguel** (nombre del coach hardcodeado) en vez del atleta del plan. Además fechas fijas
stale (*"del 1 al 7 de junio"*). Confuso: parece de otro atleta.
**Fix propuesto:** los starters deben usar el `first_name` del ATLETA del plan y un rango de fechas
del microciclo ACTIVO (no hardcode "Miguel"/"junio").
**Estado (2026-07-17):** HECHO — commit `448f28c` (starters del copiloto de plan usan el
atleta y fechas reales).

## F4 — [P1] Modos de bloque NO surfaced + diales crudos (confirma audit)
**Dónde:** detalle de plan — Foto (mesociclo "MODO —") y panel Individualización (3 `range` crudos).
**Síntoma:** el mesociclo muestra **MODO —** (el modo base/calidad/descarga/afinamiento no está
puesto ni es obvio cómo ponerlo). En el copiloto, "Individualización" son **3 sliders sin etiqueta**
(los diales viejos). Coincide con el audit (`gaps-ui-objetivos.md`): el picker de modos está
enterrado y los diales redundantes siguen ahí.
**Fix propuesto:** surfacer el `mesocycle-mode-panel` (modos legibles) en la fila del mesociclo;
retirar/replegar los 3 diales crudos a favor de los modos.
**Estado (2026-07-17):** HECHO — commit `33e7613` (jerarquía de las hojas densas + MODOS al
frente del panel; los 3 diales crudos se repliegan a "Ajuste avanzado", con su `hint` ya
pintado y etiquetas cualitativas en vez de decimales).

## OK (sin bug)
- Modal "Editar periodización" (datos básicos): limpio, campos pre-rellenados correctamente.
- Foto del plan: rejilla editable (tipo de semana + celdas) + aviso del motor surfaced
  (*"no incluye taper… train-through, habitual en prioridad C"*). Buen trabajo.

## Pendiente de recorrer (siguiente tanda)
- [x] Copiloto en Biblioteca: crear/modificar un bloque — ver F5/F6 abajo.
- [ ] Cambiar objetivo de mesociclo en un plan ACTIVO (el de test está vacío) → ¿campos ok?
- [x] Familias / propagación (audit: `family-scaling-rule-pane` huérfano, 0 imports) — reconfirmado + F10.
- [x] Individualización con fechas/frescura (audit: panel nunca construido) — ver F7.
- [ ] Revisión de DISEÑO con skills (calidad visual/UX de las pantallas densas).
- [ ] Metodologías (sin recorrer a fondo; solo el hueco ya documentado en `gaps-ui-objetivos.md` Objetivo 8).
- [x] Chat, Agentes — vistazo rápido por código (no exhaustivo), ver F8/F9.
- [ ] Ajustes.

---

## Segunda tanda de análisis (por código)

> Metodología: auditoría **estática** (lectura de código, sin sesión en vivo), cruzada
> contra `docs/specs/gaps-ui-objetivos.md` y las F1-F4 de arriba para no duplicar
> hallazgos. Alcance pedido: familias/propagación, copiloto de biblioteca (crear/
> modificar bloque), individualización con fechas/frescura, y un vistazo a Chat/
> Agentes. Misma leyenda de severidad que arriba. Fecha: 2026-07-16.

### F5 — [P1 · copiloto biblioteca] `generate_swim_ladder` existe y funciona, pero ningún agente del chat puede llamarlo
**Dónde:** `lib/ai/swim-tools.ts:583-646` (tool completo y bien documentado) ·
`lib/ai/swim-tools.ts:648-654` (se registra en `swimTools`) ·
`lib/ai/tools.ts:4086` (`...swimTools` se mezcla en `chatTools`) ·
`lib/ai/agent-tools.ts:40-45` (`NATACION_TOOLS`).
**Problema:** `NATACION_TOOLS` solo lista `generate_swim_session`, `vary_swim_session`,
`generate_swim_block`, `vary_swim_block`. `generate_swim_ladder` no aparece en NINGÚN
allow-list (`LIBRARY_ONLY_TOOLS`/`PLANNING_ONLY_TOOLS`/`MODIFICATION_TOOLS`/
`SHARED_TOOLS` tampoco lo tienen), así que `selectTools()`
(`app/api/chat/route.ts:58-73`) lo descarta siempre antes de llegar al modelo.
`lib/ai/swim-agent-prompt.ts` tampoco menciona "escalera"/"peldaños", así que el LLM
ni sabe que podría pedirla. Un coach que escribe "dame la escalera de esta serie" al
copiloto de biblioteca nunca la recibe por chat — la única vía que SÍ funciona hoy es
un botón de scaffold no-conversacional en la rejilla del catálogo
(`proposeCatalogLadder`, `app/(app)/library/catalog-ai-actions.ts:88-130`, que sí
invoca el mismo `generateSwimLadder` core). Confirmado también en `/agentes`: la
card "Agente Natación" (`app/(app)/agentes/page.tsx:70-82`) tampoco lista
`generate_swim_ladder` entre sus herramientas, porque lee del mismo `NATACION_TOOLS`.
**Fix propuesto:** añadir `"generate_swim_ladder"` a `NATACION_TOOLS` en
`lib/ai/agent-tools.ts:40-45`.
**Estado (2026-07-17):** HECHO — commit `d6f4d06` (F5: el copiloto ya puede invocar
`generate_swim_ladder`).

### F6 — [P1 · copiloto biblioteca] Una sesión de natación COMPLETA generada por el copiloto no se puede guardar en ningún sitio de la app
**Dónde:** `components/chat/swim-session-card.tsx:481-502` (rama de acciones de la
card) · `lib/ai/swim-tools.ts:54-165` (`generate_swim_session`, sin `granularity` ni
coordenada) · `lib/ai/agent-tools.ts:27-32` vs `:40-45` (`create_library_session` solo
en `LIBRARY_ONLY_TOOLS`, inalcanzable por el agente natación).
**Problema:** `parseSwimBlockSave` exige `output.granularity === "block"` y
`parseSwimApplyTarget` exige `kind === "vary"` + `target_workout_id` numérico; el
output de `generate_swim_session` (sesión completa, `kind: "generate"`) no cumple
ninguna de las dos condiciones, así que la card cae al párrafo genérico "Propuesta —
revísala y edítala antes de guardar" con SOLO el botón "Copiar para TrainingPeaks"
(portapapeles, fuera de la app). Mismo destino para un `vary_swim_block` sin
`workout_id` ni `zone_code`/`objective_code` (variación inline). El tool
`create_library_session` existe y podría persistir una sesión multi-segmento, pero
está en `LIBRARY_ONLY_TOOLS`, no en `NATACION_TOOLS` — el agente que genera la
sesión no puede invocarlo en el mismo turno. Un coach que pide "una sesión completa
de natación" al copiloto obtiene una card completa (segmentos, rationale, warnings)
que literalmente no se puede guardar dentro de la app.
**Fix propuesto:** dar a `generate_swim_session` (y al `vary_swim_block` inline) una
acción de guardado propia — reusar `create_library_session`/el patrón de
`saveSwimBlockToCatalog` para sesiones multi-segmento — o exigir siempre una
coordenada al generar para habilitar el botón "Guardar como pieza" ya existente.
**Estado (2026-07-17):** HECHO — commit `b206408` (F6: guardar una sesión completa
generada por el copiloto en la biblioteca).

### F7 — [P1 · individualización] Umbrales del atleta: la fecha de actualización YA está en BD pero se descarta antes de llegar a la tarjeta
**Dónde:** `components/athletes/athlete-thresholds-card.tsx:21-28`
(`ThresholdDisciplineInput`, sin ningún campo de fecha) ·
`app/(app)/athletes/[id]/page.tsx:180-190` (construye `thresholdInputs` desde
`zonesByDisciplineId`, sin `updated_at`) · `app/(app)/athletes/actions.ts:447-457`
(`upsertAthleteThreshold` SÍ escribe `updated_at` en cada guardado).
**Problema:** precisa el hueco que ya señalaba `gaps-ui-objetivos.md` Objetivo 5
(confirmado: 0 resultados al grepear `fecha|updated_at|hace \d|días|stale|vigente`
en todo el fichero de la card). La diferencia importante: NO falta instrumentar la
fecha desde cero — `athlete_thresholds.updated_at` ya se mantiene fielmente en cada
escritura — pero la página de detalle del atleta nunca lo selecciona ni lo pasa como
prop, y el tipo `ThresholdDisciplineInput` no tiene ningún campo para recibirlo. El
coach no tiene forma de saber si un FTP o un ritmo umbral tiene 3 días o 8 meses.
**Fix propuesto:** enhebrar `updated_at` desde la query de `athletes/[id]/page.tsx`
hasta `ThresholdDisciplineInput` y pintar un badge relativo (reusando el patrón de
`formatRelative` de `app/(app)/chat/page.tsx:11-28`) + aviso si >90 días.
**Estado (2026-07-17):** HECHO — commit `a0112fa` (F7: la card de umbrales muestra la
fecha/frescura).

### F8 — [P1 · chat] `/chat`: cambiar de conversación desde la barra lateral no reinicia el hilo — arrastra mensajes (y contexto al modelo) de la conversación anterior
**Dónde:** `app/(app)/chat/[id]/page.tsx:116-119` (`<ChatThread>` sin `key`) ·
`components/chat/chat-thread.tsx:376-378` (estado `messages` sembrado con
`useState(() => hydrateInitialMessages(...))`, lazy initializer que solo corre al
montar) · `components/chat/chat-sidebar.tsx:38-39` (navegación con
`<Link href="/chat/{id}">`, misma plantilla de ruta `/chat/[id]`).
**Problema:** al no llevar `key={conversationId}`, React reconcilia `<ChatThread>`
como la MISMA instancia al hacer clic en otra conversación de la barra lateral
(mismo tipo/posición en el árbol tras la navegación cliente) — el lazy initializer
no vuelve a ejecutarse, así que `messages` se queda con el historial de la
conversación ANTERIOR hasta un refresco duro. Es más que cosmético: `handleSend`
construye `nextHistory` a partir de ese `messages` obsoleto y lo manda como
`messages` del body a `/api/chat` (`chat-thread.tsx:421,434`) — el PRIMER mensaje en
la conversación "nueva" le llega al modelo con el historial de la conversación
equivocada mezclado (el `conversationId` del body sí es el correcto, así que se
persiste bien en BD — el contexto que ve el LLM es el que está mal). El equipo ya
conoce y resuelve este patrón en otro sitio: `components/library/library-copilot-
panel.tsx:342` SÍ pasa `key={conversationId}` a su propio `<ChatThread>` (multi-hilo
de biblioteca); `components/periodization/planning-copilot-panel.tsx:268-272`
(usado por `/periodization/[id]`, cuyo `conversationId` también solo cambia al
navegar entre dos periodizaciones distintas) tiene el mismo hueco latente.
**Fix propuesto:** añadir `key={conversationId}` en `chat/[id]/page.tsx:116` y en el
`<ChatThread>` de `planning-copilot-panel.tsx:268`, igual que ya está hecho en
`library-copilot-panel.tsx:342`.
**Estado (2026-07-17):** HECHO — commit `08a5fb7` (F8: remonta el hilo con
`key={conversationId}` al cambiar de conversación).

### F9 — [P2 · periodización/tests] Dos specs e2e llevan bloqueados un flujo que ya está arreglado — cero cobertura viva del wizard de IA y del detalle de periodización
**Dónde:** `tests/e2e/periodization.spec.ts:39-55` ·
`tests/e2e/periodization-wizard.spec.ts:227-245` · fix real ya aplicado en
`components/periodization/planning-page-shell.tsx:95-98` (`React.cloneElement`
inyecta `onCollapse` en cliente) · `app/(app)/periodization/[id]/page.tsx:342-357`
(ya NO pasa `onCollapse` desde el Server Component).
**Problema:** hallazgo colateral al investigar F8. Ambos specs hacen
`test.skip(true, ...)` citando "Event handlers cannot be passed to Client Component
props" (el Server Component pasaba antes un `onCollapse={() => {...}}` directo a
`<PlanningCopilotPanel>`, línea referenciada `page.tsx:305`). El código actual ya NO
tiene ese fallo — `PlanningPageShell` inyecta el handler vía `cloneElement` desde el
cliente, exactamente el arreglo que el propio comentario del test pedía — pero el
`test.skip(true, …)` incondicional nunca se retiró. Resultado: hoy no hay NINGUNA
prueba automatizada viva para abrir el detalle de una periodización ni para el
flujo completo del wizard "Plan IA" (revisar → aceptar → materializar → foto), los
dos flujos más centrales de la app (coherente con que F1-F4 de este mismo documento
sí pudieron recorrer `/periodization/{id}` en vivo sin crash).
**Fix propuesto:** quitar los `test.skip(true, …)` de ambos specs y confirmar que
pasan contra el código actual — si pasan, se recupera cobertura de dos flujos P0 de
un solo cambio.
**Estado (2026-07-18):** HECHO — commit `63625e4` (F9: reactivados/aclarados los 2
specs de periodización saltados).

### F10 — [P2 · familias] El pane que el coach SÍ ve en el detalle de bloque puede confundirse con la regla de escalado (huérfana)
**Dónde:** `app/(app)/library/blocks/[blockId]/page.tsx:397-410`
(`BlockDetailProgressionPane`, título "Reglas de progresión automática", comentario
"demoted, kept working") · `components/library/family-scaling-rule-pane.tsx`
(huérfano — reconfirmado por grep de `FamilyScalingRulePane`/`family-scaling-rule-
pane` en todo el repo: 0 imports fuera de esta auditoría) ·
`lib/library/propagate-family.ts:13-18,205-213` (`propagateFamily` solo lee
`family.scaling_rule`, nunca `workout_blocks.progression_rules`).
**Problema:** reconfirma el hallazgo de `gaps-ui-objetivos.md` Objetivo 4
(`FamilyScalingRulePane` 100% huérfano) y añade un matiz no documentado antes: el
pane que SÍ está montado en la página de bloque opera sobre un eje DISTINTO
(progresión SEMANAL dentro de un mismo nivel, vía `workout_blocks.progression_rules`
— explícitamente fuente deprecada según el propio comentario de
`propagate-family.ts:16-18`) y usa vocabulario casi idéntico ("progresión"/
"regla"/proponer→revisar→aceptar) al de la pieza huérfana que de verdad gobierna el
escalado entre niveles N1-N10. Un coach que encuentra "Reglas de progresión
automática" en la página de bloque probablemente da por hecho que ahí está el
control de escalado de familia — y nunca sabrá que existe otro (el que realmente usa
`propagateFamily`) porque ese no tiene ningún punto de entrada en la UI.
**Fix propuesto:** renombrar "Reglas de progresión automática" a algo que distinga
explícitamente "progresión semanal (este nivel)" de "escalado entre niveles
(familia)", y priorizar cablear `FamilyScalingRulePane` (ya construido y probado)
antes de que la confusión de nombres se note en producción.
**Estado (2026-07-17):** HECHO — commits `ad7f47a` + `d12814f` (renombrado a
"Progresión semanal dentro del nivel" + texto que distingue el eje de "escalado entre
niveles"; `d12814f` corrigió una promesa prematura de "se gestiona en su propia ficha"
cuando esa ficha aún no existía). El cableado de `FamilyScalingRulePane` que este mismo
Fix pedía se completó después, ver `gaps-ui-objetivos.md` Objetivo 4 (commit `c77b7d1`).
