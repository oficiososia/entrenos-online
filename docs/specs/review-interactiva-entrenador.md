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

## F2 — [P0/P1] El copiloto de CREAR periodización no rellena el borrador
**Dónde:** `/periodization/nueva`, copiloto de la izquierda.
**Síntoma:** con un brief completo y explícito ("triatlón olímpico, 16 semanas, 8 horas semana pico, prioridad A, **rellena el borrador**") el copiloto responde DOS veces lo mismo — *"Tomo nota. ¿Me confirmas la prueba objetivo y la fecha?"* — y **no rellena NI UN campo** (distancia, horas, fechas, metodología).
**Evidencia:** `POST /periodization/nueva → 200` (sin errores de consola), pero un POST sale `net::ERR_ABORTED`. Responde el chat pero la extracción del borrador no puebla los campos.
**Estado:** agente diagnosticando causa raíz en código (extracción `conversational_draft_extraction`).

---

## F3 — [P1] Los starters del copiloto de plan citan al atleta EQUIVOCADO
**Dónde:** detalle de periodización (`/periodization/{id}`), panel copiloto derecha.
**Síntoma:** en el plan del atleta *"10k (run) · tier C (batería)"*, los prompts sugeridos dicen
*"Genera la semana de **Miguel**…"*, *"Para **Miguel** este lunes…"*, *"¿Cómo va la semana de **Miguel**?"*
— usan **Miguel** (nombre del coach hardcodeado) en vez del atleta del plan. Además fechas fijas
stale (*"del 1 al 7 de junio"*). Confuso: parece de otro atleta.
**Fix propuesto:** los starters deben usar el `first_name` del ATLETA del plan y un rango de fechas
del microciclo ACTIVO (no hardcode "Miguel"/"junio").

## F4 — [P1] Modos de bloque NO surfaced + diales crudos (confirma audit)
**Dónde:** detalle de plan — Foto (mesociclo "MODO —") y panel Individualización (3 `range` crudos).
**Síntoma:** el mesociclo muestra **MODO —** (el modo base/calidad/descarga/afinamiento no está
puesto ni es obvio cómo ponerlo). En el copiloto, "Individualización" son **3 sliders sin etiqueta**
(los diales viejos). Coincide con el audit (`gaps-ui-objetivos.md`): el picker de modos está
enterrado y los diales redundantes siguen ahí.
**Fix propuesto:** surfacer el `mesocycle-mode-panel` (modos legibles) en la fila del mesociclo;
retirar/replegar los 3 diales crudos a favor de los modos.

## OK (sin bug)
- Modal "Editar periodización" (datos básicos): limpio, campos pre-rellenados correctamente.
- Foto del plan: rejilla editable (tipo de semana + celdas) + aviso del motor surfaced
  (*"no incluye taper… train-through, habitual en prioridad C"*). Buen trabajo.

## Pendiente de recorrer (siguiente tanda)
- [ ] Copiloto en Biblioteca: crear/modificar un bloque (flujo nombrado por el usuario).
- [ ] Cambiar objetivo de mesociclo en un plan ACTIVO (el de test está vacío) → ¿campos ok?
- [ ] Familias / propagación (audit: `family-scaling-rule-pane` huérfano, 0 imports).
- [ ] Individualización con fechas/frescura (audit: panel nunca construido).
- [ ] Revisión de DISEÑO con skills (calidad visual/UX de las pantallas densas).
- [ ] Metodologías, Agentes, Chat, Ajustes.
