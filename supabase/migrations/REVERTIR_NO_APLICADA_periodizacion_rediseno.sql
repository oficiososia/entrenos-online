-- Deshace 20261220140000_periodizacion_rediseno.sql (20-dic-2026). NO APLICADA.
-- Se pierden: las instantáneas de temporada, los avisos vistos, las marcas de
-- «opcional», el anclaje a la carrera A y el horizonte por temporada.

begin;

drop table if exists public.temporada_instantaneas;

alter table public.periodizations drop column if exists horizonte_semanas;

drop index if exists public.periodizations_carrera_ancla_idx;
alter table public.periodizations drop constraint if exists periodizations_ancla_con_fecha;
alter table public.periodizations
  drop column if exists carrera_ancla_fecha,
  drop column if exists carrera_ancla_id;

alter table public.group_plan_slots drop column if exists opcional;
alter table public.workout_assignments drop column if exists opcional;

drop table if exists public.group_plan_avisos_vistos;
alter table public.group_plan_applications drop column if exists automatica;

commit;
