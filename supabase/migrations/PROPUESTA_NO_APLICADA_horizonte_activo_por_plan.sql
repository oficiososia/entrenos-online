-- =============================================================================
-- PROPUESTA NO APLICADA · Horizonte de materialización encendido POR PLAN
-- =============================================================================
--
-- QUÉ
--   Añade `periodizations.horizonte_activo` (boolean, default false). Con la
--   variable de entorno MOTOR_HORIZONTE_MATERIALIZACION apagada, un plan con
--   `horizonte_activo = true` se comporta como si estuviera encendida: el motor
--   solo escribe entrenos en la semana en curso y la siguiente, y la semana
--   entrante se materializa al abrir el plan.
--
-- POR QUÉ
--   Para poder probar el horizonte en UN plan real del entrenador (con su Foto
--   hecha) sin encenderlo en todos. El código ya lo lee
--   (lib/periodization/horizonte-del-plan.ts) y, mientras esta columna no
--   exista, se comporta exactamente como hoy (la lectura falla y cuenta como
--   apagado).
--
-- CÓMO SE ENCIENDE UN PLAN (tras aplicar esto)
--   update public.periodizations set horizonte_activo = true where id = '<uuid>';
--
-- RLS
--   No cambia: la columna hereda las políticas de `periodizations` (el
--   entrenador lee y escribe las suyas).
--
-- Reversible:  alter table public.periodizations drop column horizonte_activo;
-- =============================================================================

alter table public.periodizations
  add column if not exists horizonte_activo boolean not null default false;

comment on column public.periodizations.horizonte_activo is
  'Horizonte de materialización encendido SOLO para este plan (además de la variable MOTOR_HORIZONTE_MATERIALIZACION, que lo enciende para todos). Ver lib/periodization/horizonte-del-plan.ts.';
