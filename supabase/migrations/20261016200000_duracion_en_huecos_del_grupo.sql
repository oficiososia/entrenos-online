-- =============================================================================
-- LA DURACIÓN PEDIDA EN LOS HUECOS DEL GRUPO — `group_plan_slots.duracion_pedida_s`
-- =============================================================================
--
-- «Pide un entreno» puesto a un ATLETA guarda la duración que él pidió («2 h
-- bici series Z4») en `workout_assignments.planned_duration_s`, y al copiar la
-- sesión vuelve el resto en Z1-Z2 antes y después de la principal
-- (lib/library/pedido/relleno.ts). Puesto al GRUPO, «Poner» crea un hueco en
-- `group_plan_slots`, que no tenía dónde guardarla: la duración se perdía y a
-- cada atleta le llegaba la principal sola.
--
-- Esta migración añade `duracion_pedida_s integer` (null = no la dijo; > 0).
-- «Aplicar» la copia a `planned_duration_s` de la fila de cada atleta —la misma
-- semántica que el camino del atleta, así que el resto lo pone el MISMO
-- código—, salvo donde el entrenador cambió algo a mano (eso no se pisa).
-- `group_slot_overrides` y `group_plan_applications` no cambian: lo cambiado a
-- mano ya se registra entero en el override y la versión no guarda huecos.
-- La RLS NO cambia (la política de `group_plan_slots` no mira columnas).
--
-- Sin aplicarla, el código funciona como hoy: detecta la columna ausente
-- (42703) y no la lee ni la escribe (lib/grupos/plan-del-grupo-queries.ts).
--
-- Idempotente. Su ensayo: ENSAYO_20261016200000_duracion_en_huecos_del_grupo.sql.
-- Reversible: alter table public.group_plan_slots drop column duracion_pedida_s;
-- =============================================================================

alter table public.group_plan_slots
  add column if not exists duracion_pedida_s integer
  check (duracion_pedida_s is null or duracion_pedida_s > 0);

comment on column public.group_plan_slots.duracion_pedida_s is
  'Duración que el entrenador pidió para la sesión (s), p. ej. «2 h bici series Z4» = 7200; null = no la dijo. «Aplicar» la lleva a workout_assignments.planned_duration_s de cada atleta (Pide un entreno, 16-oct-2026).';
