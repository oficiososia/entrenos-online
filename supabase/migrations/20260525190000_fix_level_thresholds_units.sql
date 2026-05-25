-- Fix: natación y carrera tenían el pace 60x grande por confusión de
-- formato Excel (hh:mm en lugar de mm:ss). Dividimos por 60 para volver
-- a la unidad correcta (segundos por 100m o segundos por km).
-- Aplicada vía MCP apply_migration.

update public.level_thresholds lt
set z4_pace_seconds = z4_pace_seconds / 60,
    z6_pace_seconds = z6_pace_seconds / 60
where discipline_id in (
  select id from public.disciplines where code in ('natacion', 'carrera')
)
  and z4_pace_seconds is not null;

comment on column public.level_thresholds.z4_pace_seconds is
  'Pace en segundos. Natación: seg/100m. Carrera: seg/km. NULL para ciclismo.';
comment on column public.level_thresholds.z6_pace_seconds is
  'Pace en segundos. Natación: seg/100m. Carrera: seg/km. NULL para ciclismo.';
comment on column public.level_thresholds.z4_cycling_decimal is
  'Ciclismo: W/kg sostenibles en zona 4 (umbral funcional / FTP). NULL para natación/carrera.';
comment on column public.level_thresholds.z6_cycling_decimal is
  'Ciclismo: W/kg sostenibles en zona 6 (zona VO2max). NULL para natación/carrera.';
