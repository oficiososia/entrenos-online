-- Override manual por zona concreta de un atleta.
-- Nivel 3 de la cascada de precedencia: datos por nivel -> umbral por atleta -> override manual.
-- Para natación/carrera: low/high en segundos (low = más lento = mayor seg, high = más rápido = menor seg).
-- Para ciclismo: low/high en W/kg (low < high).
create table public.athlete_zone_overrides (
  athlete_id    uuid not null references public.athletes(id) on delete cascade,
  discipline_id smallint not null references public.disciplines(id) on delete restrict,
  zone_code     text not null,        -- 'Z1'..'Z8'
  low_value     numeric(7,2),
  high_value    numeric(7,2),
  updated_at    timestamptz not null default now(),
  primary key (athlete_id, discipline_id, zone_code)
);

comment on table public.athlete_zone_overrides is 'Override manual por zona concreta de un atleta. Nivel 3 de la cascada (nivel -> umbral atleta -> override). Para natacion/carrera low/high en segundos (low=mas lento/mayor seg, high=mas rapido/menor seg); para ciclismo en W/kg (low<high).';

alter table public.athlete_zone_overrides enable row level security;

create policy "athlete_zone_overrides_coach_rw" on public.athlete_zone_overrides
  for all to authenticated
  using (exists (select 1 from public.athletes a where a.id = athlete_zone_overrides.athlete_id and a.coach_id = auth.uid()))
  with check (exists (select 1 from public.athletes a where a.id = athlete_zone_overrides.athlete_id and a.coach_id = auth.uid()));
