alter table public.athletes
  add column if not exists coach_notes text;
comment on column public.athletes.coach_notes is
  'Notas privadas del coach sobre este atleta. Nunca se muestran al atleta.';
