-- v1: Borja gestiona perfiles únicos. Añadimos:
--  · disponibilidad del atleta (días + horas/semana)
--  · evento target en la periodización (sprint/olímpico/medio/iron)
--  · override de horas/semana por mesociclo (subir en pico, bajar en descarga)
-- Aplicada vía MCP apply_migration.

alter table public.athletes
  add column available_days     int[]         not null default array[1,2,3,4,5,6,7],
  add column weekly_hours_target numeric(4,1),
  add column constraints_notes  text;

alter table public.athletes
  add constraint athletes_available_days_valid
  check (
    available_days <@ array[1,2,3,4,5,6,7]
    and array_length(available_days, 1) between 1 and 7
  );

alter table public.athletes
  add constraint athletes_weekly_hours_target_positive
  check (weekly_hours_target is null or weekly_hours_target between 0 and 40);

comment on column public.athletes.available_days is
  'Días de la semana en que el atleta puede entrenar (1=lunes..7=domingo)';
comment on column public.athletes.weekly_hours_target is
  'Horas de entrenamiento objetivo por semana (referencia base, los mesociclos pueden sobreescribir)';
comment on column public.athletes.constraints_notes is
  'Notas libres sobre restricciones físicas, lesiones, etc.';

alter table public.periodizations
  add column event_type text
  check (event_type in ('sprint','olimpico','medio','iron','otro')),
  add column event_date date;

comment on column public.periodizations.event_type is
  'Tipo de evento target: sprint, olimpico, medio, iron, otro';
comment on column public.periodizations.event_date is
  'Fecha exacta del evento target (si está dentro del rango de la periodización)';

alter table public.mesocycles
  add column weekly_hours_target numeric(4,1);

alter table public.mesocycles
  add constraint mesocycles_weekly_hours_target_positive
  check (weekly_hours_target is null or weekly_hours_target between 0 and 40);

comment on column public.mesocycles.weekly_hours_target is
  'Override por mesociclo de las horas/semana (típicamente sube en pico, baja en descarga). Si NULL, usa la del atleta.';
