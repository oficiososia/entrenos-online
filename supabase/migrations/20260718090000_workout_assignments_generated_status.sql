-- Migración: columna generated_status en workout_assignments — desbloquea el
-- botón "Aceptar" de la pestaña "Por validar" (Obj6, commit f435731 + fix P0
-- 6c3e2a8, docs/specs/gaps-ui-objetivos.md · F3 de
-- docs/specs/planificacion-3-capas/arquitectura.md).
-- ─────────────────────────────────────────────────────────────────────────────
-- Contexto: hasta ahora la ÚNICA señal de "generado, pendiente de validar" era
-- el marcador de texto `⚙ GENERADO:` que
-- lib/periodization/assign-catalog-workouts.ts escribe en `custom_description`
-- cuando resolveOrGenerate (resolve-catalog-workout.ts) no encuentra un bloque
-- para la coordenada exacta y adapta el vecino de zona más cercano de la misma
-- disciplina. Sin una columna de estado, el panel
-- (components/periodization/validation-queue-panel.tsx) no tenía dónde
-- persistir la decisión del coach y "Aceptar" quedaba deshabilitado con un
-- tooltip explicándolo (ver el informe de la tarea Obj6 original, commit
-- f435731).
--
-- Valores:
--   null        = asignación NORMAL (no generada) — la inmensa mayoría de filas.
--   'pending'   = generada, esperando que el coach la revise (recién creada
--                 por assignCatalogWorkouts, o backfileada abajo).
--   'accepted'  = el coach validó el contenido adaptado tal cual está.
--   'rejected'  = alternativa SUAVE a borrar la asignación. "Descartar" en el
--                 panel sigue siendo un DELETE real (comportamiento sin
--                 cambios); este valor queda reservado para un futuro flujo
--                 "rechazar sin borrar" — HOY no se expone en la UI.
--
-- El CHECK admite NULL de forma implícita (semántica estándar de SQL: la
-- expresión `generated_status in (...)` evalúa a NULL, no a FALSE, cuando
-- generated_status IS NULL, así que la fila pasa el check) — no hace falta
-- una cláusula `OR generated_status IS NULL` explícita.
alter table public.workout_assignments
  add column if not exists generated_status text
  check (generated_status in ('pending', 'accepted', 'rejected'));

comment on column public.workout_assignments.generated_status is
  'Estado de validación del coach para asignaciones GENERADAS (zona adyacente adaptada por resolveOrGenerate). NULL = asignación normal no generada. pending = generada, por validar. accepted = coach validó el contenido. rejected = alternativa a borrar la asignación (reservado, no expuesto en UI todavía). Ver lib/periodization/validation-queue.ts (isGeneratedPendingAssignment) y lib/periodization/assign-catalog-workouts.ts (quien lo escribe al crear la asignación).';

-- Backfill: las asignaciones YA generadas (marcador de texto presente, columna
-- recién creada = todo NULL) pasan a 'pending' — así el backlog existente
-- entra en la cola de validación con estado real desde el primer render
-- post-deploy, sin depender ya del fallback de texto (aunque ese fallback se
-- mantiene en isGeneratedPendingAssignment por si esta migración aún no se ha
-- aplicado en el entorno que la lee).
update public.workout_assignments
set generated_status = 'pending'
where generated_status is null
  and custom_description like '⚙ GENERADO:%';
