alter table public.workout_assignments
  add column if not exists planned_tss numeric(6,1);
comment on column public.workout_assignments.planned_tss is
  'TSS planificado por el orquestador IA D4.3 al asignar el workout. Puede diferir del TSS real (en otra columna).';
